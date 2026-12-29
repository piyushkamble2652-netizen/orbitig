import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type {
  BranchId,
  BranchKpiBadge,
  DataSource,
  ExportWorkspacePayload,
  HubSummary,
  IngestAccountResult,
} from '../../../shared/types.js';
import {
  type DbRow,
  getRawSettings,
  mapAccount,
  newId,
  normalizeHandle,
  nowIso,
  recomputeAccountOutliers,
  round2,
} from '../db/mappers.js';
import { analyzeBrandDna } from '../services/aiAnalyzerService.js';
import { fetchOwnProfileAndReels } from '../services/metaGraphService.js';
import {
  getOrCreateBrandDna,
  handleRouteError,
  listAccountCompetitors,
  listAccountDrafts,
  listAccountHooks,
  listAccountIdeas,
  listAccountReels,
  listAccountScripts,
  listAccountSwipes,
  requireAccount,
  sendError,
  upsertBrandDna,
} from './helpers.js';

const IngestAccountSchema = z.object({
  handle: z.string().trim().optional().default(''),
  displayName: z.string().trim().optional(),
  bio: z.string().optional(),
  avatarUrl: z.string().url().optional().or(z.literal('')),
  followersCount: z.number().int().min(0).optional(),
  followingCount: z.number().int().min(0).optional(),
  mediaCount: z.number().int().min(0).optional(),
  sampleCaptions: z.array(z.string()).optional(),
  mode: z.enum(['auto', 'meta_api', 'agent_reach', 'manual']).optional().default('meta_api'),
  metaAccessToken: z.string().optional(),
  metaIgUserId: z.string().optional(),
});

export async function upsertAccountFromMeta(
  db: DatabaseSync,
  params: {
    accessToken: string;
    igUserId?: string | null;
    fallbackHandle?: string;
    extraWarnings?: string[];
  }
): Promise<{ ok: true; result: IngestAccountResult; existed: boolean } | { ok: false; error: string }> {
  const token = params.accessToken.trim();
  if (!token) {
    return {
      ok: false,
      error: 'A valid Meta Instagram access token is required to connect your central account.',
    };
  }

  const metaRes = await fetchOwnProfileAndReels(token, params.igUserId);
  if (!metaRes.ok || !metaRes.profile) {
    return {
      ok: false,
      error:
        metaRes.error ||
        'Meta Instagram Graph API rejected this token. Ensure your account is Creator/Business and includes instagram_business_basic + instagram_business_manage_insights.',
    };
  }

  const now = nowIso();
  const profile = metaRes.profile;
  const handle = normalizeHandle(profile.username || params.fallbackHandle || 'instagram_creator');
  const displayName = profile.name || handle;
  const bio = profile.biography || '';

  // Also persist latest Meta token in app_settings so Sync, Settings & Competitor Business Discovery stay in sync
  if (metaRes.apiHost === 'facebook_graph') {
    db.prepare(
      `UPDATE app_settings SET meta_access_token = ?, meta_ig_user_id = ?, meta_business_account_id = ?, updated_at = ? WHERE id = 1`
    ).run(token, profile.id, profile.id, now);
  } else {
    db.prepare(
      `UPDATE app_settings SET meta_access_token = ?, meta_ig_user_id = ?, updated_at = ? WHERE id = 1`
    ).run(token, profile.id, now);
  }

  const existing = (db
    .prepare('SELECT * FROM accounts WHERE meta_ig_user_id = ? OR handle = ?')
    .get(profile.id, handle) as DbRow | undefined);

  let accountId: string;
  if (existing) {
    accountId = String(existing.id);
    db.prepare(
      `UPDATE accounts SET
        handle = ?, display_name = ?, bio = ?, avatar_url = ?, followers_count = ?,
        following_count = ?, media_count = ?, data_source = 'meta_api', meta_ig_user_id = ?,
        meta_access_token = ?, last_synced_at = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      handle,
      displayName,
      bio,
      profile.profilePictureUrl,
      profile.followersCount,
      profile.followingCount,
      Math.max(profile.mediaCount, metaRes.reels.length),
      profile.id,
      token,
      now,
      now,
      accountId
    );
  } else {
    accountId = newId('acc');
    db.prepare(
      `INSERT INTO accounts (
        id, handle, display_name, bio, avatar_url, followers_count, following_count,
        media_count, data_source, meta_ig_user_id, meta_access_token, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'meta_api', ?, ?, ?, ?, ?)`
    ).run(
      accountId,
      handle,
      displayName,
      bio,
      profile.profilePictureUrl,
      profile.followersCount,
      profile.followingCount,
      Math.max(profile.mediaCount, metaRes.reels.length),
      profile.id,
      token,
      now,
      now,
      now
    );
  }

  let reelsImported = 0;
  const insertReel = db.prepare(
    `INSERT INTO reels (
      id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
      posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
      engagement_rate, save_rate, share_rate, outlier_score, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`
  );

  for (const r of metaRes.reels) {
    const exists = db
      .prepare('SELECT id FROM reels WHERE account_id = ? AND ig_media_id = ?')
      .get(accountId, r.igMediaId) as DbRow | undefined;
    if (exists) {
      db.prepare(
        `UPDATE reels SET
          caption = ?, hook_text = ?, permalink = COALESCE(?, permalink),
          thumbnail_url = COALESCE(?, thumbnail_url),
          views = ?, reach = ?, likes = ?, comments = ?, saves = ?, shares = ?, avg_watch_time_ms = ?
        WHERE id = ?`
      ).run(
        r.caption,
        r.hookText,
        r.permalink,
        r.thumbnailUrl,
        r.views,
        r.reach,
        r.likes,
        r.comments,
        r.saves,
        r.shares,
        r.avgWatchTimeMs,
        String(exists.id)
      );
    } else {
      insertReel.run(
        newId('reel'),
        accountId,
        r.igMediaId,
        r.permalink,
        r.thumbnailUrl,
        r.caption,
        r.hookText,
        r.postedAt,
        r.durationSec,
        r.views,
        r.reach,
        r.likes,
        r.comments,
        r.saves,
        r.shares,
        r.avgWatchTimeMs,
        now
      );
      reelsImported += 1;
    }
  }

  recomputeAccountOutliers(db, accountId);

  const allReels = listAccountReels(db, accountId);
  const analyzedDna = await analyzeBrandDna(db, {
    accountId,
    handle,
    displayName,
    bio,
    sampleCaptions: allReels.map((r) => r.caption).filter(Boolean),
    reels: allReels,
  });
  const brandDna = upsertBrandDna(db, analyzedDna);
  const account = requireAccount(db, accountId)!;

  return {
    ok: true,
    existed: Boolean(existing),
    result: {
      account,
      brandDna,
      reelsImported,
      sourceUsed: 'meta_api',
      warnings: [...(params.extraWarnings || []), ...metaRes.warnings],
    },
  };
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function isWithinNext7Days(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in7Days = new Date(startOfToday);
  in7Days.setDate(in7Days.getDate() + 7);
  return parsed >= startOfToday && parsed <= in7Days;
}

export function buildHubSummary(db: DatabaseSync, accountId: string): HubSummary | null {
  const account = requireAccount(db, accountId);
  if (!account) return null;

  const brandDna = getOrCreateBrandDna(db, accountId);
  const reels = listAccountReels(db, accountId);
  const competitors = listAccountCompetitors(db, accountId);
  const swipes = listAccountSwipes(db, accountId);
  const ideas = listAccountIdeas(db, accountId);
  const scripts = listAccountScripts(db, accountId);
  const drafts = listAccountDrafts(db, accountId);
  const hooks = listAccountHooks(db, accountId);

  const totalReels = reels.length;
  const avgViews =
    totalReels > 0 ? Math.round(reels.reduce((s, r) => s + r.views, 0) / totalReels) : 0;
  const avgEngagementRate =
    totalReels > 0
      ? round2(reels.reduce((s, r) => s + r.engagementRate, 0) / totalReels)
      : 0;
  const avgSaveRate =
    totalReels > 0 ? round2(reels.reduce((s, r) => s + r.saveRate, 0) / totalReels) : 0;
  const outlierCount = reels.filter((r) => r.isOutlier).length;
  const compOutliers = competitors
    .flatMap((c) => c.reels)
    .filter((r) => r.outlierScore >= 2.0).length;
  const scheduledDrafts = drafts.filter((d) => Boolean(d.scheduledDate));
  const scheduledThisWeek = drafts.filter((d) => isWithinNext7Days(d.scheduledDate)).length;
  const activePipeline = drafts.filter((d) => d.stage !== 'posted').length;
  const readyDrafts = drafts.filter((d) => d.stage === 'ready').length;
  const favHooks = hooks.filter((h) => h.isFavorite).length;

  const branches: Record<BranchId, BranchKpiBadge> = {
    'brand-dna': {
      branchId: 'brand-dna',
      label: 'Brand DNA',
      primaryMetric: `${brandDna.contentPillars.length} Pillars`,
      secondaryMetric: `${brandDna.aiConfidence}% confidence`,
      status: brandDna.contentPillars.length >= 3 ? 'healthy' : 'attention',
      count: brandDna.contentPillars.length,
    },
    analytics: {
      branchId: 'analytics',
      label: 'Reel Analytics',
      primaryMetric: totalReels > 0 ? `${formatCompact(avgViews)} avg views` : 'No reels yet',
      secondaryMetric: `${outlierCount} viral outliers · ${avgEngagementRate}% ER`,
      status: totalReels > 0 ? 'healthy' : 'empty',
      count: totalReels,
    },
    competitors: {
      branchId: 'competitors',
      label: 'Competitors',
      primaryMetric: `${competitors.length} Tracked`,
      secondaryMetric: `${compOutliers} competitor outliers`,
      status: competitors.length > 0 ? 'healthy' : 'empty',
      count: competitors.length,
    },
    'swipe-vault': {
      branchId: 'swipe-vault',
      label: 'Swipe Vault',
      primaryMetric: `${swipes.length} Saved`,
      secondaryMetric: `${new Set(swipes.map((s) => s.platform)).size} platforms`,
      status: swipes.length > 0 ? 'healthy' : 'empty',
      count: swipes.length,
    },
    ideas: {
      branchId: 'ideas',
      label: 'Reel Ideas',
      primaryMetric: `${ideas.length} Ideas`,
      secondaryMetric: `${ideas.filter((i) => i.priority === 'high').length} high priority`,
      status: ideas.length > 0 ? 'healthy' : 'empty',
      count: ideas.length,
    },
    scripts: {
      branchId: 'scripts',
      label: 'Script Studio',
      primaryMetric: `${scripts.length} Scripts`,
      secondaryMetric: `${scripts.filter((s) => s.status === 'approved' || s.status === 'promoted').length} shoot-ready`,
      status: scripts.length > 0 ? 'healthy' : 'empty',
      count: scripts.length,
    },
    drafts: {
      branchId: 'drafts',
      label: 'Drafts Pipeline',
      primaryMetric: `${activePipeline} In Flight`,
      secondaryMetric: `${readyDrafts} ready to post`,
      status: drafts.length > 0 ? 'healthy' : 'empty',
      count: drafts.length,
    },
    'calendar-hooks': {
      branchId: 'calendar-hooks',
      label: 'Calendar & Hooks',
      primaryMetric: `${scheduledThisWeek}/${brandDna.postingCadenceTarget} this wk`,
      secondaryMetric: `${hooks.length} hooks (${favHooks} ★)`,
      status: scheduledThisWeek >= Math.max(1, Math.floor(brandDna.postingCadenceTarget / 2)) ? 'healthy' : 'attention',
      count: scheduledDrafts.length + hooks.length,
    },
  };

  return {
    account,
    brandDna,
    stats: {
      totalReels,
      avgViews,
      avgEngagementRate,
      avgSaveRate,
      outlierCount,
      competitorsCount: competitors.length,
      swipeCount: swipes.length,
      ideasCount: ideas.length,
      scriptsCount: scripts.length,
      draftsCount: drafts.length,
      scheduledCount: scheduledDrafts.length,
      hooksCount: hooks.length,
      weeklyTarget: brandDna.postingCadenceTarget,
      scheduledThisWeek,
    },
    branches,
  };
}

export function createAccountsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts', (_req, res) => {
    try {
      const rows = db.prepare('SELECT * FROM accounts ORDER BY created_at ASC').all() as DbRow[];
      res.json(rows.map(mapAccount));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/ingest', async (req, res) => {
    try {
      const body = IngestAccountSchema.parse(req.body);
      const settings = getRawSettings(db);
      const effectiveMetaToken = body.metaAccessToken?.trim() || settings.metaAccessToken || '';

      // Direct Meta Instagram Login / Graph API (primary path for your own central account)
      if (body.mode === 'meta_api' || (body.mode === 'auto' && Boolean(effectiveMetaToken))) {
        if (!effectiveMetaToken) {
          sendError(
            res,
            400,
            'Connect your Instagram account via Meta OAuth or paste a Meta Instagram Access Token.'
          );
          return;
        }
        const metaOutcome = await upsertAccountFromMeta(db, {
          accessToken: effectiveMetaToken,
          igUserId: body.metaIgUserId || settings.metaIgUserId,
          fallbackHandle: body.handle,
        });
        if (!metaOutcome.ok) {
          sendError(res, 400, metaOutcome.error);
          return;
        }
        res.status(metaOutcome.existed ? 200 : 201).json(metaOutcome.result);
        return;
      }

      // Agent-Reach is intentionally reserved for Competitor Analysis & Swipe Vault — never central account login
      if (body.mode === 'agent_reach') {
        sendError(
          res,
          400,
          'Use official Meta Instagram Login for your central account. Agent-Reach is reserved for Competitors and Swipe Vault.'
        );
        return;
      }

      // Manual / Offline Sandbox ingestion
      const handle = normalizeHandle(body.handle);
      if (!handle) {
        sendError(res, 400, 'Please enter a valid Instagram handle for Manual Sandbox mode.');
        return;
      }

      const warnings: string[] = [];
      const sourceUsed: DataSource = 'manual';
      const displayName = body.displayName?.trim() || handle;
      const bio = body.bio?.trim() || '';
      const avatarUrl: string | null = body.avatarUrl?.trim() || null;
      const followersCount = body.followersCount ?? 0;
      const followingCount = body.followingCount ?? 0;
      const mediaCount = body.mediaCount ?? 0;
      const sampleCaptions = (body.sampleCaptions || []).map((c) => c.trim()).filter(Boolean);

      const importedReels: Array<{
        igMediaId: string | null;
        permalink: string | null;
        thumbnailUrl: string | null;
        caption: string;
        hookText: string;
        postedAt: string;
        durationSec: number;
        views: number;
        reach: number;
        likes: number;
        comments: number;
        saves: number;
        shares: number;
        avgWatchTimeMs: number;
      }> = [];

      if (sampleCaptions.length > 0) {
        sampleCaptions.forEach((cap, idx) => {
          const d = new Date();
          d.setDate(d.getDate() - (idx + 1) * 3);
          const firstLine = cap.split(/\r?\n|(?<=[.!?])\s+/)[0] || cap;
          importedReels.push({
            igMediaId: null,
            permalink: null,
            thumbnailUrl: null,
            caption: cap,
            hookText: firstLine.slice(0, 120),
            postedAt: d.toISOString(),
            durationSec: 32,
            views: 0,
            reach: 0,
            likes: 0,
            comments: 0,
            saves: 0,
            shares: 0,
            avgWatchTimeMs: 0,
          });
        });
      }

      const now = nowIso();
      const existing = db.prepare('SELECT * FROM accounts WHERE handle = ?').get(handle) as
        | DbRow
        | undefined;

      let accountId: string;
      if (existing) {
        accountId = String(existing.id);
        db.prepare(
          `UPDATE accounts SET
            display_name = ?, bio = ?, avatar_url = ?, followers_count = ?,
            following_count = ?, media_count = ?, data_source = ?,
            last_synced_at = ?, updated_at = ?
          WHERE id = ?`
        ).run(
          displayName,
          bio,
          avatarUrl,
          followersCount,
          followingCount,
          Math.max(mediaCount, importedReels.length),
          sourceUsed,
          now,
          now,
          accountId
        );
      } else {
        accountId = newId('acc');
        db.prepare(
          `INSERT INTO accounts (
            id, handle, display_name, bio, avatar_url, followers_count, following_count,
            media_count, data_source, meta_ig_user_id, last_synced_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
        ).run(
          accountId,
          handle,
          displayName,
          bio,
          avatarUrl,
          followersCount,
          followingCount,
          Math.max(mediaCount, importedReels.length),
          sourceUsed,
          now,
          now,
          now
        );
      }

      // Insert any imported reels (deduplicating by ig_media_id if present)
      let reelsImported = 0;
      const insertReel = db.prepare(
        `INSERT INTO reels (
          id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
          posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
          engagement_rate, save_rate, share_rate, outlier_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`
      );
      for (const r of importedReels) {
        if (r.igMediaId) {
          const dup = db
            .prepare('SELECT id FROM reels WHERE account_id = ? AND ig_media_id = ?')
            .get(accountId, r.igMediaId);
          if (dup) continue;
        }
        insertReel.run(
          newId('reel'),
          accountId,
          r.igMediaId,
          r.permalink,
          r.thumbnailUrl,
          r.caption,
          r.hookText,
          r.postedAt,
          r.durationSec,
          r.views,
          r.reach,
          r.likes,
          r.comments,
          r.saves,
          r.shares,
          r.avgWatchTimeMs,
          now
        );
        reelsImported += 1;
      }

      if (reelsImported > 0) {
        recomputeAccountOutliers(db, accountId);
      }

      // Automatic Brand DNA extraction immediately upon ingestion
      const allReels = listAccountReels(db, accountId);
      const analyzedDna = await analyzeBrandDna(db, {
        accountId,
        handle,
        displayName,
        bio,
        sampleCaptions: [
          ...sampleCaptions,
          ...importedReels.map((r) => r.caption).filter(Boolean),
        ],
        reels: allReels,
      });
      const brandDna = upsertBrandDna(db, analyzedDna);
      const account = requireAccount(db, accountId)!;

      const payload: IngestAccountResult = {
        account,
        brandDna,
        reelsImported,
        sourceUsed,
        warnings,
      };
      res.status(existing ? 200 : 201).json(payload);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/sync', async (req, res) => {
    try {
      const accountRow = db
        .prepare('SELECT * FROM accounts WHERE id = ?')
        .get(req.params.id) as DbRow | undefined;
      if (!accountRow) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const account = mapAccount(accountRow);
      const settings = getRawSettings(db);
      const accountToken =
        typeof accountRow.meta_access_token === 'string' && accountRow.meta_access_token.trim()
          ? accountRow.meta_access_token.trim()
          : '';
      const effectiveToken = accountToken || settings.metaAccessToken || '';

      const warnings: string[] = [];
      let sourceUsed: DataSource = account.dataSource;
      let reelsImported = 0;
      const now = nowIso();

      if (effectiveToken) {
        const metaRes = await fetchOwnProfileAndReels(
          effectiveToken,
          account.metaIgUserId || settings.metaIgUserId
        );
        warnings.push(...metaRes.warnings);
        if (metaRes.ok && metaRes.profile) {
          sourceUsed = 'meta_api';
          db.prepare(
            `UPDATE accounts SET display_name = ?, bio = ?, avatar_url = ?, followers_count = ?, following_count = ?, media_count = ?, data_source = 'meta_api', meta_ig_user_id = ?, meta_access_token = ?, last_synced_at = ?, updated_at = ? WHERE id = ?`
          ).run(
            metaRes.profile.name,
            metaRes.profile.biography,
            metaRes.profile.profilePictureUrl,
            metaRes.profile.followersCount,
            metaRes.profile.followingCount,
            metaRes.profile.mediaCount,
            metaRes.profile.id,
            effectiveToken,
            now,
            now,
            account.id
          );

          const insertReel = db.prepare(
            `INSERT INTO reels (
              id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
              posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
              engagement_rate, save_rate, share_rate, outlier_score, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`
          );
          for (const r of metaRes.reels) {
            const exists = db
              .prepare('SELECT id FROM reels WHERE account_id = ? AND ig_media_id = ?')
              .get(account.id, r.igMediaId) as DbRow | undefined;
            if (exists) {
              db.prepare(
                'UPDATE reels SET views = ?, reach = ?, likes = ?, comments = ?, saves = ?, shares = ?, avg_watch_time_ms = ? WHERE id = ?'
              ).run(
                r.views,
                r.reach,
                r.likes,
                r.comments,
                r.saves,
                r.shares,
                r.avgWatchTimeMs,
                String(exists.id)
              );
            } else {
              insertReel.run(
                newId('reel'),
                account.id,
                r.igMediaId,
                r.permalink,
                r.thumbnailUrl,
                r.caption,
                r.hookText,
                r.postedAt,
                r.durationSec,
                r.views,
                r.reach,
                r.likes,
                r.comments,
                r.saves,
                r.shares,
                r.avgWatchTimeMs,
                now
              );
              reelsImported += 1;
            }
          }
        } else if (metaRes.error) {
          warnings.push(`Meta sync skipped: ${metaRes.error}`);
        }
      } else {
        warnings.push(
          'No Meta Instagram Login connected yet. Click "+ Plug In" -> "Login with Instagram (Meta)" to sync live private Reel insights directly from Meta.'
        );
        db.prepare('UPDATE accounts SET last_synced_at = ?, updated_at = ? WHERE id = ?').run(
          now,
          now,
          account.id
        );
      }

      recomputeAccountOutliers(db, account.id);
      const updatedAccount = requireAccount(db, account.id)!;
      const allReels = listAccountReels(db, account.id);
      const brandDna = upsertBrandDna(
        db,
        await analyzeBrandDna(db, {
          accountId: account.id,
          handle: updatedAccount.handle,
          displayName: updatedAccount.displayName,
          bio: updatedAccount.bio,
          sampleCaptions: allReels.map((r) => r.caption),
          reels: allReels,
        })
      );

      const result: IngestAccountResult = {
        account: updatedAccount,
        brandDna,
        reelsImported,
        sourceUsed,
        warnings,
      };
      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/accounts/:id', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      db.prepare('DELETE FROM accounts WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/hub/:accountId', (req, res) => {
    try {
      const summary = buildHubSummary(db, req.params.accountId);
      if (!summary) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(summary);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/accounts/:id/export', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const payload: ExportWorkspacePayload = {
        exportedAt: nowIso(),
        version: '1.0.0',
        account,
        brandDna: getOrCreateBrandDna(db, account.id),
        reels: listAccountReels(db, account.id),
        competitors: listAccountCompetitors(db, account.id),
        swipeItems: listAccountSwipes(db, account.id),
        ideas: listAccountIdeas(db, account.id),
        scripts: listAccountScripts(db, account.id),
        drafts: listAccountDrafts(db, account.id),
        hooks: listAccountHooks(db, account.id),
      };
      res.json(payload);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

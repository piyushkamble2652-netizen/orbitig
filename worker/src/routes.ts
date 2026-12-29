import { Hono, type Context } from 'hono';
import { ZodError, z } from 'zod';
import type {
  AgentReachDoctorStatus,
  BranchId,
  BranchKpiBadge,
  DataSource,
  ExportWorkspacePayload,
  FetchSwipeUrlResponse,
  HubSummary,
  IngestAccountResult,
  IngestCompetitorResult,
} from '../../shared/types.js';
import {
  type DbRow,
  mapAccount,
  mapCompetitor,
  mapCompetitorReel,
  mapDraft,
  mapHook,
  mapIdea,
  mapReel,
  mapScript,
  mapSwipeItem,
  newId,
  normalizeHandle,
  nowIso,
  round2,
  toPublicSettings,
} from '../../server/src/db/mappers.js';
import {
  analyzeBrandDnaWithSettings,
  buildDefaultChecklist,
  generateIdeasWithSettings,
  generateScriptWithSettings,
} from '../../server/src/services/aiAnalyzerService.js';
import {
  buildInstagramOAuthUrl,
  exchangeInstagramOAuthCode,
  fetchBusinessDiscoveryCompetitor,
  fetchOwnProfileAndReels,
  testMetaToken,
} from '../../server/src/services/metaGraphService.js';
import {
  fetchSwipeUrlCloud,
  parseSafeHttpUrl,
  probeInstagramCompetitorCloud,
} from './cloudFetch.js';
import {
  getOrCreateBrandDnaD1,
  getRawSettingsD1,
  listAccountCompetitorsD1,
  listAccountDraftsD1,
  listAccountHooksD1,
  listAccountIdeasD1,
  listAccountReelsD1,
  listAccountScriptsD1,
  listAccountSwipesD1,
  queryAll,
  queryFirst,
  recomputeAccountOutliersD1,
  recomputeCompetitorOutliersD1,
  requireAccountD1,
  runSql,
  stmt,
  upsertBrandDnaD1,
} from './d1Schema.js';

export type WorkerEnv = {
  Bindings: Env;
};

type AppContext = Context<WorkerEnv>;

// ──────────────────────────────────────────────────────────────
// Zod Schemas (100% parity with Express server)
// ──────────────────────────────────────────────────────────────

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

const ContentPillarSchema = z.object({
  id: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : newId('pil'))),
  name: z.string().min(1),
  description: z.string().default(''),
  targetPercent: z.number().min(0).max(100),
  color: z.string().min(1).default('#F59E0B'),
  exampleTopics: z.array(z.string()).default([]),
});

const UpdateBrandDnaSchema = z.object({
  niche: z.string().optional(),
  subNiche: z.string().optional(),
  targetAudience: z.string().optional(),
  toneOfVoice: z.string().optional(),
  valueProposition: z.string().optional(),
  contentPillars: z.array(ContentPillarSchema).optional(),
  topHashtags: z.array(z.string()).optional(),
  hookPatterns: z.array(z.string()).optional(),
  visualStyleNotes: z.string().optional(),
  postingCadenceTarget: z.number().int().min(1).max(21).optional(),
});

const AutoAnalyzeSchema = z.object({
  extraBio: z.string().optional(),
  extraCaptions: z.array(z.string()).optional(),
});

const CreateReelSchema = z.object({
  igMediaId: z.string().nullable().optional(),
  permalink: z.string().nullable().optional(),
  thumbnailUrl: z.string().nullable().optional(),
  caption: z.string().default(''),
  hookText: z.string().default(''),
  pillarName: z.string().nullable().optional(),
  postedAt: z.string().optional(),
  durationSec: z.number().int().min(1).max(600).default(30),
  views: z.number().int().min(0).default(0),
  reach: z.number().int().min(0).default(0),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  saves: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  avgWatchTimeMs: z.number().int().min(0).default(0),
});

const UpdateReelSchema = CreateReelSchema.partial();

const IngestCompetitorSchema = z.object({
  handle: z.string().trim().min(1, 'Competitor handle is required'),
  displayName: z.string().trim().optional(),
  bio: z.string().optional(),
  followersCount: z.number().int().min(0).optional(),
  avgViews: z.number().int().min(0).optional(),
  engagementRate: z.number().min(0).optional(),
  nicheOverlap: z.string().optional(),
  notes: z.string().optional(),
  mode: z.enum(['auto', 'meta_api', 'agent_reach', 'manual']).optional().default('auto'),
});

const AddCompetitorReelSchema = z.object({
  permalink: z.string().nullable().optional(),
  thumbnailUrl: z.string().nullable().optional(),
  caption: z.string().default(''),
  hookText: z.string().default(''),
  formatTag: z.string().default('Talking Head'),
  views: z.number().int().min(0).default(0),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  postedAt: z.string().optional(),
});

const FetchSwipeUrlSchema = z.object({
  url: z.string().trim().min(1, 'URL is required'),
  pillarTag: z.string().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

const CreateSwipeSchema = z.object({
  sourceUrl: z.string().trim().default(''),
  platform: z.enum(['instagram', 'youtube', 'tiktok', 'x', 'reddit', 'web', 'other']).default('web'),
  authorHandle: z.string().default(''),
  title: z.string().min(1, 'Title is required'),
  captionOrTranscript: z.string().default(''),
  hookExtracted: z.string().default(''),
  formatTag: z.string().default(''),
  pillarTag: z.string().default(''),
  thumbnailUrl: z.string().nullable().optional(),
  metricsSnapshot: z
    .object({
      views: z.number().optional(),
      likes: z.number().optional(),
      comments: z.number().optional(),
      shares: z.number().optional(),
      saves: z.number().optional(),
    })
    .default({}),
  notes: z.string().default(''),
  tags: z.array(z.string()).default([]),
  fetchedVia: z.enum(['agent_reach', 'oembed', 'manual', 'demo']).default('manual'),
});

const UpdateSwipeSchema = CreateSwipeSchema.partial();

const CreateIdeaSchema = z.object({
  title: z.string().trim().min(1, 'Title is required'),
  hook: z.string().default(''),
  angle: z.string().default(''),
  pillarName: z.string().default(''),
  format: z.string().default('Talking Head'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  effort: z.enum(['low', 'medium', 'high']).default('medium'),
  potentialScore: z.number().int().min(1).max(100).default(80),
  status: z.enum(['backlog', 'shortlisted', 'scripted', 'archived']).default('backlog'),
  sourceSwipeId: z.string().nullable().optional(),
  sourceCompetitorReelId: z.string().nullable().optional(),
  notes: z.string().default(''),
});

const UpdateIdeaSchema = CreateIdeaSchema.partial();

const GenerateIdeasSchema = z.object({
  count: z.number().int().min(1).max(8).optional().default(4),
  pillarName: z.string().optional(),
  topicFocus: z.string().optional(),
  includeOutliers: z.boolean().optional().default(true),
});

const CreateScriptSchema = z.object({
  ideaId: z.string().nullable().optional(),
  title: z.string().trim().min(1, 'Title is required'),
  pillarName: z.string().default(''),
  hook0to3s: z.string().default(''),
  retentionBody: z.string().default(''),
  visualBrollNotes: z.string().default(''),
  onScreenText: z.string().default(''),
  cta: z.string().default(''),
  captionDraft: z.string().default(''),
  hashtags: z.array(z.string()).default([]),
  audioIdea: z.string().default(''),
  estimatedDurationSec: z.number().int().min(5).max(180).default(35),
  status: z.enum(['draft', 'review', 'approved', 'promoted']).default('draft'),
});

const UpdateScriptSchema = CreateScriptSchema.partial();

const GenerateScriptSchema = z.object({
  ideaId: z.string().optional(),
  title: z.string().optional(),
  hook: z.string().optional(),
  pillarName: z.string().optional(),
  tone: z.string().optional(),
  durationSec: z.number().int().min(15).max(120).optional(),
  action: z.enum(['generate', 'tighten_hook']).optional().default('generate'),
  existingScriptId: z.string().optional(),
});

const PromoteDraftSchema = z.object({
  scheduledDate: z.string().nullable().optional(),
  scheduledTime: z.string().nullable().optional(),
  stage: z.enum(['idea', 'scripted', 'filming', 'editing', 'ready', 'posted']).optional(),
});

const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  done: z.boolean(),
});

const CreateDraftSchema = z.object({
  scriptId: z.string().nullable().optional(),
  title: z.string().trim().min(1, 'Title is required'),
  pillarName: z.string().default(''),
  stage: z.enum(['idea', 'scripted', 'filming', 'editing', 'ready', 'posted']).default('idea'),
  scheduledDate: z.string().nullable().optional(),
  scheduledTime: z.string().nullable().optional(),
  hookPreview: z.string().default(''),
  caption: z.string().default(''),
  audioTrack: z.string().default(''),
  filmingLocation: z.string().default(''),
  checklist: z.array(ChecklistItemSchema).optional(),
  notes: z.string().default(''),
  position: z.number().int().min(0).optional(),
});

const UpdateDraftSchema = CreateDraftSchema.partial();

const CreateHookSchema = z.object({
  category: z.enum(['hook', 'cta', 'audio', 'format']).default('hook'),
  text: z.string().trim().min(1, 'Hook text is required'),
  templateFormula: z.string().default(''),
  pillarName: z.string().default(''),
  performanceTag: z
    .enum(['viral', 'high-save', 'high-share', 'tested', 'experimental'])
    .default('tested'),
  usageCount: z.number().int().min(0).default(0),
  isFavorite: z.boolean().default(false),
  notes: z.string().default(''),
});

const UpdateHookSchema = CreateHookSchema.partial();

const UpdateSettingsSchema = z.object({
  aiProvider: z.enum(['heuristic', 'gemini', 'openai', 'anthropic']).optional(),
  aiModel: z.string().optional(),
  geminiApiKey: z.string().nullable().optional(),
  openaiApiKey: z.string().nullable().optional(),
  anthropicApiKey: z.string().nullable().optional(),
  metaAccessToken: z.string().nullable().optional(),
  metaIgUserId: z.string().nullable().optional(),
  metaBusinessAccountId: z.string().nullable().optional(),
  metaAppId: z.string().nullable().optional(),
  metaAppSecret: z.string().nullable().optional(),
  metaRedirectUri: z.string().nullable().optional(),
  agentReachPath: z.string().nullable().optional(),
  theme: z.enum(['dark', 'light', 'system']).optional(),
});

const MetaTestSchema = z.object({
  accessToken: z.string().optional(),
});

const MetaOAuthStartSchema = z.object({
  metaAppId: z.string().optional(),
  metaAppSecret: z.string().optional(),
  metaRedirectUri: z.string().optional(),
});

const MetaOAuthExchangeSchema = z.object({
  code: z.string().trim().min(1, 'Authorization code or callback URL is required'),
  redirectUri: z.string().optional(),
});

// ──────────────────────────────────────────────────────────────
// Utility Helpers
// ──────────────────────────────────────────────────────────────

async function parseJsonBody(c: AppContext): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

function jsonError(c: AppContext, status: 400 | 404 | 500, message: string, details?: unknown) {
  return c.json(
    {
      error: message,
      ...(details !== undefined ? { details } : {}),
    },
    status
  );
}

function handleError(c: AppContext, err: unknown) {
  if (err instanceof ZodError) {
    return jsonError(c, 400, 'Validation failed', err.flatten());
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  return jsonError(c, 500, message);
}

function resolveSecretUpdate(
  incoming: string | null | undefined,
  current: string | null
): string | null {
  if (incoming === undefined) return current;
  if (incoming === null) return null;
  const trimmed = incoming.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractOAuthCode(input: string): string {
  const trimmed = input.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const qCode = url.searchParams.get('code');
      if (qCode) return qCode.replace(/#_$/, '');
    } catch {
      // fall through
    }
  }
  const match = trimmed.match(/(?:^|[?&])code=([^&#]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1]).replace(/#_$/, '');
  }
  return trimmed.replace(/#_$/, '');
}

function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

async function upsertAccountFromMetaD1(
  db: D1Database,
  params: {
    accessToken: string;
    igUserId?: string | null;
    fallbackHandle?: string;
    extraWarnings?: string[];
  }
): Promise<
  { ok: true; result: IngestAccountResult; existed: boolean } | { ok: false; error: string }
> {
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

  if (metaRes.apiHost === 'facebook_graph') {
    await runSql(
      db,
      `UPDATE app_settings SET meta_access_token = ?, meta_ig_user_id = ?, meta_business_account_id = ?, updated_at = ? WHERE id = 1`,
      [token, profile.id, profile.id, now]
    );
  } else {
    await runSql(
      db,
      `UPDATE app_settings SET meta_access_token = ?, meta_ig_user_id = ?, updated_at = ? WHERE id = 1`,
      [token, profile.id, now]
    );
  }

  const existing = await queryFirst<DbRow>(
    db,
    'SELECT * FROM accounts WHERE meta_ig_user_id = ? OR handle = ?',
    [profile.id, handle]
  );

  let accountId: string;
  if (existing) {
    accountId = String(existing.id);
    await runSql(
      db,
      `UPDATE accounts SET
        handle = ?, display_name = ?, bio = ?, avatar_url = ?, followers_count = ?,
        following_count = ?, media_count = ?, data_source = 'meta_api', meta_ig_user_id = ?,
        meta_access_token = ?, last_synced_at = ?, updated_at = ?
      WHERE id = ?`,
      [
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
        accountId,
      ]
    );
  } else {
    accountId = newId('acc');
    await runSql(
      db,
      `INSERT INTO accounts (
        id, handle, display_name, bio, avatar_url, followers_count, following_count,
        media_count, data_source, meta_ig_user_id, meta_access_token, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'meta_api', ?, ?, ?, ?, ?)`,
      [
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
        now,
      ]
    );
  }

  let reelsImported = 0;
  for (const r of metaRes.reels) {
    const exists = await queryFirst<DbRow>(
      db,
      'SELECT id FROM reels WHERE account_id = ? AND ig_media_id = ?',
      [accountId, r.igMediaId]
    );
    if (exists) {
      await runSql(
        db,
        `UPDATE reels SET
          caption = ?, hook_text = ?, permalink = COALESCE(?, permalink),
          thumbnail_url = COALESCE(?, thumbnail_url),
          views = ?, reach = ?, likes = ?, comments = ?, saves = ?, shares = ?, avg_watch_time_ms = ?
        WHERE id = ?`,
        [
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
          String(exists.id),
        ]
      );
    } else {
      await runSql(
        db,
        `INSERT INTO reels (
          id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
          posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
          engagement_rate, save_rate, share_rate, outlier_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`,
        [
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
          now,
        ]
      );
      reelsImported += 1;
    }
  }

  await recomputeAccountOutliersD1(db, accountId);

  const [allReels, settings] = await Promise.all([
    listAccountReelsD1(db, accountId),
    getRawSettingsD1(db),
  ]);
  const analyzedDna = await analyzeBrandDnaWithSettings(settings, {
    accountId,
    handle,
    displayName,
    bio,
    sampleCaptions: allReels.map((r) => r.caption).filter(Boolean),
    reels: allReels,
  });
  const brandDna = await upsertBrandDnaD1(db, analyzedDna);
  const account = (await requireAccountD1(db, accountId))!;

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

async function buildHubSummaryD1(db: D1Database, accountId: string): Promise<HubSummary | null> {
  const account = await requireAccountD1(db, accountId);
  if (!account) return null;

  const [brandDna, reels, competitors, swipes, ideas, scripts, drafts, hooks] = await Promise.all([
    getOrCreateBrandDnaD1(db, accountId),
    listAccountReelsD1(db, accountId),
    listAccountCompetitorsD1(db, accountId),
    listAccountSwipesD1(db, accountId),
    listAccountIdeasD1(db, accountId),
    listAccountScriptsD1(db, accountId),
    listAccountDraftsD1(db, accountId),
    listAccountHooksD1(db, accountId),
  ]);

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
      secondaryMetric: `${
        scripts.filter((s) => s.status === 'approved' || s.status === 'promoted').length
      } shoot-ready`,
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
      status:
        scheduledThisWeek >= Math.max(1, Math.floor(brandDna.postingCadenceTarget / 2))
          ? 'healthy'
          : 'attention',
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

// ──────────────────────────────────────────────────────────────
// Hono API Router
// ──────────────────────────────────────────────────────────────

export function registerApiRoutes(api: Hono<WorkerEnv>): void {
  // ── Health ──
  api.get('/health', (c) => {
    return c.json({
      ok: true,
      service: 'instagram-hub',
      runtime: 'cloudflare-workers',
      timestamp: nowIso(),
    });
  });

  // ── Accounts & Hub ──
  api.get('/accounts', async (c) => {
    try {
      const rows = await queryAll<DbRow>(
        c.env.DB,
        'SELECT * FROM accounts ORDER BY created_at ASC'
      );
      return c.json(rows.map(mapAccount));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/ingest', async (c) => {
    try {
      const body = IngestAccountSchema.parse(await parseJsonBody(c));
      const settings = await getRawSettingsD1(c.env.DB);
      const effectiveMetaToken = body.metaAccessToken?.trim() || settings.metaAccessToken || '';

      if (body.mode === 'meta_api' || (body.mode === 'auto' && Boolean(effectiveMetaToken))) {
        if (!effectiveMetaToken) {
          return jsonError(
            c,
            400,
            'Connect your Instagram account via Meta OAuth or paste a Meta Instagram Access Token.'
          );
        }
        const metaOutcome = await upsertAccountFromMetaD1(c.env.DB, {
          accessToken: effectiveMetaToken,
          igUserId: body.metaIgUserId || settings.metaIgUserId,
          fallbackHandle: body.handle,
        });
        if (!metaOutcome.ok) {
          return jsonError(c, 400, metaOutcome.error);
        }
        return c.json(metaOutcome.result, metaOutcome.existed ? 200 : 201);
      }

      if (body.mode === 'agent_reach') {
        return jsonError(
          c,
          400,
          'Use official Meta Instagram Login for your central account. Agent-Reach is reserved for Competitors and Swipe Vault.'
        );
      }

      const handle = normalizeHandle(body.handle);
      if (!handle) {
        return jsonError(c, 400, 'Please enter a valid Instagram handle for Manual Sandbox mode.');
      }

      const warnings: string[] = [];
      const sourceUsed: DataSource = 'manual';
      const displayName = body.displayName?.trim() || handle;
      const bio = body.bio?.trim() || '';
      const avatarUrl: string | null = body.avatarUrl?.trim() || null;
      const followersCount = body.followersCount ?? 0;
      const followingCount = body.followingCount ?? 0;
      const mediaCount = body.mediaCount ?? 0;
      const sampleCaptions = (body.sampleCaptions || []).map((x) => x.trim()).filter(Boolean);

      const importedReels = sampleCaptions.map((cap, idx) => {
        const d = new Date();
        d.setDate(d.getDate() - (idx + 1) * 3);
        const firstLine = cap.split(/\r?\n|(?<=[.!?])\s+/)[0] || cap;
        return {
          igMediaId: null as string | null,
          permalink: null as string | null,
          thumbnailUrl: null as string | null,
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
        };
      });

      const now = nowIso();
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM accounts WHERE handle = ?',
        [handle]
      );

      let accountId: string;
      if (existing) {
        accountId = String(existing.id);
        await runSql(
          c.env.DB,
          `UPDATE accounts SET
            display_name = ?, bio = ?, avatar_url = ?, followers_count = ?,
            following_count = ?, media_count = ?, data_source = ?,
            last_synced_at = ?, updated_at = ?
          WHERE id = ?`,
          [
            displayName,
            bio,
            avatarUrl,
            followersCount,
            followingCount,
            Math.max(mediaCount, importedReels.length),
            sourceUsed,
            now,
            now,
            accountId,
          ]
        );
      } else {
        accountId = newId('acc');
        await runSql(
          c.env.DB,
          `INSERT INTO accounts (
            id, handle, display_name, bio, avatar_url, followers_count, following_count,
            media_count, data_source, meta_ig_user_id, meta_access_token, last_synced_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
          [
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
            now,
          ]
        );
      }

      let reelsImported = 0;
      if (importedReels.length > 0) {
        const reelStmts = importedReels.map((r) =>
          stmt(
            c.env.DB,
            `INSERT INTO reels (
              id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
              posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
              engagement_rate, save_rate, share_rate, outlier_score, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`,
            [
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
              now,
            ]
          )
        );
        await c.env.DB.batch(reelStmts);
        reelsImported = importedReels.length;
        await recomputeAccountOutliersD1(c.env.DB, accountId);
      }

      const allReels = await listAccountReelsD1(c.env.DB, accountId);
      const analyzedDna = await analyzeBrandDnaWithSettings(settings, {
        accountId,
        handle,
        displayName,
        bio,
        sampleCaptions: [...sampleCaptions, ...importedReels.map((r) => r.caption).filter(Boolean)],
        reels: allReels,
      });
      const brandDna = await upsertBrandDnaD1(c.env.DB, analyzedDna);
      const account = (await requireAccountD1(c.env.DB, accountId))!;

      const payload: IngestAccountResult = {
        account,
        brandDna,
        reelsImported,
        sourceUsed,
        warnings,
      };
      return c.json(payload, existing ? 200 : 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/sync', async (c) => {
    try {
      const accountId = c.req.param('id');
      const accountRow = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM accounts WHERE id = ?',
        [accountId]
      );
      if (!accountRow) {
        return jsonError(c, 404, 'Account not found');
      }

      const account = mapAccount(accountRow);
      const settings = await getRawSettingsD1(c.env.DB);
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
          await runSql(
            c.env.DB,
            `UPDATE accounts SET
              display_name = ?, bio = ?, avatar_url = ?, followers_count = ?, following_count = ?,
              media_count = ?, data_source = 'meta_api', meta_ig_user_id = ?, meta_access_token = ?,
              last_synced_at = ?, updated_at = ?
            WHERE id = ?`,
            [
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
              account.id,
            ]
          );

          for (const r of metaRes.reels) {
            const exists = await queryFirst<DbRow>(
              c.env.DB,
              'SELECT id FROM reels WHERE account_id = ? AND ig_media_id = ?',
              [account.id, r.igMediaId]
            );
            if (exists) {
              await runSql(
                c.env.DB,
                'UPDATE reels SET views = ?, reach = ?, likes = ?, comments = ?, saves = ?, shares = ?, avg_watch_time_ms = ? WHERE id = ?',
                [
                  r.views,
                  r.reach,
                  r.likes,
                  r.comments,
                  r.saves,
                  r.shares,
                  r.avgWatchTimeMs,
                  String(exists.id),
                ]
              );
            } else {
              await runSql(
                c.env.DB,
                `INSERT INTO reels (
                  id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
                  posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
                  engagement_rate, save_rate, share_rate, outlier_score, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`,
                [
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
                  now,
                ]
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
        await runSql(c.env.DB, 'UPDATE accounts SET last_synced_at = ?, updated_at = ? WHERE id = ?', [
          now,
          now,
          account.id,
        ]);
      }

      await recomputeAccountOutliersD1(c.env.DB, account.id);
      const updatedAccount = (await requireAccountD1(c.env.DB, account.id))!;
      const allReels = await listAccountReelsD1(c.env.DB, account.id);
      const brandDna = await upsertBrandDnaD1(
        c.env.DB,
        await analyzeBrandDnaWithSettings(settings, {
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
      return c.json(result);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/accounts/:id', async (c) => {
    try {
      const accountId = c.req.param('id');
      const account = await requireAccountD1(c.env.DB, accountId);
      if (!account) {
        return jsonError(c, 404, 'Account not found');
      }
      await c.env.DB.batch([
        stmt(
          c.env.DB,
          'DELETE FROM competitor_reels WHERE competitor_id IN (SELECT id FROM competitors WHERE account_id = ?)',
          [accountId]
        ),
        stmt(c.env.DB, 'DELETE FROM competitors WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM reels WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM swipe_items WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM reel_ideas WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM scripts WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM drafts WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM hooks_library WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM brand_dna WHERE account_id = ?', [accountId]),
        stmt(c.env.DB, 'DELETE FROM accounts WHERE id = ?', [accountId]),
      ]);
      return c.json({ ok: true, id: accountId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.get('/hub/:accountId', async (c) => {
    try {
      const summary = await buildHubSummaryD1(c.env.DB, c.req.param('accountId'));
      if (!summary) {
        return jsonError(c, 404, 'Account not found');
      }
      return c.json(summary);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.get('/accounts/:id/export', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) {
        return jsonError(c, 404, 'Account not found');
      }
      const [brandDna, reels, competitors, swipeItems, ideas, scripts, drafts, hooks] =
        await Promise.all([
          getOrCreateBrandDnaD1(c.env.DB, account.id),
          listAccountReelsD1(c.env.DB, account.id),
          listAccountCompetitorsD1(c.env.DB, account.id),
          listAccountSwipesD1(c.env.DB, account.id),
          listAccountIdeasD1(c.env.DB, account.id),
          listAccountScriptsD1(c.env.DB, account.id),
          listAccountDraftsD1(c.env.DB, account.id),
          listAccountHooksD1(c.env.DB, account.id),
        ]);
      const payload: ExportWorkspacePayload = {
        exportedAt: nowIso(),
        version: '1.0.0',
        account,
        brandDna,
        reels,
        competitors,
        swipeItems,
        ideas,
        scripts,
        drafts,
        hooks,
      };
      return c.json(payload);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Brand DNA ──
  api.get('/accounts/:id/brand-dna', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await getOrCreateBrandDnaD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.put('/accounts/:id/brand-dna', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = UpdateBrandDnaSchema.parse(await parseJsonBody(c));
      const current = await getOrCreateBrandDnaD1(c.env.DB, account.id);
      const merged = await upsertBrandDnaD1(c.env.DB, {
        ...current,
        ...body,
        accountId: account.id,
        analysisSource: 'manual',
      });
      return c.json(merged);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/brand-dna/auto-analyze', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = AutoAnalyzeSchema.parse(await parseJsonBody(c));
      const [reels, settings] = await Promise.all([
        listAccountReelsD1(c.env.DB, account.id),
        getRawSettingsD1(c.env.DB),
      ]);
      const analyzed = await analyzeBrandDnaWithSettings(settings, {
        accountId: account.id,
        handle: account.handle,
        displayName: account.displayName,
        bio: body.extraBio?.trim() || account.bio,
        sampleCaptions: [
          ...(body.extraCaptions || []),
          ...reels.map((r) => r.caption).filter(Boolean),
        ],
        reels,
      });
      const saved = await upsertBrandDnaD1(c.env.DB, analyzed);
      return c.json(saved);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Reels ──
  api.get('/accounts/:id/reels', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountReelsD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/reels', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateReelSchema.parse(await parseJsonBody(c));
      const id = newId('reel');
      const now = nowIso();
      const hookText =
        body.hookText.trim() ||
        body.caption.split(/\r?\n|(?<=[.!?])\s+/)[0]?.slice(0, 120) ||
        'Untitled Reel';

      await runSql(
        c.env.DB,
        `INSERT INTO reels (
          id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
          posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
          engagement_rate, save_rate, share_rate, outlier_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`,
        [
          id,
          account.id,
          body.igMediaId ?? null,
          body.permalink ?? null,
          body.thumbnailUrl ?? null,
          body.caption,
          hookText,
          body.pillarName ?? null,
          body.postedAt || now,
          body.durationSec,
          body.views,
          body.reach || body.views,
          body.likes,
          body.comments,
          body.saves,
          body.shares,
          body.avgWatchTimeMs,
          now,
        ]
      );

      await recomputeAccountOutliersD1(c.env.DB, account.id);
      const created = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reels WHERE id = ?', [id]))!;
      return c.json(mapReel(created), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/reels/:id', async (c) => {
    try {
      const reelId = c.req.param('id');
      const existing = await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reels WHERE id = ?', [
        reelId,
      ]);
      if (!existing) return jsonError(c, 404, 'Reel not found');
      const body = UpdateReelSchema.parse(await parseJsonBody(c));
      const current = mapReel(existing);

      await runSql(
        c.env.DB,
        `UPDATE reels SET
          permalink = ?, thumbnail_url = ?, caption = ?, hook_text = ?, pillar_name = ?,
          posted_at = ?, duration_sec = ?, views = ?, reach = ?, likes = ?, comments = ?,
          saves = ?, shares = ?, avg_watch_time_ms = ?
        WHERE id = ?`,
        [
          body.permalink !== undefined ? body.permalink : current.permalink,
          body.thumbnailUrl !== undefined ? body.thumbnailUrl : current.thumbnailUrl,
          body.caption ?? current.caption,
          body.hookText ?? current.hookText,
          body.pillarName !== undefined ? body.pillarName : current.pillarName,
          body.postedAt ?? current.postedAt,
          body.durationSec ?? current.durationSec,
          body.views ?? current.views,
          body.reach ?? current.reach,
          body.likes ?? current.likes,
          body.comments ?? current.comments,
          body.saves ?? current.saves,
          body.shares ?? current.shares,
          body.avgWatchTimeMs ?? current.avgWatchTimeMs,
          current.id,
        ]
      );

      await recomputeAccountOutliersD1(c.env.DB, current.accountId);
      const updated = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reels WHERE id = ?', [
        current.id,
      ]))!;
      return c.json(mapReel(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/reels/:id', async (c) => {
    try {
      const reelId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id, account_id FROM reels WHERE id = ?',
        [reelId]
      );
      if (!existing) return jsonError(c, 404, 'Reel not found');
      await runSql(c.env.DB, 'DELETE FROM reels WHERE id = ?', [reelId]);
      await recomputeAccountOutliersD1(c.env.DB, String(existing.account_id));
      return c.json({ ok: true, id: reelId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Competitors ──
  api.get('/accounts/:id/competitors', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountCompetitorsD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/competitors/ingest', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = IngestCompetitorSchema.parse(await parseJsonBody(c));
      const handle = normalizeHandle(body.handle);
      if (!handle) return jsonError(c, 400, 'Invalid competitor handle.');

      const settings = await getRawSettingsD1(c.env.DB);
      const warnings: string[] = [];
      let sourceUsed: DataSource = 'manual';
      let displayName = body.displayName?.trim() || `@${handle}`;
      let bio = body.bio?.trim() || '';
      let avatarUrl: string | null = null;
      let followersCount = body.followersCount ?? 0;
      const fetchedReels: Array<{
        permalink: string | null;
        thumbnailUrl: string | null;
        caption: string;
        hookText: string;
        formatTag: string;
        views: number;
        likes: number;
        comments: number;
        shares: number;
        postedAt: string;
      }> = [];

      // Tier 1: Meta Business Discovery API
      if (
        (body.mode === 'meta_api' || body.mode === 'auto') &&
        settings.metaAccessToken &&
        settings.metaBusinessAccountId
      ) {
        const bd = await fetchBusinessDiscoveryCompetitor(
          settings.metaAccessToken,
          settings.metaBusinessAccountId,
          handle
        );
        if (bd.ok && bd.profile) {
          sourceUsed = 'meta_api';
          displayName = bd.profile.name || displayName;
          bio = bd.profile.biography || bio;
          avatarUrl = bd.profile.profilePictureUrl;
          followersCount = bd.profile.followersCount || followersCount;
          for (const r of bd.reels) {
            fetchedReels.push({ ...r, formatTag: 'Instagram Reel' });
          }
        } else if (bd.error) {
          warnings.push(bd.error);
        }
      }

      // Tier 2: Cloud Public Web Probe
      if (sourceUsed === 'manual' && (body.mode === 'agent_reach' || body.mode === 'auto')) {
        const probe = await probeInstagramCompetitorCloud(handle);
        if (probe.ok && probe.profile) {
          sourceUsed = 'agent_reach';
          displayName = body.displayName?.trim() || probe.profile.displayName || displayName;
          bio = body.bio?.trim() || probe.profile.bio || bio;
          avatarUrl = probe.profile.avatarUrl;
          followersCount = body.followersCount ?? probe.profile.followersCount;
        } else {
          warnings.push(probe.guidance);
        }
      }

      const compId = newId('comp');
      const now = nowIso();
      await runSql(
        c.env.DB,
        `INSERT INTO competitors (
          id, account_id, handle, display_name, bio, avatar_url, followers_count,
          avg_views, engagement_rate, niche_overlap, notes, data_source, last_synced_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          compId,
          account.id,
          handle,
          displayName,
          bio,
          avatarUrl,
          followersCount,
          body.avgViews ?? 0,
          body.engagementRate ?? 0,
          body.nicheOverlap?.trim() || 'Direct Niche Peer',
          body.notes?.trim() || '',
          sourceUsed,
          now,
          now,
        ]
      );

      if (fetchedReels.length > 0) {
        await c.env.DB.batch(
          fetchedReels.map((r) =>
            stmt(
              c.env.DB,
              `INSERT INTO competitor_reels (
                id, competitor_id, permalink, thumbnail_url, caption, hook_text, format_tag,
                views, likes, comments, shares, outlier_score, posted_at, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
              [
                newId('creel'),
                compId,
                r.permalink,
                r.thumbnailUrl,
                r.caption,
                r.hookText,
                r.formatTag,
                r.views,
                r.likes,
                r.comments,
                r.shares,
                r.postedAt,
                now,
              ]
            )
          )
        );
        await recomputeCompetitorOutliersD1(c.env.DB, compId);
      }

      const compRow = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM competitors WHERE id = ?',
        [compId]
      ))!;
      const reelRows = await queryAll<DbRow>(
        c.env.DB,
        'SELECT * FROM competitor_reels WHERE competitor_id = ? ORDER BY views DESC',
        [compId]
      );

      const result: IngestCompetitorResult = {
        competitor: mapCompetitor(compRow, reelRows.map(mapCompetitorReel)),
        reelsImported: fetchedReels.length,
        sourceUsed,
        warnings,
      };
      return c.json(result, 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/competitors/:id', async (c) => {
    try {
      const compId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id FROM competitors WHERE id = ?',
        [compId]
      );
      if (!existing) return jsonError(c, 404, 'Competitor not found');
      await c.env.DB.batch([
        stmt(c.env.DB, 'DELETE FROM competitor_reels WHERE competitor_id = ?', [compId]),
        stmt(c.env.DB, 'DELETE FROM competitors WHERE id = ?', [compId]),
      ]);
      return c.json({ ok: true, id: compId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/competitors/:id/reels', async (c) => {
    try {
      const compId = c.req.param('id');
      const comp = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id FROM competitors WHERE id = ?',
        [compId]
      );
      if (!comp) return jsonError(c, 404, 'Competitor not found');
      const body = AddCompetitorReelSchema.parse(await parseJsonBody(c));
      const id = newId('creel');
      const now = nowIso();
      const hookText =
        body.hookText.trim() ||
        body.caption.split(/\r?\n|(?<=[.!?])\s+/)[0]?.slice(0, 120) ||
        'Competitor Reel';

      await runSql(
        c.env.DB,
        `INSERT INTO competitor_reels (
          id, competitor_id, permalink, thumbnail_url, caption, hook_text, format_tag,
          views, likes, comments, shares, outlier_score, posted_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id,
          compId,
          body.permalink ?? null,
          body.thumbnailUrl ?? null,
          body.caption,
          hookText,
          body.formatTag,
          body.views,
          body.likes,
          body.comments,
          body.shares,
          body.postedAt || now,
          now,
        ]
      );

      await recomputeCompetitorOutliersD1(c.env.DB, compId);
      const row = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM competitor_reels WHERE id = ?',
        [id]
      ))!;
      return c.json(mapCompetitorReel(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Swipe Vault ──
  api.get('/accounts/:id/swipe', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountSwipesD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/swipe/fetch-url', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = FetchSwipeUrlSchema.parse(await parseJsonBody(c));
      if (!parseSafeHttpUrl(body.url)) {
        return jsonError(c, 400, 'URL must be a valid public http:// or https:// address.');
      }

      const brandDna = await getOrCreateBrandDnaD1(c.env.DB, account.id);
      const fetched = await fetchSwipeUrlCloud(body.url);

      const id = newId('swipe');
      const now = nowIso();
      const pillarTag = body.pillarTag?.trim() || brandDna.contentPillars[0]?.name || '';
      const tags = body.tags && body.tags.length > 0 ? body.tags : [fetched.item.platform, 'swipe'];

      await runSql(
        c.env.DB,
        `INSERT INTO swipe_items (
          id, account_id, source_url, platform, author_handle, title, caption_or_transcript,
          hook_extracted, format_tag, pillar_tag, thumbnail_url, metrics_json, notes, tags_json,
          fetched_via, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          fetched.item.sourceUrl,
          fetched.item.platform,
          fetched.item.authorHandle,
          fetched.item.title,
          fetched.item.captionOrTranscript,
          fetched.item.hookExtracted,
          fetched.item.formatTag,
          pillarTag,
          fetched.item.thumbnailUrl,
          JSON.stringify(fetched.item.metricsSnapshot),
          body.notes?.trim() || '',
          JSON.stringify(tags),
          fetched.fetchedVia,
          now,
        ]
      );

      const createdRow = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM swipe_items WHERE id = ?',
        [id]
      ))!;
      const response: FetchSwipeUrlResponse = {
        ok: true,
        fetchedVia: fetched.fetchedVia,
        item: mapSwipeItem(createdRow),
        ...(fetched.warning ? { warning: fetched.warning } : {}),
      };
      return c.json(response, 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/swipe', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateSwipeSchema.parse(await parseJsonBody(c));
      const id = newId('swipe');
      const now = nowIso();
      await runSql(
        c.env.DB,
        `INSERT INTO swipe_items (
          id, account_id, source_url, platform, author_handle, title, caption_or_transcript,
          hook_extracted, format_tag, pillar_tag, thumbnail_url, metrics_json, notes, tags_json,
          fetched_via, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          body.sourceUrl,
          body.platform,
          body.authorHandle,
          body.title,
          body.captionOrTranscript,
          body.hookExtracted || body.title,
          body.formatTag,
          body.pillarTag,
          body.thumbnailUrl ?? null,
          JSON.stringify(body.metricsSnapshot),
          body.notes,
          JSON.stringify(body.tags),
          body.fetchedVia,
          now,
        ]
      );
      const row = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM swipe_items WHERE id = ?', [
        id,
      ]))!;
      return c.json(mapSwipeItem(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/swipe/:id', async (c) => {
    try {
      const swipeId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM swipe_items WHERE id = ?',
        [swipeId]
      );
      if (!existing) return jsonError(c, 404, 'Swipe item not found');
      const current = mapSwipeItem(existing);
      const body = UpdateSwipeSchema.parse(await parseJsonBody(c));

      await runSql(
        c.env.DB,
        `UPDATE swipe_items SET
          source_url = ?, platform = ?, author_handle = ?, title = ?, caption_or_transcript = ?,
          hook_extracted = ?, format_tag = ?, pillar_tag = ?, thumbnail_url = ?,
          metrics_json = ?, notes = ?, tags_json = ?
        WHERE id = ?`,
        [
          body.sourceUrl ?? current.sourceUrl,
          body.platform ?? current.platform,
          body.authorHandle ?? current.authorHandle,
          body.title ?? current.title,
          body.captionOrTranscript ?? current.captionOrTranscript,
          body.hookExtracted ?? current.hookExtracted,
          body.formatTag ?? current.formatTag,
          body.pillarTag ?? current.pillarTag,
          body.thumbnailUrl !== undefined ? body.thumbnailUrl : current.thumbnailUrl,
          JSON.stringify(body.metricsSnapshot ?? current.metricsSnapshot),
          body.notes ?? current.notes,
          JSON.stringify(body.tags ?? current.tags),
          current.id,
        ]
      );

      const updated = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM swipe_items WHERE id = ?',
        [current.id]
      ))!;
      return c.json(mapSwipeItem(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/swipe/:id', async (c) => {
    try {
      const swipeId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id FROM swipe_items WHERE id = ?',
        [swipeId]
      );
      if (!existing) return jsonError(c, 404, 'Swipe item not found');
      await runSql(c.env.DB, 'DELETE FROM swipe_items WHERE id = ?', [swipeId]);
      return c.json({ ok: true, id: swipeId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/swipe/:id/remix-idea', async (c) => {
    try {
      const swipeId = c.req.param('id');
      const row = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM swipe_items WHERE id = ?',
        [swipeId]
      );
      if (!row) return jsonError(c, 404, 'Swipe item not found');

      const overrides = z
        .object({
          pillarName: z.string().optional(),
          angle: z.string().optional(),
        })
        .parse(await parseJsonBody(c));

      const swipe = mapSwipeItem(row);
      const dna = await getOrCreateBrandDnaD1(c.env.DB, swipe.accountId);
      const pillarName =
        overrides.pillarName?.trim() ||
        swipe.pillarTag ||
        dna.contentPillars[0]?.name ||
        dna.niche ||
        'Core Pillar';
      const ideaId = newId('idea');
      const now = nowIso();

      const title = `Remix: ${swipe.title}`;
      const hook =
        swipe.hookExtracted && swipe.hookExtracted.length > 10
          ? `${swipe.hookExtracted} (${dna.niche} Edition)`
          : `Steal this ${swipe.formatTag || 'viral'} pattern for ${pillarName}.`;
      const angle =
        overrides.angle?.trim() ||
        `Adapt the ${swipe.platform.toUpperCase()} reference from ${
          swipe.authorHandle || 'swipe vault'
        } into our ${dna.toneOfVoice || 'signature'} voice. ${swipe.notes || ''}`.trim();

      await runSql(
        c.env.DB,
        `INSERT INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'high', 'low', 88, 'shortlisted', ?, NULL, ?, ?, ?)`,
        [
          ideaId,
          swipe.accountId,
          title,
          hook,
          angle,
          pillarName,
          swipe.formatTag || 'Remix Breakdown',
          swipe.id,
          `Remixed from Swipe Vault (${swipe.sourceUrl})`,
          now,
          now,
        ]
      );

      const created = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM reel_ideas WHERE id = ?',
        [ideaId]
      ))!;
      return c.json(mapIdea(created), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Reel Ideas ──
  api.get('/accounts/:id/ideas', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountIdeasD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/ideas', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateIdeaSchema.parse(await parseJsonBody(c));
      const id = newId('idea');
      const now = nowIso();
      await runSql(
        c.env.DB,
        `INSERT INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          body.title,
          body.hook,
          body.angle,
          body.pillarName,
          body.format,
          body.priority,
          body.effort,
          body.potentialScore,
          body.status,
          body.sourceSwipeId ?? null,
          body.sourceCompetitorReelId ?? null,
          body.notes,
          now,
          now,
        ]
      );
      const row = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reel_ideas WHERE id = ?', [
        id,
      ]))!;
      return c.json(mapIdea(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/ideas/generate', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = GenerateIdeasSchema.parse(await parseJsonBody(c));
      const [settings, dna, reels, competitors, swipes] = await Promise.all([
        getRawSettingsD1(c.env.DB),
        getOrCreateBrandDnaD1(c.env.DB, account.id),
        listAccountReelsD1(c.env.DB, account.id),
        listAccountCompetitorsD1(c.env.DB, account.id),
        listAccountSwipesD1(c.env.DB, account.id),
      ]);

      const generated = await generateIdeasWithSettings(
        settings,
        account.id,
        dna,
        reels,
        competitors,
        swipes,
        body
      );

      const now = nowIso();
      const ids: string[] = [];
      const inserts = generated.map((item) => {
        const id = newId('idea');
        ids.push(id);
        return stmt(
          c.env.DB,
          `INSERT INTO reel_ideas (
            id, account_id, title, hook, angle, pillar_name, format, priority, effort,
            potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            account.id,
            item.title,
            item.hook,
            item.angle,
            item.pillarName,
            item.format,
            item.priority,
            item.effort,
            item.potentialScore,
            item.status,
            item.sourceSwipeId,
            item.sourceCompetitorReelId,
            item.notes,
            now,
            now,
          ]
        );
      });

      if (inserts.length > 0) {
        await c.env.DB.batch(inserts);
      }

      const createdRows = await Promise.all(
        ids.map((id) => queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reel_ideas WHERE id = ?', [id]))
      );
      const created = createdRows.filter((r): r is DbRow => r !== null).map(mapIdea);
      return c.json(created, 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/ideas/:id', async (c) => {
    try {
      const ideaId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM reel_ideas WHERE id = ?',
        [ideaId]
      );
      if (!existing) return jsonError(c, 404, 'Idea not found');
      const current = mapIdea(existing);
      const body = UpdateIdeaSchema.parse(await parseJsonBody(c));
      const now = nowIso();

      await runSql(
        c.env.DB,
        `UPDATE reel_ideas SET
          title = ?, hook = ?, angle = ?, pillar_name = ?, format = ?,
          priority = ?, effort = ?, potential_score = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?`,
        [
          body.title ?? current.title,
          body.hook ?? current.hook,
          body.angle ?? current.angle,
          body.pillarName ?? current.pillarName,
          body.format ?? current.format,
          body.priority ?? current.priority,
          body.effort ?? current.effort,
          body.potentialScore ?? current.potentialScore,
          body.status ?? current.status,
          body.notes ?? current.notes,
          now,
          current.id,
        ]
      );

      const updated = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM reel_ideas WHERE id = ?',
        [current.id]
      ))!;
      return c.json(mapIdea(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/ideas/:id', async (c) => {
    try {
      const ideaId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id FROM reel_ideas WHERE id = ?',
        [ideaId]
      );
      if (!existing) return jsonError(c, 404, 'Idea not found');
      await runSql(c.env.DB, 'DELETE FROM reel_ideas WHERE id = ?', [ideaId]);
      return c.json({ ok: true, id: ideaId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/ideas/:id/promote-script', async (c) => {
    try {
      const ideaId = c.req.param('id');
      const row = await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM reel_ideas WHERE id = ?', [
        ideaId,
      ]);
      if (!row) return jsonError(c, 404, 'Idea not found');
      const idea = mapIdea(row);
      const [settings, dna] = await Promise.all([
        getRawSettingsD1(c.env.DB),
        getOrCreateBrandDnaD1(c.env.DB, idea.accountId),
      ]);

      const draftScript = await generateScriptWithSettings(settings, idea.accountId, dna, {
        ideaId: idea.id,
        title: idea.title,
        hook: idea.hook,
        pillarName: idea.pillarName,
        action: 'generate',
      });

      const scriptId = newId('script');
      const now = nowIso();
      await c.env.DB.batch([
        stmt(
          c.env.DB,
          `INSERT INTO scripts (
            id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
            visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
            audio_idea, estimated_duration_sec, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
          [
            scriptId,
            idea.accountId,
            idea.id,
            draftScript.title,
            draftScript.pillarName,
            draftScript.hook0to3s,
            draftScript.retentionBody,
            draftScript.visualBrollNotes,
            draftScript.onScreenText,
            draftScript.cta,
            draftScript.captionDraft,
            JSON.stringify(draftScript.hashtags),
            draftScript.audioIdea,
            draftScript.estimatedDurationSec,
            now,
            now,
          ]
        ),
        stmt(c.env.DB, 'UPDATE reel_ideas SET status = ?, updated_at = ? WHERE id = ?', [
          'scripted',
          now,
          idea.id,
        ]),
      ]);

      const created = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [
        scriptId,
      ]))!;
      return c.json(mapScript(created), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Scripts ──
  api.get('/accounts/:id/scripts', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountScriptsD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/scripts', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateScriptSchema.parse(await parseJsonBody(c));
      const id = newId('script');
      const now = nowIso();
      await runSql(
        c.env.DB,
        `INSERT INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          body.ideaId ?? null,
          body.title,
          body.pillarName,
          body.hook0to3s,
          body.retentionBody,
          body.visualBrollNotes,
          body.onScreenText,
          body.cta,
          body.captionDraft,
          JSON.stringify(body.hashtags),
          body.audioIdea,
          body.estimatedDurationSec,
          body.status,
          now,
          now,
        ]
      );
      const row = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [id]))!;
      return c.json(mapScript(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/scripts/generate', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = GenerateScriptSchema.parse(await parseJsonBody(c));
      const [settings, dna] = await Promise.all([
        getRawSettingsD1(c.env.DB),
        getOrCreateBrandDnaD1(c.env.DB, account.id),
      ]);
      const now = nowIso();

      if (body.action === 'tighten_hook' && body.existingScriptId) {
        const existingRow = await queryFirst<DbRow>(
          c.env.DB,
          'SELECT * FROM scripts WHERE id = ? AND account_id = ?',
          [body.existingScriptId, account.id]
        );
        if (!existingRow) return jsonError(c, 404, 'Script not found');
        const existing = mapScript(existingRow);
        const tightened = await generateScriptWithSettings(
          settings,
          account.id,
          dna,
          body,
          existing
        );
        await runSql(
          c.env.DB,
          'UPDATE scripts SET hook_0_3s = ?, on_screen_text = ?, updated_at = ? WHERE id = ?',
          [tightened.hook0to3s, tightened.onScreenText, now, existing.id]
        );
        const updated = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [
          existing.id,
        ]))!;
        return c.json(mapScript(updated));
      }

      const generated = await generateScriptWithSettings(settings, account.id, dna, body);
      const id = newId('script');
      await runSql(
        c.env.DB,
        `INSERT INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
        [
          id,
          account.id,
          generated.ideaId,
          generated.title,
          generated.pillarName,
          generated.hook0to3s,
          generated.retentionBody,
          generated.visualBrollNotes,
          generated.onScreenText,
          generated.cta,
          generated.captionDraft,
          JSON.stringify(generated.hashtags),
          generated.audioIdea,
          generated.estimatedDurationSec,
          now,
          now,
        ]
      );
      const row = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [id]))!;
      return c.json(mapScript(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/scripts/:id', async (c) => {
    try {
      const scriptId = c.req.param('id');
      const existing = await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [
        scriptId,
      ]);
      if (!existing) return jsonError(c, 404, 'Script not found');
      const current = mapScript(existing);
      const body = UpdateScriptSchema.parse(await parseJsonBody(c));
      const now = nowIso();

      await runSql(
        c.env.DB,
        `UPDATE scripts SET
          title = ?, pillar_name = ?, hook_0_3s = ?, retention_body = ?, visual_broll_notes = ?,
          on_screen_text = ?, cta = ?, caption_draft = ?, hashtags_json = ?, audio_idea = ?,
          estimated_duration_sec = ?, status = ?, updated_at = ?
        WHERE id = ?`,
        [
          body.title ?? current.title,
          body.pillarName ?? current.pillarName,
          body.hook0to3s ?? current.hook0to3s,
          body.retentionBody ?? current.retentionBody,
          body.visualBrollNotes ?? current.visualBrollNotes,
          body.onScreenText ?? current.onScreenText,
          body.cta ?? current.cta,
          body.captionDraft ?? current.captionDraft,
          JSON.stringify(body.hashtags ?? current.hashtags),
          body.audioIdea ?? current.audioIdea,
          body.estimatedDurationSec ?? current.estimatedDurationSec,
          body.status ?? current.status,
          now,
          current.id,
        ]
      );

      const updated = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [
        current.id,
      ]))!;
      return c.json(mapScript(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/scripts/:id', async (c) => {
    try {
      const scriptId = c.req.param('id');
      const existing = await queryFirst<DbRow>(c.env.DB, 'SELECT id FROM scripts WHERE id = ?', [
        scriptId,
      ]);
      if (!existing) return jsonError(c, 404, 'Script not found');
      await runSql(c.env.DB, 'DELETE FROM scripts WHERE id = ?', [scriptId]);
      return c.json({ ok: true, id: scriptId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/scripts/:id/promote-draft', async (c) => {
    try {
      const scriptId = c.req.param('id');
      const row = await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM scripts WHERE id = ?', [
        scriptId,
      ]);
      if (!row) return jsonError(c, 404, 'Script not found');
      const script = mapScript(row);
      const body = PromoteDraftSchema.parse(await parseJsonBody(c));
      const draftId = newId('draft');
      const now = nowIso();
      const countRow = await queryFirst<{ cnt: number }>(
        c.env.DB,
        'SELECT COUNT(*) AS cnt FROM drafts WHERE account_id = ?',
        [script.accountId]
      );

      const checklist = buildDefaultChecklist();
      if (checklist[0]) checklist[0].done = true;

      const captionWithTags = [
        script.captionDraft,
        script.hashtags.length > 0 ? script.hashtags.join(' ') : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      await c.env.DB.batch([
        stmt(
          c.env.DB,
          `INSERT INTO drafts (
            id, account_id, script_id, title, pillar_name, stage, scheduled_date, scheduled_time,
            hook_preview, caption, audio_track, filming_location, checklist_json, notes, position,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
          [
            draftId,
            script.accountId,
            script.id,
            script.title,
            script.pillarName,
            body.stage || 'scripted',
            body.scheduledDate ?? null,
            body.scheduledTime ?? '17:00',
            script.hook0to3s,
            captionWithTags,
            script.audioIdea,
            JSON.stringify(checklist),
            `Promoted from Script Studio (${script.estimatedDurationSec}s est.)`,
            Number(countRow?.cnt ?? 0),
            now,
            now,
          ]
        ),
        stmt(c.env.DB, 'UPDATE scripts SET status = ?, updated_at = ? WHERE id = ?', [
          'promoted',
          now,
          script.id,
        ]),
      ]);

      const created = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM drafts WHERE id = ?', [
        draftId,
      ]))!;
      return c.json(mapDraft(created), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Drafts ──
  api.get('/accounts/:id/drafts', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountDraftsD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/drafts', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateDraftSchema.parse(await parseJsonBody(c));
      const id = newId('draft');
      const now = nowIso();
      const countRow = await queryFirst<{ cnt: number }>(
        c.env.DB,
        'SELECT COUNT(*) AS cnt FROM drafts WHERE account_id = ?',
        [account.id]
      );
      const checklist =
        body.checklist && body.checklist.length > 0 ? body.checklist : buildDefaultChecklist();

      await runSql(
        c.env.DB,
        `INSERT INTO drafts (
          id, account_id, script_id, title, pillar_name, stage, scheduled_date, scheduled_time,
          hook_preview, caption, audio_track, filming_location, checklist_json, notes, position,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          body.scriptId ?? null,
          body.title,
          body.pillarName,
          body.stage,
          body.scheduledDate ?? null,
          body.scheduledTime ?? null,
          body.hookPreview,
          body.caption,
          body.audioTrack,
          body.filmingLocation,
          JSON.stringify(checklist),
          body.notes,
          body.position ?? Number(countRow?.cnt ?? 0),
          now,
          now,
        ]
      );

      const row = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM drafts WHERE id = ?', [id]))!;
      return c.json(mapDraft(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/drafts/:id', async (c) => {
    try {
      const draftId = c.req.param('id');
      const existing = await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM drafts WHERE id = ?', [
        draftId,
      ]);
      if (!existing) return jsonError(c, 404, 'Draft not found');
      const current = mapDraft(existing);
      const body = UpdateDraftSchema.parse(await parseJsonBody(c));
      const now = nowIso();

      await runSql(
        c.env.DB,
        `UPDATE drafts SET
          title = ?, pillar_name = ?, stage = ?, scheduled_date = ?, scheduled_time = ?,
          hook_preview = ?, caption = ?, audio_track = ?, filming_location = ?,
          checklist_json = ?, notes = ?, position = ?, updated_at = ?
        WHERE id = ?`,
        [
          body.title ?? current.title,
          body.pillarName ?? current.pillarName,
          body.stage ?? current.stage,
          body.scheduledDate !== undefined ? body.scheduledDate : current.scheduledDate,
          body.scheduledTime !== undefined ? body.scheduledTime : current.scheduledTime,
          body.hookPreview ?? current.hookPreview,
          body.caption ?? current.caption,
          body.audioTrack ?? current.audioTrack,
          body.filmingLocation ?? current.filmingLocation,
          JSON.stringify(body.checklist ?? current.checklist),
          body.notes ?? current.notes,
          body.position ?? current.position,
          now,
          current.id,
        ]
      );

      const updated = (await queryFirst<DbRow>(c.env.DB, 'SELECT * FROM drafts WHERE id = ?', [
        current.id,
      ]))!;
      return c.json(mapDraft(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/drafts/:id', async (c) => {
    try {
      const draftId = c.req.param('id');
      const existing = await queryFirst<DbRow>(c.env.DB, 'SELECT id FROM drafts WHERE id = ?', [
        draftId,
      ]);
      if (!existing) return jsonError(c, 404, 'Draft not found');
      await runSql(c.env.DB, 'DELETE FROM drafts WHERE id = ?', [draftId]);
      return c.json({ ok: true, id: draftId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Hooks Library ──
  api.get('/accounts/:id/hooks', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      return c.json(await listAccountHooksD1(c.env.DB, account.id));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/accounts/:id/hooks', async (c) => {
    try {
      const account = await requireAccountD1(c.env.DB, c.req.param('id'));
      if (!account) return jsonError(c, 404, 'Account not found');
      const body = CreateHookSchema.parse(await parseJsonBody(c));
      const id = newId('hook');
      const now = nowIso();
      await runSql(
        c.env.DB,
        `INSERT INTO hooks_library (
          id, account_id, category, text, template_formula, pillar_name,
          performance_tag, usage_count, is_favorite, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          account.id,
          body.category,
          body.text,
          body.templateFormula,
          body.pillarName,
          body.performanceTag,
          body.usageCount,
          body.isFavorite ? 1 : 0,
          body.notes,
          now,
        ]
      );
      const row = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM hooks_library WHERE id = ?',
        [id]
      ))!;
      return c.json(mapHook(row), 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.patch('/hooks/:id', async (c) => {
    try {
      const hookId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM hooks_library WHERE id = ?',
        [hookId]
      );
      if (!existing) return jsonError(c, 404, 'Hook item not found');
      const current = mapHook(existing);
      const body = UpdateHookSchema.parse(await parseJsonBody(c));

      await runSql(
        c.env.DB,
        `UPDATE hooks_library SET
          category = ?, text = ?, template_formula = ?, pillar_name = ?,
          performance_tag = ?, usage_count = ?, is_favorite = ?, notes = ?
        WHERE id = ?`,
        [
          body.category ?? current.category,
          body.text ?? current.text,
          body.templateFormula ?? current.templateFormula,
          body.pillarName ?? current.pillarName,
          body.performanceTag ?? current.performanceTag,
          body.usageCount ?? current.usageCount,
          (body.isFavorite ?? current.isFavorite) ? 1 : 0,
          body.notes ?? current.notes,
          current.id,
        ]
      );

      const updated = (await queryFirst<DbRow>(
        c.env.DB,
        'SELECT * FROM hooks_library WHERE id = ?',
        [current.id]
      ))!;
      return c.json(mapHook(updated));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.delete('/hooks/:id', async (c) => {
    try {
      const hookId = c.req.param('id');
      const existing = await queryFirst<DbRow>(
        c.env.DB,
        'SELECT id FROM hooks_library WHERE id = ?',
        [hookId]
      );
      if (!existing) return jsonError(c, 404, 'Hook item not found');
      await runSql(c.env.DB, 'DELETE FROM hooks_library WHERE id = ?', [hookId]);
      return c.json({ ok: true, id: hookId });
    } catch (err) {
      return handleError(c, err);
    }
  });

  // ── Settings & Integrations ──
  api.get('/settings', async (c) => {
    try {
      const raw = await getRawSettingsD1(c.env.DB);
      return c.json(toPublicSettings(raw));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.put('/settings', async (c) => {
    try {
      const body = UpdateSettingsSchema.parse(await parseJsonBody(c));
      const current = await getRawSettingsD1(c.env.DB);
      const now = nowIso();

      const next = {
        aiProvider: body.aiProvider ?? current.aiProvider,
        aiModel: body.aiModel ?? current.aiModel,
        geminiApiKey: resolveSecretUpdate(body.geminiApiKey, current.geminiApiKey),
        openaiApiKey: resolveSecretUpdate(body.openaiApiKey, current.openaiApiKey),
        anthropicApiKey: resolveSecretUpdate(body.anthropicApiKey, current.anthropicApiKey),
        metaAccessToken: resolveSecretUpdate(body.metaAccessToken, current.metaAccessToken),
        metaIgUserId: resolveSecretUpdate(body.metaIgUserId, current.metaIgUserId),
        metaBusinessAccountId: resolveSecretUpdate(
          body.metaBusinessAccountId,
          current.metaBusinessAccountId
        ),
        metaAppId: resolveSecretUpdate(body.metaAppId, current.metaAppId),
        metaAppSecret: resolveSecretUpdate(body.metaAppSecret, current.metaAppSecret),
        metaRedirectUri: resolveSecretUpdate(body.metaRedirectUri, current.metaRedirectUri),
        agentReachPath: resolveSecretUpdate(body.agentReachPath, current.agentReachPath),
        theme: body.theme ?? current.theme,
      };

      await runSql(
        c.env.DB,
        `UPDATE app_settings SET
          ai_provider = ?, ai_model = ?, gemini_api_key = ?, openai_api_key = ?,
          anthropic_api_key = ?, meta_access_token = ?, meta_ig_user_id = ?,
          meta_business_account_id = ?, meta_app_id = ?, meta_app_secret = ?,
          meta_redirect_uri = ?, agent_reach_path = ?, theme = ?, updated_at = ?
        WHERE id = 1`,
        [
          next.aiProvider,
          next.aiModel,
          next.geminiApiKey,
          next.openaiApiKey,
          next.anthropicApiKey,
          next.metaAccessToken,
          next.metaIgUserId,
          next.metaBusinessAccountId,
          next.metaAppId,
          next.metaAppSecret,
          next.metaRedirectUri,
          next.agentReachPath,
          next.theme,
          now,
        ]
      );

      return c.json(toPublicSettings(await getRawSettingsD1(c.env.DB)));
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/integrations/meta/test', async (c) => {
    try {
      const body = MetaTestSchema.parse(await parseJsonBody(c));
      const settings = await getRawSettingsD1(c.env.DB);
      const tokenToTest = body.accessToken?.trim() || settings.metaAccessToken || '';
      const result = await testMetaToken(tokenToTest);
      return c.json(result);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.post('/integrations/meta/oauth/start', async (c) => {
    try {
      const nowMs = Date.now();
      await runSql(c.env.DB, 'DELETE FROM oauth_states WHERE expires_at < ?', [nowMs]);

      const body = MetaOAuthStartSchema.parse(await parseJsonBody(c));
      const current = await getRawSettingsD1(c.env.DB);
      const appId = body.metaAppId?.trim() || current.metaAppId || '';
      const appSecret = body.metaAppSecret?.trim() || current.metaAppSecret || '';

      const reqOrigin = new URL(c.req.url).origin;
      const defaultHttpsRedirect = /^https:\/\//i.test(reqOrigin)
        ? `${reqOrigin}/api/integrations/meta/oauth/callback`
        : '';
      const redirectUri =
        body.metaRedirectUri?.trim() || current.metaRedirectUri || defaultHttpsRedirect;

      if (body.metaAppId?.trim() || body.metaAppSecret?.trim() || body.metaRedirectUri?.trim()) {
        await runSql(
          c.env.DB,
          `UPDATE app_settings SET
            meta_app_id = ?, meta_app_secret = ?, meta_redirect_uri = ?, updated_at = ?
          WHERE id = 1`,
          [appId || null, appSecret || null, redirectUri || null, nowIso()]
        );
      }

      if (!appId) {
        return jsonError(c, 400, 'Enter your Meta Instagram App ID first.');
      }
      if (!appSecret) {
        return jsonError(
          c,
          400,
          'Enter your Meta Instagram App Secret so OrbitIG can exchange the OAuth code.'
        );
      }
      if (!redirectUri || !/^https:\/\//i.test(redirectUri)) {
        return jsonError(
          c,
          400,
          'Meta requires an https:// Redirect URI ending in /api/integrations/meta/oauth/callback.'
        );
      }

      const state = randomHex(16);
      await runSql(
        c.env.DB,
        'INSERT INTO oauth_states (state, redirect_uri, expires_at, created_at) VALUES (?, ?, ?, ?)',
        [state, redirectUri, nowMs + 10 * 60 * 1000, nowIso()]
      );

      const authorizeUrl = buildInstagramOAuthUrl({ appId, redirectUri, state });
      return c.json({ ok: true, authorizeUrl, redirectUri });
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.get('/integrations/meta/oauth/callback', async (c) => {
    const nowMs = Date.now();
    await runSql(c.env.DB, 'DELETE FROM oauth_states WHERE expires_at < ?', [nowMs]);

    const errorParam = c.req.query('error') ?? '';
    const errorDesc = c.req.query('error_description') ?? '';
    const code = c.req.query('code') ?? '';
    const state = c.req.query('state') ?? '';
    const returnUrl = `${new URL(c.req.url).origin}/`;

    const renderPage = (title: string, message: string, payload?: Record<string, unknown>) => {
      const jsonPayload = payload ? JSON.stringify(payload).replace(/</g, '\\u003c') : 'null';
      return c.html(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05060e;color:#f8fafc;font-family:system-ui,sans-serif;padding:24px}.card{max-width:440px;padding:28px;border-radius:18px;background:rgba(16,18,32,.9);border:1px solid rgba(255,255,255,.14);text-align:center}a{color:#f59e0b}</style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 10px">${escapeHtml(title)}</h2>
    <p style="opacity:.8;line-height:1.5;font-size:14px">${escapeHtml(message)}</p>
    <p style="margin-top:16px;font-size:13px"><a href="${escapeHtml(returnUrl)}">Return to OrbitIG</a></p>
  </div>
  <script>
    const payload = ${jsonPayload};
    if (payload && window.opener) {
      try { window.opener.postMessage(payload, '*'); } catch {}
      setTimeout(() => window.close(), 700);
    }
  </script>
</body></html>`);
    };

    if (errorParam) {
      return renderPage('Instagram Login Canceled', errorDesc || errorParam, {
        type: 'orbitig:meta-oauth-error',
        error: errorDesc || errorParam,
      });
    }

    const stateRow = state
      ? await queryFirst<DbRow>(
          c.env.DB,
          'SELECT state, redirect_uri, expires_at FROM oauth_states WHERE state = ?',
          [state]
        )
      : null;

    if (!stateRow || Number(stateRow.expires_at) < nowMs) {
      return renderPage(
        'OAuth Session Expired',
        'The login state expired or did not match. Close this window and click Continue with Instagram again.',
        { type: 'orbitig:meta-oauth-error', error: 'OAuth state expired or invalid.' }
      );
    }

    await runSql(c.env.DB, 'DELETE FROM oauth_states WHERE state = ?', [state]);

    const settings = await getRawSettingsD1(c.env.DB);
    if (!settings.metaAppId || !settings.metaAppSecret) {
      return renderPage(
        'Missing Meta App Credentials',
        'Save your Instagram App ID and App Secret in OrbitIG first.',
        { type: 'orbitig:meta-oauth-error', error: 'Missing Meta App ID or App Secret.' }
      );
    }

    const exchanged = await exchangeInstagramOAuthCode({
      appId: settings.metaAppId,
      appSecret: settings.metaAppSecret,
      redirectUri: String(stateRow.redirect_uri),
      code,
    });

    if (!exchanged.ok || !exchanged.accessToken) {
      const errMsg = exchanged.error || 'Failed to exchange Instagram authorization code.';
      return renderPage('Meta Login Failed', errMsg, {
        type: 'orbitig:meta-oauth-error',
        error: errMsg,
      });
    }

    const upsert = await upsertAccountFromMetaD1(c.env.DB, {
      accessToken: exchanged.accessToken,
      igUserId: exchanged.userId,
      extraWarnings: exchanged.warnings,
    });

    if (!upsert.ok) {
      return renderPage('Could Not Load Instagram Profile', upsert.error, {
        type: 'orbitig:meta-oauth-error',
        error: upsert.error,
      });
    }

    return renderPage(
      `Connected @${upsert.result.account.handle}`,
      `Synced ${upsert.result.reelsImported} reels and populated Brand DNA. Closing this window...`,
      {
        type: 'orbitig:meta-oauth-success',
        accountId: upsert.result.account.id,
        handle: upsert.result.account.handle,
        reelsImported: upsert.result.reelsImported,
      }
    );
  });

  api.post('/integrations/meta/oauth/exchange', async (c) => {
    try {
      const body = MetaOAuthExchangeSchema.parse(await parseJsonBody(c));
      const settings = await getRawSettingsD1(c.env.DB);
      if (!settings.metaAppId || !settings.metaAppSecret) {
        return jsonError(c, 400, 'Save your Meta Instagram App ID and App Secret first.');
      }
      const reqOrigin = new URL(c.req.url).origin;
      const defaultHttpsRedirect = /^https:\/\//i.test(reqOrigin)
        ? `${reqOrigin}/api/integrations/meta/oauth/callback`
        : '';
      const redirectUri =
        body.redirectUri?.trim() || settings.metaRedirectUri || defaultHttpsRedirect;
      if (!redirectUri) {
        return jsonError(c, 400, 'Missing OAuth Redirect URI.');
      }

      const cleanCode = extractOAuthCode(body.code);
      const exchanged = await exchangeInstagramOAuthCode({
        appId: settings.metaAppId,
        appSecret: settings.metaAppSecret,
        redirectUri,
        code: cleanCode,
      });
      if (!exchanged.ok || !exchanged.accessToken) {
        return jsonError(c, 400, exchanged.error || 'Instagram code exchange failed.');
      }

      const upsert = await upsertAccountFromMetaD1(c.env.DB, {
        accessToken: exchanged.accessToken,
        igUserId: exchanged.userId,
        extraWarnings: exchanged.warnings,
      });
      if (!upsert.ok) {
        return jsonError(c, 400, upsert.error);
      }
      return c.json(upsert.result, upsert.existed ? 200 : 201);
    } catch (err) {
      return handleError(c, err);
    }
  });

  api.get('/integrations/agent-reach/doctor', async (c) => {
    try {
      const settings = await getRawSettingsD1(c.env.DB);
      const hasMetaBusiness = Boolean(settings.metaAccessToken && settings.metaBusinessAccountId);
      const status: AgentReachDoctorStatus = {
        installed: true,
        executablePath: 'cloudflare-workers://cloud-web-fetcher',
        version: 'OrbitIG Cloud Fetcher 1.0',
        checkedAt: nowIso(),
        channels: [
          {
            channel: 'cloud-web-fetcher',
            status: 'ready',
            detail:
              'Active on Cloudflare Edge — extracts YouTube oEmbed, Reddit JSON, Instagram oEmbed/OG, and generic OpenGraph metadata.',
          },
          {
            channel: 'meta-business-discovery',
            status: hasMetaBusiness ? 'ready' : 'needs_config',
            detail: hasMetaBusiness
              ? 'Meta Business Discovery credentials configured for automated competitor profile & Reel sync.'
              : 'Add Meta Access Token & Business IG Account ID in Settings to auto-fetch competitor Reels via official Meta API.',
          },
          {
            channel: 'youtube',
            status: 'ready',
            detail: 'Cloud YouTube oEmbed + OpenGraph extractor active.',
          },
          {
            channel: 'reddit',
            status: 'ready',
            detail: 'Cloud Reddit JSON extractor active.',
          },
          {
            channel: 'local-agent-reach-cli',
            status: 'needs_config',
            detail:
              'Local `agent-reach` CLI runs on desktop/chat environments; Cloud Web Fetcher + Meta Business Discovery handle extraction here on Cloudflare Workers.',
          },
        ],
        rawOutput:
          'OrbitIG Cloud Runtime (Cloudflare Workers + D1): Cloud Web Fetcher & Meta Graph API active. Local agent-reach CLI is desktop/chat-only.',
        guidance:
          'Cloud Web Fetcher (YouTube, Reddit, OpenGraph) and Meta Business Discovery are active directly in the cloud. For deep authenticated scraping, local agent-reach CLI runs on your desktop or in chat.',
      };
      return c.json(status);
    } catch (err) {
      return handleError(c, err);
    }
  });
}

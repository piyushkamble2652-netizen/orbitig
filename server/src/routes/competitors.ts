import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { DataSource, IngestCompetitorResult } from '../../../shared/types.js';
import {
  type DbRow,
  getRawSettings,
  mapCompetitor,
  mapCompetitorReel,
  newId,
  normalizeHandle,
  nowIso,
  recomputeCompetitorOutliers,
} from '../db/mappers.js';
import { fetchInstagramProfileViaAgentReach } from '../services/agentReachService.js';
import { fetchBusinessDiscoveryCompetitor } from '../services/metaGraphService.js';
import { handleRouteError, listAccountCompetitors, requireAccount, sendError } from './helpers.js';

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

export function createCompetitorsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/competitors', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountCompetitors(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/competitors/ingest', async (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = IngestCompetitorSchema.parse(req.body);
      const handle = normalizeHandle(body.handle);
      if (!handle) {
        sendError(res, 400, 'Invalid competitor handle.');
        return;
      }

      const settings = getRawSettings(db);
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

      // Tier 2: Agent-Reach / Public OG probe
      if (sourceUsed === 'manual' && (body.mode === 'agent_reach' || body.mode === 'auto')) {
        const ar = await fetchInstagramProfileViaAgentReach(handle, settings.agentReachPath);
        if (ar.ok && ar.profile) {
          sourceUsed = 'agent_reach';
          displayName = body.displayName?.trim() || ar.profile.displayName || displayName;
          bio = body.bio?.trim() || ar.profile.bio || bio;
          avatarUrl = ar.profile.avatarUrl;
          followersCount = body.followersCount ?? ar.profile.followersCount;
        } else {
          warnings.push(ar.guidance);
        }
      }

      const compId = newId('comp');
      const now = nowIso();
      db.prepare(
        `INSERT INTO competitors (
          id, account_id, handle, display_name, bio, avatar_url, followers_count,
          avg_views, engagement_rate, niche_overlap, notes, data_source, last_synced_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );

      const insertReel = db.prepare(
        `INSERT INTO competitor_reels (
          id, competitor_id, permalink, thumbnail_url, caption, hook_text, format_tag,
          views, likes, comments, shares, outlier_score, posted_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );
      for (const r of fetchedReels) {
        insertReel.run(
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
          now
        );
      }

      if (fetchedReels.length > 0) {
        recomputeCompetitorOutliers(db, compId);
      }

      const compRow = db.prepare('SELECT * FROM competitors WHERE id = ?').get(compId) as DbRow;
      const reelRows = db
        .prepare('SELECT * FROM competitor_reels WHERE competitor_id = ? ORDER BY views DESC')
        .all(compId) as DbRow[];

      const result: IngestCompetitorResult = {
        competitor: mapCompetitor(compRow, reelRows.map(mapCompetitorReel)),
        reelsImported: fetchedReels.length,
        sourceUsed,
        warnings,
      };
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/competitors/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM competitors WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Competitor not found');
        return;
      }
      db.prepare('DELETE FROM competitors WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/competitors/:id/reels', (req, res) => {
    try {
      const comp = db.prepare('SELECT id FROM competitors WHERE id = ?').get(req.params.id);
      if (!comp) {
        sendError(res, 404, 'Competitor not found');
        return;
      }
      const body = AddCompetitorReelSchema.parse(req.body);
      const id = newId('creel');
      const now = nowIso();
      const hookText =
        body.hookText.trim() ||
        body.caption.split(/\r?\n|(?<=[.!?])\s+/)[0]?.slice(0, 120) ||
        'Competitor Reel';
      db.prepare(
        `INSERT INTO competitor_reels (
          id, competitor_id, permalink, thumbnail_url, caption, hook_text, format_tag,
          views, likes, comments, shares, outlier_score, posted_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        id,
        req.params.id,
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
        now
      );

      recomputeCompetitorOutliers(db, req.params.id);
      const row = db.prepare('SELECT * FROM competitor_reels WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapCompetitorReel(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

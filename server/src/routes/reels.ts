import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  type DbRow,
  mapReel,
  newId,
  nowIso,
  recomputeAccountOutliers,
} from '../db/mappers.js';
import { handleRouteError, listAccountReels, requireAccount, sendError } from './helpers.js';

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

export function createReelsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/reels', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountReels(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/reels', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateReelSchema.parse(req.body);
      const id = newId('reel');
      const now = nowIso();
      const hookText =
        body.hookText.trim() ||
        body.caption.split(/\r?\n|(?<=[.!?])\s+/)[0]?.slice(0, 120) ||
        'Untitled Reel';

      db.prepare(
        `INSERT INTO reels (
          id, account_id, ig_media_id, permalink, thumbnail_url, caption, hook_text, pillar_name,
          posted_at, duration_sec, views, reach, likes, comments, saves, shares, avg_watch_time_ms,
          engagement_rate, save_rate, share_rate, outlier_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`
      ).run(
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
        now
      );

      recomputeAccountOutliers(db, account.id);
      const created = db.prepare('SELECT * FROM reels WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapReel(created));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/reels/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM reels WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Reel not found');
        return;
      }
      const body = UpdateReelSchema.parse(req.body);
      const current = mapReel(existing);

      db.prepare(
        `UPDATE reels SET
          permalink = ?, thumbnail_url = ?, caption = ?, hook_text = ?, pillar_name = ?,
          posted_at = ?, duration_sec = ?, views = ?, reach = ?, likes = ?, comments = ?,
          saves = ?, shares = ?, avg_watch_time_ms = ?
        WHERE id = ?`
      ).run(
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
        current.id
      );

      recomputeAccountOutliers(db, current.accountId);
      const updated = db.prepare('SELECT * FROM reels WHERE id = ?').get(current.id) as DbRow;
      res.json(mapReel(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/reels/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id, account_id FROM reels WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Reel not found');
        return;
      }
      db.prepare('DELETE FROM reels WHERE id = ?').run(req.params.id);
      recomputeAccountOutliers(db, String(existing.account_id));
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

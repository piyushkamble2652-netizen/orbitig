import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { FetchSwipeUrlResponse } from '../../../shared/types.js';
import {
  type DbRow,
  getRawSettings,
  mapIdea,
  mapSwipeItem,
  newId,
  nowIso,
} from '../db/mappers.js';
import { fetchUrlViaAgentReach, parseSafeHttpUrl } from '../services/agentReachService.js';
import {
  getOrCreateBrandDna,
  handleRouteError,
  listAccountSwipes,
  requireAccount,
  sendError,
} from './helpers.js';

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

export function createSwipeRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/swipe', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountSwipes(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/swipe/fetch-url', async (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = FetchSwipeUrlSchema.parse(req.body);
      if (!parseSafeHttpUrl(body.url)) {
        sendError(res, 400, 'URL must be a valid http:// or https:// address.');
        return;
      }

      const settings = getRawSettings(db);
      const brandDna = getOrCreateBrandDna(db, account.id);
      const fetched = await fetchUrlViaAgentReach(body.url, settings.agentReachPath);

      const id = newId('swipe');
      const now = nowIso();
      const pillarTag = body.pillarTag?.trim() || brandDna.contentPillars[0]?.name || '';
      const tags = body.tags && body.tags.length > 0 ? body.tags : [fetched.item.platform, 'swipe'];

      db.prepare(
        `INSERT INTO swipe_items (
          id, account_id, source_url, platform, author_handle, title, caption_or_transcript,
          hook_extracted, format_tag, pillar_tag, thumbnail_url, metrics_json, notes, tags_json,
          fetched_via, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );

      const createdRow = db.prepare('SELECT * FROM swipe_items WHERE id = ?').get(id) as DbRow;
      const response: FetchSwipeUrlResponse = {
        ok: true,
        fetchedVia: fetched.fetchedVia,
        item: mapSwipeItem(createdRow),
        ...(fetched.warning ? { warning: fetched.warning } : {}),
      };
      res.status(201).json(response);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/swipe', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateSwipeSchema.parse(req.body);
      const id = newId('swipe');
      const now = nowIso();
      db.prepare(
        `INSERT INTO swipe_items (
          id, account_id, source_url, platform, author_handle, title, caption_or_transcript,
          hook_extracted, format_tag, pillar_tag, thumbnail_url, metrics_json, notes, tags_json,
          fetched_via, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );
      const row = db.prepare('SELECT * FROM swipe_items WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapSwipeItem(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/swipe/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM swipe_items WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Swipe item not found');
        return;
      }
      const current = mapSwipeItem(existing);
      const body = UpdateSwipeSchema.parse(req.body);

      db.prepare(
        `UPDATE swipe_items SET
          source_url = ?, platform = ?, author_handle = ?, title = ?, caption_or_transcript = ?,
          hook_extracted = ?, format_tag = ?, pillar_tag = ?, thumbnail_url = ?,
          metrics_json = ?, notes = ?, tags_json = ?
        WHERE id = ?`
      ).run(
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
        current.id
      );

      const updated = db.prepare('SELECT * FROM swipe_items WHERE id = ?').get(current.id) as DbRow;
      res.json(mapSwipeItem(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/swipe/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM swipe_items WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Swipe item not found');
        return;
      }
      db.prepare('DELETE FROM swipe_items WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/swipe/:id/remix-idea', (req, res) => {
    try {
      const row = db.prepare('SELECT * FROM swipe_items WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!row) {
        sendError(res, 404, 'Swipe item not found');
        return;
      }
      const overrides = z
        .object({
          pillarName: z.string().optional(),
          angle: z.string().optional(),
        })
        .parse(req.body ?? {});

      const swipe = mapSwipeItem(row);
      const dna = getOrCreateBrandDna(db, swipe.accountId);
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
        `Adapt the ${swipe.platform.toUpperCase()} reference from ${swipe.authorHandle || 'swipe vault'} into our ${dna.toneOfVoice || 'signature'} voice. ${swipe.notes || ''}`.trim();

      db.prepare(
        `INSERT INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'high', 'low', 88, 'shortlisted', ?, NULL, ?, ?, ?)`
      ).run(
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
        now
      );

      const created = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(ideaId) as DbRow;
      res.status(201).json(mapIdea(created));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

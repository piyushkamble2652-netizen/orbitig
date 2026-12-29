import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { type DbRow, mapIdea, mapScript, newId, nowIso } from '../db/mappers.js';
import { generateOrTightenScript, generateTailoredIdeas } from '../services/aiAnalyzerService.js';
import {
  getOrCreateBrandDna,
  handleRouteError,
  listAccountCompetitors,
  listAccountIdeas,
  listAccountReels,
  listAccountSwipes,
  requireAccount,
  sendError,
} from './helpers.js';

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

export function createIdeasRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/ideas', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountIdeas(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/ideas', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateIdeaSchema.parse(req.body);
      const id = newId('idea');
      const now = nowIso();
      db.prepare(
        `INSERT INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );
      const row = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapIdea(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/ideas/generate', async (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = GenerateIdeasSchema.parse(req.body ?? {});
      const dna = getOrCreateBrandDna(db, account.id);
      const reels = listAccountReels(db, account.id);
      const competitors = listAccountCompetitors(db, account.id);
      const swipes = listAccountSwipes(db, account.id);

      const generated = await generateTailoredIdeas(
        db,
        account.id,
        dna,
        reels,
        competitors,
        swipes,
        body
      );

      const now = nowIso();
      const insert = db.prepare(
        `INSERT INTO reel_ideas (
          id, account_id, title, hook, angle, pillar_name, format, priority, effort,
          potential_score, status, source_swipe_id, source_competitor_reel_id, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const created = generated.map((item) => {
        const id = newId('idea');
        insert.run(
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
          now
        );
        const row = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(id) as DbRow;
        return mapIdea(row);
      });

      res.status(201).json(created);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/ideas/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Idea not found');
        return;
      }
      const current = mapIdea(existing);
      const body = UpdateIdeaSchema.parse(req.body);
      const now = nowIso();

      db.prepare(
        `UPDATE reel_ideas SET
          title = ?, hook = ?, angle = ?, pillar_name = ?, format = ?,
          priority = ?, effort = ?, potential_score = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?`
      ).run(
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
        current.id
      );

      const updated = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(current.id) as DbRow;
      res.json(mapIdea(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/ideas/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM reel_ideas WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Idea not found');
        return;
      }
      db.prepare('DELETE FROM reel_ideas WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/ideas/:id/promote-script', async (req, res) => {
    try {
      const row = db.prepare('SELECT * FROM reel_ideas WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!row) {
        sendError(res, 404, 'Idea not found');
        return;
      }
      const idea = mapIdea(row);
      const dna = getOrCreateBrandDna(db, idea.accountId);
      const draftScript = await generateOrTightenScript(db, idea.accountId, dna, {
        ideaId: idea.id,
        title: idea.title,
        hook: idea.hook,
        pillarName: idea.pillarName,
        action: 'generate',
      });

      const scriptId = newId('script');
      const now = nowIso();
      db.prepare(
        `INSERT INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
      ).run(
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
        now
      );

      db.prepare('UPDATE reel_ideas SET status = ?, updated_at = ? WHERE id = ?').run(
        'scripted',
        now,
        idea.id
      );

      const created = db.prepare('SELECT * FROM scripts WHERE id = ?').get(scriptId) as DbRow;
      res.status(201).json(mapScript(created));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

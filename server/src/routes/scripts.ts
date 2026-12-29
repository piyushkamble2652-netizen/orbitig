import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { type DbRow, mapDraft, mapScript, newId, nowIso } from '../db/mappers.js';
import { buildDefaultChecklist, generateOrTightenScript } from '../services/aiAnalyzerService.js';
import {
  getOrCreateBrandDna,
  handleRouteError,
  listAccountScripts,
  requireAccount,
  sendError,
} from './helpers.js';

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

export function createScriptsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/scripts', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountScripts(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/scripts', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateScriptSchema.parse(req.body);
      const id = newId('script');
      const now = nowIso();
      db.prepare(
        `INSERT INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );
      const row = db.prepare('SELECT * FROM scripts WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapScript(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/scripts/generate', async (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = GenerateScriptSchema.parse(req.body ?? {});
      const dna = getOrCreateBrandDna(db, account.id);
      const now = nowIso();

      if (body.action === 'tighten_hook' && body.existingScriptId) {
        const existingRow = db
          .prepare('SELECT * FROM scripts WHERE id = ? AND account_id = ?')
          .get(body.existingScriptId, account.id) as DbRow | undefined;
        if (!existingRow) {
          sendError(res, 404, 'Script not found');
          return;
        }
        const existing = mapScript(existingRow);
        const tightened = await generateOrTightenScript(db, account.id, dna, body, existing);
        db.prepare(
          'UPDATE scripts SET hook_0_3s = ?, on_screen_text = ?, updated_at = ? WHERE id = ?'
        ).run(tightened.hook0to3s, tightened.onScreenText, now, existing.id);
        const updated = db.prepare('SELECT * FROM scripts WHERE id = ?').get(existing.id) as DbRow;
        res.json(mapScript(updated));
        return;
      }

      const generated = await generateOrTightenScript(db, account.id, dna, body);
      const id = newId('script');
      db.prepare(
        `INSERT INTO scripts (
          id, account_id, idea_id, title, pillar_name, hook_0_3s, retention_body,
          visual_broll_notes, on_screen_text, cta, caption_draft, hashtags_json,
          audio_idea, estimated_duration_sec, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
      ).run(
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
        now
      );
      const row = db.prepare('SELECT * FROM scripts WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapScript(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/scripts/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Script not found');
        return;
      }
      const current = mapScript(existing);
      const body = UpdateScriptSchema.parse(req.body);
      const now = nowIso();

      db.prepare(
        `UPDATE scripts SET
          title = ?, pillar_name = ?, hook_0_3s = ?, retention_body = ?, visual_broll_notes = ?,
          on_screen_text = ?, cta = ?, caption_draft = ?, hashtags_json = ?, audio_idea = ?,
          estimated_duration_sec = ?, status = ?, updated_at = ?
        WHERE id = ?`
      ).run(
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
        current.id
      );

      const updated = db.prepare('SELECT * FROM scripts WHERE id = ?').get(current.id) as DbRow;
      res.json(mapScript(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/scripts/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM scripts WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Script not found');
        return;
      }
      db.prepare('DELETE FROM scripts WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/scripts/:id/promote-draft', (req, res) => {
    try {
      const row = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!row) {
        sendError(res, 404, 'Script not found');
        return;
      }
      const script = mapScript(row);
      const body = PromoteDraftSchema.parse(req.body ?? {});
      const draftId = newId('draft');
      const now = nowIso();
      const countRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM drafts WHERE account_id = ?')
        .get(script.accountId) as { cnt: number };

      const checklist = buildDefaultChecklist();
      if (checklist[0]) checklist[0].done = true;

      const captionWithTags = [
        script.captionDraft,
        script.hashtags.length > 0 ? script.hashtags.join(' ') : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      db.prepare(
        `INSERT INTO drafts (
          id, account_id, script_id, title, pillar_name, stage, scheduled_date, scheduled_time,
          hook_preview, caption, audio_track, filming_location, checklist_json, notes, position,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`
      ).run(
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
        countRow?.cnt ?? 0,
        now,
        now
      );

      db.prepare('UPDATE scripts SET status = ?, updated_at = ? WHERE id = ?').run(
        'promoted',
        now,
        script.id
      );

      const created = db.prepare('SELECT * FROM drafts WHERE id = ?').get(draftId) as DbRow;
      res.status(201).json(mapDraft(created));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { type DbRow, mapDraft, newId, nowIso } from '../db/mappers.js';
import { buildDefaultChecklist } from '../services/aiAnalyzerService.js';
import { handleRouteError, listAccountDrafts, requireAccount, sendError } from './helpers.js';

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

export function createDraftsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/drafts', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountDrafts(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/drafts', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateDraftSchema.parse(req.body);
      const id = newId('draft');
      const now = nowIso();
      const countRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM drafts WHERE account_id = ?')
        .get(account.id) as { cnt: number };

      const checklist = body.checklist && body.checklist.length > 0 ? body.checklist : buildDefaultChecklist();

      db.prepare(
        `INSERT INTO drafts (
          id, account_id, script_id, title, pillar_name, stage, scheduled_date, scheduled_time,
          hook_preview, caption, audio_track, filming_location, checklist_json, notes, position,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        body.position ?? countRow?.cnt ?? 0,
        now,
        now
      );

      const row = db.prepare('SELECT * FROM drafts WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapDraft(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/drafts/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM drafts WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Draft not found');
        return;
      }
      const current = mapDraft(existing);
      const body = UpdateDraftSchema.parse(req.body);
      const now = nowIso();

      db.prepare(
        `UPDATE drafts SET
          title = ?, pillar_name = ?, stage = ?, scheduled_date = ?, scheduled_time = ?,
          hook_preview = ?, caption = ?, audio_track = ?, filming_location = ?,
          checklist_json = ?, notes = ?, position = ?, updated_at = ?
        WHERE id = ?`
      ).run(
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
        current.id
      );

      const updated = db.prepare('SELECT * FROM drafts WHERE id = ?').get(current.id) as DbRow;
      res.json(mapDraft(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/drafts/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM drafts WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Draft not found');
        return;
      }
      db.prepare('DELETE FROM drafts WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

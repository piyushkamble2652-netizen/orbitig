import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { type DbRow, mapHook, newId, nowIso } from '../db/mappers.js';
import { handleRouteError, listAccountHooks, requireAccount, sendError } from './helpers.js';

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

export function createHooksRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/accounts/:id/hooks', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      res.json(listAccountHooks(db, account.id));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/accounts/:id/hooks', (req, res) => {
    try {
      const account = requireAccount(db, req.params.id);
      if (!account) {
        sendError(res, 404, 'Account not found');
        return;
      }
      const body = CreateHookSchema.parse(req.body);
      const id = newId('hook');
      const now = nowIso();
      db.prepare(
        `INSERT INTO hooks_library (
          id, account_id, category, text, template_formula, pillar_name,
          performance_tag, usage_count, is_favorite, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
        now
      );
      const row = db.prepare('SELECT * FROM hooks_library WHERE id = ?').get(id) as DbRow;
      res.status(201).json(mapHook(row));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/hooks/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM hooks_library WHERE id = ?').get(req.params.id) as
        | DbRow
        | undefined;
      if (!existing) {
        sendError(res, 404, 'Hook item not found');
        return;
      }
      const current = mapHook(existing);
      const body = UpdateHookSchema.parse(req.body);

      db.prepare(
        `UPDATE hooks_library SET
          category = ?, text = ?, template_formula = ?, pillar_name = ?,
          performance_tag = ?, usage_count = ?, is_favorite = ?, notes = ?
        WHERE id = ?`
      ).run(
        body.category ?? current.category,
        body.text ?? current.text,
        body.templateFormula ?? current.templateFormula,
        body.pillarName ?? current.pillarName,
        body.performanceTag ?? current.performanceTag,
        body.usageCount ?? current.usageCount,
        (body.isFavorite ?? current.isFavorite) ? 1 : 0,
        body.notes ?? current.notes,
        current.id
      );

      const updated = db.prepare('SELECT * FROM hooks_library WHERE id = ?').get(current.id) as DbRow;
      res.json(mapHook(updated));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete('/hooks/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM hooks_library WHERE id = ?').get(req.params.id);
      if (!existing) {
        sendError(res, 404, 'Hook item not found');
        return;
      }
      db.prepare('DELETE FROM hooks_library WHERE id = ?').run(req.params.id);
      res.json({ ok: true, id: req.params.id });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

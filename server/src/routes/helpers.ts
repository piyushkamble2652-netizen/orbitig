import type { Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ZodError } from 'zod';
import type { BrandDNA } from '../../../shared/types.js';
import {
  type DbRow,
  mapAccount,
  mapBrandDna,
  mapCompetitor,
  mapCompetitorReel,
  mapDraft,
  mapHook,
  mapIdea,
  mapReel,
  mapScript,
  mapSwipeItem,
  nowIso,
} from '../db/mappers.js';

export function sendError(res: Response, status: number, message: string, details?: unknown): void {
  res.status(status).json({
    error: message,
    ...(details !== undefined ? { details } : {}),
  });
}

export function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof ZodError) {
    sendError(res, 400, 'Validation failed', err.flatten());
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  sendError(res, 500, message);
}

export function requireAccount(db: DatabaseSync, accountId: string) {
  const row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as DbRow | undefined;
  return row ? mapAccount(row) : null;
}

export function getOrCreateBrandDna(db: DatabaseSync, accountId: string): BrandDNA {
  const row = db.prepare('SELECT * FROM brand_dna WHERE account_id = ?').get(accountId) as
    | DbRow
    | undefined;
  if (row) return mapBrandDna(row);

  const now = nowIso();
  db.prepare(
    `INSERT INTO brand_dna (
      account_id, niche, sub_niche, target_audience, tone_of_voice, value_proposition,
      content_pillars_json, top_hashtags_json, hook_patterns_json, visual_style_notes,
      posting_cadence_target, ai_confidence, analysis_source, updated_at
    ) VALUES (?, 'Creator Growth', '', '', '', '', '[]', '[]', '[]', '', 4, 50, 'manual', ?)`
  ).run(accountId, now);

  const created = db.prepare('SELECT * FROM brand_dna WHERE account_id = ?').get(accountId) as DbRow;
  return mapBrandDna(created);
}

export function upsertBrandDna(db: DatabaseSync, dna: BrandDNA): BrandDNA {
  const updatedAt = nowIso();
  db.prepare(
    `INSERT INTO brand_dna (
      account_id, niche, sub_niche, target_audience, tone_of_voice, value_proposition,
      content_pillars_json, top_hashtags_json, hook_patterns_json, visual_style_notes,
      posting_cadence_target, ai_confidence, analysis_source, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(account_id) DO UPDATE SET
      niche = excluded.niche,
      sub_niche = excluded.sub_niche,
      target_audience = excluded.target_audience,
      tone_of_voice = excluded.tone_of_voice,
      value_proposition = excluded.value_proposition,
      content_pillars_json = excluded.content_pillars_json,
      top_hashtags_json = excluded.top_hashtags_json,
      hook_patterns_json = excluded.hook_patterns_json,
      visual_style_notes = excluded.visual_style_notes,
      posting_cadence_target = excluded.posting_cadence_target,
      ai_confidence = excluded.ai_confidence,
      analysis_source = excluded.analysis_source,
      updated_at = excluded.updated_at`
  ).run(
    dna.accountId,
    dna.niche,
    dna.subNiche,
    dna.targetAudience,
    dna.toneOfVoice,
    dna.valueProposition,
    JSON.stringify(dna.contentPillars),
    JSON.stringify(dna.topHashtags),
    JSON.stringify(dna.hookPatterns),
    dna.visualStyleNotes,
    dna.postingCadenceTarget,
    dna.aiConfidence,
    dna.analysisSource,
    updatedAt
  );
  return { ...dna, updatedAt };
}

export function listAccountReels(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM reels WHERE account_id = ? ORDER BY posted_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapReel);
}

export function listAccountCompetitors(db: DatabaseSync, accountId: string) {
  const compRows = db
    .prepare('SELECT * FROM competitors WHERE account_id = ? ORDER BY created_at DESC')
    .all(accountId) as DbRow[];
  const reelStmt = db.prepare(
    'SELECT * FROM competitor_reels WHERE competitor_id = ? ORDER BY views DESC'
  );
  return compRows.map((c) => {
    const reels = (reelStmt.all(String(c.id)) as DbRow[]).map(mapCompetitorReel);
    return mapCompetitor(c, reels);
  });
}

export function listAccountSwipes(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM swipe_items WHERE account_id = ? ORDER BY created_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapSwipeItem);
}

export function listAccountIdeas(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM reel_ideas WHERE account_id = ? ORDER BY potential_score DESC, created_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapIdea);
}

export function listAccountScripts(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM scripts WHERE account_id = ? ORDER BY updated_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapScript);
}

export function listAccountDrafts(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM drafts WHERE account_id = ? ORDER BY position ASC, updated_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapDraft);
}

export function listAccountHooks(db: DatabaseSync, accountId: string) {
  const rows = db
    .prepare('SELECT * FROM hooks_library WHERE account_id = ? ORDER BY is_favorite DESC, usage_count DESC, created_at DESC')
    .all(accountId) as DbRow[];
  return rows.map(mapHook);
}

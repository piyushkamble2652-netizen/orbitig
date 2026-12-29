import type { AiProvider, BrandDNA } from '../../shared/types.js';
import {
  type DbRow,
  type RawAppSettings,
  computeReelRates,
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
  median,
  nowIso,
  round2,
} from '../../server/src/db/mappers.js';

/**
 * D1 rejects `undefined` values in `.bind(...)`. Always normalize undefined -> null.
 */
export function bindParams(values: readonly unknown[]): unknown[] {
  return values.map((v) => (v === undefined ? null : v));
}

export function stmt(
  db: D1Database,
  sql: string,
  params: readonly unknown[] = []
): D1PreparedStatement {
  const prepared = db.prepare(sql);
  return params.length > 0 ? prepared.bind(...bindParams(params)) : prepared;
}

export async function queryAll<T = DbRow>(
  db: D1Database,
  sql: string,
  params: readonly unknown[] = []
): Promise<T[]> {
  const res = await stmt(db, sql, params).all<T>();
  return res.results ?? [];
}

export async function queryFirst<T = DbRow>(
  db: D1Database,
  sql: string,
  params: readonly unknown[] = []
): Promise<T | null> {
  const row = await stmt(db, sql, params).first<T>();
  return row ?? null;
}

export async function runSql(
  db: D1Database,
  sql: string,
  params: readonly unknown[] = []
): Promise<D1Result> {
  return stmt(db, sql, params).run();
}

export async function recomputeAccountOutliersD1(
  db: D1Database,
  accountId: string
): Promise<void> {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT id, views, reach, likes, comments, saves, shares FROM reels WHERE account_id = ?',
    [accountId]
  );
  if (rows.length === 0) return;

  const medViews = median(rows.map((r) => Number(r.views || 0)));
  const updates: D1PreparedStatement[] = [];

  for (const row of rows) {
    const views = Number(row.views || 0);
    const reach = Number(row.reach || 0);
    const likes = Number(row.likes || 0);
    const comments = Number(row.comments || 0);
    const saves = Number(row.saves || 0);
    const shares = Number(row.shares || 0);
    const rates = computeReelRates({ views, reach, likes, comments, saves, shares });
    const outlierScore = medViews > 0 ? round2(views / medViews) : 1;
    updates.push(
      stmt(
        db,
        'UPDATE reels SET engagement_rate = ?, save_rate = ?, share_rate = ?, outlier_score = ? WHERE id = ?',
        [rates.engagementRate, rates.saveRate, rates.shareRate, outlierScore, String(row.id)]
      )
    );
  }

  if (updates.length > 0) {
    await db.batch(updates);
  }
}

export async function recomputeCompetitorOutliersD1(
  db: D1Database,
  competitorId: string
): Promise<void> {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT id, views, likes, comments, shares FROM competitor_reels WHERE competitor_id = ?',
    [competitorId]
  );
  if (rows.length === 0) return;

  const medViews = median(rows.map((r) => Number(r.views || 0)));
  const avgViews = Math.round(
    rows.reduce((acc, r) => acc + Number(r.views || 0), 0) / rows.length
  );

  const updates: D1PreparedStatement[] = [];
  let totalEr = 0;

  for (const row of rows) {
    const views = Number(row.views || 0);
    const interactions =
      Number(row.likes || 0) + Number(row.comments || 0) + Number(row.shares || 0);
    const outlierScore = medViews > 0 ? round2(views / medViews) : 1;
    updates.push(
      stmt(db, 'UPDATE competitor_reels SET outlier_score = ? WHERE id = ?', [
        outlierScore,
        String(row.id),
      ])
    );
    if (views > 0) {
      totalEr += (interactions / views) * 100;
    }
  }

  const avgEr = round2(totalEr / rows.length);
  updates.push(
    stmt(db, 'UPDATE competitors SET avg_views = ?, engagement_rate = ? WHERE id = ?', [
      avgViews,
      avgEr,
      competitorId,
    ])
  );

  await db.batch(updates);
}

export async function getRawSettingsD1(db: D1Database): Promise<RawAppSettings> {
  const row = await queryFirst<DbRow>(db, 'SELECT * FROM app_settings WHERE id = 1');
  if (!row) {
    const now = nowIso();
    await runSql(
      db,
      `INSERT OR IGNORE INTO app_settings (id, ai_provider, ai_model, theme, updated_at) VALUES (1, 'heuristic', '', 'dark', ?)`,
      [now]
    );
    return {
      aiProvider: 'heuristic',
      aiModel: '',
      geminiApiKey: null,
      openaiApiKey: null,
      anthropicApiKey: null,
      metaAccessToken: null,
      metaIgUserId: null,
      metaBusinessAccountId: null,
      metaAppId: null,
      metaAppSecret: null,
      metaRedirectUri: null,
      agentReachPath: null,
      theme: 'dark',
      updatedAt: now,
    };
  }
  return {
    aiProvider: (row.ai_provider as AiProvider) || 'heuristic',
    aiModel: String(row.ai_model ?? ''),
    geminiApiKey: row.gemini_api_key ? String(row.gemini_api_key) : null,
    openaiApiKey: row.openai_api_key ? String(row.openai_api_key) : null,
    anthropicApiKey: row.anthropic_api_key ? String(row.anthropic_api_key) : null,
    metaAccessToken: row.meta_access_token ? String(row.meta_access_token) : null,
    metaIgUserId: row.meta_ig_user_id ? String(row.meta_ig_user_id) : null,
    metaBusinessAccountId: row.meta_business_account_id
      ? String(row.meta_business_account_id)
      : null,
    metaAppId: row.meta_app_id ? String(row.meta_app_id) : null,
    metaAppSecret: row.meta_app_secret ? String(row.meta_app_secret) : null,
    metaRedirectUri: row.meta_redirect_uri ? String(row.meta_redirect_uri) : null,
    agentReachPath: row.agent_reach_path ? String(row.agent_reach_path) : null,
    theme: (row.theme as RawAppSettings['theme']) || 'dark',
    updatedAt: String(row.updated_at),
  };
}

export async function requireAccountD1(db: D1Database, accountId: string) {
  const row = await queryFirst<DbRow>(db, 'SELECT * FROM accounts WHERE id = ?', [accountId]);
  return row ? mapAccount(row) : null;
}

export async function getOrCreateBrandDnaD1(db: D1Database, accountId: string): Promise<BrandDNA> {
  const row = await queryFirst<DbRow>(db, 'SELECT * FROM brand_dna WHERE account_id = ?', [
    accountId,
  ]);
  if (row) return mapBrandDna(row);

  const now = nowIso();
  await runSql(
    db,
    `INSERT OR IGNORE INTO brand_dna (
      account_id, niche, sub_niche, target_audience, tone_of_voice, value_proposition,
      content_pillars_json, top_hashtags_json, hook_patterns_json, visual_style_notes,
      posting_cadence_target, ai_confidence, analysis_source, updated_at
    ) VALUES (?, 'Creator Growth', '', '', '', '', '[]', '[]', '[]', '', 4, 50, 'manual', ?)`,
    [accountId, now]
  );

  const created = await queryFirst<DbRow>(db, 'SELECT * FROM brand_dna WHERE account_id = ?', [
    accountId,
  ]);
  return mapBrandDna(
    created ?? {
      account_id: accountId,
      niche: 'Creator Growth',
      updated_at: now,
    }
  );
}

export async function upsertBrandDnaD1(db: D1Database, dna: BrandDNA): Promise<BrandDNA> {
  const updatedAt = nowIso();
  await runSql(
    db,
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
      updated_at = excluded.updated_at`,
    [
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
      updatedAt,
    ]
  );
  return { ...dna, updatedAt };
}

export async function listAccountReelsD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM reels WHERE account_id = ? ORDER BY posted_at DESC',
    [accountId]
  );
  return rows.map(mapReel);
}

export async function listAccountCompetitorsD1(db: D1Database, accountId: string) {
  const compRows = await queryAll<DbRow>(
    db,
    'SELECT * FROM competitors WHERE account_id = ? ORDER BY created_at DESC',
    [accountId]
  );
  if (compRows.length === 0) return [];

  const reelRows = await queryAll<DbRow>(
    db,
    `SELECT cr.* FROM competitor_reels cr
     INNER JOIN competitors c ON c.id = cr.competitor_id
     WHERE c.account_id = ?
     ORDER BY cr.views DESC`,
    [accountId]
  );

  const reelsByComp = new Map<string, ReturnType<typeof mapCompetitorReel>[]>();
  for (const r of reelRows) {
    const cid = String(r.competitor_id);
    const list = reelsByComp.get(cid) ?? [];
    list.push(mapCompetitorReel(r));
    reelsByComp.set(cid, list);
  }

  return compRows.map((c) => mapCompetitor(c, reelsByComp.get(String(c.id)) ?? []));
}

export async function listAccountSwipesD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM swipe_items WHERE account_id = ? ORDER BY created_at DESC',
    [accountId]
  );
  return rows.map(mapSwipeItem);
}

export async function listAccountIdeasD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM reel_ideas WHERE account_id = ? ORDER BY potential_score DESC, created_at DESC',
    [accountId]
  );
  return rows.map(mapIdea);
}

export async function listAccountScriptsD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM scripts WHERE account_id = ? ORDER BY updated_at DESC',
    [accountId]
  );
  return rows.map(mapScript);
}

export async function listAccountDraftsD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM drafts WHERE account_id = ? ORDER BY position ASC, updated_at DESC',
    [accountId]
  );
  return rows.map(mapDraft);
}

export async function listAccountHooksD1(db: D1Database, accountId: string) {
  const rows = await queryAll<DbRow>(
    db,
    'SELECT * FROM hooks_library WHERE account_id = ? ORDER BY is_favorite DESC, usage_count DESC, created_at DESC',
    [accountId]
  );
  return rows.map(mapHook);
}

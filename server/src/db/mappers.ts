import type { DatabaseSync } from 'node:sqlite';
import type {
  Account,
  AiProvider,
  AppSettingsPublic,
  BrandDNA,
  Competitor,
  CompetitorReel,
  ContentPillar,
  DataSource,
  DraftCard,
  DraftChecklistItem,
  DraftStage,
  HookCategory,
  HookLibraryItem,
  IdeaStatus,
  ReelIdea,
  ReelMetric,
  ScriptDoc,
  ScriptStatus,
  SwipeItem,
  SwipeMetricsSnapshot,
  SwipePlatform,
} from '../../../shared/types.js';

export type DbRow = Record<string, unknown>;

export function newId(prefix?: string): string {
  const raw = crypto.randomUUID();
  return prefix ? `${prefix}_${raw.slice(0, 12)}` : raw;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function normalizeHandle(input: string): string {
  return input
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/\/.*$/, '')
    .replace(/^@+/, '')
    .trim()
    .toLowerCase();
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function maskSecret(secret: unknown): string | null {
  if (typeof secret !== 'string' || !secret.trim()) return null;
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function computeReelRates(metrics: {
  views: number;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
}): { engagementRate: number; saveRate: number; shareRate: number } {
  const denom = Math.max(metrics.reach || metrics.views || 1, 1);
  const viewDenom = Math.max(metrics.views || metrics.reach || 1, 1);
  const interactions = metrics.likes + metrics.comments + metrics.saves + metrics.shares;
  return {
    engagementRate: round2((interactions / denom) * 100),
    saveRate: round2((metrics.saves / viewDenom) * 100),
    shareRate: round2((metrics.shares / viewDenom) * 100),
  };
}

export function median(values: number[]): number {
  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  const mid = Math.floor(clean.length / 2);
  if (clean.length % 2 === 0) {
    return (clean[mid - 1] + clean[mid]) / 2;
  }
  return clean[mid];
}

export function recomputeAccountOutliers(db: DatabaseSync, accountId: string): void {
  const rows = db
    .prepare('SELECT id, views, reach, likes, comments, saves, shares FROM reels WHERE account_id = ?')
    .all(accountId) as DbRow[];
  if (rows.length === 0) return;

  const medViews = median(rows.map((r) => Number(r.views || 0)));
  const update = db.prepare(
    'UPDATE reels SET engagement_rate = ?, save_rate = ?, share_rate = ?, outlier_score = ? WHERE id = ?'
  );

  for (const row of rows) {
    const views = Number(row.views || 0);
    const reach = Number(row.reach || 0);
    const likes = Number(row.likes || 0);
    const comments = Number(row.comments || 0);
    const saves = Number(row.saves || 0);
    const shares = Number(row.shares || 0);
    const rates = computeReelRates({ views, reach, likes, comments, saves, shares });
    const outlierScore = medViews > 0 ? round2(views / medViews) : 1;
    update.run(rates.engagementRate, rates.saveRate, rates.shareRate, outlierScore, String(row.id));
  }
}

export function recomputeCompetitorOutliers(db: DatabaseSync, competitorId: string): void {
  const rows = db
    .prepare('SELECT id, views, likes, comments, shares FROM competitor_reels WHERE competitor_id = ?')
    .all(competitorId) as DbRow[];
  if (rows.length === 0) return;

  const medViews = median(rows.map((r) => Number(r.views || 0)));
  const avgViews = Math.round(
    rows.reduce((acc, r) => acc + Number(r.views || 0), 0) / rows.length
  );

  const updateReel = db.prepare('UPDATE competitor_reels SET outlier_score = ? WHERE id = ?');
  let totalEr = 0;
  for (const row of rows) {
    const views = Number(row.views || 0);
    const interactions = Number(row.likes || 0) + Number(row.comments || 0) + Number(row.shares || 0);
    const outlierScore = medViews > 0 ? round2(views / medViews) : 1;
    updateReel.run(outlierScore, String(row.id));
    if (views > 0) {
      totalEr += (interactions / views) * 100;
    }
  }
  const avgEr = round2(totalEr / rows.length);
  db.prepare('UPDATE competitors SET avg_views = ?, engagement_rate = ? WHERE id = ?').run(
    avgViews,
    avgEr,
    competitorId
  );
}

export function mapAccount(row: DbRow): Account {
  return {
    id: String(row.id),
    handle: String(row.handle),
    displayName: String(row.display_name),
    bio: String(row.bio ?? ''),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    followersCount: Number(row.followers_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
    mediaCount: Number(row.media_count ?? 0),
    dataSource: (row.data_source as DataSource) || 'manual',
    metaIgUserId: row.meta_ig_user_id ? String(row.meta_ig_user_id) : null,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapBrandDna(row: DbRow): BrandDNA {
  return {
    accountId: String(row.account_id),
    niche: String(row.niche ?? ''),
    subNiche: String(row.sub_niche ?? ''),
    targetAudience: String(row.target_audience ?? ''),
    toneOfVoice: String(row.tone_of_voice ?? ''),
    valueProposition: String(row.value_proposition ?? ''),
    contentPillars: safeJsonParse<ContentPillar[]>(row.content_pillars_json, []),
    topHashtags: safeJsonParse<string[]>(row.top_hashtags_json, []),
    hookPatterns: safeJsonParse<string[]>(row.hook_patterns_json, []),
    visualStyleNotes: String(row.visual_style_notes ?? ''),
    postingCadenceTarget: Number(row.posting_cadence_target ?? 4),
    aiConfidence: Number(row.ai_confidence ?? 75),
    analysisSource: (row.analysis_source as BrandDNA['analysisSource']) || 'heuristic',
    updatedAt: String(row.updated_at),
  };
}

export function mapReel(row: DbRow): ReelMetric {
  const outlierScore = Number(row.outlier_score ?? 1);
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    igMediaId: row.ig_media_id ? String(row.ig_media_id) : null,
    permalink: row.permalink ? String(row.permalink) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    caption: String(row.caption ?? ''),
    hookText: String(row.hook_text ?? ''),
    pillarName: row.pillar_name ? String(row.pillar_name) : null,
    postedAt: String(row.posted_at),
    durationSec: Number(row.duration_sec ?? 30),
    views: Number(row.views ?? 0),
    reach: Number(row.reach ?? 0),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    saves: Number(row.saves ?? 0),
    shares: Number(row.shares ?? 0),
    avgWatchTimeMs: Number(row.avg_watch_time_ms ?? 0),
    engagementRate: Number(row.engagement_rate ?? 0),
    saveRate: Number(row.save_rate ?? 0),
    shareRate: Number(row.share_rate ?? 0),
    outlierScore,
    isOutlier: outlierScore >= 2.0,
    createdAt: String(row.created_at),
  };
}

export function mapCompetitorReel(row: DbRow): CompetitorReel {
  return {
    id: String(row.id),
    competitorId: String(row.competitor_id),
    permalink: row.permalink ? String(row.permalink) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    caption: String(row.caption ?? ''),
    hookText: String(row.hook_text ?? ''),
    formatTag: String(row.format_tag ?? 'Talking Head'),
    views: Number(row.views ?? 0),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    shares: Number(row.shares ?? 0),
    outlierScore: Number(row.outlier_score ?? 1),
    postedAt: String(row.posted_at),
    createdAt: String(row.created_at),
  };
}

export function mapCompetitor(row: DbRow, reels: CompetitorReel[] = []): Competitor {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    handle: String(row.handle),
    displayName: String(row.display_name),
    bio: String(row.bio ?? ''),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    followersCount: Number(row.followers_count ?? 0),
    avgViews: Number(row.avg_views ?? 0),
    engagementRate: Number(row.engagement_rate ?? 0),
    nicheOverlap: String(row.niche_overlap ?? ''),
    notes: String(row.notes ?? ''),
    dataSource: (row.data_source as DataSource) || 'manual',
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    createdAt: String(row.created_at),
    reels,
  };
}

export function mapSwipeItem(row: DbRow): SwipeItem {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    sourceUrl: String(row.source_url),
    platform: (row.platform as SwipePlatform) || 'web',
    authorHandle: String(row.author_handle ?? ''),
    title: String(row.title),
    captionOrTranscript: String(row.caption_or_transcript ?? ''),
    hookExtracted: String(row.hook_extracted ?? ''),
    formatTag: String(row.format_tag ?? ''),
    pillarTag: String(row.pillar_tag ?? ''),
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    metricsSnapshot: safeJsonParse<SwipeMetricsSnapshot>(row.metrics_json, {}),
    notes: String(row.notes ?? ''),
    tags: safeJsonParse<string[]>(row.tags_json, []),
    fetchedVia: (row.fetched_via as SwipeItem['fetchedVia']) || 'manual',
    createdAt: String(row.created_at),
  };
}

export function mapIdea(row: DbRow): ReelIdea {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    title: String(row.title),
    hook: String(row.hook ?? ''),
    angle: String(row.angle ?? ''),
    pillarName: String(row.pillar_name ?? ''),
    format: String(row.format ?? 'Talking Head'),
    priority: (row.priority as ReelIdea['priority']) || 'medium',
    effort: (row.effort as ReelIdea['effort']) || 'medium',
    potentialScore: Number(row.potential_score ?? 75),
    status: (row.status as IdeaStatus) || 'backlog',
    sourceSwipeId: row.source_swipe_id ? String(row.source_swipe_id) : null,
    sourceCompetitorReelId: row.source_competitor_reel_id ? String(row.source_competitor_reel_id) : null,
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapScript(row: DbRow): ScriptDoc {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    ideaId: row.idea_id ? String(row.idea_id) : null,
    title: String(row.title),
    pillarName: String(row.pillar_name ?? ''),
    hook0to3s: String(row.hook_0_3s ?? ''),
    retentionBody: String(row.retention_body ?? ''),
    visualBrollNotes: String(row.visual_broll_notes ?? ''),
    onScreenText: String(row.on_screen_text ?? ''),
    cta: String(row.cta ?? ''),
    captionDraft: String(row.caption_draft ?? ''),
    hashtags: safeJsonParse<string[]>(row.hashtags_json, []),
    audioIdea: String(row.audio_idea ?? ''),
    estimatedDurationSec: Number(row.estimated_duration_sec ?? 35),
    status: (row.status as ScriptStatus) || 'draft',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapDraft(row: DbRow): DraftCard {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    scriptId: row.script_id ? String(row.script_id) : null,
    title: String(row.title),
    pillarName: String(row.pillar_name ?? ''),
    stage: (row.stage as DraftStage) || 'idea',
    scheduledDate: row.scheduled_date ? String(row.scheduled_date) : null,
    scheduledTime: row.scheduled_time ? String(row.scheduled_time) : null,
    hookPreview: String(row.hook_preview ?? ''),
    caption: String(row.caption ?? ''),
    audioTrack: String(row.audio_track ?? ''),
    filmingLocation: String(row.filming_location ?? ''),
    checklist: safeJsonParse<DraftChecklistItem[]>(row.checklist_json, []),
    notes: String(row.notes ?? ''),
    position: Number(row.position ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapHook(row: DbRow): HookLibraryItem {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    category: (row.category as HookCategory) || 'hook',
    text: String(row.text),
    templateFormula: String(row.template_formula ?? ''),
    pillarName: String(row.pillar_name ?? ''),
    performanceTag: (row.performance_tag as HookLibraryItem['performanceTag']) || 'tested',
    usageCount: Number(row.usage_count ?? 0),
    isFavorite: Boolean(row.is_favorite),
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
  };
}

export interface RawAppSettings {
  aiProvider: AiProvider;
  aiModel: string;
  geminiApiKey: string | null;
  openaiApiKey: string | null;
  anthropicApiKey: string | null;
  metaAccessToken: string | null;
  metaIgUserId: string | null;
  metaBusinessAccountId: string | null;
  metaAppId: string | null;
  metaAppSecret: string | null;
  metaRedirectUri: string | null;
  agentReachPath: string | null;
  theme: 'dark' | 'light' | 'system';
  updatedAt: string;
}

export function getRawSettings(db: DatabaseSync): RawAppSettings {
  const row = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as DbRow | undefined;
  if (!row) {
    const now = nowIso();
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (id, ai_provider, ai_model, theme, updated_at) VALUES (1, 'heuristic', '', 'dark', ?)`
    ).run(now);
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
    metaBusinessAccountId: row.meta_business_account_id ? String(row.meta_business_account_id) : null,
    metaAppId: row.meta_app_id ? String(row.meta_app_id) : null,
    metaAppSecret: row.meta_app_secret ? String(row.meta_app_secret) : null,
    metaRedirectUri: row.meta_redirect_uri ? String(row.meta_redirect_uri) : null,
    agentReachPath: row.agent_reach_path ? String(row.agent_reach_path) : null,
    theme: (row.theme as RawAppSettings['theme']) || 'dark',
    updatedAt: String(row.updated_at),
  };
}

export function toPublicSettings(raw: RawAppSettings): AppSettingsPublic {
  return {
    aiProvider: raw.aiProvider,
    aiModel: raw.aiModel,
    hasGeminiApiKey: Boolean(raw.geminiApiKey),
    geminiApiKeyMasked: maskSecret(raw.geminiApiKey),
    hasOpenaiApiKey: Boolean(raw.openaiApiKey),
    openaiApiKeyMasked: maskSecret(raw.openaiApiKey),
    hasAnthropicApiKey: Boolean(raw.anthropicApiKey),
    anthropicApiKeyMasked: maskSecret(raw.anthropicApiKey),
    hasMetaAccessToken: Boolean(raw.metaAccessToken),
    metaAccessTokenMasked: maskSecret(raw.metaAccessToken),
    metaIgUserId: raw.metaIgUserId,
    metaBusinessAccountId: raw.metaBusinessAccountId,
    metaAppId: raw.metaAppId,
    hasMetaAppSecret: Boolean(raw.metaAppSecret),
    metaAppSecretMasked: maskSecret(raw.metaAppSecret),
    metaRedirectUri: raw.metaRedirectUri,
    agentReachPath: raw.agentReachPath,
    theme: raw.theme,
    updatedAt: raw.updatedAt,
  };
}

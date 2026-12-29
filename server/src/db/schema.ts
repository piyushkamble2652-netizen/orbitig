import type { DatabaseSync } from 'node:sqlite';

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      handle TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      followers_count INTEGER NOT NULL DEFAULT 0,
      following_count INTEGER NOT NULL DEFAULT 0,
      media_count INTEGER NOT NULL DEFAULT 0,
      data_source TEXT NOT NULL DEFAULT 'manual',
      meta_ig_user_id TEXT,
      meta_access_token TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brand_dna (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      niche TEXT NOT NULL DEFAULT '',
      sub_niche TEXT NOT NULL DEFAULT '',
      target_audience TEXT NOT NULL DEFAULT '',
      tone_of_voice TEXT NOT NULL DEFAULT '',
      value_proposition TEXT NOT NULL DEFAULT '',
      content_pillars_json TEXT NOT NULL DEFAULT '[]',
      top_hashtags_json TEXT NOT NULL DEFAULT '[]',
      hook_patterns_json TEXT NOT NULL DEFAULT '[]',
      visual_style_notes TEXT NOT NULL DEFAULT '',
      posting_cadence_target INTEGER NOT NULL DEFAULT 4,
      ai_confidence INTEGER NOT NULL DEFAULT 75,
      analysis_source TEXT NOT NULL DEFAULT 'heuristic',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reels (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      ig_media_id TEXT,
      permalink TEXT,
      thumbnail_url TEXT,
      caption TEXT NOT NULL DEFAULT '',
      hook_text TEXT NOT NULL DEFAULT '',
      pillar_name TEXT,
      posted_at TEXT NOT NULL,
      duration_sec INTEGER NOT NULL DEFAULT 30,
      views INTEGER NOT NULL DEFAULT 0,
      reach INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      saves INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      avg_watch_time_ms INTEGER NOT NULL DEFAULT 0,
      engagement_rate REAL NOT NULL DEFAULT 0,
      save_rate REAL NOT NULL DEFAULT 0,
      share_rate REAL NOT NULL DEFAULT 0,
      outlier_score REAL NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reels_account_id ON reels(account_id);
    CREATE INDEX IF NOT EXISTS idx_reels_posted_at ON reels(posted_at);

    CREATE TABLE IF NOT EXISTS competitors (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      followers_count INTEGER NOT NULL DEFAULT 0,
      avg_views INTEGER NOT NULL DEFAULT 0,
      engagement_rate REAL NOT NULL DEFAULT 0,
      niche_overlap TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      data_source TEXT NOT NULL DEFAULT 'manual',
      last_synced_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_competitors_account_id ON competitors(account_id);

    CREATE TABLE IF NOT EXISTS competitor_reels (
      id TEXT PRIMARY KEY,
      competitor_id TEXT NOT NULL REFERENCES competitors(id) ON DELETE CASCADE,
      permalink TEXT,
      thumbnail_url TEXT,
      caption TEXT NOT NULL DEFAULT '',
      hook_text TEXT NOT NULL DEFAULT '',
      format_tag TEXT NOT NULL DEFAULT 'Talking Head',
      views INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      outlier_score REAL NOT NULL DEFAULT 1,
      posted_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_competitor_reels_competitor_id ON competitor_reels(competitor_id);

    CREATE TABLE IF NOT EXISTS swipe_items (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      source_url TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'web',
      author_handle TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      caption_or_transcript TEXT NOT NULL DEFAULT '',
      hook_extracted TEXT NOT NULL DEFAULT '',
      format_tag TEXT NOT NULL DEFAULT '',
      pillar_tag TEXT NOT NULL DEFAULT '',
      thumbnail_url TEXT,
      metrics_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      fetched_via TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_swipe_items_account_id ON swipe_items(account_id);

    CREATE TABLE IF NOT EXISTS reel_ideas (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      hook TEXT NOT NULL DEFAULT '',
      angle TEXT NOT NULL DEFAULT '',
      pillar_name TEXT NOT NULL DEFAULT '',
      format TEXT NOT NULL DEFAULT 'Talking Head',
      priority TEXT NOT NULL DEFAULT 'medium',
      effort TEXT NOT NULL DEFAULT 'medium',
      potential_score INTEGER NOT NULL DEFAULT 75,
      status TEXT NOT NULL DEFAULT 'backlog',
      source_swipe_id TEXT,
      source_competitor_reel_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reel_ideas_account_id ON reel_ideas(account_id);

    CREATE TABLE IF NOT EXISTS scripts (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      idea_id TEXT,
      title TEXT NOT NULL,
      pillar_name TEXT NOT NULL DEFAULT '',
      hook_0_3s TEXT NOT NULL DEFAULT '',
      retention_body TEXT NOT NULL DEFAULT '',
      visual_broll_notes TEXT NOT NULL DEFAULT '',
      on_screen_text TEXT NOT NULL DEFAULT '',
      cta TEXT NOT NULL DEFAULT '',
      caption_draft TEXT NOT NULL DEFAULT '',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      audio_idea TEXT NOT NULL DEFAULT '',
      estimated_duration_sec INTEGER NOT NULL DEFAULT 35,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_scripts_account_id ON scripts(account_id);

    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      script_id TEXT,
      title TEXT NOT NULL,
      pillar_name TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL DEFAULT 'idea',
      scheduled_date TEXT,
      scheduled_time TEXT,
      hook_preview TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      audio_track TEXT NOT NULL DEFAULT '',
      filming_location TEXT NOT NULL DEFAULT '',
      checklist_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_drafts_account_id ON drafts(account_id);
    CREATE INDEX IF NOT EXISTS idx_drafts_scheduled_date ON drafts(scheduled_date);

    CREATE TABLE IF NOT EXISTS hooks_library (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'hook',
      text TEXT NOT NULL,
      template_formula TEXT NOT NULL DEFAULT '',
      pillar_name TEXT NOT NULL DEFAULT '',
      performance_tag TEXT NOT NULL DEFAULT 'tested',
      usage_count INTEGER NOT NULL DEFAULT 0,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_hooks_library_account_id ON hooks_library(account_id);

    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      ai_provider TEXT NOT NULL DEFAULT 'heuristic',
      ai_model TEXT NOT NULL DEFAULT '',
      gemini_api_key TEXT,
      openai_api_key TEXT,
      anthropic_api_key TEXT,
      meta_access_token TEXT,
      meta_ig_user_id TEXT,
      meta_business_account_id TEXT,
      meta_app_id TEXT,
      meta_app_secret TEXT,
      meta_redirect_uri TEXT,
      agent_reach_path TEXT,
      theme TEXT NOT NULL DEFAULT 'dark',
      updated_at TEXT NOT NULL
    );
  `);

  // Idempotent migrations for existing local SQLite databases
  ensureColumn(db, 'accounts', 'meta_access_token', 'TEXT');
  ensureColumn(db, 'app_settings', 'meta_app_id', 'TEXT');
  ensureColumn(db, 'app_settings', 'meta_app_secret', 'TEXT');
  ensureColumn(db, 'app_settings', 'meta_redirect_uri', 'TEXT');
}

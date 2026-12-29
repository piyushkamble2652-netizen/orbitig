import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { initSchema } from './schema.js';
import { seedIfEmpty } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

export function resolveDbPath(customPath?: string): string {
  const configured = customPath || process.env.INSTAGRAM_HUB_DB_PATH;
  if (configured) {
    if (configured === ':memory:') return ':memory:';
    return path.isAbsolute(configured) ? configured : path.resolve(PROJECT_ROOT, configured);
  }
  return path.resolve(PROJECT_ROOT, 'data', 'instagram-hub.sqlite');
}

export function openDatabase(customPath?: string): DatabaseSync {
  const dbPath = resolveDbPath(customPath);
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  seedIfEmpty(db);
  return db;
}

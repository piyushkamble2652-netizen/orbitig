import cors from 'cors';
import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db/database.js';
import { nowIso } from './db/mappers.js';
import { createAccountsRouter } from './routes/accounts.js';
import { createBrandDnaRouter } from './routes/brandDna.js';
import { createCompetitorsRouter } from './routes/competitors.js';
import { createDraftsRouter } from './routes/drafts.js';
import { createHooksRouter } from './routes/hooks.js';
import { createIdeasRouter } from './routes/ideas.js';
import { createReelsRouter } from './routes/reels.js';
import { createScriptsRouter } from './routes/scripts.js';
import { createSettingsRouter } from './routes/settings.js';
import { createSwipeRouter } from './routes/swipe.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST_DIR = path.resolve(__dirname, '..', '..', 'dist', 'client');

export interface HubApp extends Express {
  db: DatabaseSync;
  closeDb: () => void;
}

export function createApp(dbPath?: string): HubApp {
  const db = openDatabase(dbPath);
  const app = express() as HubApp;
  app.db = db;
  app.closeDb = () => {
    try {
      db.close();
    } catch {
      // ignore double close
    }
  };

  app.use(
    cors({
      origin: [
        'http://127.0.0.1:5173',
        'http://localhost:5173',
        'http://127.0.0.1:4175',
        'http://localhost:4175',
      ],
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'instagram-hub',
      timestamp: nowIso(),
    });
  });

  app.use('/api', createAccountsRouter(db));
  app.use('/api', createBrandDnaRouter(db));
  app.use('/api', createReelsRouter(db));
  app.use('/api', createCompetitorsRouter(db));
  app.use('/api', createSwipeRouter(db));
  app.use('/api', createIdeasRouter(db));
  app.use('/api', createScriptsRouter(db));
  app.use('/api', createDraftsRouter(db));
  app.use('/api', createHooksRouter(db));
  app.use('/api', createSettingsRouter(db));

  // Unknown API route JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built static client in production if dist/client exists
  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      const indexFile = path.join(CLIENT_DIST_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        next();
      }
    });
  }

  return app;
}

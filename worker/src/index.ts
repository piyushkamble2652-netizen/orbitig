import { Hono } from 'hono';
import { ensureSeeded } from './d1Seed.js';
import { registerApiRoutes, type WorkerEnv } from './routes.js';

const app = new Hono<WorkerEnv>();

// Ensure D1 demo workspace is seeded on first API request (cached per Worker isolate)
app.use('/api/*', async (c, next) => {
  await ensureSeeded(c.env.DB);
  await next();
});

const api = new Hono<WorkerEnv>();
registerApiRoutes(api);

// Unknown API endpoint JSON 404
api.all('*', (c) => c.json({ error: 'API endpoint not found' }, 404));

app.route('/api', api);

// Serve static SPA assets via Workers Assets binding for all non-API routes
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;

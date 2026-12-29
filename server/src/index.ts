import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

export { createApp } from './app.js';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4175);

const currentFile = fileURLToPath(import.meta.url);
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : '';

if (entryFile && path.resolve(currentFile) === entryFile) {
  const app = createApp();
  const server = app.listen(PORT, HOST, () => {
    console.log(`[OrbitIG] Backend listening on http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      app.closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

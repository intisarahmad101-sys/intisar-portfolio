import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProvider } from '../core/llm/index.js';
import { createDemoStore } from '../core/seed.js';
import { SupportService } from '../core/service.js';
import { createApp } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const authSecret = process.env.AUTH_SECRET ?? '';
if (process.env.NODE_ENV === 'production' && authSecret.length < 32) {
  console.error('AUTH_SECRET must be set to at least 32 characters in production');
  process.exit(1);
}

const provider = createProvider(process.env);
const store = await createDemoStore({ seed: Number(process.env.SEED ?? 42) });
const service = new SupportService(store, provider);
// dist/server/server/index.js -> dist/web ; src/server/index.ts -> dist/web
const staticDir = process.env.STATIC_DIR ?? path.resolve(here, here.includes(`${path.sep}dist${path.sep}`) ? '../../web' : '../../dist/web');

createApp({ service, authSecret: authSecret || 'dev-only-secret-change-me-0123456789', staticDir }).listen(port, () => {
  console.log(`Support agent API on http://localhost:${port} (provider: ${provider.name}, ${store.conversations.length} seeded conversations)`);
});

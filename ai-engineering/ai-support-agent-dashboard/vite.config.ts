import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `vite build` -> dist/web (served by the API server)
// `vite build --mode demo` -> dist/demo (static, runs the agent in the browser on seeded data; host anywhere)
export default defineConfig(({ mode }) => ({
  root: 'web',
  base: './',
  plugins: [react()],
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  build: { outDir: mode === 'demo' ? '../dist/demo' : '../dist/web', emptyOutDir: true },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
}));

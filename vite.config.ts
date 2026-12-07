import { defineConfig } from 'vite';

// base './' so the built quiz in dist/ can be served from any folder.
export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});

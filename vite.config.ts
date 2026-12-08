import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { phoneRemote } from './scripts/phone-remote.mjs';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

// base './' so the built quiz in dist/ can be served from any folder.
export default defineConfig({
  base: './',
  // the host's phone remote (only when the show runs from this computer)
  plugins: [phoneRemote()],
  server: { port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rolldownOptions: { input: { main: page('./index.html'), remote: page('./remote.html') } },
  },
});

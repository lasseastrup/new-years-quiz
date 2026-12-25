import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { phoneRemote } from './scripts/phone-remote.mjs';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

// base './' so the built quiz in dist/ can be served from any folder.
export default defineConfig({
  base: './',
  // the host's phone remote (only when the show runs from this computer)
  plugins: [phoneRemote()],
  // (always the same address: the browser keeps the evening's points and pictures for each address by itself,
  // so on another port they would seem to be gone. If this one is taken, the show is running already.)
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    // The CSS stays as it's written: the minifier throws `translate` and `rotate` away when the same
    // rule has a `transform`, and then the scoreboard is half outside the picture, but only online.
    cssMinify: false,
    chunkSizeWarningLimit: 2000,
    rolldownOptions: { input: { main: page('./index.html'), remote: page('./remote.html') } },
  },
});

import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: {
        player: resolve(import.meta.dirname, 'index.html'),
        lead: resolve(import.meta.dirname, 'leitung.html'),
        host: resolve(import.meta.dirname, 'spielleitung.html'),
        quest: resolve(import.meta.dirname, 'heroquest.html'),
        cards: resolve(import.meta.dirname, 'karten.html'),
        kill: resolve(import.meta.dirname, 'killteam.html'),
        bowl: resolve(import.meta.dirname, 'bloodbowl.html'),
        room: resolve(import.meta.dirname, 'uebung.html'),
      },
    },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8080', '/helfer.mjs': 'http://127.0.0.1:8080' } },
});

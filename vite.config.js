import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        game: resolve(import.meta.dirname, 'game.html'),
        community: resolve(import.meta.dirname, 'community.html'),
        leaderboard: resolve(import.meta.dirname, 'leaderboard.html'),
        profile: resolve(import.meta.dirname, 'profile.html'),
        result: resolve(import.meta.dirname, 'result.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        adda: resolve(import.meta.dirname, 'auction-adda.html'),
      },
    },
  },
});

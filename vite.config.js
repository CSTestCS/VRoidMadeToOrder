import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { outDir: 'webdist', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000, target: 'es2022' },
  server: { port: 5173 },
});

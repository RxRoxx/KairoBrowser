import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Standalone web build / preview of the KairoBrowser shell (no Electron). */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    global: 'globalThis',
  },
  resolve: {
    alias: {
      buffer: 'buffer',
    },
  },
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 3847,
    strictPort: true,
    proxy: {
      '/dex-details': {
        target: 'https://io.dexscreener.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/dex-details/, '/dex/pair-details/v4'),
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 3847,
    strictPort: true,
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/dex-details': {
        target: 'https://io.dexscreener.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/dex-details/, '/dex/pair-details/v4'),
      },
    },
  },
  define: {
    global: 'globalThis',
  },
  resolve: {
    alias: {
      buffer: 'buffer',
    },
  },
});

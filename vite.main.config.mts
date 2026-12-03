import { defineConfig } from 'vite';

// Kept outside the bundle so its own file URLs still resolve.
export default defineConfig({
  build: {
    rollupOptions: {
      external: [
        '@ghostery/adblocker',
        '@ghostery/adblocker-content',
        '@ghostery/adblocker-electron',
        '@ghostery/adblocker-electron-preload',
        '@ghostery/adblocker-extended-selectors',
        '@ghostery/url-parser',
        '@remusao/guess-url-type',
        '@remusao/small',
        '@remusao/smaz',
        'tldts-experimental',
      ],
    },
  },
});

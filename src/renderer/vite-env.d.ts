/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />

import type { TradeOSApi } from '../preload';

declare global {
  interface Window {
    tradeOS: TradeOSApi;
  }
}

declare module '*.css';

declare module '*.png' {
  const src: string;
  export default src;
}

declare module '*.jpg' {
  const src: string;
  export default src;
}

declare module '*.webp' {
  const src: string;
  export default src;
}

export {};

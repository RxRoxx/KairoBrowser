import { app, ipcMain, session, type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { ElectronBlocker } from '@ghostery/adblocker-electron';
import { IpcChannels } from '../shared/channels';
import type { AdblockState } from '../shared/extensions';
import { installRequestChain, installResponseChain } from './origin-hook';

const YOUTUBE_FILTERS = [
  '||doubleclick.net^',
  '||googlesyndication.com^',
  '||googleadservices.com^',
  '||googleads.g.doubleclick.net^',
  '||pagead2.googlesyndication.com^',
];

const EXEMPT_HOSTS = new Set([
  'accounts.google.com',
  'accounts.youtube.com',
  'api.mainnet-beta.solana.com',
  'solana-rpc.publicnode.com',
  'rpc.ankr.com',
]);

let blocker: ElectronBlocker | null = null;
let enabled = true;
let blocked = 0;
let skipped = 0;
let dirty = false;
const pageBlocks = new Map<string, number>();
const attached = new WeakSet<Session>();

function stateFile(): string {
  return path.join(app.getPath('userData'), 'kairo-adblock.json');
}

function cacheFile(): string {
  return path.join(app.getPath('userData'), 'kairo-adblock-ads.bin');
}

function readState(): void {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as Partial<AdblockState>;
    enabled = parsed.enabled !== false;
    blocked = Number.isFinite(parsed.blocked) ? Math.max(0, Math.floor(parsed.blocked ?? 0)) : 0;
    skipped = Number.isFinite(parsed.skipped) ? Math.max(0, Math.floor(parsed.skipped ?? 0)) : 0;
  } catch {
    enabled = true;
    blocked = 0;
    skipped = 0;
  }
}

function writeState(): void {
  if (!dirty && fs.existsSync(stateFile())) return;
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ enabled, blocked, skipped }));
    dirty = false;
  } catch {
    // The counter is kept in memory until the next save.
  }
}

function hostOf(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

function noteBlock(pageUrl = '', video = false): void {
  blocked += 1;
  if (video) skipped += 1;
  const host = hostOf(pageUrl);
  if (host) {
    pageBlocks.set(host, (pageBlocks.get(host) ?? 0) + 1);
    if (pageBlocks.size > 200) {
      const first = pageBlocks.keys().next().value;
      if (typeof first === 'string') pageBlocks.delete(first);
    }
  }
  dirty = true;
  if (blocked % 25 === 0) writeState();
}

function isX(url: string): boolean {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return (
    host === 'x.com' ||
    host.endsWith('.x.com') ||
    host === 't.co' ||
    host === 'twitter.com' ||
    host.endsWith('.twitter.com') ||
    host.endsWith('.twimg.com')
  );
}

function isYouTube(url: string): boolean {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host.endsWith('googlevideo.com') ||
    host.endsWith('ytimg.com') ||
    host.endsWith('ggpht.com') ||
    host === 'youtubei.googleapis.com'
  );
}

function exempt(url: string): boolean {
  if (url.startsWith('chrome-extension:') || url.startsWith('devtools:') || url.startsWith('kairobrowser:')) return true;
  try {
    return EXEMPT_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

function resourceFile(name: string): string {
  const shipped = path.join(process.resourcesPath, name);
  if (fs.existsSync(shipped)) return shipped;
  return path.join(app.getAppPath(), 'assets', name);
}

function remember(response: { cancel?: boolean; redirectURL?: string }, pageUrl: string): void {
  if (response.cancel || response.redirectURL) noteBlock(pageUrl);
}

export function adblockState(pageUrl = ''): AdblockState {
  const pageHost = hostOf(pageUrl);
  return {
    enabled,
    blocked,
    pageBlocked: pageHost ? pageBlocks.get(pageHost) ?? 0 : 0,
    pageHost,
    skipped,
    ready: blocker !== null,
  };
}

export function setAdblockEnabled(next: boolean): AdblockState {
  enabled = next;
  dirty = true;
  writeState();
  return adblockState();
}

export function attachAdblock(ses: Session): void {
  if (attached.has(ses)) return;
  attached.add(ses);
  installRequestChain(ses);
  installResponseChain(ses);
  try {
    // Network blocking stays in this process. The cosmetic script used to load
    // inside every tab and rescan the page, which is where the per-tab RAM went.
    ses.registerPreloadScript({
      type: 'frame',
      id: 'kairo-youtube-skip',
      filePath: resourceFile('kairo-youtube-skip.cjs'),
    });
  } catch {
    // The skip script is already registered for this session.
  }
  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    if (!enabled || exempt(details.url)) {
      callback({});
      return;
    }
    if (details.resourceType === 'media' || isYouTube(details.url)) {
      callback({});
      return;
    }
    if (!blocker) {
      callback({});
      return;
    }
    const pageUrl = details.resourceType === 'mainFrame' ? details.url : details.initiatorOrigin || details.referrer || '';
    if (isX(pageUrl) && isX(details.url)) {
      callback({});
      return;
    }
    blocker.onBeforeRequest(details, (response) => {
      remember(response, pageUrl);
      callback(response);
    });
  });
  ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) => {
    const pageUrl = details.initiatorOrigin || details.referrer || details.url;
    if (
      !enabled ||
      !blocker ||
      exempt(details.url) ||
      details.resourceType === 'media' ||
      isYouTube(details.url) ||
      (isX(pageUrl) && isX(details.url))
    ) {
      callback({});
      return;
    }
    blocker.onHeadersReceived(details, callback);
  });
}

async function loadEngine(): Promise<void> {
  const fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init);
  const engine = await ElectronBlocker.fromPrebuiltAdsOnly(fetchImpl, {
    path: cacheFile(),
    read: async (file) => fs.readFileSync(file),
    write: async (file, buffer) => {
      fs.writeFileSync(file, Buffer.from(buffer));
    },
  });
  engine.updateFromDiff({ added: YOUTUBE_FILTERS });
  blocker = engine;
}

let handlersReady = false;

export function installAdblock(): void {
  readState();
  if (!handlersReady) {
    handlersReady = true;
    ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters');
    ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', (event, url: string, msg?: unknown) => {
      if (!enabled || !blocker || isYouTube(url) || isX(url)) return undefined;
      return blocker.onInjectCosmeticFilters(event, url, msg as Parameters<ElectronBlocker['onInjectCosmeticFilters']>[2]);
    });
    ipcMain.removeHandler('@ghostery/adblocker/is-mutation-observer-enabled');
    ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', () => {
      // A live observer rescans the whole page on every DOM change and pins a
      // tab's process. Cosmetics still apply once, when the page loads.
      return false;
    });
    app.on('before-quit', () => writeState());
    ipcMain.on(IpcChannels.ADBLOCK_SKIPPED, (_event, pageUrl: unknown) => {
      if (!enabled || typeof pageUrl !== 'string') return;
      noteBlock(pageUrl, true);
    });
  }
  attachAdblock(session.defaultSession);
  void loadEngine().catch((error: unknown) => {
    console.error('[KairoAdBlocker]', error instanceof Error ? error.message : error);
  });
}

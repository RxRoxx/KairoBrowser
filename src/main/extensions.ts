import { app, dialog, net, session, webContents, BrowserWindow, type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IpcChannels } from '../shared/channels';
import type { BrowserExtension, ExtensionCatalog, ExtensionCommand, ExtensionResult } from '../shared/extensions';
import { crxToZip, unzip, zipDirectory } from './crx';
import { grantActiveTab, noteExtensionClick, publishExtensionHostNow } from './extension-host';
import {
  closeExtensionPopup,
  closeExtensionSidePanel,
  extensionAuthOpen,
  extensionHasPopup,
  extensionHasSidePanel,
  extensionPopupOpen,
  extensionSidePanelOnAction,
  extensionSidePanelOpen,
  getExtensionActionPopup,
  openExtensionPopup,
  openInstalledSidePanel,
} from './extension-popup';
import { installExtensionShim } from './extension-shim';

interface SavedExtension {
  path: string;
  id: string;
  enabled: boolean;
  pinned: boolean;
  storeId?: string;
}

interface ExtensionStore {
  pinNew: boolean;
  defaultsSeeded?: boolean;
  items: SavedExtension[];
}

/**
 * Seed nothing heavy at first launch. Ghostery handles ads in-process.
 * Wallets / uBlock stay installable from the store and load on demand.
 */
const DEFAULT_EXTENSIONS: Array<{ id: string; name: string }> = [];

/** Background extensions that stay unloaded until the user opens them. */
const DEFER_BACKGROUND = new Set([
  'cjpalhdlnbpafiamejdnhcphjbkeiagm', // uBlock Origin (Ghostery already blocks ads)
  'bfnaelmomeimhlpmgjnjophhpkkoljpa', // Phantom
  'iledlaeogohbilgbfhmbgkgmpplbfboh', // Jupiter Wallet
]);

function shouldDeferBackground(item: SavedExtension, manifest: Record<string, unknown> | null): boolean {
  if (item.storeId && DEFER_BACKGROUND.has(item.storeId)) return true;
  if (DEFER_BACKGROUND.has(item.id)) return true;
  const name = String(manifest?.name ?? '').toLowerCase();
  if (name.includes('phantom') || name.includes('jupiter') || name.includes('ublock')) return true;
  return false;
}

const MAX_BYTES = 80 * 1024 * 1024;

function rootDir(): string {
  return path.join(app.getPath('userData'), 'extensions');
}

function registryFile(): string {
  return path.join(rootDir(), 'registry.json');
}

function normalize(value: unknown[]): SavedExtension[] {
  const items: SavedExtension[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Partial<SavedExtension>;
    if (typeof row.path !== 'string' || typeof row.id !== 'string' || typeof row.enabled !== 'boolean') continue;
    items.push({
      path: row.path,
      id: row.id,
      enabled: row.enabled,
      pinned: row.pinned === true,
      storeId: typeof row.storeId === 'string' ? row.storeId : undefined,
    });
  }
  return items;
}

function readStore(): ExtensionStore {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(registryFile(), 'utf8'));
    if (Array.isArray(parsed)) return { pinNew: true, items: normalize(parsed) };
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as ExtensionStore).items)) {
      const store = parsed as ExtensionStore;
      return {
        pinNew: store.pinNew !== false,
        defaultsSeeded: store.defaultsSeeded === true,
        items: normalize(store.items),
      };
    }
  } catch {
    // A missing registry just means nothing is installed yet.
  }
  return { pinNew: true, items: [] };
}

function writeStore(store: ExtensionStore): void {
  fs.mkdirSync(rootDir(), { recursive: true });
  fs.writeFileSync(registryFile(), JSON.stringify(store, null, 2));
}

function readRegistry(): SavedExtension[] {
  return readStore().items;
}

function writeRegistry(items: SavedExtension[]): void {
  const current = readStore();
  writeStore({ ...current, items });
}

function broadcastExtensionsChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IpcChannels.CHROME_ACTION, { type: 'extensions-changed' });
    }
  }
}

export function storeIdFrom(input: string): string | null {
  const text = input.trim();
  if (/^[a-p]{32}$/i.test(text)) return text.toLowerCase();
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/^www\./, '');
    if (host !== 'chromewebstore.google.com' && host !== 'chrome.google.com') return null;
    const id = url.pathname
      .split('/')
      .filter(Boolean)
      .reverse()
      .find((part) => /^[a-p]{32}$/i.test(part));
    return id ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

function manifestRoot(dir: string): string | null {
  if (fs.existsSync(path.join(dir, 'manifest.json'))) return dir;
  let children: fs.Dirent[] = [];
  try {
    children = fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return null;
  }
  if (children.length !== 1) return null;
  const nested = path.join(dir, children[0].name);
  return fs.existsSync(path.join(nested, 'manifest.json')) ? nested : null;
}

function readManifest(dir: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function localized(dir: string, manifest: Record<string, unknown>, text: string): string {
  if (!text.startsWith('__MSG_') || !text.endsWith('__')) return text;
  const key = text.slice(6, -2);
  const locale = typeof manifest.default_locale === 'string' ? manifest.default_locale : 'en';
  try {
    const messages = JSON.parse(
      fs.readFileSync(path.join(dir, '_locales', locale, 'messages.json'), 'utf8'),
    ) as Record<string, { message?: string }>;
    return messages[key]?.message || text;
  } catch {
    return text;
  }
}

function popupFile(manifest: Record<string, unknown>): string | null {
  const action = (manifest.action || manifest.browser_action) as { default_popup?: string } | undefined;
  return action && typeof action.default_popup === 'string' && action.default_popup ? action.default_popup : null;
}

function iconFile(manifest: Record<string, unknown>): string | null {
  const pick = (icons: unknown): string | null => {
    if (typeof icons === 'string' && icons) return icons;
    if (!icons || typeof icons !== 'object') return null;
    const entries = Object.entries(icons as Record<string, unknown>)
      .map(([size, file]) => ({ size: Number(size), file }))
      .filter((entry) => Number.isFinite(entry.size) && typeof entry.file === 'string')
      .sort((a, b) => b.size - a.size);
    return entries[0] ? (entries[0].file as string) : null;
  };
  const action = (manifest.action || manifest.browser_action) as { default_icon?: unknown } | undefined;
  return pick(manifest.icons) || pick(action?.default_icon);
}

function iconData(dir: string, relative: string | null): string | null {
  if (!relative) return null;
  const file = path.resolve(dir, relative);
  const root = path.resolve(dir);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  try {
    const bytes = fs.readFileSync(file);
    if (bytes.length > 1_500_000) return null;
    const ext = path.extname(file).toLowerCase();
    const mime =
      ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
    return `data:${mime};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

function collectHosts(manifest: Record<string, unknown>): string[] {
  const hosts = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    if (value === '<all_urls>' || value.includes('://') || value.startsWith('*')) hosts.add(value);
  };
  if (Array.isArray(manifest.permissions)) manifest.permissions.forEach(add);
  if (Array.isArray(manifest.host_permissions)) manifest.host_permissions.forEach(add);
  if (Array.isArray(manifest.content_scripts)) {
    for (const script of manifest.content_scripts) {
      if (script && typeof script === 'object' && Array.isArray((script as { matches?: unknown }).matches)) {
        (script as { matches: unknown[] }).matches.forEach(add);
      }
    }
  }
  return [...hosts];
}

function collectCommands(dir: string, manifest: Record<string, unknown>): ExtensionCommand[] {
  if (!manifest.commands || typeof manifest.commands !== 'object') return [];
  return Object.entries(manifest.commands as Record<string, unknown>).map(([name, value]) => {
    const entry =
      value && typeof value === 'object'
        ? (value as { description?: string; suggested_key?: { default?: string } })
        : {};
    return {
      name,
      description: localized(dir, manifest, entry.description || name),
      shortcut: entry.suggested_key?.default || '',
    };
  });
}

function toInfo(
  dir: string,
  id: string,
  enabled: boolean,
  pinned: boolean,
  manifest: Record<string, unknown>,
  name?: string,
): BrowserExtension {
  const rawName = typeof manifest.name === 'string' ? manifest.name : 'Extension';
  const rawDescription = typeof manifest.description === 'string' ? manifest.description : '';
  return {
    id,
    name: name || localized(dir, manifest, rawName) || 'Extension',
    version: typeof manifest.version === 'string' ? manifest.version : '',
    enabled,
    pinned,
    description: localized(dir, manifest, rawDescription),
    icon: iconData(dir, iconFile(manifest)),
    hasPopup: Boolean(popupFile(manifest)),
    hosts: collectHosts(manifest),
    commands: collectCommands(dir, manifest),
  };
}

function infoFromRecord(item: SavedExtension): BrowserExtension | null {
  const loaded = item.enabled && item.id ? session.defaultSession.extensions.getExtension(item.id) : null;
  const manifest = (loaded?.manifest as Record<string, unknown> | undefined) || readManifest(item.path);
  if (!manifest) return null;
  const info = toInfo(loaded?.path || item.path, item.id || loaded?.id || '', item.enabled, item.pinned, manifest, loaded?.name);
  if (item.storeId) info.storeId = item.storeId;
  return info;
}

export async function ensureDefaultExtensions(): Promise<void> {
  if (readStore().defaultsSeeded) return;
  let failed = false;
  for (const item of DEFAULT_EXTENSIONS) {
    if (readStore().items.some((entry) => entry.storeId === item.id)) continue;
    const result = await installDefault(item);
    if (!result.ok) {
      failed = true;
      console.error(`Could not install ${item.name}`, result.error);
      continue;
    }
    broadcastExtensionsChanged();
  }
  if (failed) return;
  const next = readStore();
  next.defaultsSeeded = true;
  writeStore(next);
}

/** Tell uBlock which page is open. Electron never emits the navigation event it listens for. */
export async function syncExtensionPage(tabId: number, url: string): Promise<number | null> {
  if (!Number.isInteger(tabId) || tabId < 0 || !/^https?:/i.test(url)) return null;
  const script = `(() => {
    const ubo = self.µBlock;
    const url = ${JSON.stringify(url)};
    const hint = ${tabId};
    const finish = (id) => {
      if (!ubo || !ubo.tabContextManager || typeof ubo.bindTabToPageStore !== 'function') return null;
      ubo.tabContextManager.commit(id, url);
      ubo.bindTabToPageStore(id, 'tabCommitted', { url, frameId: 0, tabId: id });
      self.__kairoTab = { id, url, active: true, highlighted: true, windowId: 1, status: 'complete', incognito: false };
      return id;
    };
    if (!ubo) return null;
    const listed = self.chrome && self.chrome.tabs && self.chrome.tabs.query ? self.chrome.tabs.query({}) : Promise.resolve([]);
    return Promise.resolve(listed).then((tabs) => {
      const list = Array.isArray(tabs) ? tabs : [];
      const match = list.find((tab) => tab && tab.url === url) || list.find((tab) => tab && tab.id === hint);
      const id = match && Number.isInteger(match.id) ? match.id : hint;
      return finish(id);
    }).catch(() => finish(hint));
  })()`;
  let bound: number | null = null;
  const pending: Promise<unknown>[] = [];
  for (const page of webContents.getAllWebContents()) {
    if (page.isDestroyed() || !page.getURL().includes('background.html')) continue;
    pending.push(page.executeJavaScript(script).then((ready) => {
      if (typeof ready === 'number') {
        bound = ready;
        return;
      }
      if (page.isDestroyed()) return;
      return new Promise((resolve) => {
        setTimeout(() => {
          if (page.isDestroyed()) resolve(undefined);
          else void page.executeJavaScript(script).then((again) => {
            if (typeof again === 'number') bound = again;
            resolve(undefined);
          }, () => resolve(undefined));
        }, 400);
      });
    }).catch(() => undefined));
  }
  await Promise.all(pending);
  return bound;
}

function runsInBackground(manifest: Record<string, unknown> | undefined): boolean {
  const background = manifest?.background;
  if (!background || typeof background !== 'object') return false;
  const entry = background as { service_worker?: unknown; page?: unknown; scripts?: unknown };
  if (typeof entry.service_worker === 'string' && entry.service_worker) return true;
  if (typeof entry.page === 'string' && entry.page) return true;
  return Array.isArray(entry.scripts) && entry.scripts.length > 0;
}

async function wakeBackground(ext: { url: string; manifest: { background?: { service_worker?: string } } }, ses: Session): Promise<void> {
  if (!ext.manifest.background?.service_worker || !ext.url) return;
  const scope = ext.url.endsWith('/') ? ext.url : `${ext.url}/`;
  // The first start races the extension registration and fails. A short retry lets the worker stay up.
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await ses.serviceWorkers.startWorkerForScope(scope);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

const extensionIdle = new Map<string, ReturnType<typeof setTimeout>>();

/** Drop a popup-only extension a few seconds after it closes. Background ones stay running. */
export function noteExtensionIdle(id: string): void {
  const loaded = session.defaultSession.extensions.getExtension(id);
  if (loaded && runsInBackground(loaded.manifest as Record<string, unknown>)) return;
  const pending = extensionIdle.get(id);
  if (pending) clearTimeout(pending);
  extensionIdle.set(
    id,
    setTimeout(() => {
      extensionIdle.delete(id);
      if (extensionPopupOpen(id) || extensionAuthOpen()) {
        noteExtensionIdle(id);
        return;
      }
      try {
        session.defaultSession.extensions.removeExtension(id);
      } catch {
        // Already unloaded.
      }
    }, 8_000),
  );
}

export function noteExtensionUsed(id: string): void {
  const pending = extensionIdle.get(id);
  if (!pending) return;
  clearTimeout(pending);
  extensionIdle.delete(id);
}

export async function loadExtensionsInto(ses: Session): Promise<void> {
  if (ses === session.defaultSession) return;
  for (const item of readRegistry()) {
    if (!item.enabled || !fs.existsSync(path.join(item.path, 'manifest.json'))) continue;
    try {
      installExtensionShim(item.path);
    } catch (error) {
      console.error('Failed to prepare extension in this window', item.path, error);
    }
  }
}

export async function restoreExtensions(): Promise<void> {
  fs.mkdirSync(rootDir(), { recursive: true });
  const items = readRegistry();
  for (const item of items) {
    if (!item.enabled || !fs.existsSync(path.join(item.path, 'manifest.json'))) continue;
    try {
      installExtensionShim(item.path);
      const manifest = readManifest(item.path);
      if (!runsInBackground(manifest ?? undefined)) continue;
      // Wallets / duplicate adblock stay cold until opened — each background
      // page is another Chromium process and dominated idle RAM.
      if (shouldDeferBackground(item, manifest)) continue;
      const ext = await session.defaultSession.extensions.loadExtension(item.path, {
        allowFileAccess: false,
      });
      await wakeBackground(ext, session.defaultSession);
      item.id = ext.id;
    } catch (error) {
      console.error('Failed to prepare extension', item.path, error);
    }
  }
  writeRegistry(items);
  // Drop deferred backgrounds that were left loaded from a previous run.
  for (const item of items) {
    const manifest = readManifest(item.path);
    if (!shouldDeferBackground(item, manifest)) continue;
    try {
      session.defaultSession.extensions.removeExtension(item.id);
    } catch {
      // Not loaded.
    }
  }
  publishExtensionHostNow();
}

export function listExtensions(): ExtensionCatalog {
  const items = readRegistry()
    .map(infoFromRecord)
    .filter((item): item is BrowserExtension => item !== null);
  items.sort((a, b) => a.name.localeCompare(b.name));
  return { items, pinNew: readStore().pinNew };
}

function chromeProdVersion(): string {
  const version = process.versions.chrome || '';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(version) && !version.endsWith('.0.0')) return version;
  return '140.0.7339.80';
}

async function downloadUBlock(): Promise<Buffer> {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'KairoBrowser' };
  const fallback =
    'https://github.com/gorhill/uBlock/releases/download/1.77.4/uBlock0_1.77.4.chromium.zip';
  let url = fallback;
  try {
    const latest = await net.fetch('https://api.github.com/repos/gorhill/uBlock/releases/latest', {
      headers,
      signal: AbortSignal.timeout(20_000),
    });
    if (latest.ok) {
      const data = (await latest.json()) as { assets?: { name?: string; browser_download_url?: string }[] };
      const asset = data.assets?.find((entry) => entry.name?.endsWith('.chromium.zip'));
      if (asset?.browser_download_url) url = asset.browser_download_url;
    }
  } catch {
    // The pinned release below still installs uBlock Origin.
  }
  const file = await net.fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!file.ok) throw new Error('Could not download uBlock Origin.');
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 32 || bytes.length > MAX_BYTES || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('uBlock Origin package was not a zip file.');
  }
  return bytes;
}

async function installZip(bytes: Buffer, storeId: string): Promise<ExtensionResult> {
  const dest = path.join(rootDir(), storeId);
  try {
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    unzip(bytes, dest);
  } catch (error) {
    fs.rmSync(dest, { recursive: true, force: true });
    return { ok: false, error: error instanceof Error ? error.message : 'Could not unpack that extension.' };
  }
  const result = await loadFromDirectory(dest, readRegistry(), storeId);
  if (!result.ok) fs.rmSync(dest, { recursive: true, force: true });
  return result;
}

async function installDefault(item: { id: string; name: string }): Promise<ExtensionResult> {
  if (item.id !== 'cjpalhdlnbpafiamejdnhcphjbkeiagm') return installExtension(item.id);
  try {
    return await installZip(await downloadUBlock(), item.id);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not download uBlock Origin.' };
  }
}

async function downloadCrx(id: string): Promise<Buffer> {
  const versions = [chromeProdVersion(), '140.0.7339.80'].filter(
    (version, index, all) => all.indexOf(version) === index,
  );
  let lastStatus = 0;
  for (const version of versions) {
    const url =
      'https://clients2.google.com/service/update2/crx?response=redirect' +
      '&os=linux&arch=x86-64&os_arch=x86_64&nacl_arch=x86-64' +
      '&prod=chromiumcrx&prodchannel=unknown' +
      `&prodversion=${version}&acceptformat=crx2,crx3` +
      `&x=id%3D${id}%26uc`;
    const response = await net.fetch(url, { signal: AbortSignal.timeout(45_000) });
    lastStatus = response.status;
    if (response.status === 204) continue;
    if (!response.ok) continue;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length >= 16 && bytes.length <= MAX_BYTES && bytes.subarray(0, 4).toString('ascii') === 'Cr24') {
      return bytes;
    }
  }
  throw new Error(
    lastStatus === 204
      ? 'Chrome Web Store has no package for that extension.'
      : 'Chrome Web Store did not return an extension.',
  );
}

async function loadFromDirectory(
  dir: string,
  previous: SavedExtension[],
  storeId?: string,
): Promise<ExtensionResult> {
  const manifestDir = manifestRoot(dir);
  if (!manifestDir) return { ok: false, error: 'That folder has no manifest.json.' };
  const manifest = readManifest(manifestDir);
  const version = manifest?.manifest_version;
  if (version !== 2 && version !== 3) {
    return { ok: false, error: 'Only Manifest V2 and V3 extensions can be loaded.' };
  }
  const stale = previous.find((item) => item.path === manifestDir);
  if (stale?.id) {
    try {
      session.defaultSession.extensions.removeExtension(stale.id);
    } catch {
      // It was not loaded.
    }
  }
  try {
    installExtensionShim(manifestDir);
    const ext = await session.defaultSession.extensions.loadExtension(manifestDir, {
      allowFileAccess: false,
    });
    await wakeBackground(ext, session.defaultSession);
    noteExtensionIdle(ext.id);
    const kept = stale;
    const next = previous.filter((item) => item.path !== manifestDir && item.id !== ext.id);
    const saved: SavedExtension = {
      path: manifestDir,
      id: ext.id,
      enabled: true,
      pinned: kept?.pinned ?? readStore().pinNew,
      storeId: storeId ?? kept?.storeId,
    };
    next.push(saved);
    writeRegistry(next);
    publishExtensionHostNow();
    return { ok: true, extension: infoFromRecord(saved) ?? undefined };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not load that extension.' };
  }
}

export async function installExtension(source: string): Promise<ExtensionResult> {
  const id = storeIdFrom(source);
  if (!id) return { ok: false, error: 'Paste a Chrome Web Store link or the extension ID.' };
  const dest = path.join(rootDir(), id);
  try {
    const zip = crxToZip(await downloadCrx(id));
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    unzip(zip, dest);
  } catch (error) {
    fs.rmSync(dest, { recursive: true, force: true });
    return { ok: false, error: error instanceof Error ? error.message : 'Could not download that extension.' };
  }
  const result = await loadFromDirectory(dest, readRegistry(), id);
  if (!result.ok) fs.rmSync(dest, { recursive: true, force: true });
  return result;
}

export async function loadUnpackedExtension(): Promise<ExtensionResult> {
  const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!parent) return { ok: false, error: 'No window is open.' };
  const picked = await dialog.showOpenDialog(parent, {
    title: 'Load unpacked extension',
    properties: ['openDirectory'],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false };
  const source = picked.filePaths[0];
  const manifestDir = manifestRoot(source);
  if (!manifestDir) return { ok: false, error: 'That folder has no manifest.json.' };
  const owned = path.resolve(rootDir());
  if (path.resolve(manifestDir).startsWith(owned + path.sep) || path.resolve(manifestDir) === owned) {
    return loadFromDirectory(manifestDir, readRegistry());
  }
  const dest = path.join(rootDir(), `unpacked-${Date.now()}`);
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(manifestDir, dest, { recursive: true });
  const result = await loadFromDirectory(dest, readRegistry());
  if (!result.ok) fs.rmSync(dest, { recursive: true, force: true });
  return result;
}

export function removeInstalledExtension(id: string): ExtensionResult {
  const items = readRegistry();
  const item = items.find((entry) => entry.id === id);
  if (!item) return { ok: false, error: 'Extension not found.' };
  closeExtensionPopup();
  try {
    session.defaultSession.extensions.removeExtension(id);
  } catch {
    // Already unloaded.
  }
  fs.rmSync(item.path, { recursive: true, force: true });
  writeRegistry(items.filter((entry) => entry.id !== id));
  return { ok: true };
}

export async function setExtensionEnabled(id: string, enabled: boolean): Promise<ExtensionResult> {
  const items = readRegistry();
  const item = items.find((entry) => entry.id === id);
  if (!item) return { ok: false, error: 'Extension not found.' };
  if (!enabled) {
    closeExtensionPopup();
    try {
      session.defaultSession.extensions.removeExtension(id);
    } catch {
      // Already unloaded.
    }
    item.enabled = false;
    writeRegistry(items);
    return { ok: true, extension: infoFromRecord(item) ?? undefined };
  }
  try {
    installExtensionShim(item.path);
    const ext = await session.defaultSession.extensions.loadExtension(item.path, { allowFileAccess: false });
    await wakeBackground(ext, session.defaultSession);
    item.id = ext.id;
    item.enabled = true;
    writeRegistry(items);
    publishExtensionHostNow();
    noteExtensionIdle(ext.id);
    return { ok: true, extension: infoFromRecord(item) ?? undefined };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not enable that extension.' };
  }
}

export function setExtensionPinned(id: string, pinned: boolean): ExtensionResult {
  const items = readRegistry();
  const item = items.find((entry) => entry.id === id);
  if (!item) return { ok: false, error: 'Extension not found.' };
  item.pinned = pinned;
  writeRegistry(items);
  return { ok: true, extension: infoFromRecord(item) ?? undefined };
}

export function setPinNewExtensions(pinNew: boolean): ExtensionCatalog {
  const store = readStore();
  store.pinNew = pinNew;
  writeStore(store);
  return listExtensions();
}

export async function updateExtensions(): Promise<ExtensionResult> {
  const items = readRegistry();
  for (const item of items) {
    try {
      if (item.storeId) {
        const zip = crxToZip(await downloadCrx(item.storeId));
        const dest = path.join(rootDir(), item.storeId);
        fs.rmSync(dest, { recursive: true, force: true });
        fs.mkdirSync(dest, { recursive: true });
        unzip(zip, dest);
        item.path = manifestRoot(dest) ?? dest;
      }
      if (!item.enabled) continue;
      const wasLoaded = Boolean(session.defaultSession.extensions.getExtension(item.id));
      if (!wasLoaded) continue;
      try {
        session.defaultSession.extensions.removeExtension(item.id);
      } catch {
        // It was already unloaded.
      }
      installExtensionShim(item.path);
      const ext = await session.defaultSession.extensions.loadExtension(item.path, { allowFileAccess: false });
      await wakeBackground(ext, session.defaultSession);
      item.id = ext.id;
    } catch (error) {
      writeRegistry(items);
      return { ok: false, error: error instanceof Error ? error.message : 'Update failed.' };
    }
  }
  writeRegistry(items);
  return { ok: true };
}

export async function packExtension(): Promise<ExtensionResult> {
  const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!parent) return { ok: false, error: 'No window is open.' };
  const picked = await dialog.showOpenDialog(parent, {
    title: 'Pack extension',
    properties: ['openDirectory'],
  });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false };
  const manifestDir = manifestRoot(picked.filePaths[0]);
  if (!manifestDir) return { ok: false, error: 'That folder has no manifest.json.' };
  const manifest = readManifest(manifestDir);
  const suggested = typeof manifest?.name === 'string' ? manifest.name.replace(/[^\w.-]+/g, '-') : 'extension';
  const save = await dialog.showSaveDialog(parent, {
    title: 'Save packed extension',
    defaultPath: `${suggested}.zip`,
    filters: [{ name: 'Zip', extensions: ['zip'] }],
  });
  if (save.canceled || !save.filePath) return { ok: false };
  try {
    zipDirectory(manifestDir, save.filePath);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not pack that extension.' };
  }
  return { ok: true };
}

export function inspectExtension(id: string): ExtensionResult {
  const pages = webContents.getAllWebContents().filter((page) => {
    const url = page.getURL();
    return url.startsWith(`chrome-extension://${id}/`) || url.startsWith(`chrome-extension://${id}`);
  });
  const target =
    pages.find((page) => /background|service_worker|sw\.js/i.test(page.getURL())) ?? pages[0];
  if (!target) return { ok: false, error: 'No view to inspect yet. Reload a page where this extension runs.' };
  target.openDevTools({ mode: 'detach' });
  return { ok: true };
}

function isAppRenderer(url: string): boolean {
  const dev = typeof MAIN_WINDOW_VITE_DEV_SERVER_URL === 'string' ? MAIN_WINDOW_VITE_DEV_SERVER_URL : '';
  if (dev && url.startsWith(dev)) return true;
  return /[?&]panel=/.test(url);
}

function findGuestPage(): { id: number; url: string } | null {
  let found: { id: number; url: string } | null = null;
  for (const page of webContents.getAllWebContents()) {
    if (page.isDestroyed()) continue;
    const url = page.getURL();
    if (!/^https?:/i.test(url) || isAppRenderer(url)) continue;
    found = { id: page.id, url };
  }
  return found;
}

export async function openInstalledExtension(id: string, tabId?: number, pageUrl?: string): Promise<ExtensionResult> {
  const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!parent) return { ok: false, error: 'No window is open.' };
  noteExtensionUsed(id);
  let loaded = session.defaultSession.extensions.getExtension(id);
  if (!loaded) {
    const items = readRegistry();
    const item = items.find((entry) => entry.id === id || entry.storeId === id);
    if (!item || !fs.existsSync(path.join(item.path, 'manifest.json'))) {
      return { ok: false, error: 'That extension is not loaded.' };
    }
    try {
      installExtensionShim(item.path);
      loaded = await session.defaultSession.extensions.loadExtension(item.path, { allowFileAccess: false });
      await wakeBackground(loaded, session.defaultSession);
      item.id = loaded.id;
      item.enabled = true;
      writeRegistry(items);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'That extension is not loaded.' };
    }
  }
  let pageId = tabId;
  let url = pageUrl ?? '';
  if (pageId == null || !/^https?:/i.test(url)) {
    const guest = findGuestPage();
    if (guest) {
      pageId = pageId ?? guest.id;
      if (!/^https?:/i.test(url)) url = guest.url;
    }
  }
  if (pageId != null && !/^https?:/i.test(url)) {
    const page = webContents.fromId(pageId);
    url = page && !page.isDestroyed() ? page.getURL() : '';
  }
  let popupTab = pageId;
  if (pageId != null && /^https?:/i.test(url)) {
    const bound = await syncExtensionPage(pageId, url);
    if (typeof bound === 'number') popupTab = bound;
  }
  // Chrome: openPanelOnActionClick → side panel. action.setPopup("") → no popup
  // (Jupiter sidepanel mode) → open side panel. Else → toolbar popup.
  const actionPopup = getExtensionActionPopup(loaded.id);
  const popupCleared = actionPopup === '';
  if (
    extensionHasSidePanel(loaded.id) &&
    (extensionSidePanelOnAction(loaded.id) || popupCleared)
  ) {
    if (extensionSidePanelOpen(loaded.id)) {
      closeExtensionSidePanel();
      noteExtensionIdle(loaded.id);
      return { ok: true };
    }
    const tab = typeof popupTab === 'number' ? popupTab : -1;
    grantActiveTab(loaded.id, tab, url);
    noteExtensionClick(loaded.id, tab);
    await wakeBackground(loaded, session.defaultSession);
    const opened = openInstalledSidePanel(parent, loaded.id);
    if (opened.ok) noteExtensionUsed(loaded.id);
    else noteExtensionIdle(loaded.id);
    return opened.ok ? { ok: true } : { ok: false, error: opened.error };
  }
  if (!extensionHasPopup(loaded.id) && (actionPopup == null || popupCleared)) {
    const tab = typeof popupTab === 'number' ? popupTab : -1;
    grantActiveTab(loaded.id, tab, url);
    noteExtensionClick(loaded.id, tab);
    await wakeBackground(loaded, session.defaultSession);
    noteExtensionIdle(loaded.id);
    return { ok: true };
  }
  const opened = openExtensionPopup(parent, loaded.id, popupTab, url, actionPopup);
  if (opened.ok && extensionPopupOpen(loaded.id)) noteExtensionUsed(loaded.id);
  else noteExtensionIdle(loaded.id);
  return opened.ok ? { ok: true } : { ok: false, error: opened.error };
}

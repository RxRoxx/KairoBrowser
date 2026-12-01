import { app, Notification, session, webContents, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface ExtensionTabSource {
  listTabs(): ExtensionHostTab[];
  browserWindowId(): number;
  isWindowFocused(): boolean;
}

export interface ExtensionHostTab {
  id: number;
  windowId: number;
  index: number;
  url: string;
  title: string;
  favIconUrl: string;
  active: boolean;
  highlighted: boolean;
  pinned: boolean;
  audible: boolean;
  mutedInfo: { muted: boolean };
  incognito: boolean;
  status: 'loading' | 'complete';
  discarded: boolean;
  autoDiscardable: boolean;
  groupId: number;
}

interface Grant {
  tabId: number;
  origin: string;
}

interface Click {
  id: number;
  at: number;
  tabId: number;
}

let sources: () => Iterable<ExtensionTabSource> = () => [];
let pending: NodeJS.Timeout | null = null;
let clickSeq = 0;
const grants = new Map<string, Grant>();
const clicks = new Map<string, Click>();

/** Remember which windows own the open pages. Extensions read this list instead of Electron's empty one. */
export function installExtensionHost(getSources: () => Iterable<ExtensionTabSource>): void {
  sources = getSources;
  app.on('browser-window-focus', () => publishExtensionHost());
  app.on('browser-window-blur', () => publishExtensionHost());
}

export function publishExtensionHost(): void {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    writeHostFiles();
  }, 50);
}

export function publishExtensionHostNow(): void {
  if (pending) {
    clearTimeout(pending);
    pending = null;
  }
  writeHostFiles();
}

/** The user invoked this extension, so it may see and change the current page. */
export function grantActiveTab(extensionId: string, tabId: number, url: string): void {
  if (extensionId && Number.isInteger(tabId) && tabId >= 0 && /^https?:/i.test(url)) {
    try {
      grants.set(extensionId, { tabId, origin: new URL(url).origin });
    } catch {
      grants.delete(extensionId);
    }
  }
  publishExtensionHostNow();
}

/** Toolbar click for an extension that has no popup. */
export function noteExtensionClick(extensionId: string, tabId: number): void {
  if (!extensionId) return;
  clicks.set(extensionId, { id: ++clickSeq, at: Date.now(), tabId });
  publishExtensionHostNow();
}

export function handleExtensionCommand(text: string, ses: Session): boolean {
  if (text.startsWith('kairo-inject ')) {
    void inject(text.slice('kairo-inject '.length).trim(), ses);
    return true;
  }
  if (text.startsWith('kairo-cookie ')) {
    void cookies(text.slice('kairo-cookie '.length).trim(), ses);
    return true;
  }
  if (text.startsWith('kairo-download ')) {
    const [url] = text.slice('kairo-download '.length).trim().split(' ');
    const target = safeDecode(url);
    if (/^https?:/i.test(target)) ses.downloadURL(target);
    return true;
  }
  if (text.startsWith('kairo-proxy ')) {
    void applyProxy(safeDecode(text.slice('kairo-proxy '.length).trim()), ses);
    return true;
  }
  if (text.startsWith('kairo-notify ')) {
    const [title, message] = text.slice('kairo-notify '.length).trim().split(' ');
    if (Notification.isSupported()) {
      new Notification({ title: safeDecode(title) || 'KairoBrowser', body: safeDecode(message) }).show();
    }
    return true;
  }
  return false;
}

async function applyProxy(encoded: string, ses: Session): Promise<void> {
  let config: {
    mode?: string;
    pacScript?: { url?: string; data?: string };
    rules?: {
      singleProxy?: { scheme?: string; host?: string; port?: number };
      fallbackProxy?: { scheme?: string; host?: string; port?: number };
      proxyForHttp?: { host?: string; port?: number };
      proxyForHttps?: { host?: string; port?: number };
      bypassList?: string[];
    };
  } = {};
  try {
    config = JSON.parse(encoded) as typeof config;
  } catch {
    return;
  }
  const rules = config.rules || {};
  const bypass = (rules.bypassList || []).join(',');
  if (config.mode === 'direct') {
    await ses.setProxy({ mode: 'direct' });
    return;
  }
  if (config.mode === 'auto_detect') {
    await ses.setProxy({ mode: 'auto_detect' });
    return;
  }
  if (!config.mode || config.mode === 'system') {
    await ses.setProxy({ mode: 'system' });
    return;
  }
  if (config.mode === 'pac_script') {
    await ses.setProxy({ pacScript: config.pacScript?.data || config.pacScript?.url || '' });
    return;
  }
  const single = rules.singleProxy || rules.fallbackProxy;
  if (single?.host) {
    const scheme = single.scheme || 'http';
    await ses.setProxy({
      proxyRules: `${scheme}://${single.host}:${single.port || 80}`,
      proxyBypassRules: bypass,
    });
    return;
  }
  const parts: string[] = [];
  if (rules.proxyForHttp?.host) parts.push(`http=${rules.proxyForHttp.host}:${rules.proxyForHttp.port || 80}`);
  if (rules.proxyForHttps?.host) parts.push(`https=${rules.proxyForHttps.host}:${rules.proxyForHttps.port || 80}`);
  await ses.setProxy({
    proxyRules: parts.join(';') || 'direct://',
    proxyBypassRules: bypass,
  });
}

function safeDecode(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

function writeHostFiles(): void {
  const windows: Array<{ id: number; focused: boolean; incognito: boolean; type: 'normal'; state: 'normal'; alwaysOnTop: boolean }> = [];
  const tabs: ExtensionHostTab[] = [];
  for (const source of sources()) {
    const windowId = source.browserWindowId();
    windows.push({
      id: windowId,
      focused: source.isWindowFocused(),
      incognito: false,
      type: 'normal',
      state: 'normal',
      alwaysOnTop: false,
    });
    for (const tab of source.listTabs()) tabs.push(tab);
  }
  const focusedWindowId = windows.find((item) => item.focused)?.id ?? windows[0]?.id ?? 1;
  for (const ext of session.defaultSession.extensions.getAllExtensions()) {
    const grant = liveGrant(ext.id, tabs);
    const click = clicks.get(ext.id) ?? null;
    const body = JSON.stringify({ rev: Date.now(), focusedWindowId, windows, tabs, grant, click });
    const file = path.join(ext.path, 'kairo-host.json');
    const temp = `${file}.tmp`;
    try {
      fs.writeFileSync(temp, body);
      fs.renameSync(temp, file);
    } catch {
      // The extension directory can disappear while it is being removed.
    }
  }
}

function liveGrant(extensionId: string, tabs: ExtensionHostTab[]): Grant | null {
  const grant = grants.get(extensionId);
  if (!grant) return null;
  const tab = tabs.find((item) => item.id === grant.tabId);
  if (!tab || !/^https?:/i.test(tab.url)) return null;
  try {
    if (new URL(tab.url).origin !== grant.origin) return null;
  } catch {
    return null;
  }
  return grant;
}

function writeResult(extPath: string, requestId: string, payload: unknown): void {
  if (!/^[a-z0-9]+$/i.test(requestId)) return;
  const file = path.join(extPath, `kairo-result-${requestId}.txt`);
  try {
    fs.writeFileSync(file, JSON.stringify(payload));
    setTimeout(() => {
      fs.rm(file, () => undefined);
    }, 30_000);
  } catch {
    // The extension times out and reports its own error.
  }
}

async function inject(payload: string, _ses: Session): Promise<void> {
  const space = payload.indexOf(' ');
  const next = payload.indexOf(' ', space + 1);
  if (space < 0 || next < 0) return;
  const requestId = payload.slice(0, space);
  const extensionId = payload.slice(space + 1, next);
  const ext = session.defaultSession.extensions.getExtension(extensionId);
  if (!ext || !/^[a-z0-9]+$/i.test(requestId)) return;
  let body: { tabId?: number; files?: string[]; css?: string; code?: string; world?: string; kind?: string };
  try {
    body = JSON.parse(decodeURIComponent(payload.slice(next + 1))) as typeof body;
  } catch {
    writeResult(ext.path, requestId, { ok: false, error: 'Could not read the script request.' });
    return;
  }
  const page = typeof body.tabId === 'number' ? webContents.fromId(body.tabId) : undefined;
  if (!page || page.isDestroyed()) {
    writeResult(ext.path, requestId, { ok: false, error: 'No page is open.' });
    return;
  }
  try {
    if (body.kind === 'css' || typeof body.css === 'string') {
      const css = typeof body.css === 'string'
        ? body.css
        : (body.files || []).map((file) => readExtensionFile(ext.path, file)).join('\n');
      await page.insertCSS(css);
      writeResult(ext.path, requestId, { ok: true });
      return;
    }
    if (body.files && body.files.length && !body.code) {
      let value: unknown;
      for (const file of body.files) {
        value = await runSource(page, ext.id, readExtensionFile(ext.path, file), body.world === 'MAIN');
      }
      writeResult(ext.path, requestId, { ok: true, value });
      return;
    }
    const value = await runSource(page, ext.id, body.code || '', body.world === 'MAIN');
    writeResult(ext.path, requestId, { ok: true, value });
  } catch (error) {
    writeResult(ext.path, requestId, { ok: false, error: error instanceof Error ? error.message : 'Could not run the script.' });
  }
}

function readExtensionFile(root: string, relative: string): string {
  const clean = relative.replace(/^[/\\]+/, '');
  if (!clean || clean.includes('\0')) throw new Error('Invalid script path.');
  const full = path.resolve(root, clean);
  const base = path.resolve(root);
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error('Invalid script path.');
  return fs.readFileSync(full, 'utf8');
}

async function runSource(page: WebContents, extensionId: string, source: string, mainWorld: boolean): Promise<unknown> {
  if (!source) return undefined;
  if (mainWorld) return page.executeJavaScript(source, true);
  const dbg = page.debugger;
  const attachedHere = !dbg.isAttached();
  if (attachedHere) {
    try {
      dbg.attach('1.3');
    } catch {
      return page.executeJavaScript(source, true);
    }
  }
  let contextId: number | undefined;
  const onMessage = (_event: unknown, method: string, params: { context?: { id: number; origin?: string } }) => {
    if (method !== 'Runtime.executionContextCreated' || !params?.context) return;
    if (contextId == null && params.context.origin === `chrome-extension://${extensionId}`) contextId = params.context.id;
  };
  dbg.on('message', onMessage);
  try {
    await dbg.sendCommand('Runtime.enable');
    await new Promise((resolve) => setTimeout(resolve, 40));
    const result = await dbg.sendCommand('Runtime.evaluate', {
      expression: source,
      contextId,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    }) as { exceptionDetails?: { text?: string; exception?: { description?: string } }; result?: { value?: unknown } };
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Script failed');
    }
    return result.result?.value;
  } finally {
    dbg.removeListener('message', onMessage);
    if (attachedHere && dbg.isAttached()) {
      try {
        dbg.detach();
      } catch {
        // The page closed while the script was running.
      }
    }
  }
}

async function cookies(payload: string, ses: Session): Promise<void> {
  const parts = payload.split(' ');
  const requestId = parts[0] || '';
  const extensionId = parts[1] || '';
  const op = parts[2] || '';
  const ext = session.defaultSession.extensions.getExtension(extensionId);
  if (!ext) return;
  let details: Record<string, unknown> = {};
  try {
    details = JSON.parse(decodeURIComponent(parts.slice(3).join(' '))) as Record<string, unknown>;
  } catch {
    writeResult(ext.path, requestId, { ok: false, error: 'Could not read the cookie request.' });
    return;
  }
  try {
    if (op === 'getAll') {
      const list = await ses.cookies.get(cookieFilter(details));
      writeResult(ext.path, requestId, { ok: true, value: list.map(toChromeCookie) });
      return;
    }
    if (op === 'get') {
      const list = await ses.cookies.get(cookieFilter(details));
      const name = typeof details.name === 'string' ? details.name : '';
      const found = list.find((item) => item.name === name) ?? null;
      writeResult(ext.path, requestId, { ok: true, value: found ? toChromeCookie(found) : null });
      return;
    }
    if (op === 'set') {
      await ses.cookies.set(details as unknown as Electron.CookiesSetDetails);
      writeResult(ext.path, requestId, {
        ok: true,
        value: {
          name: details.name,
          value: details.value,
          domain: details.domain,
          path: details.path || '/',
          secure: !!details.secure,
          httpOnly: !!details.httpOnly,
          sameSite: details.sameSite || 'unspecified',
          session: details.expirationDate == null,
          expirationDate: details.expirationDate,
          storeId: '0',
        },
      });
      return;
    }
    if (op === 'remove') {
      const url = typeof details.url === 'string' ? details.url : '';
      const name = typeof details.name === 'string' ? details.name : '';
      await ses.cookies.remove(url, name);
      writeResult(ext.path, requestId, { ok: true, value: { url, name, storeId: '0' } });
      return;
    }
    writeResult(ext.path, requestId, { ok: false, error: 'Unknown cookie request.' });
  } catch (error) {
    writeResult(ext.path, requestId, { ok: false, error: error instanceof Error ? error.message : 'Cookie request failed.' });
  }
}

function cookieFilter(details: Record<string, unknown>): Electron.CookiesGetFilter {
  const filter: Electron.CookiesGetFilter = {};
  if (typeof details.url === 'string') filter.url = details.url;
  if (typeof details.name === 'string') filter.name = details.name;
  if (typeof details.domain === 'string') filter.domain = details.domain;
  if (typeof details.path === 'string') filter.path = details.path;
  if (typeof details.secure === 'boolean') filter.secure = details.secure;
  if (typeof details.session === 'boolean') filter.session = details.session;
  return filter;
}

function toChromeCookie(cookie: Electron.Cookie): Record<string, unknown> {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    hostOnly: cookie.domain ? !cookie.domain.startsWith('.') : true,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite || 'unspecified',
    session: cookie.expirationDate == null,
    expirationDate: cookie.expirationDate,
    storeId: '0',
  };
}

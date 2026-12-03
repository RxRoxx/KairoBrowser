import { BrowserWindow, session, webContents, WebContentsView, type Extension, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IpcChannels } from '../shared/channels';
import { grantActiveTab } from './extension-host';
import { noteExtensionIdle } from './extensions';
import { isGoogleSignIn, presentFor, presentGoogle, userAgentFor } from './webstore';

let popup: WebContentsView | null = null;
let popupId: string | null = null;
let popupWin: BrowserWindow | null = null;
let onResize: (() => void) | null = null;
let authView: WebContentsView | null = null;
let authWin: BrowserWindow | null = null;
let onAuthResize: (() => void) | null = null;

export function closeExtensionPopup(): void {
  const current = popup;
  const win = popupWin;
  const resize = onResize;
  const closedId = popupId;
  popup = null;
  popupId = null;
  popupWin = null;
  onResize = null;
  if (win && resize && !win.isDestroyed()) win.removeListener('resize', resize);
  if (!current) return;
  try {
    if (win && !win.isDestroyed()) win.contentView.removeChildView(current);
  } catch {
    // The window is already gone.
  }
  if (!current.webContents.isDestroyed()) current.webContents.close();
  if (closedId) noteExtensionIdle(closedId);
}

export function extensionAuthOpen(): boolean {
  return Boolean(authView && !authView.webContents.isDestroyed());
}

export function extensionPopupOpen(id?: string): boolean {
  if (!popup || popup.webContents.isDestroyed()) return false;
  return id ? popupId === id : true;
}

export function raiseExtensionPopup(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || !popup || popupWin?.id !== win.id || !popup.getVisible()) return;
  win.contentView.addChildView(popup);
}

export function raiseExtensionAuth(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || !authView || authWin?.id !== win.id) return;
  win.contentView.addChildView(authView);
}

export function extensionPopupContains(win: BrowserWindow, x: number, y: number): boolean {
  if (!popup || popupWin?.id !== win.id || !popup.getVisible()) return false;
  const bounds = popup.getBounds();
  return x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height;
}

export function extensionHasPopup(id: string): boolean {
  const ext = session.defaultSession.extensions.getExtension(id);
  return !!(ext && popupPage(ext));
}

function popupPage(ext: Extension): string | null {
  const manifest = ext.manifest as {
    action?: { default_popup?: string };
    browser_action?: { default_popup?: string };
  };
  const file = manifest.action?.default_popup || manifest.browser_action?.default_popup;
  if (!file || typeof file !== 'string') return null;
  const base = ext.url.endsWith('/') ? ext.url : `${ext.url}/`;
  return new URL(file.replace(/^\//, ''), base).toString();
}

function place(win: BrowserWindow, view: WebContentsView, box: { width: number; height: number }): void {
  const [width, height] = win.getContentSize();
  const w = Math.max(240, Math.min(box.width, width - 16, 560));
  const h = Math.max(120, Math.min(box.height, height - 52, 720));
  view.setBounds({
    x: Math.max(8, width - w - 8),
    y: 44,
    width: w,
    height: h,
  });
}

const measurePopup = `(() => {
  if (window.__kairoFit) return;
  window.__kairoFit = true;
  let last = '';
  const measure = () => {
    const body = document.body;
    if (!body) return;
    const html = document.documentElement;
    const minOf = (el) => {
      const style = getComputedStyle(el);
      return { width: parseFloat(style.minWidth) || 0, height: parseFloat(style.minHeight) || 0 };
    };
    const htmlMin = minOf(html);
    const bodyMin = minOf(body);
    const panes = document.getElementById('panes');
    const paneRect = panes ? panes.getBoundingClientRect() : null;
    const target = paneRect && paneRect.width > 40 && paneRect.height > 40 ? panes : body;
    const rect = target.getBoundingClientRect();
    const width = Math.ceil(Math.max(rect.width, htmlMin.width, bodyMin.width));
    const height = Math.ceil(Math.max(rect.height, htmlMin.height, bodyMin.height));
    if (width < 160 || height < 80) return;
    const key = width + 'x' + height;
    if (key === last) return;
    last = key;
    console.log('kairo-popup-size ' + width + ' ' + height);
  };
  const watch = () => {
    const observer = new ResizeObserver(() => measure());
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    const panes = document.getElementById('panes');
    if (panes) observer.observe(panes);
    const root = document.getElementById('root');
    if (root) observer.observe(root);
    measure();
  };
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch, { once: true });
})();`;

function errorPage(message: string): string {
  const text = message.replace(/[<>&]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[char] ?? char);
  return `<!doctype html><html><body style="margin:0;background:#1c1c1c;color:#f4f4f5;font:14px sans-serif;padding:24px">${text}</body></html>`;
}

export function openExtensionPopup(parent: BrowserWindow, id: string, tabId?: number, pageUrl?: string): { ok: boolean; error?: string } {
  const ext = session.defaultSession.extensions.getExtension(id);
  if (!ext) return { ok: false, error: 'That extension is not loaded.' };
  const url = popupPage(ext);
  if (!url) {
    return { ok: false, error: 'This extension has no button popup. It runs inside matching pages.' };
  }
  if (extensionPopupOpen(id)) {
    closeExtensionPopup();
    return { ok: true };
  }
  closeExtensionPopup();
  if (parent.isDestroyed()) return { ok: false, error: 'No window is open.' };

  const view = new WebContentsView({
    webPreferences: {
      session: parent.webContents.session,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  view.setBackgroundColor('#1c1c1c');
  view.webContents.setBackgroundThrottling(false);
  popup = view;
  popupId = id;
  popupWin = parent;

  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url: openUrl, frameName }) => {
    if (frameName === 'kairo-auth' && /^https?:\/\//i.test(openUrl)) {
      beginExtensionAuth(wc, openUrl);
      return { action: 'deny' };
    }
    if ((/^https?:\/\//i.test(openUrl) || openUrl.startsWith('chrome-extension://')) && !parent.isDestroyed()) {
      parent.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url: openUrl });
    }
    return { action: 'deny' };
  });
  wc.on('console-message', (event) => {
    const text = String(event.message || '');
    if (text.includes('kairo-close-popup') && popup === view) {
      setTimeout(() => {
        if (popup === view) closeExtensionPopup();
      }, 80);
    }
  });
  wc.on('will-navigate', (event, target) => {
    if (target.startsWith(`chrome-extension://${id}`) || target.startsWith('data:')) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(target) && !parent.isDestroyed()) {
      parent.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url: target });
    }
  });
  wc.on('did-fail-load', (_event, code, description, _failed, isMainFrame) => {
    if (!isMainFrame || code === -3 || popup !== view || wc.isDestroyed()) return;
    void wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorPage(description || 'Could not open this extension.'))}`);
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      closeExtensionPopup();
    }
  });

  parent.contentView.addChildView(view);
  view.setVisible(true);
  let box = url.includes('popup-fenix') ? { width: 320, height: 480 } : { width: 360, height: 600 };
  const apply = () => {
    if (popup === view && !parent.isDestroyed()) place(parent, view, box);
  };
  apply();
  onResize = apply;
  parent.on('resize', onResize);
  wc.on('console-message', (event) => {
    const text = String(event.message || '');
    const sized = /^kairo-popup-size (\d+) (\d+)$/.exec(text);
    if (!sized || popup !== view || parent.isDestroyed()) return;
    const next = { width: Number(sized[1]), height: Number(sized[2]) };
    if (Math.abs(next.width - box.width) < 4 && Math.abs(next.height - box.height) < 4) return;
    box = next;
    apply();
  });
  wc.on('dom-ready', () => {
    if (url.includes('popup-fenix')) {
      void wc.insertCSS('html body.loading{opacity:1!important}');
      void wc.executeJavaScript(`if (document.body) { document.body.classList.remove('loading'); document.body.style.opacity = '1'; }`).catch(() => undefined);
    }
    void wc.executeJavaScript(measurePopup).catch(() => undefined);
  });
  const popupUrl = (() => {
    if (!tabId || tabId < 0) return url;
    const parsed = new URL(url);
    parsed.searchParams.set('tabId', String(tabId));
    if (pageUrl && /^https?:\/\//i.test(pageUrl)) parsed.searchParams.set('pageUrl', pageUrl);
    return parsed.toString();
  })();
  grantActiveTab(id, tabId ?? -1, pageUrl || '');
  void wc.loadURL(popupUrl).catch((error: unknown) => {
    if (popup !== view || wc.isDestroyed()) return;
    const message = error instanceof Error ? error.message : 'Could not open this extension.';
    void wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorPage(message))}`);
  });
  wc.focus();
  return { ok: true };
}

const EXTENSION_REDIRECT = /^https:\/\/([a-p]{32})\.chromiumapp\.org\b/i;
const authRequests = new Map<string, string>();

/** A background script is waiting for this login. The answer is written where it can read it. */
export function expectAuthResult(extensionId: string, requestId: string): void {
  if (!/^[a-p]{32}$/i.test(extensionId) || !/^[a-z0-9]+$/i.test(requestId)) return;
  authRequests.set(requestId, extensionId);
}

function writeAuthResult(redirect: string | null): void {
  if (!authRequests.size) return;
  for (const [requestId, extensionId] of authRequests) {
    const ext = session.defaultSession.extensions.getExtension(extensionId);
    if (!ext) continue;
    const file = path.join(ext.path, `kairo-auth-${requestId}.txt`);
    try {
      fs.writeFileSync(file, redirect || '');
      setTimeout(() => {
        fs.rm(file, () => undefined);
      }, 30_000);
    } catch {
      // The extension keeps waiting until its own timeout.
    }
  }
  authRequests.clear();
}

/** The address Google sends back to an extension. It is not a real website. */
export function completeExtensionRedirect(url: string): boolean {
  const id = EXTENSION_REDIRECT.exec(url)?.[1];
  if (!id) return false;
  writeAuthResult(url);
  const payload = JSON.stringify(url);
  for (const contents of webContents.getAllWebContents()) {
    if (contents.isDestroyed()) continue;
    let current = '';
    try {
      current = contents.getURL();
    } catch {
      current = '';
    }
    if (!current.startsWith(`chrome-extension://${id}/`)) continue;
    void contents.executeJavaScript(`window.__kairoAuthDone && window.__kairoAuthDone(${payload})`).catch(() => undefined);
  }
  return true;
}

function placeAuth(parent: BrowserWindow, view: WebContentsView): void {
  if (parent.isDestroyed()) return;
  const [width, height] = parent.getContentSize();
  const w = Math.max(360, Math.min(480, width - 24));
  const h = Math.max(480, Math.min(720, height - 80));
  view.setBounds({
    x: Math.max(8, Math.round((width - w) / 2)),
    y: Math.max(48, Math.round((height - h) / 2)),
    width: w,
    height: h,
  });
}

function closeAuthView(): void {
  const view = authView;
  const win = authWin;
  const resize = onAuthResize;
  authView = null;
  authWin = null;
  onAuthResize = null;
  if (win && resize && !win.isDestroyed()) win.removeListener('resize', resize);
  if (!view) return;
  try {
    if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
  } catch {
    // The window is already gone.
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

/** Open the login page an extension asked for and hand the redirect back to its popup. */
export function beginExtensionAuth(opener: WebContents, url: string): void {
  if (!/^https?:\/\//i.test(url) || opener.isDestroyed()) return;
  const parent = BrowserWindow.fromWebContents(opener);
  if (!parent || parent.isDestroyed()) return;
  closeAuthView();
  const view = new WebContentsView({
    webPreferences: {
      session: opener.session,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  view.setBackgroundColor('#ffffff');
  authView = view;
  authWin = parent;
  const wc = view.webContents;
  let settled = false;
  let presented = isGoogleSignIn(url);
  const finish = (redirect: string | null) => {
    if (settled) return;
    settled = true;
    const payload = JSON.stringify(redirect);
    if (!opener.isDestroyed()) {
      void opener.executeJavaScript(`window.__kairoAuthDone && window.__kairoAuthDone(${payload})`).catch(() => undefined);
    }
    writeAuthResult(redirect);
    closeAuthView();
  };
  const continueInView = (target: string) => {
    if (wc.isDestroyed()) return;
    if (isGoogleSignIn(target) && !presented) {
      presented = true;
      void presentGoogle(wc).then(() => {
        if (!wc.isDestroyed()) void wc.loadURL(target, { userAgent: userAgentFor(target) }).catch(() => undefined);
      });
      return;
    }
    void wc.loadURL(target, { userAgent: userAgentFor(target) }).catch(() => undefined);
  };
  const watch = (event: { preventDefault: () => void }, target: string) => {
    if (EXTENSION_REDIRECT.test(target)) {
      event.preventDefault();
      finish(target);
      return;
    }
    if (!isGoogleSignIn(target) || presented || wc.isDestroyed()) return;
    presented = true;
    event.preventDefault();
    void presentGoogle(wc).then(() => {
      if (!wc.isDestroyed()) void wc.loadURL(target, { userAgent: userAgentFor(target) }).catch(() => undefined);
    });
  };
  wc.on('will-navigate', watch);
  wc.on('will-redirect', watch);
  wc.on('did-navigate', (_event, target) => {
    if (EXTENSION_REDIRECT.test(target)) finish(target);
  });
  wc.on('did-fail-load', (_event, _code, _description, validatedURL, isMainFrame) => {
    if (isMainFrame && EXTENSION_REDIRECT.test(validatedURL)) finish(validatedURL);
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      finish(null);
    }
  });
  wc.setWindowOpenHandler((details) => {
    if (EXTENSION_REDIRECT.test(details.url)) {
      finish(details.url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(details.url)) continueInView(details.url);
    return { action: 'deny' };
  });
  onAuthResize = () => {
    if (authView === view) placeAuth(parent, view);
  };
  parent.on('resize', onAuthResize);
  placeAuth(parent, view);
  parent.contentView.addChildView(view);
  presentFor(wc, url);
  const ready = presented ? presentGoogle(wc) : Promise.resolve();
  void ready.then(() => {
    if (wc.isDestroyed()) return undefined;
    return wc.loadURL(url, { userAgent: userAgentFor(url) });
  });
  wc.focus();
}

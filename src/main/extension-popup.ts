import { app, BrowserWindow, session, webContents, WebContentsView, type Extension, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IpcChannels } from '../shared/channels';
import { grantActiveTab } from './extension-host';
import { noteExtensionIdle } from './extensions';
import { getFrameChrome } from './frame-chrome';
import { isGoogleSignIn, presentFor, presentGoogle, userAgentFor } from './webstore';

let popup: WebContentsView | null = null;
let popupId: string | null = null;
let popupWin: BrowserWindow | null = null;
let onResize: (() => void) | null = null;
let sidePanel: WebContentsView | null = null;
let sidePanelId: string | null = null;
let sidePanelWin: BrowserWindow | null = null;
let onSideResize: (() => void) | null = null;
let authView: WebContentsView | null = null;
let authWin: BrowserWindow | null = null;
let onAuthResize: (() => void) | null = null;

const SIDE_PANEL_WIDTH = 360;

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

export function closeExtensionSidePanel(force = false): void {
  // Extensions sometimes call close() right after open() when toggling modes.
  if (!force && Date.now() < sidePanelCloseGuardUntil) return;
  const current = sidePanel;
  const win = sidePanelWin;
  const resize = onSideResize;
  const closedId = sidePanelId;
  sidePanel = null;
  sidePanelId = null;
  sidePanelWin = null;
  onSideResize = null;
  if (win && resize && !win.isDestroyed()) win.removeListener('resize', resize);
  if (!current) return;
  try {
    if (win && !win.isDestroyed()) win.contentView.removeChildView(current);
  } catch {
    // Window already gone.
  }
  if (!current.webContents.isDestroyed()) current.webContents.close();
  if (closedId) noteExtensionIdle(closedId);
}

export function extensionSidePanelOpen(id?: string): boolean {
  if (!sidePanel || sidePanel.webContents.isDestroyed()) return false;
  return id ? sidePanelId === id : true;
}

export function raiseExtensionSidePanel(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || !sidePanel || sidePanelWin?.id !== win.id || !sidePanel.getVisible()) {
    return;
  }
  win.contentView.addChildView(sidePanel);
}

function placeSidePanel(win: BrowserWindow, view: WebContentsView): void {
  const [width, height] = win.getContentSize();
  const chrome = getFrameChrome();
  const inset = chrome.round ? Math.max(0, 10) : 0;
  const w = Math.max(280, Math.min(SIDE_PANEL_WIDTH, width - inset * 2 - 40));
  const x = Math.max(inset, width - w - inset);
  const y = inset;
  const h = Math.max(120, height - inset * 2);
  view.setBounds({ x, y, width: w, height: h });
}

function sidePanelDebug(message: string): void {
  try {
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'sidepanel-debug.log'),
      `${new Date().toISOString()} ${message}\n`,
    );
  } catch {
    // Ignore disk errors.
  }
}

/** chrome.sidePanel.open — dock the extension page on the right like Chrome. */
export function openExtensionSidePanel(
  parent: BrowserWindow,
  id: string,
  pageUrl: string,
): { ok: boolean; error?: string } {
  let resolved = pageUrl.trim();
  try {
    resolved = decodeURIComponent(resolved);
  } catch {
    // Already plain.
  }
  if (resolved && !/^[a-z][a-z0-9+.-]*:/i.test(resolved)) {
    resolved = `chrome-extension://${id}/${resolved.replace(/^\//, '')}`;
  }
  if (!resolved.startsWith(`chrome-extension://${id}`)) {
    const ext = session.defaultSession.extensions.getExtension(id);
    const manifest = ext?.manifest as { side_panel?: { default_path?: string } } | undefined;
    const fallback = manifest?.side_panel?.default_path;
    if (fallback && ext) {
      const base = ext.url.endsWith('/') ? ext.url : `${ext.url}/`;
      resolved = new URL(fallback.replace(/^\//, ''), base).toString();
    }
  }
  if (!resolved.startsWith(`chrome-extension://${id}`)) {
    sidePanelDebug(`reject invalid url id=${id} url=${pageUrl}`);
    return { ok: false, error: 'That side panel URL is invalid.' };
  }
  pageUrl = resolved;
  // Already showing this panel — re-raise it so a buried view becomes visible.
  if (extensionSidePanelOpen(id)) {
    sidePanelDebug(`reuse id=${id} url=${pageUrl}`);
    if (!parent.isDestroyed()) {
      parent.contentView.addChildView(sidePanel!);
      placeSidePanel(parent, sidePanel!);
      sidePanel!.setVisible(true);
    }
    return { ok: true };
  }
  closeExtensionSidePanel(true);
  closeExtensionPopup();
  if (parent.isDestroyed()) return { ok: false, error: 'No window is open.' };
  sidePanelDebug(`open id=${id} url=${pageUrl}`);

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
  sidePanel = view;
  sidePanelId = id;
  sidePanelWin = parent;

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
    if (text.includes('kairo-close-popup') && sidePanel === view) {
      setTimeout(() => {
        if (sidePanel === view) closeExtensionSidePanel();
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
  wc.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      closeExtensionSidePanel();
    }
  });
  wc.on('did-fail-load', (_event, code, description, _failed, isMainFrame) => {
    if (!isMainFrame || code === -3 || sidePanel !== view || wc.isDestroyed()) return;
    void wc.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(errorPage(description || 'Could not open this side panel.'))}`,
    );
  });

  parent.contentView.addChildView(view);
  view.setVisible(true);
  const apply = () => {
    if (sidePanel === view && !parent.isDestroyed()) placeSidePanel(parent, view);
  };
  apply();
  onSideResize = apply;
  parent.on('resize', onSideResize);
  presentFor(wc, pageUrl);
  void wc.loadURL(pageUrl, { userAgent: userAgentFor(pageUrl) });
  wc.focus();
  // Guest layout can re-stack views after this returns — keep the panel on top.
  setTimeout(() => {
    if (sidePanel === view && !parent.isDestroyed()) {
      parent.contentView.addChildView(view);
      placeSidePanel(parent, view);
    }
  }, 0);
  return { ok: true };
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

export function extensionSidePanelContains(win: BrowserWindow, x: number, y: number): boolean {
  if (!sidePanel || sidePanelWin?.id !== win.id || !sidePanel.getVisible()) return false;
  const bounds = sidePanel.getBounds();
  return x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height;
}

export function extensionHasPopup(id: string): boolean {
  const ext = session.defaultSession.extensions.getExtension(id);
  return !!(ext && popupPage(ext));
}

export function extensionHasSidePanel(id: string): boolean {
  const ext = session.defaultSession.extensions.getExtension(id);
  return !!(ext && sidePanelPage(ext, id));
}

/** chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick }) — toolbar click opens the panel. */
const sideOnAction = new Map<string, boolean>();
/** chrome.action.setPopup — empty string clears the popup (sidepanel mode). */
const actionPopup = new Map<string, string>();
/** chrome.sidePanel.setOptions({ path }) — per-extension side panel HTML path. */
const sidePanelPaths = new Map<string, string>();
/** Ignore close() briefly after we open — some extensions toggle-close on the next open(). */
let sidePanelCloseGuardUntil = 0;
/** setOptions / mode-switch hint: popup may close next without a working setPopup hook. */
const sideModeHints = new Map<string, number>();

export function noteSidePanelModeHint(id: string): void {
  if (!id) return;
  sideModeHints.set(id, Date.now());
}

export function takeSidePanelModeHint(id: string): boolean {
  const at = sideModeHints.get(id);
  if (at == null) return false;
  sideModeHints.delete(id);
  return Date.now() - at < 2000;
}

function sideBehaviorFile(): string {
  return path.join(app.getPath('userData'), 'extension-side-behavior.json');
}

function actionPopupFile(): string {
  return path.join(app.getPath('userData'), 'extension-action-popup.json');
}

function loadSideBehavior(): void {
  if (sideOnAction.size) return;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(sideBehaviorFile(), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return;
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^[a-p]{32}$/i.test(id)) sideOnAction.set(id, value === true || value === 1 || value === '1');
    }
  } catch {
    // First run or corrupt file — start empty.
  }
}

function loadActionPopup(): void {
  if (actionPopup.size) return;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(actionPopupFile(), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return;
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^[a-p]{32}$/i.test(id) && typeof value === 'string') actionPopup.set(id, value);
    }
  } catch {
    // First run or corrupt file — start empty.
  }
}

function saveSideBehavior(): void {
  const out: Record<string, boolean> = {};
  for (const [id, value] of sideOnAction) out[id] = value;
  try {
    fs.writeFileSync(sideBehaviorFile(), JSON.stringify(out));
  } catch {
    // Ignore disk errors; in-memory map still works this session.
  }
}

function saveActionPopup(): void {
  const out: Record<string, string> = {};
  for (const [id, value] of actionPopup) out[id] = value;
  try {
    fs.writeFileSync(actionPopupFile(), JSON.stringify(out));
  } catch {
    // Ignore disk errors.
  }
}

export function setExtensionSidePanelOnAction(id: string, enabled: boolean): void {
  if (!id || !/^[a-p]{32}$/i.test(id)) return;
  loadSideBehavior();
  sideOnAction.set(id, enabled);
  saveSideBehavior();
}

export function extensionSidePanelOnAction(id: string): boolean {
  loadSideBehavior();
  return sideOnAction.get(id) === true;
}

export function setExtensionActionPopup(id: string, popup: string): void {
  if (!id || !/^[a-p]{32}$/i.test(id)) return;
  loadActionPopup();
  actionPopup.set(id, popup);
  saveActionPopup();
}

/** Undefined = use manifest default. Empty string = popup cleared (sidepanel mode). */
export function getExtensionActionPopup(id: string): string | undefined {
  loadActionPopup();
  return actionPopup.has(id) ? actionPopup.get(id) : undefined;
}

export function setExtensionSidePanelPath(id: string, panelPath: string): void {
  if (!id || !/^[a-p]{32}$/i.test(id)) return;
  if (!panelPath) {
    sidePanelPaths.delete(id);
    return;
  }
  sidePanelPaths.set(id, panelPath);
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

function extensionUrl(ext: Extension, file: string): string {
  const base = ext.url.endsWith('/') ? ext.url : `${ext.url}/`;
  return new URL(file.replace(/^\//, ''), base).toString();
}

function sidePanelPage(ext: Extension, id?: string): string | null {
  const tracked = id ? sidePanelPaths.get(id) : undefined;
  if (tracked) return extensionUrl(ext, tracked);
  const manifest = ext.manifest as { side_panel?: { default_path?: string } };
  const file = manifest.side_panel?.default_path;
  if (file && typeof file === 'string') return extensionUrl(ext, file);
  // Fallbacks for extensions that enable the panel only via setOptions / convention.
  const dir = ext.path;
  for (const candidate of ['sidepanel.html', 'side_panel.html', 'side-panel.html', 'popup.html']) {
    try {
      if (fs.existsSync(path.join(dir, candidate.split('?')[0] || candidate))) {
        return extensionUrl(ext, candidate === 'popup.html' ? 'popup.html?sidePanel=1' : candidate);
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

/** Open the docked side panel for an installed extension (toolbar / openPanelOnActionClick). */
export function openInstalledSidePanel(parent: BrowserWindow, id: string): { ok: boolean; error?: string } {
  const ext = session.defaultSession.extensions.getExtension(id);
  if (!ext) return { ok: false, error: 'That extension is not loaded.' };
  const url = sidePanelPage(ext, id);
  if (!url) return { ok: false, error: 'This extension has no side panel.' };
  sidePanelCloseGuardUntil = Date.now() + 800;
  return openExtensionSidePanel(parent, id, url);
}

/** Switch into sidepanel mode for any extension: close popup, dock the panel. */
export function showExtensionAsSidePanel(parent: BrowserWindow, id: string): { ok: boolean; error?: string } {
  sidePanelDebug(`showAsSidePanel id=${id}`);
  setExtensionActionPopup(id, '');
  setExtensionSidePanelOnAction(id, true);
  closeExtensionPopup();
  const opened = openInstalledSidePanel(parent, id);
  sidePanelDebug(`showAsSidePanel result ok=${opened.ok} err=${opened.error ?? ''}`);
  const raise = () => {
    if (parent.isDestroyed()) return;
    openInstalledSidePanel(parent, id);
    raiseExtensionSidePanel(parent);
  };
  // Retry — popup teardown / guest layout can race the first attach.
  setTimeout(raise, 50);
  setTimeout(raise, 200);
  setTimeout(raise, 500);
  return opened;
}

function place(win: BrowserWindow, view: WebContentsView, box: { width: number; height: number }): void {
  const [width, height] = win.getContentSize();
  const w = Math.max(240, Math.min(box.width, width - 16, 560));
  const h = Math.max(120, Math.min(box.height, height - 52, 720));
  // Round: chrome lives in the left sidebar — open next to it, not on the far right.
  const chrome = getFrameChrome();
  const x = chrome.round
    ? Math.max(8, Math.min(chrome.width + 8, width - w - 8))
    : Math.max(8, width - w - 8);
  view.setBounds({
    x,
    y: chrome.round ? 48 : 44,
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

export function openExtensionPopup(
  parent: BrowserWindow,
  id: string,
  tabId?: number,
  pageUrl?: string,
  popupOverride?: string,
): { ok: boolean; error?: string } {
  const ext = session.defaultSession.extensions.getExtension(id);
  if (!ext) return { ok: false, error: 'That extension is not loaded.' };
  let url = popupPage(ext);
  if (typeof popupOverride === 'string' && popupOverride) {
    const base = ext.url.endsWith('/') ? ext.url : `${ext.url}/`;
    try {
      url = new URL(popupOverride.replace(/^\//, ''), base).toString();
    } catch {
      url = popupPage(ext);
    }
  }
  if (!url) {
    return { ok: false, error: 'This extension has no button popup. It runs inside matching pages.' };
  }
  if (extensionPopupOpen(id)) {
    closeExtensionPopup();
    return { ok: true };
  }
  closeExtensionPopup();
  closeExtensionSidePanel();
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
    let text = String(event.message || '');
    const kairoAt = text.indexOf('kairo-');
    if (kairoAt > 0) text = text.slice(kairoAt);
    const side = /^kairo-open-sidepanel (\S+) (.+)$/.exec(text);
    if (side && !parent.isDestroyed()) {
      const sideId = side[1];
      const sideUrl = decodeURIComponent(side[2]);
      sidePanelDebug(`popup-console open-sidepanel ${sideId}`);
      openExtensionSidePanel(parent, sideId, sideUrl);
      return;
    }
    const setPopupMsg = /^kairo-set-popup (\S+) (.+)$/.exec(text);
    if (setPopupMsg && !parent.isDestroyed()) {
      const extId = setPopupMsg[1];
      const raw = setPopupMsg[2];
      const popupPath = raw === '-' ? '' : decodeURIComponent(raw);
      if (!popupPath) showExtensionAsSidePanel(parent, extId);
      else {
        setExtensionActionPopup(extId, popupPath);
        closeExtensionSidePanel(true);
      }
      return;
    }
    if (text.includes('kairo-close-popup') && popup === view) {
      const closingId = id;
      setTimeout(() => {
        if (popup === view) closeExtensionPopup();
        // Mode switch fallback: setOptions ran, then the popup closed.
        if (
          closingId &&
          !parent.isDestroyed() &&
          takeSidePanelModeHint(closingId) &&
          extensionHasSidePanel(closingId)
        ) {
          showExtensionAsSidePanel(parent, closingId);
        }
      }, 80);
      return;
    }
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

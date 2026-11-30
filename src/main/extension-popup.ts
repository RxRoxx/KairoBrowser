import { BrowserWindow, session, WebContentsView, type Extension } from 'electron';
import { IpcChannels } from '../shared/channels';

let popup: WebContentsView | null = null;
let popupId: string | null = null;
let popupWin: BrowserWindow | null = null;
let onResize: (() => void) | null = null;

export function closeExtensionPopup(): void {
  const current = popup;
  const win = popupWin;
  const resize = onResize;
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
}

export function extensionPopupOpen(id?: string): boolean {
  if (!popup || popup.webContents.isDestroyed()) return false;
  return id ? popupId === id : true;
}

export function raiseExtensionPopup(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || !popup || popupWin?.id !== win.id || !popup.getVisible()) return;
  win.contentView.addChildView(popup);
}

export function extensionPopupContains(win: BrowserWindow, x: number, y: number): boolean {
  if (!popup || popupWin?.id !== win.id || !popup.getVisible()) return false;
  const bounds = popup.getBounds();
  return x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height;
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

export function openExtensionPopup(parent: BrowserWindow, id: string, tabId?: number): { ok: boolean; error?: string } {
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
  wc.setWindowOpenHandler(({ url: openUrl }) => {
    if ((/^https?:\/\//i.test(openUrl) || openUrl.startsWith('chrome-extension://')) && !parent.isDestroyed()) {
      parent.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url: openUrl });
    }
    return { action: 'deny' };
  });
  const closesItself = url.includes('popup-fenix');
  wc.on('console-message', (details, _level, message) => {
    const text = typeof details === 'object' && details && 'message' in details ? String(details.message) : String(message || '');
    if (closesItself && text.includes('kairo-close-popup') && popup === view) closeExtensionPopup();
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
  wc.on('console-message', (details, _level, message) => {
    const text = typeof details === 'object' && details && 'message' in details ? String(details.message) : String(message || '');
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
    return parsed.toString();
  })();
  void wc.loadURL(popupUrl).catch((error: unknown) => {
    if (popup !== view || wc.isDestroyed()) return;
    const message = error instanceof Error ? error.message : 'Could not open this extension.';
    void wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorPage(message))}`);
  });
  wc.focus();
  return { ok: true };
}

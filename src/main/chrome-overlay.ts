import { WebContentsView, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { ChromeOverlayPlace, ChromeSnapshot } from '../shared/types';
import { IpcChannels } from '../shared/channels';
import { bindWebContentsWindow } from './window-owner';

interface OverlayState {
  win: BrowserWindow;
  view: WebContentsView | null;
  incognito: boolean;
  mode: 'off' | 'menu' | 'dialog' | 'context';
  width: number;
  height: number;
  /** Distance from the top of the window content. Both panels sit under the toolbar. */
  x: number;
  y: number;
  /** Right edge to keep fixed while the panel width changes. */
  anchorRight: number | null;
  /** Bottom edge to keep fixed while the panel height changes. */
  anchorBottom: number | null;
  ready: boolean;
  pending: ChromeOverlayPlace | null;
  pendingResize: ChromeOverlayPlace | null;
  releaseTimer: ReturnType<typeof setTimeout> | null;
  keepFocus: boolean;
  restoring: boolean;
  restoreAgain: boolean;
}

const overlays = new Map<number, OverlayState>();

function layout(state: OverlayState): void {
  if (!state.view || state.win.isDestroyed() || state.mode === 'off') return;
  const [width, height] = state.win.getContentSize();
  if (state.mode === 'context') {
    const w = Math.max(120, Math.min(Math.round(state.width), Math.max(120, width - 16)));
    const h = Math.max(80, Math.min(Math.round(state.height), Math.max(80, height - 16)));
    const limit = Math.max(8, width - w - 8);
    const x =
      state.anchorRight == null
        ? Math.max(8, Math.min(Math.round(state.x), limit))
        : Math.max(8, Math.min(state.anchorRight - w, limit));
    const rawY = state.anchorBottom == null ? state.y : state.anchorBottom - h;
    const y = Math.max(8, Math.min(Math.round(rawY), Math.max(8, height - h - 8)));
    state.view.setBounds({ x, y, width: w, height: h });
    return;
  }
  const y = Math.max(0, Math.min(state.y, Math.max(0, height - 80)));
  const maxH = Math.max(80, height - y - 8);
  const w = Math.max(120, Math.min(Math.round(state.width), Math.max(120, width - 16)));
  const h = Math.max(80, Math.min(Math.round(state.height), maxH));
  const x =
    state.mode === 'menu'
      ? Math.max(8, width - w - 8)
      : Math.max(8, Math.round((width - w) / 2));
  state.view.setBounds({ x, y, width: w, height: h });
}

function raise(state: OverlayState): void {
  if (!state.view || state.win.isDestroyed() || state.mode === 'off' || !state.view.getVisible()) return;
  state.win.contentView.addChildView(state.view);
}

function showSized(state: OverlayState, width: number, height: number): void {
  if (!state.view) return;
  const showing = state.view.getVisible();
  state.width = width;
  state.height = height;
  layout(state);
  if (showing) return;
  state.view.webContents.setBackgroundThrottling(false);
  state.view.setVisible(true);
  raise(state);
  if (state.keepFocus) restoreAddressCaret(state);
}

function restoreAddressCaret(state: OverlayState, attempt = 0): void {
  if (!state.keepFocus || state.win.isDestroyed() || attempt > 2) return;
  if (state.restoring) {
    state.restoreAgain = true;
    return;
  }
  state.restoring = true;
  state.win.webContents.focus();
  const done = () => {
    state.restoring = false;
    if (state.restoreAgain && state.keepFocus && attempt < 2) {
      state.restoreAgain = false;
      restoreAddressCaret(state, attempt + 1);
    }
  };
  try {
    void state.win.webContents
      .executeJavaScript(
        `(() => {
          const field = document.getElementById('kairo-address');
          if (!(field instanceof HTMLInputElement)) return;
          field.dataset.keep = '1';
          field.focus();
          const end = field.value.length;
          field.setSelectionRange(end, end);
        })()`,
        true,
      )
      .then(done, done);
  } catch {
    done();
  }
}

function noteFocusHold(state: OverlayState, request: ChromeOverlayPlace): void {
  if (request.kind === 'resize') return;
  state.keepFocus = request.mode !== 'off' && request.keepFocus === true;
}

function applyPlace(state: OverlayState, request: ChromeOverlayPlace): void {
  noteFocusHold(state, request);
  if (request.anchor === 'right' && typeof request.x === 'number') {
    state.anchorRight = request.x;
  } else if (request.kind !== 'resize') {
    state.anchorRight = null;
    if (typeof request.x === 'number') state.x = request.x;
  } else if (typeof request.x === 'number') {
    state.x = request.x;
  }
  if (request.anchor === 'bottom' && typeof request.y === 'number') {
    state.anchorBottom = request.y;
  } else if (request.kind !== 'resize') {
    state.anchorBottom = null;
    if (typeof request.y === 'number') state.y = request.y;
  } else if (state.anchorBottom == null && typeof request.y === 'number') {
    state.y = request.y;
  }
  if (!state.view || state.view.webContents.isDestroyed()) return;
  const view = state.view;
  if (request.kind === 'resize') {
    if (state.mode === 'off' || request.mode !== state.mode) {
      state.pendingResize = request;
      return;
    }
    const width = Math.round(request.width ?? state.width);
    const height = Math.round(request.height ?? state.height);
    if (view.getVisible() && state.width === width && state.height === height) {
      layout(state);
      return;
    }
    showSized(state, width, height);
    return;
  }

  if (request.mode !== 'off' && request.mode === state.mode && view.getVisible()) {
    if (typeof request.width === 'number') state.width = Math.round(request.width);
    if (typeof request.height === 'number') state.height = Math.round(request.height);
    layout(state);
    raise(state);
    return;
  }
  state.mode = request.mode;
  if (request.mode === 'off') {
    state.pendingResize = null;
    state.keepFocus = false;
    view.setVisible(false);
    view.webContents.setBackgroundThrottling(true);
    return;
  }
  const queued = state.pendingResize;
  if (queued?.mode === state.mode && queued.width && queued.height) {
    state.pendingResize = null;
    showSized(state, queued.width, queued.height);
    return;
  }
  const fallback =
    request.mode === 'menu'
      ? { width: 612, height: 420 }
      : request.mode === 'context'
        ? { width: 280, height: 460 }
        : { width: 448, height: 220 };
  showSized(
    state,
    Math.round(request.width ?? fallback.width),
    Math.round(request.height ?? fallback.height),
  );
}

function loadOverlay(view: WebContentsView, incognito: boolean): void {
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    const url = new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
    url.searchParams.set('panel', 'chrome');
    if (incognito) url.searchParams.set('incognito', '1');
    void view.webContents.loadURL(url.toString());
    return;
  }

  void view.webContents.loadFile(
    path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    { query: incognito ? { panel: 'chrome', incognito: '1' } : { panel: 'chrome' } },
  );
}

function releaseChromeView(state: OverlayState): void {
  const view = state.view;
  if (!view) return;
  state.view = null;
  state.ready = false;
  state.pendingResize = null;
  try {
    if (!state.win.isDestroyed()) state.win.contentView.removeChildView(view);
  } catch {
    // The window is already closing.
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

function scheduleChromeRelease(state: OverlayState): void {
  if (state.releaseTimer) clearTimeout(state.releaseTimer);
  // Destroy the idle overlay renderer — keeping it warm costs a full Chromium process.
  state.releaseTimer = setTimeout(() => {
    state.releaseTimer = null;
    if (state.mode !== 'off') return;
    releaseChromeView(state);
  }, 2_000);
}

function ensureChromeView(state: OverlayState): WebContentsView {
  if (state.view && !state.view.webContents.isDestroyed()) return state.view;
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: state.win.webContents.session,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: true,
    },
  });
  view.setBackgroundColor('#00000000');
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('focus', () => {
    if (state.keepFocus) restoreAddressCaret(state);
  });
  state.win.contentView.addChildView(view);
  bindWebContentsWindow(view.webContents, state.win);
  view.setVisible(false);
  state.view = view;
  state.ready = false;
  view.webContents.on('did-finish-load', () => {
    if (state.view !== view) return;
    state.ready = true;
    if (state.pending) {
      const next = state.pending;
      state.pending = null;
      applyPlace(state, next);
    }
  });
  loadOverlay(view, state.incognito);
  return view;
}

export function attachChromeOverlay(win: BrowserWindow, incognito = false): void {
  const state: OverlayState = {
    win,
    view: null,
    incognito,
    mode: 'off',
    width: 322,
    height: 420,
    x: 280,
    y: 44,
    anchorRight: null,
    anchorBottom: null,
    ready: false,
    pending: null,
    pendingResize: null,
    releaseTimer: null,
    keepFocus: false,
    restoring: false,
    restoreAgain: false,
  };
  overlays.set(win.id, state);
  win.on('resize', () => {
    if (state.mode === 'off' || !state.view) return;
    layout(state);
    raise(state);
  });
}

export function detachChromeOverlay(win: BrowserWindow): void {
  const state = overlays.get(win.id);
  if (state?.releaseTimer) clearTimeout(state.releaseTimer);
  if (state) releaseChromeView(state);
  overlays.delete(win.id);
}

export function setChromeOverlayColor(win: BrowserWindow, _color: string): void {
  overlays.get(win.id)?.view?.setBackgroundColor('#00000000');
}

export function placeChromeOverlay(win: BrowserWindow, request: ChromeOverlayPlace): void {
  const state = overlays.get(win.id);
  if (!state || state.win.isDestroyed()) return;
  if (request.mode === 'off') {
    state.keepFocus = false;
    if (state.view) applyPlace(state, request);
    else state.mode = 'off';
    scheduleChromeRelease(state);
    return;
  }
  if (state.releaseTimer) {
    clearTimeout(state.releaseTimer);
    state.releaseTimer = null;
  }
  noteFocusHold(state, request);
  ensureChromeView(state);
  if (!state.ready) {
    state.pending = request;
    return;
  }
  applyPlace(state, request);
}

export function chromeOverlayContains(win: BrowserWindow, x: number, y: number): boolean {
  const state = overlays.get(win.id);
  if (!state?.view || state.mode === 'off' || !state.view.getVisible()) return false;
  const bounds = state.view.getBounds();
  return x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height;
}

export function raiseChromeOverlay(win: BrowserWindow | null): void {
  if (!win) return;
  const state = overlays.get(win.id);
  if (state?.view) raise(state);
}

export function sendChromeState(win: BrowserWindow, snapshot: ChromeSnapshot): void {
  const view = overlays.get(win.id)?.view;
  if (!view || view.webContents.isDestroyed()) return;
  view.webContents.send(IpcChannels.CHROME_STATE, snapshot);
}

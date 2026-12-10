import { screen, WebContentsView, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { SidebarEdgePhase, SidebarSnapshot } from '../shared/types';
import { closeExtensionPopup } from './extension-popup';
import { IpcChannels } from '../shared/channels';
import { setFrameChrome } from './frame-chrome';
import { bindWebContentsWindow } from './window-owner';

const DEFAULT_SIDEBAR_WIDTH = 280;
const EDGE_PX = 56;

interface OverlayState {
  win: BrowserWindow;
  view: WebContentsView | null;
  ready: boolean;
  releaseTimer: ReturnType<typeof setTimeout> | null;
  shown: boolean;
  offsetX: number;
  targetX: number;
  animating: boolean;
  hotExtra: number;
  width: number;
  /** Matches Customize → Round inset around the window chrome. */
  frameInset: number;
  /** Customize → Transparent: see-through chrome for desktop blur. */
  glass: boolean;
  /** Last pointer x inside this window, from a real mouse event. */
  pointerX: number;
  pointerAt: number;
  pointerHot: boolean;
}

function paintSidebarGlass(state: OverlayState): void {
  const view = state.view;
  if (!view || view.webContents.isDestroyed()) return;
  view.setBackgroundColor('#00000000');
  const flag = state.glass ? '1' : '0';
  void view.webContents
    .executeJavaScript(
      `(() => {
        document.documentElement.dataset.transparent = ${JSON.stringify(flag)};
        for (const node of [document.documentElement, document.body, document.getElementById('root')]) {
          if (node) node.style.background = 'transparent';
        }
      })()`,
    )
    .catch(() => undefined);
}

function sidebarWidth(state: OverlayState): number {
  return Math.max(220, Math.min(420, Math.round(state.width || DEFAULT_SIDEBAR_WIDTH)));
}

const overlays = new Map<number, OverlayState>();

function place(state: OverlayState): void {
  if (!state.view || state.win.isDestroyed()) return;
  const [, height] = state.win.getContentSize();
  // Round inspiration: sidebar is flush chrome; the page card carries the gutters.
  const width = sidebarWidth(state);
  state.view.setBounds({
    x: Math.round(state.offsetX),
    y: 0,
    width,
    height: Math.max(0, height),
  });
}

function raise(state: OverlayState): void {
  if (!state.view || state.win.isDestroyed() || !state.view.getVisible()) return;
  state.win.contentView.addChildView(state.view);
}

function step(state: OverlayState): void {
  const delta = state.targetX - state.offsetX;
  if (Math.abs(delta) <= 1) {
    state.offsetX = state.targetX;
    place(state);
    state.animating = false;
    if (state.targetX < 0 && state.view) {
      state.view.setVisible(false);
      if (!state.view.webContents.isDestroyed()) state.view.webContents.setBackgroundThrottling(true);
    }
    return;
  }
  state.offsetX += Math.sign(delta) * Math.min(36, Math.abs(delta));
  place(state);
  raise(state);
  setTimeout(() => step(state), 16);
}

function animateTo(state: OverlayState, next: number): void {
  state.targetX = next;
  if (!state.animating) {
    state.animating = true;
    step(state);
  }
}

function loadOverlay(view: WebContentsView): void {
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    const url = new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
    url.searchParams.set('panel', 'sidebar');
    void view.webContents.loadURL(url.toString());
    return;
  }

  void view.webContents.loadFile(
    path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    { query: { panel: 'sidebar' } },
  );
}

function releaseSidebarView(state: OverlayState): void {
  const view = state.view;
  if (!view) return;
  state.view = null;
  state.ready = false;
  state.animating = false;
  try {
    if (!state.win.isDestroyed()) state.win.contentView.removeChildView(view);
  } catch {
    // The window is already closing.
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

function scheduleSidebarRelease(state: OverlayState): void {
  if (state.releaseTimer) clearTimeout(state.releaseTimer);
  // Destroy after hide — a parked sidebar overlay is a full React renderer.
  state.releaseTimer = setTimeout(() => {
    state.releaseTimer = null;
    if (state.shown) return;
    releaseSidebarView(state);
  }, 2_000);
}

function ensureSidebarView(state: OverlayState): WebContentsView {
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
  view.setBorderRadius(0);
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  state.win.contentView.addChildView(view);
  bindWebContentsWindow(view.webContents, state.win);
  view.setVisible(false);
  state.view = view;
  state.ready = false;
  view.webContents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseMove' || mouse.type === 'mouseDown') {
      noteSidebarPointer(state.win, state.offsetX + mouse.x);
    }
    if (mouse.type !== 'mouseDown') return;
    closeExtensionPopup();
    if (!state.win.isDestroyed()) state.win.webContents.send(IpcChannels.CHROME_DISMISS);
  });
  view.webContents.on('did-finish-load', () => {
    if (state.view !== view) return;
    state.ready = true;
    paintSidebarGlass(state);
    if (!state.shown) return;
    view.webContents.setBackgroundThrottling(false);
    view.setVisible(true);
    raise(state);
    animateTo(state, 0);
  });
  place(state);
  loadOverlay(view);
  return view;
}

export function attachSidebarOverlay(win: BrowserWindow): void {
  const state: OverlayState = {
    win,
    view: null,
    ready: false,
    releaseTimer: null,
    shown: false,
    offsetX: -DEFAULT_SIDEBAR_WIDTH,
    targetX: -DEFAULT_SIDEBAR_WIDTH,
    animating: false,
    hotExtra: 0,
    width: DEFAULT_SIDEBAR_WIDTH,
    frameInset: 0,
    glass: true,
    pointerX: -1,
    pointerAt: 0,
    pointerHot: false,
  };
  overlays.set(win.id, state);
  win.on('resize', () => {
    if (!state.view?.getVisible()) return;
    place(state);
  });
}

export function setWindowFrameInset(win: BrowserWindow, inset: number): void {
  const state = overlays.get(win.id);
  if (!state) return;
  state.frameInset = Math.max(0, Math.min(24, Math.round(inset)));
  setFrameChrome(sidebarWidth(state), state.frameInset);
  place(state);
  const view = state.view;
  if (!view || view.webContents.isDestroyed()) return;
  // Sidebar stays square/flush; page card owns the Round radius.
  view.setBorderRadius(0);
  const corners = state.frameInset > 0 ? 'round' : 'sharp';
  void view.webContents
    .executeJavaScript(`document.documentElement.dataset.corners=${JSON.stringify(corners)}`)
    .catch(() => undefined);
}

export function detachSidebarOverlay(win: BrowserWindow): void {
  const state = overlays.get(win.id);
  if (state?.releaseTimer) clearTimeout(state.releaseTimer);
  if (state) releaseSidebarView(state);
  overlays.delete(win.id);
}

export function setSidebarOverlayColor(win: BrowserWindow, _color: string): void {
  overlays.get(win.id)?.view?.setBackgroundColor('#00000000');
}

/** Keep the sidebar overlay document on the same Transparent flag as the main window. */
export function setSidebarOverlayGlass(win: BrowserWindow, glass: boolean): void {
  const state = overlays.get(win.id);
  if (!state) return;
  state.glass = glass;
  paintSidebarGlass(state);
}

/** Close when the pointer is past the sidebar. Never open from this: Wayland reports a fake left-edge point. */
export function noteSidebarPointer(win: BrowserWindow, x: number): void {
  const state = overlays.get(win.id);
  if (!state || win.isDestroyed() || !state.shown) return;
  const edge = sidebarWidth(state) + 20;
  if (!(x > edge)) return;
  state.pointerX = x;
  state.pointerAt = Date.now();
  applyHot(state, false);
}

function applyHot(state: OverlayState, hot: boolean): void {
  if (hot === state.pointerHot) return;
  state.pointerHot = hot;
  if (!state.win.isDestroyed()) state.win.webContents.send(IpcChannels.SIDEBAR_EDGE, hot ? 'enter' : 'away');
}

export function setSidebarHotExtra(win: BrowserWindow, extra: number): void {
  const state = overlays.get(win.id);
  if (!state) return;
  state.hotExtra = Math.max(0, Math.min(480, Math.round(extra)));
}

export function sendSidebarState(win: BrowserWindow, snapshot: SidebarSnapshot): void {
  const view = overlays.get(win.id)?.view;
  if (!view || view.webContents.isDestroyed()) return;
  view.webContents.send(IpcChannels.SIDEBAR_STATE, snapshot);
}

export function setSidebarOverlayVisible(
  win: BrowserWindow,
  visible: boolean,
  width?: number,
): void {
  const state = overlays.get(win.id);
  if (!state || state.win.isDestroyed()) return;
  if (typeof width === 'number' && Number.isFinite(width)) {
    state.width = Math.max(220, Math.min(420, Math.round(width)));
    setFrameChrome(state.width, state.frameInset);
  }
  state.shown = visible;
  if (visible) {
    if (state.releaseTimer) {
      clearTimeout(state.releaseTimer);
      state.releaseTimer = null;
    }
    const view = ensureSidebarView(state);
    // Keep desktop alpha on the main window — spawning the overlay view can
    // otherwise leave chrome looking solid black under Transparent.
    if (state.glass && !state.win.isDestroyed()) {
      state.win.setBackgroundColor('#00000000');
    }
    paintSidebarGlass(state);
    if (!state.ready || view.webContents.isDestroyed()) return;
    view.webContents.setBackgroundThrottling(false);
    view.setVisible(true);
    raise(state);
    animateTo(state, 0);
    place(state);
    return;
  }
  if (state.view) animateTo(state, -sidebarWidth(state));
  scheduleSidebarRelease(state);
}

export function raiseSidebarOverlay(win: BrowserWindow | null): void {
  if (!win) return;
  const state = overlays.get(win.id);
  if (state?.view) raise(state);
}

export function startSidebarEdgeWatch(
  getWindow: () => BrowserWindow | null,
  _send: (phase: SidebarEdgePhase) => void,
): () => void {
  const timer = setInterval(() => {
    const win = getWindow();
    if (!win || win.isDestroyed() || !win.isFocused()) return;
    const overlay = overlays.get(win.id);
    if (!overlay?.shown) return;
    // Only close once the pointer has actually left the window. On Wayland the
    // reported point often sticks to the left edge and was reopening the sidebar.
    const cursor = screen.getCursorScreenPoint();
    if (cursor.x === 0 && cursor.y === 0) return;
    const bounds = win.getContentBounds();
    const x = cursor.x - bounds.x;
    const y = cursor.y - bounds.y;
    const outside = x < -8 || y < -8 || x > bounds.width + 8 || y > bounds.height + 8;
    if (outside && overlay.shown) applyHot(overlay, false);
  }, 250);
  return () => clearInterval(timer);
}

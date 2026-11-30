import { screen, WebContentsView, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { SidebarEdgePhase, SidebarSnapshot } from '../shared/types';
import { closeExtensionPopup } from './extension-popup';
import { IpcChannels } from '../shared/channels';

const SIDEBAR_WIDTH = 280;
const EDGE_PX = 56;

interface OverlayState {
  win: BrowserWindow;
  view: WebContentsView;
  shown: boolean;
  offsetX: number;
  targetX: number;
  animating: boolean;
  hotExtra: number;
}

const overlays = new Map<number, OverlayState>();

function place(state: OverlayState): void {
  if (state.win.isDestroyed()) return;
  const [, height] = state.win.getContentSize();
  state.view.setBounds({
    x: Math.round(state.offsetX),
    y: 0,
    width: SIDEBAR_WIDTH,
    height: Math.max(0, height),
  });
}

function raise(state: OverlayState): void {
  if (state.win.isDestroyed() || !state.view.getVisible()) return;
  state.win.contentView.addChildView(state.view);
}

function step(state: OverlayState): void {
  const delta = state.targetX - state.offsetX;
  if (Math.abs(delta) <= 1) {
    state.offsetX = state.targetX;
    place(state);
    state.animating = false;
    if (state.targetX < 0) state.view.setVisible(false);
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

export function attachSidebarOverlay(win: BrowserWindow): void {
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: win.webContents.session,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });
  view.setBackgroundColor('#00000000');
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type !== 'mouseDown') return;
    closeExtensionPopup();
    if (!win.isDestroyed()) win.webContents.send(IpcChannels.CHROME_DISMISS);
  });
  win.contentView.addChildView(view);
  view.setVisible(false);
  const state: OverlayState = {
    win,
    view,
    shown: false,
    offsetX: -SIDEBAR_WIDTH,
    targetX: -SIDEBAR_WIDTH,
    animating: false,
    hotExtra: 0,
  };
  overlays.set(win.id, state);
  place(state);
  loadOverlay(view);
  win.on('resize', () => {
    if (!view.getVisible()) return;
    place(state);
  });
}

export function detachSidebarOverlay(win: BrowserWindow): void {
  overlays.delete(win.id);
}

export function setSidebarOverlayColor(win: BrowserWindow, _color: string): void {
  overlays.get(win.id)?.view.setBackgroundColor('#00000000');
}

export function setSidebarHotExtra(win: BrowserWindow, extra: number): void {
  const state = overlays.get(win.id);
  if (!state) return;
  state.hotExtra = Math.max(0, Math.min(480, Math.round(extra)));
}

export function sendSidebarState(win: BrowserWindow, snapshot: SidebarSnapshot): void {
  overlays.get(win.id)?.view.webContents.send(IpcChannels.SIDEBAR_STATE, snapshot);
}

export function setSidebarOverlayVisible(win: BrowserWindow, visible: boolean): void {
  const state = overlays.get(win.id);
  if (!state) return;
  state.shown = visible;
  if (visible) {
    state.view.setVisible(true);
    raise(state);
    animateTo(state, 0);
    return;
  }
  animateTo(state, -SIDEBAR_WIDTH);
}

export function raiseSidebarOverlay(win: BrowserWindow | null): void {
  if (!win) return;
  const state = overlays.get(win.id);
  if (state) raise(state);
}

export function startSidebarEdgeWatch(
  getWindow: () => BrowserWindow | null,
  send: (phase: SidebarEdgePhase) => void,
): () => void {
  let hot = false;
  const timer = setInterval(() => {
    const win = getWindow();
    if (!win || win.isDestroyed() || !win.isFocused()) return;
    const overlay = overlays.get(win.id);
    const shown = overlay?.shown ?? false;
    const extra = shown ? (overlay?.hotExtra ?? 0) : 0;
    const cursor = screen.getCursorScreenPoint();
    const bounds = win.getContentBounds();
    const x = cursor.x - bounds.x;
    const y = cursor.y - bounds.y;
    const inside = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height;
    const openLimit = shown ? SIDEBAR_WIDTH + 24 + extra : EDGE_PX;
    const closeLimit = shown ? SIDEBAR_WIDTH + 36 + extra : EDGE_PX + 16;
    const now = inside && x <= (hot ? closeLimit : openLimit);
    if (now === hot) return;
    hot = now;
    send(now ? 'enter' : 'away');
  }, 32);
  return () => clearInterval(timer);
}

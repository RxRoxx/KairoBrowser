import { BrowserWindow, WebContentsView, type WebContents } from 'electron';
import type { View } from 'electron';

/** BrowserWindow ids created by openWindow (real Kairo shells). */
const mainWindowIds = new Set<number>();
/** webContents.id → BrowserWindow.id for shell, overlays, and guests. */
const owners = new Map<number, number>();

export function registerMainWindow(win: BrowserWindow): void {
  mainWindowIds.add(win.id);
  bindWebContentsWindow(win.webContents, win);
  win.on('closed', () => {
    mainWindowIds.delete(win.id);
  });
}

export function bindWebContentsWindow(wc: WebContents, win: BrowserWindow): void {
  if (wc.isDestroyed() || win.isDestroyed()) return;
  owners.set(wc.id, win.id);
  wc.once('destroyed', () => {
    if (owners.get(wc.id) === win.id) owners.delete(wc.id);
  });
}

function viewOwns(root: View, webContentsId: number): boolean {
  if (root instanceof WebContentsView && !root.webContents.isDestroyed()) {
    if (root.webContents.id === webContentsId) return true;
  }
  for (const child of root.children) {
    if (viewOwns(child, webContentsId)) return true;
  }
  return false;
}

/** Resolve the BrowserWindow that owns a shell, overlay, or guest WebContents. */
export function windowOwning(sender: WebContents): BrowserWindow | null {
  const mapped = owners.get(sender.id);
  if (mapped != null) {
    const win = BrowserWindow.fromId(mapped);
    if (win && !win.isDestroyed()) return win;
  }
  const direct = BrowserWindow.fromWebContents(sender);
  if (direct && mainWindowIds.has(direct.id)) return direct;
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || !mainWindowIds.has(win.id)) continue;
    if (win.webContents.id === sender.id) return win;
    if (viewOwns(win.contentView, sender.id)) return win;
  }
  return null;
}

function isIncognitoWindow(win: BrowserWindow): boolean {
  try {
    return new URL(win.webContents.getURL()).searchParams.get('incognito') === '1';
  } catch {
    return win.webContents.getURL().includes('incognito=1');
  }
}

/** Other real Kairo windows in the same normal/incognito mode. */
export function windowsMatching(incognito: boolean, exceptId?: number): BrowserWindow[] {
  return BrowserWindow.getAllWindows().filter((win) => {
    if (win.isDestroyed() || win.id === exceptId || !mainWindowIds.has(win.id)) return false;
    return isIncognitoWindow(win) === incognito;
  });
}

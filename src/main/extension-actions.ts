import { app, BrowserWindow, session, WebContentsView, webContents, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IpcChannels } from '../shared/channels';
import { handleExtensionCommand } from './extension-host';
import {
  beginExtensionAuth,
  closeExtensionSidePanel,
  expectAuthResult,
  extensionHasSidePanel,
  extensionPopupOpen,
  noteSidePanelModeHint,
  openExtensionPopup,
  openExtensionSidePanel,
  setExtensionActionPopup,
  setExtensionSidePanelOnAction,
  setExtensionSidePanelPath,
  showExtensionAsSidePanel,
} from './extension-popup';
import type { ViewManager } from './view-manager';

function focusedWindow(): BrowserWindow | undefined {
  return (
    BrowserWindow.getFocusedWindow() ??
    BrowserWindow.getAllWindows().find((item) => !item.isDestroyed())
  );
}

const OPEN_PREFIX = 'kairo-open-tab ';
const SIDE_PREFIX = 'kairo-open-sidepanel ';
const SIDE_CLOSE_PREFIX = 'kairo-close-sidepanel ';
const SIDE_OPTIONS_PREFIX = 'kairo-side-options ';
const SIDE_BEHAVIOR_PREFIX = 'kairo-side-behavior ';
const POPUP_PREFIX = 'kairo-open-popup ';
const SET_POPUP_PREFIX = 'kairo-set-popup ';
const AUTH_PREFIX = 'kairo-auth-open ';
const CLOSE_PREFIX = 'kairo-close-tab ';
const CAPTURE_PREFIX = 'kairo-capture ';

/** Extensions call Chrome methods Electron does not ship. The shim asks for the action here. */
export function installExtensionActions(views: () => Iterable<ViewManager>): void {
  const recent = new Map<string, number>();
  const handle = (text: string, ses: Session) => {
    const kairoAt = text.indexOf('kairo-');
    if (kairoAt < 0) return;
    text = text.slice(kairoAt);
    if (!text.startsWith('kairo-')) return;
    // Mode switches must always apply; only debounce noisy open/capture logs.
    const modeSwitch =
      text.startsWith(SET_POPUP_PREFIX) ||
      text.startsWith(SIDE_BEHAVIOR_PREFIX) ||
      text.startsWith(SIDE_OPTIONS_PREFIX) ||
      text.startsWith(SIDE_CLOSE_PREFIX);
    if (!modeSwitch) {
      const now = Date.now();
      const previous = recent.get(text);
      if (previous && now - previous < 400) return;
      recent.set(text, now);
    }
    if (handleExtensionCommand(text, ses)) return;
    if (text.startsWith(AUTH_PREFIX)) {
      const [extensionId, requestId, ...rest] = text.slice(AUTH_PREFIX.length).trim().split(' ');
      const url = decodeURIComponent(rest.join(' '));
      expectAuthResult(extensionId || '', requestId || '');
      const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
      if (win && !win.isDestroyed() && /^https?:\/\//i.test(url)) beginExtensionAuth(win.webContents, url);
      return;
    }
    if (text.startsWith(OPEN_PREFIX)) {
      openTab(decodeURIComponent(text.slice(OPEN_PREFIX.length).trim()));
      return;
    }
    if (text.startsWith(SIDE_PREFIX)) {
      const rest = text.slice(SIDE_PREFIX.length).trim();
      const space = rest.indexOf(' ');
      const extensionId = space >= 0 ? rest.slice(0, space) : rest;
      const pageUrl = space >= 0 ? decodeURIComponent(rest.slice(space + 1)) : '';
      const win = focusedWindow();
      if (win && extensionId && pageUrl) openExtensionSidePanel(win, extensionId, pageUrl);
      return;
    }
    if (text.startsWith(SIDE_CLOSE_PREFIX)) {
      closeExtensionSidePanel();
      return;
    }
    if (text.startsWith(SIDE_OPTIONS_PREFIX)) {
      const parts = text.slice(SIDE_OPTIONS_PREFIX.length).trim().split(/\s+/);
      const extensionId = parts[0] || '';
      const panelPath = parts[2] ? decodeURIComponent(parts[2]) : '';
      if (extensionId && panelPath && panelPath !== '-') setExtensionSidePanelPath(extensionId, panelPath);
      if (!extensionId) return;
      noteSidePanelModeHint(extensionId);
      // Race fix: the popup often closes before setPopup reaches us. If the
      // toolbar popup is open during setOptions, this is a switch to sidepanel.
      const win = focusedWindow();
      if (win && extensionPopupOpen(extensionId) && extensionHasSidePanel(extensionId)) {
        showExtensionAsSidePanel(win, extensionId);
        setTimeout(() => {
          if (!win.isDestroyed()) showExtensionAsSidePanel(win, extensionId);
        }, 120);
        setTimeout(() => {
          if (!win.isDestroyed()) showExtensionAsSidePanel(win, extensionId);
        }, 350);
      }
      return;
    }
    if (text.startsWith(SIDE_BEHAVIOR_PREFIX)) {
      const [extensionId, flag] = text.slice(SIDE_BEHAVIOR_PREFIX.length).trim().split(/\s+/);
      const onAction = flag === '1' || flag === 'true';
      if (extensionId) setExtensionSidePanelOnAction(extensionId, onAction);
      const win = focusedWindow();
      if (win && extensionId && onAction) showExtensionAsSidePanel(win, extensionId);
      return;
    }
    if (text.startsWith(SET_POPUP_PREFIX)) {
      const rest = text.slice(SET_POPUP_PREFIX.length).trim();
      const space = rest.indexOf(' ');
      const extensionId = space >= 0 ? rest.slice(0, space) : rest;
      let popup = '';
      if (space >= 0) {
        const raw = rest.slice(space + 1);
        if (raw !== '-') {
          try {
            popup = decodeURIComponent(raw);
          } catch {
            popup = raw;
          }
        }
      }
      const win = focusedWindow();
      if (!extensionId) return;
      // Cleared popup = sidepanel mode. Restored path = popup mode.
      if (!popup) {
        if (win) showExtensionAsSidePanel(win, extensionId);
        else setExtensionActionPopup(extensionId, '');
      } else {
        setExtensionActionPopup(extensionId, popup);
        closeExtensionSidePanel(true);
      }
      return;
    }
    if (text.startsWith(POPUP_PREFIX)) {
      const extensionId = text.slice(POPUP_PREFIX.length).trim().split(/\s+/)[0] || '';
      const win = focusedWindow();
      if (win && extensionId) openExtensionPopup(win, extensionId);
      return;
    }
    if (text.startsWith(CLOSE_PREFIX)) {
      const id = Number(text.slice(CLOSE_PREFIX.length).trim());
      if (!Number.isInteger(id)) return;
      for (const manager of views()) manager.closeGuest(id);
      return;
    }
    if (text.startsWith(CAPTURE_PREFIX)) void capture(text.slice(CAPTURE_PREFIX.length).trim());
  };

  const watchContents = (contents: WebContents) => {
    contents.setMaxListeners(0);
    contents.on('console-message', (event) => {
      handle(String(event.message || ''), contents.session);
    });
  };
  const watchSession = (ses: Session) => {
    ses.serviceWorkers.on('console-message', (_event, details) => {
      handle(String(details.message || ''), ses);
    });
  };

  app.on('web-contents-created', (_event, contents) => watchContents(contents));
  app.on('session-created', (ses) => watchSession(ses));
  for (const contents of webContents.getAllWebContents()) watchContents(contents);
  watchSession(session.defaultSession);
}

async function pageImage(page: WebContents): Promise<string> {
  try {
    const direct = await page.capturePage();
    if (!direct.isEmpty()) return direct.toDataURL();
  } catch {
    // A guest page often has no surface of its own. Capture the window around it.
  }
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    for (const child of win.contentView.children) {
      if (!(child instanceof WebContentsView) || child.webContents.id !== page.id) continue;
      try {
        const shot = await win.capturePage(child.getBounds());
        if (!shot.isEmpty()) return shot.toDataURL();
      } catch {
        return '';
      }
    }
  }
  return '';
}

function openTab(url: string): void {
  if (!/^https?:\/\//i.test(url) && !url.startsWith('chrome-extension://')) return;
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
  if (!win || win.isDestroyed()) return;
  win.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url });
}

async function capture(payload: string): Promise<void> {
  const [requestId, tabIdText, extensionId] = payload.split(' ');
  if (!requestId || !/^[a-z0-9]+$/i.test(requestId)) return;
  if (!extensionId || !/^[a-p]{32}$/i.test(extensionId)) return;
  const tabId = Number(tabIdText);
  const page = webContents.fromId(tabId);
  const ext = session.defaultSession.extensions.getExtension(extensionId);
  if (!page || page.isDestroyed() || !ext) return;
  const data = await pageImage(page);
  const file = path.join(ext.path, `kairo-capture-${requestId}.txt`);
  try {
    fs.writeFileSync(file, data);
    setTimeout(() => {
      fs.rm(file, () => undefined);
    }, 30_000);
  } catch {
    // The extension will time out and show its own error.
  }
}

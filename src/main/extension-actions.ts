import { app, BrowserWindow, session, WebContentsView, webContents, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IpcChannels } from '../shared/channels';
import { handleExtensionCommand } from './extension-host';
import { beginExtensionAuth, expectAuthResult } from './extension-popup';
import type { ViewManager } from './view-manager';

const OPEN_PREFIX = 'kairo-open-tab ';
const AUTH_PREFIX = 'kairo-auth-open ';
const CLOSE_PREFIX = 'kairo-close-tab ';
const CAPTURE_PREFIX = 'kairo-capture ';

/** Extensions call Chrome methods Electron does not ship. The shim asks for the action here. */
export function installExtensionActions(views: () => Iterable<ViewManager>): void {
  const recent = new Map<string, number>();
  const handle = (text: string, ses: Session) => {
    if (!text.startsWith('kairo-')) return;
    const now = Date.now();
    const previous = recent.get(text);
    if (previous && now - previous < 400) return;
    recent.set(text, now);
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

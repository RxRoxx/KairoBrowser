import { app, BrowserWindow, session, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { createMainWindow } from './main/window';
import { registerMainWindow, windowOwning } from './main/window-owner';
import { ViewManager } from './main/view-manager';
import {
  attachSidebarOverlay,
  detachSidebarOverlay,
  noteSidebarPointer,
  startSidebarEdgeWatch,
} from './main/sidebar-overlay';
import { attachChromeOverlay, chromeOverlayContains, detachChromeOverlay } from './main/chrome-overlay';
import {
  registerDownloadHandler,
  registerIpcHandlers,
  wireViewEvents,
} from './main/ipc-handlers';
import { hardenSession } from './main/security';
import {
  closeExtensionPopup,
  closeExtensionSidePanel,
  extensionPopupContains,
  extensionSidePanelContains,
} from './main/extension-popup';
import { ensureDefaultExtensions, loadExtensionsInto, restoreExtensions } from './main/extensions';
import { installExtensionActions } from './main/extension-actions';
import { installExtensionHost } from './main/extension-host';
import { IpcChannels } from './shared/channels';
import { installAdblock, attachAdblock } from './main/adblock';
import { installHeaderChain, installRequestChain, installResponseChain, installOriginHook } from './main/origin-hook';
import { chromeUserAgent } from './main/webstore';
import { installShortcutRelay } from './main/shortcuts';

if (started) {
  app.quit();
}

const nextProfile = path.join(app.getPath('appData'), 'KairoBrowser');
const previousProfile = path.join(app.getPath('appData'), 'KairoOs');
app.setPath(
  'userData',
  !fs.existsSync(nextProfile) && fs.existsSync(previousProfile) ? previousProfile : nextProfile,
);
app.setName('KairoOS');
installShortcutRelay();
process.title = 'KairoOS';

app.commandLine.appendSwitch(
  'disable-features',
  'SpareRendererForSitePerProcess,BackForwardCache,WebContentsDiscard,CalculateNativeWinOcclusion,TranslateUI',
);
app.commandLine.appendSwitch(
  'enable-features',
  'IntensiveWakeUpThrottling,QuickIntensiveWakeUpThrottlingAfterLoading',
);
// Cap renderer heaps — keep room for multiple windows and background tabs.
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=384');
app.commandLine.appendSwitch('renderer-process-limit', '32');
app.commandLine.appendSwitch('disk-cache-size', '33554432');
app.commandLine.appendSwitch('silent-debugger-extension-api');
app.commandLine.appendSwitch('class', 'KairoOS');

function externalUrl(argv: string[]): string | undefined {
  for (const arg of argv) {
    if (/^https?:\/\//i.test(arg)) return arg;
  }
  return undefined;
}

const launchUrl = externalUrl(process.argv);
const singleInstance = app.requestSingleInstanceLock();
const pendingExternal: string[] = [];
let openExtraWindow: (() => void) | null = null;

function deliverExternal(url: string | undefined): void {
  const win = BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
  if (!win) {
    if (url) pendingExternal.push(url);
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (!url) return;
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url });
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
}

if (singleInstance) {
  app.on('second-instance', (_event, argv) => {
    const url = externalUrl(argv);
    if (url) {
      deliverExternal(url);
      return;
    }
    // Launching Kairo again opens another window instead of only focusing the first.
    if (openExtraWindow) openExtraWindow();
    else deliverExternal(undefined);
  });
} else {
  app.quit();
}

const contexts = new Map<number, ViewManager>();

function viewsFor(sender: WebContents): ViewManager | null {
  const win = windowOwning(sender);
  if (!win) return null;
  return contexts.get(win.id) ?? null;
}

async function openWindow(incognito = false, fresh = false, openUrl?: string): Promise<void> {
  const ses: Session = incognito
    ? session.fromPartition(`incognito-${Date.now()}`)
    : session.defaultSession;
  hardenSession(ses);
  attachAdblock(ses);
  if (incognito) await loadExtensionsInto(ses);
  const views = new ViewManager(ses);
  const win = createMainWindow({ incognito, fresh, ses, openUrl });
  registerMainWindow(win);
  contexts.set(win.id, views);
  views.attachWindow(win);
  attachSidebarOverlay(win);
  attachChromeOverlay(win, incognito);
  wireViewEvents(views, () => (win.isDestroyed() ? null : win));
  registerDownloadHandler(ses, () => (win.isDestroyed() ? null : win));
  const sendEdge = (phase: 'enter' | 'away') => {
    if (!win.isDestroyed()) win.webContents.send(IpcChannels.SIDEBAR_EDGE, phase);
  };
  views.setEdgeListener(sendEdge);
  views.setDismissListener(() => {
    closeExtensionPopup();
    if (!win.isDestroyed()) win.webContents.send(IpcChannels.CHROME_DISMISS);
  });
  win.webContents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseMove' || mouse.type === 'mouseDown') {
      noteSidebarPointer(win, mouse.x);
    }
    if (mouse.type !== 'mouseDown' || win.isDestroyed()) return;
    if (chromeOverlayContains(win, mouse.x, mouse.y)) return;
    if (extensionPopupContains(win, mouse.x, mouse.y)) return;
    if (extensionSidePanelContains(win, mouse.x, mouse.y)) return;
    closeExtensionPopup();
    win.webContents.send(IpcChannels.CHROME_DISMISS);
  });
  const stopEdge = startSidebarEdgeWatch(
    () => (win.isDestroyed() ? null : win),
    sendEdge,
  );

  win.on('closed', () => {
    stopEdge();
    closeExtensionPopup();
    closeExtensionSidePanel();
    views.destroyAll();
    detachSidebarOverlay(win);
    detachChromeOverlay(win);
    contexts.delete(win.id);
  });
}

app.whenReady().then(async () => {
  if (!singleInstance) return;
  // Shared workers ignore the per-page agent and would send "Electron".
  // Axiom's pulse socket then answers 404 and the columns stay empty.
  app.userAgentFallback = chromeUserAgent();
  installHeaderChain(session.defaultSession);
  installRequestChain(session.defaultSession);
  installResponseChain(session.defaultSession);
  installAdblock();
  installExtensionHost(() => contexts.values());
  installExtensionActions(() => contexts.values());
  registerIpcHandlers(viewsFor, (incognito, openUrl) => {
    void openWindow(incognito, true, openUrl);
  });
  openExtraWindow = () => {
    void openWindow(false, true);
  };
  const restoring = restoreExtensions();
  await restoring;
  installOriginHook();
  session.defaultSession.extensions.on('extension-loaded', (_event, ext) => {
    if (ext.name === 'ORIGIN') installOriginHook();
  });
  await openWindow(false, false, launchUrl);
  void ensureDefaultExtensions();
  for (const url of pendingExternal.splice(0)) deliverExternal(url);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow(false);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  for (const views of contexts.values()) views.destroyAll();
});

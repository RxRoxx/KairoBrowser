import { BrowserWindow, ipcMain, shell, type Session, type WebContents } from 'electron';
import { consumeAskWhere, downloadPath } from './download-path';
import { runActivePageMenu } from './view-manager';
import { IpcChannels } from '../shared/channels';
import { fetchTokenSite } from '../shared/domain-check';
import { fetchDexDescription } from '../shared/dex-description';
import type {
  ChromeAction,
  ChromeOverlayPlace,
  ChromeSnapshot,
  PageCommand,
  PageMenuCommand,
  SessionSnapshot,
  SidebarAction,
  SidebarEdgePhase,
  SidebarSnapshot,
  SplitLayout,
} from '../shared/types';
import type { ViewManager } from './view-manager';
import { placeChromeOverlay, sendChromeState, setChromeOverlayColor } from './chrome-overlay';
import {
  sendSidebarState,
  setSidebarHotExtra,
  setSidebarOverlayColor,
  setSidebarOverlayGlass,
  setSidebarOverlayVisible,
  setWindowFrameInset,
} from './sidebar-overlay';
import { readDeviceAccent } from './device-accent';
import { closeExtensionPopup } from './extension-popup';
import { applyWindowGlass } from './window';
import {
  inspectExtension,
  installExtension,
  listExtensions,
  loadUnpackedExtension,
  openInstalledExtension,
  packExtension,
  removeInstalledExtension,
  setExtensionEnabled,
  setExtensionPinned,
  setPinNewExtensions,
  updateExtensions,
} from './extensions';
import { adblockState, setAdblockEnabled } from './adblock';
import { loadSession, saveSession } from './session-store';
import { clearSite, describeSite, setSitePermissions } from './site-info';
import type { SitePermission } from '../shared/types';
import { windowOwning, windowsMatching } from './window-owner';

function notifyExtensionsChanged(sender: WebContents): void {
  const win = windowOwning(sender);
  if (!win || win.isDestroyed()) return;
  win.webContents.send(IpcChannels.CHROME_ACTION, { type: 'extensions-changed' });
}

export function registerIpcHandlers(
  getViews: (sender: WebContents) => ViewManager | null,
  openWindow: (incognito: boolean, openUrl?: string) => void,
): void {
  ipcMain.handle(
    IpcChannels.CREATE_TAB,
    (event, payload: { tabId: string; url: string }) => {
      const views = getViews(event.sender);
      views?.createTab(payload.tabId, payload.url);
      return views?.getTabSnapshot(payload.tabId) ?? null;
    },
  );

  ipcMain.handle(IpcChannels.DESTROY_TAB, (event, tabId: string) => {
    getViews(event.sender)?.destroyTab(tabId);
  });

  ipcMain.handle(
    IpcChannels.NAVIGATE,
    (event, payload: { tabId: string; url: string }) => {
      getViews(event.sender)?.navigate(payload.tabId, payload.url);
    },
  );

  ipcMain.handle(IpcChannels.GO_BACK, (event, tabId: string) => {
    getViews(event.sender)?.goBack(tabId);
  });

  ipcMain.handle(IpcChannels.GO_FORWARD, (event, tabId: string) => {
    getViews(event.sender)?.goForward(tabId);
  });

  ipcMain.handle(
    IpcChannels.RELOAD,
    (event, payload: { tabId: string; hard?: boolean }) => {
      getViews(event.sender)?.reload(payload.tabId, payload.hard);
    },
  );

  ipcMain.handle(IpcChannels.STOP, (event, tabId: string) => {
    getViews(event.sender)?.stop(tabId);
  });

  ipcMain.handle(IpcChannels.SET_LAYOUT, (event, layout: SplitLayout) => {
    getViews(event.sender)?.applyLayout(layout);
  });

  ipcMain.on(IpcChannels.SPLIT_DRAG, (event, active: boolean) => {
    getViews(event.sender)?.armSplitDrag(Boolean(active));
  });

  ipcMain.on(
    IpcChannels.SPLIT_DRAG_POINT,
    (event, point: { x?: number; y?: number; up?: boolean }) => {
      if (!point || typeof point.x !== 'number' || typeof point.y !== 'number') return;
      getViews(event.sender)?.relaySplitDrag(event.sender, {
        x: point.x,
        y: point.y,
        up: Boolean(point.up),
      });
    },
  );

  ipcMain.handle(IpcChannels.CAPTURE_TAB, async (event, tabId: string) => {
    return (await getViews(event.sender)?.captureTab(tabId)) ?? null;
  });

  ipcMain.handle(IpcChannels.SET_CHROME_HOLD, (event, hold: boolean, epoch: number) => {
    getViews(event.sender)?.setChromeHold(Boolean(hold), Number(epoch) || 0);
  });

  ipcMain.handle(IpcChannels.FOCUS_TAB, (event, tabId: string) => {
    getViews(event.sender)?.focusTab(tabId);
  });

  ipcMain.handle(IpcChannels.TOKEN_DESCRIPTION, async (_e, mint: string) => {
    if (typeof mint !== 'string') return null;
    try {
      return await fetchDexDescription(mint);
    } catch {
      return null;
    }
  });

  ipcMain.handle(IpcChannels.TOKEN_SITE, async (_e, mint: string) => {
    if (typeof mint !== 'string') return null;
    try {
      return await fetchTokenSite(mint);
    } catch {
      return null;
    }
  });

  ipcMain.handle(IpcChannels.OPEN_EXTERNAL, async (_e, url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      await shell.openExternal(url);
      return;
    }
    if (url.startsWith('show-file:')) {
      const filePath = url.slice('show-file:'.length);
      if (filePath.startsWith('/') || /^[A-Za-z]:\\/.test(filePath)) {
        shell.showItemInFolder(filePath);
      }
    }
  });

  ipcMain.handle(IpcChannels.GET_TAB_STATE, (event, tabId: string) => {
    return getViews(event.sender)?.getTabSnapshot(tabId) ?? null;
  });

  ipcMain.handle(IpcChannels.SAVE_SESSION, (_e, snapshot: SessionSnapshot) => {
    saveSession(snapshot);
  });

  ipcMain.handle(IpcChannels.LOAD_SESSION, () => {
    return loadSession();
  });

  ipcMain.handle(IpcChannels.SET_SIDEBAR_OVERLAY, (event, visible: boolean, width?: number) => {
    const win = windowOwning(event.sender);
    if (win) setSidebarOverlayVisible(win, Boolean(visible), typeof width === 'number' ? width : undefined);
  });

  ipcMain.handle(IpcChannels.SET_SIDEBAR_HOT, (event, extra: number) => {
    const win = windowOwning(event.sender);
    if (!win || event.sender.id !== win.webContents.id || typeof extra !== 'number') return;
    setSidebarHotExtra(win, extra);
  });

  ipcMain.handle(IpcChannels.GET_DEVICE_ACCENT, () => readDeviceAccent());

  ipcMain.handle(
    IpcChannels.SET_CHROME_COLOR,
    (event, payload: {
      surface0?: string;
      surface1?: string;
      frameInset?: number;
      transparent?: boolean;
    }) => {
      const hex = /^#[0-9a-fA-F]{6}$/;
      const win = windowOwning(event.sender);
      const solid =
        payload.surface0 && hex.test(payload.surface0) ? payload.surface0 : '#101010';
      if (win) {
        const glass = payload.transparent === true;
        applyWindowGlass(win, glass, solid);
        setSidebarOverlayGlass(win, glass);
      }
      if (payload.surface1 && hex.test(payload.surface1) && win) {
        setSidebarOverlayColor(win, payload.surface1);
        setChromeOverlayColor(win, payload.surface1);
      }
      if (win && typeof payload.frameInset === 'number') {
        setWindowFrameInset(win, payload.frameInset);
        const radius = payload.frameInset > 0 ? 16 : 0;
        getViews(event.sender)?.setFrameChrome(payload.frameInset, radius);
      }
    },
  );

  ipcMain.handle(IpcChannels.LIST_EXTENSIONS, () => listExtensions());
  ipcMain.handle(IpcChannels.ADBLOCK_STATE, (_event, pageUrl?: string) =>
    adblockState(typeof pageUrl === 'string' ? pageUrl : ''),
  );
  ipcMain.handle(IpcChannels.ADBLOCK_SET, (_event, enabled: boolean) => setAdblockEnabled(enabled === true));

  ipcMain.handle(IpcChannels.INSTALL_EXTENSION, async (event, source: string) => {
    if (typeof source !== 'string') return { ok: false, error: 'Paste a Chrome Web Store link or the extension ID.' };
    const result = await installExtension(source);
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.LOAD_UNPACKED_EXTENSION, async (event) => {
    const result = await loadUnpackedExtension();
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.REMOVE_EXTENSION, (event, id: string) => {
    if (typeof id !== 'string') return { ok: false, error: 'Extension not found.' };
    const result = removeInstalledExtension(id);
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.SET_EXTENSION_ENABLED, async (event, id: string, enabled: boolean) => {
    if (typeof id !== 'string') return { ok: false, error: 'Extension not found.' };
    const result = await setExtensionEnabled(id, Boolean(enabled));
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.OPEN_EXTENSION, (event, id: string) => {
    if (typeof id !== 'string') return { ok: false, error: 'Extension not found.' };
    const page = getViews(event.sender)?.activePage();
    return openInstalledExtension(id, page?.id, page?.url);
  });

  ipcMain.handle(IpcChannels.CLOSE_EXTENSION_POPUP, () => {
    closeExtensionPopup();
  });

  ipcMain.handle(IpcChannels.SET_EXTENSION_PINNED, (event, id: string, pinned: boolean) => {
    if (typeof id !== 'string') return { ok: false, error: 'Extension not found.' };
    const result = setExtensionPinned(id, Boolean(pinned));
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.SET_PIN_NEW_EXTENSIONS, (_event, pinNew: boolean) => {
    return setPinNewExtensions(Boolean(pinNew));
  });

  ipcMain.handle(IpcChannels.UPDATE_EXTENSIONS, async (event) => {
    const result = await updateExtensions();
    if (result.ok) notifyExtensionsChanged(event.sender);
    return result;
  });

  ipcMain.handle(IpcChannels.PACK_EXTENSION, () => packExtension());

  ipcMain.handle(IpcChannels.INSPECT_EXTENSION, (_event, id: string) => {
    if (typeof id !== 'string') return { ok: false, error: 'Extension not found.' };
    return inspectExtension(id);
  });

  ipcMain.handle(IpcChannels.PAGE_MENU_ACTION, (event, command: PageMenuCommand) => {
    runActivePageMenu(command, (url) => {
      const win = windowOwning(event.sender);
      if (win && !win.isDestroyed()) win.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url });
    });
  });

  ipcMain.handle(IpcChannels.MOVE_TAB, (event, payload: { url?: string; title?: string }) => {
    const from = windowOwning(event.sender);
    if (!from || from.isDestroyed()) return false;
    const raw = typeof payload?.url === 'string' ? payload.url : '';
    const url = /^https?:\/\//i.test(raw) ? raw : '';
    const title = typeof payload?.title === 'string' ? payload.title : '';
    let fromIncognito = false;
    try {
      fromIncognito = new URL(from.webContents.getURL()).searchParams.get('incognito') === '1';
    } catch {
      fromIncognito = from.webContents.getURL().includes('incognito=1');
    }
    const others = windowsMatching(fromIncognito, from.id);
    const target = others.find((win) => win.isFocused()) ?? others[0];
    if (!target) {
      // No other window yet — open one for this tab (home becomes a blank window).
      openWindow(fromIncognito, url || undefined);
      return true;
    }
    const deliver = () => {
      if (target.isDestroyed()) return;
      target.webContents.send(IpcChannels.TAB_MOVED, { url, title });
    };
    if (target.webContents.isLoading()) target.webContents.once('did-finish-load', deliver);
    else deliver();
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
    return true;
  });

  ipcMain.handle(IpcChannels.OPEN_WINDOW, (_event, incognito: boolean, openUrl?: string) => {
    const url =
      typeof openUrl === 'string' && /^https?:\/\//i.test(openUrl) ? openUrl : undefined;
    openWindow(Boolean(incognito), url);
  });

  ipcMain.handle(IpcChannels.WINDOW_ID, (event) => {
    return windowOwning(event.sender)?.id ?? 0;
  });

  ipcMain.handle(
    IpcChannels.TAB_DRAG_OFFER,
    (
      event,
      payload: {
        tabId?: string;
        url?: string;
        title?: string;
        windowId?: number;
        favicon?: string | null;
      },
    ) => {
      const target = windowOwning(event.sender);
      const sourceId = typeof payload?.windowId === 'number' ? payload.windowId : 0;
      const tabId = typeof payload?.tabId === 'string' ? payload.tabId : '';
      if (!target || !tabId || !sourceId || sourceId === target.id) return false;
      const source = BrowserWindow.fromId(sourceId);
      if (!source || source.isDestroyed()) return false;
      const raw = typeof payload.url === 'string' ? payload.url : '';
      const url = /^https?:\/\//i.test(raw) ? raw : '';
      const title = typeof payload.title === 'string' ? payload.title : '';
      const deliver = () => {
        if (target.isDestroyed()) return;
        target.webContents.send(IpcChannels.TAB_MOVED, { url, title });
      };
      if (target.webContents.isLoading()) target.webContents.once('did-finish-load', deliver);
      else deliver();
      source.webContents.send(IpcChannels.TAB_DRAG_CLOSE, { tabId });
      if (target.isMinimized()) target.restore();
      target.show();
      target.focus();
      return true;
    },
  );

  ipcMain.handle(IpcChannels.SET_AUDIO_MUTED, (event, tabId: string, muted: boolean) => {
    if (typeof tabId !== 'string') return;
    getViews(event.sender)?.setAudioMuted(tabId, Boolean(muted));
  });

  ipcMain.handle(IpcChannels.PAGE_COMMAND, async (event, command: PageCommand) => {
    const views = getViews(event.sender);
    const win = windowOwning(event.sender);
    if (!views) return;
    const tabId = command.tabId ?? '';
    const shellPage = event.sender;
    if (command.action === 'zoom-in') return views.zoom(tabId, 'in');
    if (command.action === 'zoom-out') return views.zoom(tabId, 'out');
    if (command.action === 'zoom-reset') return views.zoom(tabId, 'reset');
    if (command.action === 'zoom-get') return views.zoomFactor(tabId);
    if (command.action === 'find') {
      if (!views.find(tabId, command.text ?? '', { findNext: command.findNext, forward: command.forward })) {
        const text = command.text ?? '';
        if (text) await shellPage.executeJavaScript(`window.find(${JSON.stringify(text)})`);
        else await shellPage.executeJavaScript('window.getSelection()?.removeAllRanges()');
      }
      return;
    }
    if (command.action === 'find-stop') {
      if (!views.stopFind(tabId)) {
        await shellPage.executeJavaScript('window.getSelection()?.removeAllRanges()');
      }
      return;
    }
    if (command.action === 'print') {
      if (!views.print(tabId)) shellPage.print();
      return;
    }
    if (command.action === 'save') {
      await views.savePage(tabId);
      return;
    }
    if (command.action === 'devtools') views.toggleDevTools(command.tabId, shellPage);
    if (command.action === 'fullscreen' && win) win.setFullScreen(!win.isFullScreen());
  });

  ipcMain.handle(
    IpcChannels.CLEAR_BROWSING_DATA,
    async (event, options: { cookies: boolean; cache: boolean }) => {
      await getViews(event.sender)?.clearBrowsingData(options);
    },
  );

  ipcMain.handle(IpcChannels.GET_SITE_INFO, (event, url: string) => {
    return describeSite(event.sender.session, url);
  });

  ipcMain.handle(IpcChannels.CLEAR_SITE_DATA, async (event, origin: string) => {
    await clearSite(event.sender.session, origin);
  });

  ipcMain.handle(
    IpcChannels.SET_SITE_PERMISSIONS,
    (event, list: Array<SitePermission & { origin: string }>) => {
      setSitePermissions(event.sender.session, Array.isArray(list) ? list : []);
    },
  );

  ipcMain.on(
    IpcChannels.SIDEBAR_EDGE,
    (event, phase: SidebarEdgePhase) => {
      const win = windowOwning(event.sender) ?? BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
      if (!win || event.sender.id === win.webContents.id) return;
      win.webContents.send(IpcChannels.SIDEBAR_EDGE, phase);
    },
  );

  ipcMain.on(IpcChannels.SIDEBAR_STATE, (event, snapshot: SidebarSnapshot) => {
    const win = windowOwning(event.sender);
    if (!win || event.sender.id !== win.webContents.id) return;
    sendSidebarState(win, snapshot);
  });

  ipcMain.on(IpcChannels.SIDEBAR_ACTION, (event, action: SidebarAction) => {
    const win = windowOwning(event.sender);
    if (!win || event.sender.id === win.webContents.id) return;
    win.webContents.send(IpcChannels.SIDEBAR_ACTION, action);
  });

  ipcMain.handle(IpcChannels.PLACE_CHROME, (event, request: ChromeOverlayPlace) => {
    const win = windowOwning(event.sender);
    if (win) placeChromeOverlay(win, request);
  });

  ipcMain.on(IpcChannels.CHROME_STATE, (event, snapshot: ChromeSnapshot) => {
    const win = windowOwning(event.sender);
    if (!win || event.sender.id !== win.webContents.id) return;
    sendChromeState(win, snapshot);
  });

  ipcMain.on(IpcChannels.CHROME_ACTION, (event, action: ChromeAction) => {
    const win = windowOwning(event.sender);
    if (!win || event.sender.id === win.webContents.id) return;
    win.webContents.send(IpcChannels.CHROME_ACTION, action);
  });
}

export function wireViewEvents(
  views: ViewManager,
  getWindow: () => BrowserWindow | null,
): void {
  views.setUpdateListener((event) => {
    const win = getWindow();
    win?.webContents.send(IpcChannels.TAB_UPDATED, event);
  });

  views.setNewWindowListener((url) => {
    const win = getWindow();
    win?.webContents.send(IpcChannels.NEW_WINDOW_REQUEST, { url });
  });

  views.setDiscardListener((tabId) => {
    const win = getWindow();
    win?.webContents.send(IpcChannels.TAB_DISCARDED, tabId);
  });
}

const downloadSessions = new WeakSet<Session>();

export function registerDownloadHandler(
  ses: Session,
  getWindow: () => BrowserWindow | null,
): void {
  if (downloadSessions.has(ses)) return;
  downloadSessions.add(ses);
  ses.on('will-download', (_event, item, webContents) => {
    if (!consumeAskWhere(webContents)) {
      item.setSavePath(downloadPath(item.getFilename() || 'download'));
    }
    const id = `${Date.now()}-${item.getFilename()}`;

    const emit = (state: 'progressing' | 'completed' | 'cancelled' | 'interrupted') => {
      const owner = BrowserWindow.fromWebContents(webContents) ?? getWindow();
      if (!owner || owner.isDestroyed()) return;
      owner.webContents.send(IpcChannels.DOWNLOAD_UPDATED, {
        id,
        filename: item.getFilename(),
        url: item.getURL(),
        state,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        savePath: item.getSavePath() || undefined,
      });
    };

    emit('progressing');
    item.on('updated', (_e, state) => {
      if (state === 'progressing') emit('progressing');
      if (state === 'interrupted') emit('interrupted');
    });
    item.once('done', (_e, state) => {
      if (state === 'completed') emit('completed');
      else if (state === 'cancelled') emit('cancelled');
      else emit('interrupted');
    });
  });
}

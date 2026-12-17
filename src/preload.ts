import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IpcChannels } from './shared/channels';
import type { ShortcutId } from './shared/shortcuts';
import type { TokenSite } from './shared/domain-check';
import type { AdblockState, ExtensionCatalog, ExtensionResult } from './shared/extensions';
import type {
  ChromeAction,
  ChromeOverlayPlace,
  ChromeSnapshot,
  DownloadEvent,
  PageMenuCommand,
  PageMenuState,
  SitePermission,
  SiteSecurity,
  PageCommand,
  SessionSnapshot,
  SidebarAction,
  SidebarEdgePhase,
  SidebarSnapshot,
  SplitLayout,
  TabNavigationEvent,
} from './shared/types';

export interface KairoBrowserApi {
  createTab: (
    tabId: string,
    url: string,
  ) => Promise<TabNavigationEvent | null>;
  destroyTab: (tabId: string) => Promise<void>;
  navigate: (tabId: string, url: string) => Promise<void>;
  goBack: (tabId: string) => Promise<void>;
  goForward: (tabId: string) => Promise<void>;
  reload: (tabId: string, hard?: boolean) => Promise<void>;
  setAudioMuted: (tabId: string, muted: boolean) => Promise<void>;
  stop: (tabId: string) => Promise<void>;
  setLayout: (layout: SplitLayout) => Promise<void>;
  armSplitDrag: (active: boolean) => void;
  onSplitDragPoint: (cb: (point: { x: number; y: number; up: boolean }) => void) => () => void;
  captureTab: (tabId: string) => Promise<string | null>;
  setChromeHold: (hold: boolean, epoch: number) => Promise<void>;
  focusTab: (tabId: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  tokenDescription: (mint: string) => Promise<string | null>;
  tokenSite: (mint: string) => Promise<TokenSite | null>;
  getTabState: (tabId: string) => Promise<TabNavigationEvent | null>;
  saveSession: (snapshot: SessionSnapshot) => Promise<void>;
  loadSession: () => Promise<SessionSnapshot | null>;
  setSidebarOverlay: (visible: boolean, width?: number) => Promise<void>;
  setSidebarHotExtra: (extra: number) => Promise<void>;
  getDeviceAccent: () => Promise<string>;
  setChromeColor: (
    surface0: string,
    surface1: string,
    frameInset?: number,
    transparent?: boolean,
  ) => Promise<void>;
  openWindow: (incognito: boolean, url?: string) => Promise<void>;
  pageCommand: (command: PageCommand) => Promise<number | void>;
  clearBrowsingData: (options: { cookies: boolean; cache: boolean }) => Promise<void>;
  getSiteInfo: (url: string) => Promise<SiteSecurity | null>;
  clearSiteData: (origin: string) => Promise<void>;
  setSitePermissions: (list: Array<SitePermission & { origin: string }>) => Promise<void>;
  listExtensions: () => Promise<ExtensionCatalog>;
  adblockState: (pageUrl?: string) => Promise<AdblockState>;
  setAdblockEnabled: (enabled: boolean) => Promise<AdblockState>;
  installExtension: (source: string) => Promise<ExtensionResult>;
  loadUnpackedExtension: () => Promise<ExtensionResult>;
  removeExtension: (id: string) => Promise<ExtensionResult>;
  setExtensionEnabled: (id: string, enabled: boolean) => Promise<ExtensionResult>;
  setExtensionPinned: (id: string, pinned: boolean) => Promise<ExtensionResult>;
  setPinNewExtensions: (pinNew: boolean) => Promise<ExtensionCatalog>;
  updateExtensions: () => Promise<ExtensionResult>;
  packExtension: () => Promise<ExtensionResult>;
  inspectExtension: (id: string) => Promise<ExtensionResult>;
  openExtension: (id: string) => Promise<ExtensionResult>;
  closeExtensionPopup: () => Promise<void>;
  publishSidebarState: (snapshot: SidebarSnapshot) => void;
  sendSidebarAction: (action: SidebarAction) => void;
  placeChromeOverlay: (request: ChromeOverlayPlace) => Promise<void>;
  publishChromeState: (snapshot: ChromeSnapshot) => void;
  sendChromeAction: (action: ChromeAction) => void;
  onChromeState: (cb: (snapshot: ChromeSnapshot) => void) => () => void;
  onChromeAction: (cb: (action: ChromeAction) => void) => () => void;
  onChromeDismiss: (cb: () => void) => () => void;
  onSidebarAction: (cb: (action: SidebarAction) => void) => () => void;
  onSidebarState: (cb: (snapshot: SidebarSnapshot) => void) => () => void;
  onSidebarEdge: (cb: (phase: SidebarEdgePhase) => void) => () => void;
  onTabUpdated: (cb: (event: TabNavigationEvent) => void) => () => void;
  onTabDiscarded: (cb: (tabId: string) => void) => () => void;
  onDownloadUpdated: (cb: (event: DownloadEvent) => void) => () => void;
  onNewWindowRequest: (cb: (url: string) => void) => () => void;
  onPageMenu: (cb: (menu: PageMenuState) => void) => () => void;
  runPageMenu: (command: PageMenuCommand) => Promise<void>;
  onExtensionCloseTab: (cb: (tabId: string) => void) => () => void;
  onShortcut: (cb: (id: ShortcutId) => void) => () => void;
  moveTabToWindow: (payload: { url: string; title: string }) => Promise<boolean>;
  onTabMoved: (cb: (payload: { url: string; title: string }) => void) => () => void;
  getWindowId: () => Promise<number>;
  offerTabDrag: (payload: {
    tabId: string;
    url: string;
    title: string;
    windowId: number;
    favicon?: string | null;
  }) => Promise<boolean>;
  onTabDragClose: (cb: (tabId: string) => void) => () => void;
  platform: NodeJS.Platform;
}

const api: KairoBrowserApi = {
  createTab: (tabId, url) =>
    ipcRenderer.invoke(IpcChannels.CREATE_TAB, { tabId, url }),
  destroyTab: (tabId) => ipcRenderer.invoke(IpcChannels.DESTROY_TAB, tabId),
  navigate: (tabId, url) =>
    ipcRenderer.invoke(IpcChannels.NAVIGATE, { tabId, url }),
  goBack: (tabId) => ipcRenderer.invoke(IpcChannels.GO_BACK, tabId),
  goForward: (tabId) => ipcRenderer.invoke(IpcChannels.GO_FORWARD, tabId),
  reload: (tabId, hard = false) =>
    ipcRenderer.invoke(IpcChannels.RELOAD, { tabId, hard }),
  setAudioMuted: (tabId, muted) =>
    ipcRenderer.invoke(IpcChannels.SET_AUDIO_MUTED, tabId, muted),
  stop: (tabId) => ipcRenderer.invoke(IpcChannels.STOP, tabId),
  setLayout: (layout) => ipcRenderer.invoke(IpcChannels.SET_LAYOUT, layout),
  armSplitDrag: (active) => ipcRenderer.send(IpcChannels.SPLIT_DRAG, active),
  onSplitDragPoint: (cb) => {
    const handler = (_event: IpcRendererEvent, point: { x: number; y: number; up: boolean }) => cb(point);
    ipcRenderer.on(IpcChannels.SPLIT_DRAG_POINT, handler);
    return () => ipcRenderer.removeListener(IpcChannels.SPLIT_DRAG_POINT, handler);
  },
  captureTab: (tabId) => ipcRenderer.invoke(IpcChannels.CAPTURE_TAB, tabId),
  setChromeHold: (hold, epoch) =>
    ipcRenderer.invoke(IpcChannels.SET_CHROME_HOLD, hold, epoch),
  focusTab: (tabId) => ipcRenderer.invoke(IpcChannels.FOCUS_TAB, tabId),
  openExternal: (url) => ipcRenderer.invoke(IpcChannels.OPEN_EXTERNAL, url),
  tokenDescription: (mint) => ipcRenderer.invoke(IpcChannels.TOKEN_DESCRIPTION, mint),
  tokenSite: (mint) => ipcRenderer.invoke(IpcChannels.TOKEN_SITE, mint),
  getTabState: (tabId) => ipcRenderer.invoke(IpcChannels.GET_TAB_STATE, tabId),
  saveSession: (snapshot) =>
    ipcRenderer.invoke(IpcChannels.SAVE_SESSION, snapshot),
  loadSession: () => ipcRenderer.invoke(IpcChannels.LOAD_SESSION),
  setSidebarOverlay: (visible, width) =>
    ipcRenderer.invoke(IpcChannels.SET_SIDEBAR_OVERLAY, visible, width),
  setSidebarHotExtra: (extra) => ipcRenderer.invoke(IpcChannels.SET_SIDEBAR_HOT, extra),
  getDeviceAccent: () => ipcRenderer.invoke(IpcChannels.GET_DEVICE_ACCENT),
  setChromeColor: (surface0, surface1, frameInset = 0, transparent = false) =>
    ipcRenderer.invoke(IpcChannels.SET_CHROME_COLOR, {
      surface0,
      surface1,
      frameInset,
      transparent,
    }),
  openWindow: (incognito, url) => ipcRenderer.invoke(IpcChannels.OPEN_WINDOW, incognito, url),
  pageCommand: (command) => ipcRenderer.invoke(IpcChannels.PAGE_COMMAND, command),
  clearBrowsingData: (options) =>
    ipcRenderer.invoke(IpcChannels.CLEAR_BROWSING_DATA, options),
  getSiteInfo: (url) => ipcRenderer.invoke(IpcChannels.GET_SITE_INFO, url),
  clearSiteData: (origin) => ipcRenderer.invoke(IpcChannels.CLEAR_SITE_DATA, origin),
  setSitePermissions: (list) => ipcRenderer.invoke(IpcChannels.SET_SITE_PERMISSIONS, list),
  listExtensions: () => ipcRenderer.invoke(IpcChannels.LIST_EXTENSIONS),
  adblockState: (pageUrl) => ipcRenderer.invoke(IpcChannels.ADBLOCK_STATE, pageUrl),
  setAdblockEnabled: (enabled) => ipcRenderer.invoke(IpcChannels.ADBLOCK_SET, enabled),
  installExtension: (source) => ipcRenderer.invoke(IpcChannels.INSTALL_EXTENSION, source),
  loadUnpackedExtension: () => ipcRenderer.invoke(IpcChannels.LOAD_UNPACKED_EXTENSION),
  removeExtension: (id) => ipcRenderer.invoke(IpcChannels.REMOVE_EXTENSION, id),
  setExtensionEnabled: (id, enabled) =>
    ipcRenderer.invoke(IpcChannels.SET_EXTENSION_ENABLED, id, enabled),
  openExtension: (id) => ipcRenderer.invoke(IpcChannels.OPEN_EXTENSION, id),
  closeExtensionPopup: () => ipcRenderer.invoke(IpcChannels.CLOSE_EXTENSION_POPUP),
  setExtensionPinned: (id, pinned) => ipcRenderer.invoke(IpcChannels.SET_EXTENSION_PINNED, id, pinned),
  setPinNewExtensions: (pinNew) => ipcRenderer.invoke(IpcChannels.SET_PIN_NEW_EXTENSIONS, pinNew),
  updateExtensions: () => ipcRenderer.invoke(IpcChannels.UPDATE_EXTENSIONS),
  packExtension: () => ipcRenderer.invoke(IpcChannels.PACK_EXTENSION),
  inspectExtension: (id) => ipcRenderer.invoke(IpcChannels.INSPECT_EXTENSION, id),
  publishSidebarState: (snapshot) =>
    ipcRenderer.send(IpcChannels.SIDEBAR_STATE, snapshot),
  sendSidebarAction: (action) =>
    ipcRenderer.send(IpcChannels.SIDEBAR_ACTION, action),
  placeChromeOverlay: (request) => ipcRenderer.invoke(IpcChannels.PLACE_CHROME, request),
  publishChromeState: (snapshot) => ipcRenderer.send(IpcChannels.CHROME_STATE, snapshot),
  sendChromeAction: (action) => ipcRenderer.send(IpcChannels.CHROME_ACTION, action),
  onChromeState: (cb) => {
    const handler = (_: IpcRendererEvent, snapshot: ChromeSnapshot) => cb(snapshot);
    ipcRenderer.on(IpcChannels.CHROME_STATE, handler);
    return () => ipcRenderer.removeListener(IpcChannels.CHROME_STATE, handler);
  },
  onChromeAction: (cb) => {
    const handler = (_: IpcRendererEvent, action: ChromeAction) => cb(action);
    ipcRenderer.on(IpcChannels.CHROME_ACTION, handler);
    return () => ipcRenderer.removeListener(IpcChannels.CHROME_ACTION, handler);
  },
  onChromeDismiss: (cb) => {
    const handler = () => cb();
    ipcRenderer.on(IpcChannels.CHROME_DISMISS, handler);
    return () => ipcRenderer.removeListener(IpcChannels.CHROME_DISMISS, handler);
  },

  onSidebarAction: (cb) => {
    const handler = (_: IpcRendererEvent, action: SidebarAction) => cb(action);
    ipcRenderer.on(IpcChannels.SIDEBAR_ACTION, handler);
    return () => ipcRenderer.removeListener(IpcChannels.SIDEBAR_ACTION, handler);
  },

  onSidebarState: (cb) => {
    const handler = (_: IpcRendererEvent, snapshot: SidebarSnapshot) =>
      cb(snapshot);
    ipcRenderer.on(IpcChannels.SIDEBAR_STATE, handler);
    return () => ipcRenderer.removeListener(IpcChannels.SIDEBAR_STATE, handler);
  },

  onSidebarEdge: (cb) => {
    const handler = (_: IpcRendererEvent, phase: SidebarEdgePhase) => cb(phase);
    ipcRenderer.on(IpcChannels.SIDEBAR_EDGE, handler);
    return () => ipcRenderer.removeListener(IpcChannels.SIDEBAR_EDGE, handler);
  },

  onTabUpdated: (cb) => {
    const handler = (_: IpcRendererEvent, event: TabNavigationEvent) => cb(event);
    ipcRenderer.on(IpcChannels.TAB_UPDATED, handler);
    return () => ipcRenderer.removeListener(IpcChannels.TAB_UPDATED, handler);
  },

  onTabDiscarded: (cb) => {
    const handler = (_: IpcRendererEvent, tabId: string) => cb(tabId);
    ipcRenderer.on(IpcChannels.TAB_DISCARDED, handler);
    return () => ipcRenderer.removeListener(IpcChannels.TAB_DISCARDED, handler);
  },

  onDownloadUpdated: (cb) => {
    const handler = (_: IpcRendererEvent, event: DownloadEvent) => cb(event);
    ipcRenderer.on(IpcChannels.DOWNLOAD_UPDATED, handler);
    return () =>
      ipcRenderer.removeListener(IpcChannels.DOWNLOAD_UPDATED, handler);
  },

  onNewWindowRequest: (cb) => {
    const handler = (_: IpcRendererEvent, payload: { url: string }) =>
      cb(payload.url);
    ipcRenderer.on(IpcChannels.NEW_WINDOW_REQUEST, handler);
    return () =>
      ipcRenderer.removeListener(IpcChannels.NEW_WINDOW_REQUEST, handler);
  },

  onPageMenu: (cb) => {
    const handler = (_: IpcRendererEvent, menu: PageMenuState) => cb(menu);
    ipcRenderer.on(IpcChannels.PAGE_MENU, handler);
    return () => ipcRenderer.removeListener(IpcChannels.PAGE_MENU, handler);
  },

  runPageMenu: (command) => ipcRenderer.invoke(IpcChannels.PAGE_MENU_ACTION, command),

  onExtensionCloseTab: (cb) => {
    const handler = (_: IpcRendererEvent, tabId: string) => cb(tabId);
    ipcRenderer.on(IpcChannels.EXTENSION_CLOSE_TAB, handler);
    return () => ipcRenderer.removeListener(IpcChannels.EXTENSION_CLOSE_TAB, handler);
  },

  onShortcut: (cb) => {
    const handler = (_: IpcRendererEvent, id: ShortcutId) => cb(id);
    ipcRenderer.on(IpcChannels.SHORTCUT, handler);
    return () => ipcRenderer.removeListener(IpcChannels.SHORTCUT, handler);
  },

  moveTabToWindow: (payload) => ipcRenderer.invoke(IpcChannels.MOVE_TAB, payload),

  onTabMoved: (cb) => {
    const handler = (_: IpcRendererEvent, payload: { url: string; title: string }) => cb(payload);
    ipcRenderer.on(IpcChannels.TAB_MOVED, handler);
    return () => ipcRenderer.removeListener(IpcChannels.TAB_MOVED, handler);
  },

  getWindowId: () => ipcRenderer.invoke(IpcChannels.WINDOW_ID),

  offerTabDrag: (payload) => ipcRenderer.invoke(IpcChannels.TAB_DRAG_OFFER, payload),

  onTabDragClose: (cb) => {
    const handler = (_: IpcRendererEvent, payload: { tabId?: string }) => {
      if (typeof payload?.tabId === 'string') cb(payload.tabId);
    };
    ipcRenderer.on(IpcChannels.TAB_DRAG_CLOSE, handler);
    return () => ipcRenderer.removeListener(IpcChannels.TAB_DRAG_CLOSE, handler);
  },

  platform: process.platform,
};

contextBridge.exposeInMainWorld('kairoBrowser', api);

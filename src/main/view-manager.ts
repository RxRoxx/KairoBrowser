import {
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  session,
  webContents,
  WebContentsView,
  type BrowserWindowConstructorOptions,
  type HandlerDetails,
  type Rectangle,
  type Session,
  type WebContents,
} from 'electron';
import path from 'node:path';
import { attachNavigationGuards, getSecureWebPreferences } from './security';
import { armWebStore, chromeUserAgent, claimWebStoreNavigation, ensureWebStore, finishWebStore, injectWebStore, isGoogleSignIn, isWebStore, presentFor, presentGoogle, releaseIdentity, releaseWebStore, userAgentFor } from './webstore';
import { raiseChromeOverlay } from './chrome-overlay';
import {
  completeExtensionRedirect,
  raiseExtensionAuth,
  raiseExtensionPopup,
  raiseExtensionSidePanel,
} from './extension-popup';
import { syncExtensionPage } from './extensions';
import { publishExtensionHost, publishExtensionHostNow } from './extension-host';
import { noteSidebarPointer, raiseSidebarOverlay } from './sidebar-overlay';
import { askWhereNext, downloadPath } from './download-path';
import { IpcChannels } from '../shared/channels';
import type { PageMenuCommand, PageMenuState } from '../shared/types';
import {
  paneBounds,
  type ContentBounds,
  type SplitLayout,
  type TabNavigationEvent,
} from '../shared/types';

type TabUpdateListener = (event: TabNavigationEvent) => void;
type NewWindowListener = (url: string) => void;
type EdgeListener = (phase: 'enter' | 'away') => void;
type DiscardListener = (tabId: string) => void;

const EDGE_PROBE = `(() => {
  if (window.__kairoBrowserEdge) return;
  window.__kairoBrowserEdge = true;
  let zone = '';
  document.addEventListener('mousemove', (event) => {
    const next = event.clientX <= 4 ? 'enter' : 'away';
    if (next === zone) return;
    zone = next;
    console.info('kairobrowser-edge:' + next);
  }, true);
})()`;

const DISMISS_PROBE = `(() => {
  if (window.__kairoBrowserDismiss) return;
  window.__kairoBrowserDismiss = true;
  document.addEventListener('pointerdown', () => {
    console.info('kairobrowser-dismiss');
  }, true);
})()`;

const scrollbarKeys = new WeakMap<WebContents, string>();

/** Thin overlay scrollbar for pages, including search results. */
const PAGE_SCROLLBAR_CSS = `
html, body {
  scrollbar-width: thin;
  scrollbar-color: rgba(150, 150, 150, 0.45) transparent;
}
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track,
::-webkit-scrollbar-corner {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(150, 150, 150, 0.4);
  border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(150, 150, 150, 0.7);
}
`;

interface ManagedView {
  id: string;
  view: WebContentsView;
  favicon: string | null;
}

function isPageUrl(url: string): boolean {
  return (
    url === 'about:blank' ||
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('chrome-extension://')
  );
}

function clampPopup(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = raw ? Number(raw) : fallback;
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function pickFavicon(favicons: string[]): string | null {
  const list = favicons.filter((url) => typeof url === 'string' && url.length > 0);
  const raster = list.find((url) =>
    /^(?:data:image\/(?:png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon))|\.(?:png|jpe?g|webp|gif|ico)(?:$|[?#])/i.test(url),
  );
  return raster ?? list.find((url) => !/^data:image\/svg/i.test(url)) ?? list[0] ?? null;
}

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

const pageTargets = new WeakMap<WebContents, Electron.ContextMenuParams>();
let pageMenuWebContents: WebContents | null = null;

function showPageMenu(
  wc: WebContents,
  params: Electron.ContextMenuParams,
  parent: BrowserWindow | null,
  originX: number,
  originY: number,
): void {
  if (!parent || parent.isDestroyed()) return;
  pageTargets.set(wc, params);
  pageMenuWebContents = wc;
  const http = (url: string) => /^https?:\/\//i.test(url);
  const menu: PageMenuState = {
    x: originX + params.x,
    y: originY + params.y,
    image: params.mediaType === 'image' && Boolean(params.srcURL),
    link: http(params.linkURL),
    editable: params.isEditable,
    selection: Boolean(params.selectionText.trim()) && !params.isEditable,
    canGoBack: wc.navigationHistory.canGoBack(),
    canGoForward: wc.navigationHistory.canGoForward(),
    canCut: params.editFlags.canCut,
    canCopy: params.editFlags.canCopy,
    canPaste: params.editFlags.canPaste,
    canSaveImage: http(params.srcURL),
  };
  const [width, height] = parent.getContentSize();
  menu.x = Math.max(8, Math.min(menu.x, width - 260));
  menu.y = Math.max(8, Math.min(menu.y, height - 280));
  parent.webContents.send(IpcChannels.PAGE_MENU, menu);
}

export function runActivePageMenu(command: PageMenuCommand, openLink: (url: string) => void): void {
  if (!pageMenuWebContents || pageMenuWebContents.isDestroyed()) return;
  runPageMenu(pageMenuWebContents, command, openLink);
}

function runPageMenu(wc: WebContents, command: PageMenuCommand, openLink: (url: string) => void): void {
  if (wc.isDestroyed()) return;
  const params = pageTargets.get(wc);
  const http = (url: string) => /^https?:\/\//i.test(url);
  if (command === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  if (command === 'reload') wc.reload();
  if (command === 'print') wc.print();
  if (command === 'inspect' && params) wc.inspectElement(params.x, params.y);
  if (command === 'source') openLink(`view-source:${wc.getURL()}`);
  if (command === 'save') {
    const title = (wc.getTitle() || 'page').replace(/[/\\?%*:|"<>]/g, ' ').trim().slice(0, 80) || 'page';
    void wc.savePage(downloadPath(`${title}.html`), 'HTMLComplete');
  }
  if (command === 'cut') wc.cut();
  if (command === 'copy') wc.copy();
  if (command === 'paste') wc.paste();
  if (command === 'copy-selection' && params?.selectionText) clipboard.writeText(params.selectionText);
  if (!params) return;
  if (command === 'open-link' && http(params.linkURL)) openLink(params.linkURL);
  if (command === 'copy-link' && params.linkURL) clipboard.writeText(params.linkURL);
  if (command === 'open-image' && http(params.srcURL)) openLink(params.srcURL);
  if (command === 'save-image' && http(params.srcURL)) {
    askWhereNext(wc);
    void wc.downloadURL(params.srcURL);
  }
  if (command === 'copy-image') wc.copyImageAt(params.x, params.y);
  if (command === 'copy-image-address' && params.srcURL) clipboard.writeText(params.srcURL);
}
const googlePresented = new WeakSet<WebContents>();
const handedOff = new WeakMap<WebContents, string>();

/**
 * Electron cannot freeze RAM the way Helium/Chromium does — each WebContentsView
 * keeps a full renderer. Hibernate background tabs after they stay off-screen
 * (Helium Memory Saver), but never while they are playing audio.
 */
const HIBERNATE_AFTER_MS = 3 * 60 * 1000;

function nudgePage(wc: WebContents): void {
  if (wc.isDestroyed()) return;
  wc.invalidate();
}

export class ViewManager {
  private views = new Map<string, ManagedView>();
  private window: BrowserWindow | null = null;
  private onUpdate: TabUpdateListener | null = null;
  private onNewWindow: NewWindowListener | null = null;
  private onEdge: EdgeListener | null = null;
  private onDismiss: (() => void) | null = null;
  private onDiscard: DiscardListener | null = null;
  private attachedIds = new Set<string>();
  private parkedIds = new Set<string>();
  private playingIds = new Set<string>();
  private discardTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private mru: string[] = [];
  private pageLoading = new Map<string, boolean>();
  /** Clips guest pages to the Round card; 0 = sharp. */
  private frameRadius = 0;
  private frameInset = 0;
  constructor(private ses: Session = session.defaultSession) {
    ipcMain.on(IpcChannels.GUEST_MEDIA, (event, live: unknown) => {
      const tabId = this.tabIdForWebContents(event.sender);
      if (!tabId) return;
      if (live === true) {
        this.markPlaying(tabId);
        if (!event.sender.isDestroyed()) event.sender.setBackgroundThrottling(false);
        if (!this.attachedIds.has(tabId)) this.park(tabId, { keepAudio: true });
      } else {
        this.playingIds.delete(tabId);
        if (this.parkedIds.has(tabId)) this.park(tabId);
      }
      this.emitUpdate(tabId);
    });
  }

  private tabIdForWebContents(contents: WebContents): string | null {
    for (const [tabId, managed] of this.views) {
      if (managed.view.webContents === contents) return tabId;
    }
    return null;
  }

  attachWindow(win: BrowserWindow): void {
    this.window = win;
  }

  /** Match Customize → Round: clip page views to the card corners. */
  setFrameChrome(inset: number, radius: number): void {
    this.frameInset = Math.max(0, Math.round(inset));
    this.frameRadius = Math.max(0, Math.round(radius));
    for (const managed of this.views.values()) {
      this.applyFrameRadius(managed.view, managed.view.getBounds());
    }
  }

  setUpdateListener(listener: TabUpdateListener): void {
    this.onUpdate = listener;
  }

  setNewWindowListener(listener: NewWindowListener): void {
    this.onNewWindow = listener;
  }

  setEdgeListener(listener: EdgeListener): void {
    this.onEdge = listener;
  }

  setDismissListener(listener: () => void): void {
    this.onDismiss = listener;
  }

  setDiscardListener(listener: DiscardListener): void {
    this.onDiscard = listener;
  }

  createTab(tabId: string, url: string): void {
    if (this.views.has(tabId) || !this.window) return;

    const view = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, 'guest-preload.cjs'),
        session: this.ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        backgroundThrottling: true,
      },
    });

    view.setBackgroundColor('#ffffff');
    view.setBorderRadius(this.frameRadius);
    view.webContents.setUserAgent(chromeUserAgent());
    armWebStore(view.webContents, url);
    attachNavigationGuards(view.webContents);
    this.bindViewEvents(tabId, view);

    view.webContents.setWindowOpenHandler((details) => this.openHandler(details));

    this.views.set(tabId, { id: tabId, view, favicon: null });
    if (this.lastLayout && (this.lastLayout.primaryTabId === tabId || this.lastLayout.secondaryTabId === tabId)) {
      this.applyLayout(this.lastLayout);
    }

    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('chrome-extension://')) {
      void this.loadGuest(view.webContents, url).catch(() => {
        this.emitUpdate(tabId);
      });
    }
    publishExtensionHost();
  }

  /** Login buttons call window.open and then read the result from that window. */
  private openHandler(
    details: HandlerDetails,
  ):
    | { action: 'deny' }
    | {
        action: 'allow';
        overrideBrowserWindowOptions: BrowserWindowConstructorOptions;
        createWindow: (options: BrowserWindowConstructorOptions) => WebContents;
      } {
    const url = details.url;
    const page =
      url === 'about:blank' ||
      url.startsWith('http://') ||
      url.startsWith('https://') ||
      url.startsWith('chrome-extension://');
    if (!page) return { action: 'deny' };

    if (this.shouldPopup(details)) {
      const size = this.popupBounds(details.features);
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          x: size.x,
          y: size.y,
          width: size.width,
          height: size.height,
          show: true,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: getSecureWebPreferences(path.join(__dirname, 'guest-preload.cjs'), this.ses),
        },
        createWindow: (options) => {
          const child = new BrowserWindow(options);
          child.setMenuBarVisibility(false);
          this.prepareAuthWindow(child, details);
          return child.webContents;
        },
      };
    }

    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('chrome-extension://')) {
      this.onNewWindow?.(url);
    }
    return { action: 'deny' };
  }

  private shouldPopup(details: HandlerDetails): boolean {
    if (details.disposition === 'new-window') return true;
    if (details.postBody) return true;
    if (!details.url || details.url === 'about:blank') return true;
    if (/(?:^|,)\s*(?:width|height|popup|innerWidth|innerHeight)\s*(?:=|,|$)/i.test(details.features || '')) return true;
    const name = details.frameName || '';
    return Boolean(name) && name !== '_blank' && name !== '_self' && name !== '_top' && name !== '_parent';
  }

  private popupBounds(features: string): { x: number; y: number; width: number; height: number } {
    const width = clampPopup(/width=(\d+)/i.exec(features)?.[1], 500, 360, 1100);
    const height = clampPopup(/height=(\d+)/i.exec(features)?.[1], 680, 420, 1000);
    const area = this.window && !this.window.isDestroyed() ? this.window.getBounds() : { x: 80, y: 80, width: 1280, height: 800 };
    return {
      x: Math.round(area.x + Math.max(0, (area.width - width) / 2)),
      y: Math.round(area.y + Math.max(0, (area.height - height) / 2)),
      width,
      height,
    };
  }

  private prepareAuthWindow(child: BrowserWindow, details: HandlerDetails): void {
    if (child.isDestroyed()) return;
    const wc = child.webContents;
    wc.setUserAgent(userAgentFor(details.url));
    let restarted = false;
    const referrer = details.referrer?.url ? details.referrer : undefined;
    wc.on('will-navigate', (event, url) => {
      if (!isPageUrl(url)) {
        event.preventDefault();
        return;
      }
      if (isGoogleSignIn(url)) {
        this.useGoogleAgent(event, wc, url, referrer);
        return;
      }
      if (restarted || details.postBody) return;
      restarted = true;
      event.preventDefault();
      presentFor(wc, url);
      if (wc.isDestroyed()) return;
      void wc.loadURL(url, referrer ? { userAgent: userAgentFor(url), httpReferrer: referrer } : { userAgent: userAgentFor(url) });
    });
    wc.on('will-redirect', (event, url) => {
      if (!isPageUrl(url)) {
        event.preventDefault();
        return;
      }
      this.useGoogleAgent(event, wc, url, referrer);
    });
    wc.setWindowOpenHandler((next) => this.openHandler(next));
  }

  private useGoogleAgent(
    event: { preventDefault: () => void },
    wc: WebContents,
    url: string,
    referrer?: HandlerDetails['referrer'],
  ): void {
    if (!isGoogleSignIn(url) || googlePresented.has(wc) || wc.isDestroyed()) return;
    googlePresented.add(wc);
    event.preventDefault();
    void presentGoogle(wc).then(() => {
      if (wc.isDestroyed()) return;
      void wc.loadURL(
        url,
        referrer?.url ? { userAgent: userAgentFor(url), httpReferrer: referrer } : { userAgent: userAgentFor(url) },
      );
    });
  }

  private loadGuest(wc: WebContents, url: string): Promise<void> {
    presentFor(wc, url);
    if (wc.isDestroyed()) return Promise.resolve();
    const ready = isGoogleSignIn(url) ? presentGoogle(wc) : ensureWebStore(wc, url);
    if (isGoogleSignIn(url)) googlePresented.add(wc);
    return ready.then(() => {
      if (wc.isDestroyed()) return undefined;
      return wc.loadURL(url, { userAgent: userAgentFor(url) });
    });
  }

  closeGuest(webContentsId: number): void {
    if (!Number.isInteger(webContentsId)) return;
    for (const [id, managed] of this.views) {
      if (managed.view.webContents.id !== webContentsId) continue;
      this.destroyTab(id);
      if (this.window && !this.window.isDestroyed()) {
        this.window.webContents.send(IpcChannels.EXTENSION_CLOSE_TAB, id);
      }
      return;
    }
  }

  destroyTab(tabId: string): void {
    const managed = this.views.get(tabId);
    if (!managed) return;

    this.cancelHibernate(tabId);
    this.playingIds.delete(tabId);
    this.attachedIds.delete(tabId);
    this.parkedIds.delete(tabId);
    this.mru = this.mru.filter((id) => id !== tabId);
    const win = this.window;
    if (win && !win.isDestroyed()) {
      try {
        win.contentView.removeChildView(managed.view);
      } catch {
        // Already gone while the window is closing.
      }
    }
    this.views.delete(tabId);
    try {
      const wc = managed.view.webContents;
      this.extensionReturns.delete(wc.id);
      if (!wc.isDestroyed()) wc.close();
    } catch {
      // already destroyed
    }
    publishExtensionHost();
  }

  navigate(tabId: string, url: string): void {
    const managed = this.views.get(tabId);
    if (!managed) return;
    if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('chrome-extension://')) return;
    armWebStore(managed.view.webContents, url);
    void this.loadGuest(managed.view.webContents, url).catch(() => {
      this.emitUpdate(tabId);
    });
  }

  goBack(tabId: string): void {
    const wc = this.views.get(tabId)?.view.webContents;
    if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  }

  goForward(tabId: string): void {
    const wc = this.views.get(tabId)?.view.webContents;
    if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  }

  setAudioMuted(tabId: string, muted: boolean): void {
    const wc = this.views.get(tabId)?.view.webContents;
    if (!wc || wc.isDestroyed()) return;
    wc.setAudioMuted(muted);
  }

  reload(tabId: string, hard = false): void {
    const wc = this.views.get(tabId)?.view.webContents;
    if (!wc) return;
    if (hard) wc.reloadIgnoringCache();
    else wc.reload();
  }

  stop(tabId: string): void {
    this.views.get(tabId)?.view.webContents.stop();
  }

  focusTab(tabId: string): void {
    const managed = this.views.get(tabId);
    if (!managed) return;
    managed.view.webContents.focus();
  }

  private lastLayout: SplitLayout | null = null;
  private chromeHold = false;
  private chromeEpoch = 0;
  private foregroundId: string | null = null;
  private lastHttp: { id: number; url: string } | null = null;
  private extensionReturns = new Map<number, string>();

  private notePage(wc: WebContents, url: string): void {
    if (wc.isDestroyed() || !/^https?:/i.test(url)) return;
    this.lastHttp = { id: wc.id, url };
  }

  browserWindowId(): number {
    return this.window?.id ?? 1;
  }

  isWindowFocused(): boolean {
    return !!this.window && !this.window.isDestroyed() && this.window.isFocused();
  }

  listTabs(): Array<{
    id: number;
    windowId: number;
    index: number;
    url: string;
    title: string;
    favIconUrl: string;
    active: boolean;
    highlighted: boolean;
    pinned: boolean;
    audible: boolean;
    mutedInfo: { muted: boolean };
    incognito: boolean;
    status: 'loading' | 'complete';
    discarded: boolean;
    autoDiscardable: boolean;
    groupId: number;
  }> {
    if (!this.window || this.window.isDestroyed()) return [];
    const windowId = this.window.id;
    const attached = new Set<number>();
    for (const id of this.attachedIds) {
      const wc = this.views.get(id)?.view.webContents;
      if (wc && !wc.isDestroyed()) attached.add(wc.id);
    }
    const tabs: ReturnType<ViewManager['listTabs']> = [];
    for (const [id, managed] of this.views) {
      const wc = managed.view.webContents;
      if (wc.isDestroyed()) continue;
      const url = this.extensionReturns.get(wc.id) || wc.getURL() || '';
      const foreground = id === this.foregroundId;
      const page = /^https?:/i.test(url) || url.startsWith('chrome-extension://');
      if (!page && !foreground) continue;
      const icon = managed.favicon && managed.favicon.length < 65536 ? managed.favicon : '';
      tabs.push({
        id: wc.id,
        windowId,
        index: tabs.length,
        url,
        title: wc.getTitle() || '',
        favIconUrl: icon,
        active: foreground,
        highlighted: foreground,
        pinned: false,
        audible: wc.isCurrentlyAudible(),
        mutedInfo: { muted: wc.isAudioMuted() },
        incognito: false,
        status: wc.isLoading() ? 'loading' : 'complete',
        discarded: false,
        autoDiscardable: true,
        groupId: -1,
      });
    }
    if (tabs.length && !tabs.some((tab) => tab.active)) {
      const visible = tabs.find((tab) => attached.has(tab.id)) ?? tabs[tabs.length - 1];
      if (visible) {
        visible.active = true;
        visible.highlighted = true;
      }
    }
    return tabs;
  }

  activePage(): { id: number; url: string } | null {
    const ordered = this.foregroundId ? [this.foregroundId, ...this.attachedIds, ...this.views.keys()] : [...this.attachedIds, ...this.views.keys()];
    const seen = new Set<string>();
    for (const id of ordered) {
      if (seen.has(id)) continue;
      seen.add(id);
      const wc = this.views.get(id)?.view.webContents;
      if (!wc || wc.isDestroyed()) continue;
      const url = wc.getURL();
      if (/^https?:/i.test(url)) return { id: wc.id, url };
    }
    if (!this.lastHttp) return null;
    const wc = webContents.fromId(this.lastHttp.id);
    if (!wc || wc.isDestroyed()) return null;
    const url = wc.getURL();
    return /^https?:/i.test(url) ? { id: wc.id, url } : null;
  }

  setChromeHold(hold: boolean, epoch: number): void {
    if (epoch < this.chromeEpoch) return;
    this.chromeEpoch = epoch;
    this.chromeHold = hold;
    for (const id of this.attachedIds) {
      this.views.get(id)?.view.setVisible(!hold);
    }
  }

  applyLayout(layout: SplitLayout): void {
    if (!this.window) return;
    this.lastLayout = layout;
    if (this.chromeHold) {
      for (const id of this.attachedIds) {
        this.views.get(id)?.view.setVisible(false);
      }
      raiseExtensionPopup(this.window);
      raiseExtensionSidePanel(this.window);
      publishExtensionHost();
      return;
    }

    const { bounds, enabled, primaryTabId, secondaryTabId, ratio } = layout;
    this.foregroundId = primaryTabId || secondaryTabId || null;
    const nextAttached = new Set<string>();

    if (enabled && primaryTabId && secondaryTabId) {
      this.attach(primaryTabId);
      this.attach(secondaryTabId);
      this.setBounds(primaryTabId, paneBounds(bounds, 'left', ratio));
      this.setBounds(secondaryTabId, paneBounds(bounds, 'right', ratio));
      nextAttached.add(primaryTabId);
      nextAttached.add(secondaryTabId);
    } else if (enabled && primaryTabId) {
      this.attach(primaryTabId);
      this.setBounds(primaryTabId, paneBounds(bounds, 'left', ratio));
      nextAttached.add(primaryTabId);
    } else if (enabled && secondaryTabId) {
      this.attach(secondaryTabId);
      this.setBounds(secondaryTabId, paneBounds(bounds, 'right', ratio));
      nextAttached.add(secondaryTabId);
    } else if (primaryTabId) {
      this.attach(primaryTabId);
      this.setBounds(primaryTabId, bounds);
      nextAttached.add(primaryTabId);
    }

    for (const id of [...this.attachedIds]) {
      if (!nextAttached.has(id)) this.detach(id);
    }
    for (const id of nextAttached) {
      this.views.get(id)?.view.setVisible(true);
    }

    raiseSidebarOverlay(this.window);
    raiseChromeOverlay(this.window);
    raiseExtensionPopup(this.window);
    raiseExtensionSidePanel(this.window);
    raiseExtensionAuth(this.window);
    publishExtensionHost();
  }

  /** Tell open pages to forward the pointer while the split divider is dragged. */
  armSplitDrag(active: boolean): void {
    for (const managed of this.views.values()) {
      const wc = managed.view.webContents;
      if (!wc.isDestroyed()) wc.send(IpcChannels.SPLIT_DRAG, active);
    }
  }

  relaySplitDrag(sender: WebContents, point: { x: number; y: number; up: boolean }): void {
    if (!this.window || this.window.isDestroyed()) return;
    const managed = [...this.views.values()].find((item) => item.view.webContents.id === sender.id);
    if (!managed) return;
    const bounds = managed.view.getBounds();
    this.window.webContents.send(IpcChannels.SPLIT_DRAG_POINT, {
      x: bounds.x + point.x,
      y: bounds.y + point.y,
      up: point.up,
    });
    if (point.up) this.armSplitDrag(false);
  }

  async captureTab(tabId: string): Promise<string | null> {
    const wc = this.loadedWebContents(tabId);
    if (!wc) return null;
    try {
      const image = await wc.capturePage();
      if (image.isEmpty()) return null;
      return image.toDataURL();
    } catch {
      return null;
    }
  }

  loadedWebContents(tabId: string): WebContents | null {
    const wc = this.views.get(tabId)?.view.webContents;
    if (!wc || wc.isDestroyed()) return null;
    const url = wc.getURL();
    if (url.startsWith('http://') || url.startsWith('https://')) return wc;
    return null;
  }

  zoom(tabId: string, direction: 'in' | 'out' | 'reset'): number | null {
    const wc = this.loadedWebContents(tabId);
    if (!wc) return null;
    if (direction === 'reset') {
      wc.setZoomFactor(1);
      return 1;
    }
    const current = wc.getZoomFactor();
    const index = ZOOM_STEPS.findIndex((step) => step >= current - 0.01);
    const nextIndex =
      direction === 'in'
        ? Math.min(ZOOM_STEPS.length - 1, Math.max(0, index) + 1)
        : Math.max(0, (index < 0 ? ZOOM_STEPS.length : index) - 1);
    const factor = ZOOM_STEPS[nextIndex] ?? 1;
    wc.setZoomFactor(factor);
    return factor;
  }

  zoomFactor(tabId: string): number | null {
    const wc = this.loadedWebContents(tabId);
    return wc ? wc.getZoomFactor() : null;
  }

  find(tabId: string, text: string, options?: { findNext?: boolean; forward?: boolean }): boolean {
    const wc = this.loadedWebContents(tabId);
    if (!wc) return false;
    if (!text) {
      wc.stopFindInPage('clearSelection');
      return true;
    }
    wc.findInPage(text, {
      findNext: options?.findNext ?? false,
      forward: options?.forward !== false,
    });
    return true;
  }

  stopFind(tabId: string): boolean {
    const wc = this.loadedWebContents(tabId);
    if (!wc) return false;
    wc.stopFindInPage('clearSelection');
    return true;
  }

  print(tabId: string): boolean {
    const wc = this.loadedWebContents(tabId);
    if (!wc) return false;
    wc.print();
    return true;
  }

  async savePage(tabId: string): Promise<void> {
    const wc = this.loadedWebContents(tabId);
    const win = this.window;
    if (!wc || !win) return;
    const result = await dialog.showSaveDialog(win, {
      defaultPath: `${wc.getTitle() || 'page'}.html`,
      filters: [{ name: 'Web page', extensions: ['html'] }],
    });
    if (result.canceled || !result.filePath) return;
    await wc.savePage(result.filePath, 'HTMLComplete');
  }

  toggleDevTools(tabId: string | null, shell: WebContents): void {
    const wc = tabId ? this.loadedWebContents(tabId) : null;
    const target = wc ?? shell;
    if (target.isDevToolsOpened()) target.closeDevTools();
    else target.openDevTools({ mode: 'detach' });
  }

  async clearBrowsingData(options: { cookies: boolean; cache: boolean }): Promise<void> {
    if (options.cache) await this.ses.clearCache();
    if (options.cookies) await this.ses.clearStorageData({ storages: ['cookies'] });
  }

  hideAll(): void {
    for (const id of [...this.attachedIds]) this.detach(id);
  }

  getTabSnapshot(tabId: string): TabNavigationEvent | null {
    const managed = this.views.get(tabId);
    if (!managed) return null;
    return this.snapshot(tabId, managed.view);
  }

  destroyAll(): void {
    for (const id of [...this.views.keys()]) this.destroyTab(id);
  }

  private attach(tabId: string): void {
    const managed = this.views.get(tabId);
    if (!managed || !this.window) return;
    this.touchMru(tabId);
    if (this.parkedIds.has(tabId)) {
      this.parkedIds.delete(tabId);
      this.attachedIds.add(tabId);
      if (!managed.view.webContents.isDestroyed()) {
        managed.view.webContents.setBackgroundThrottling(false);
        managed.view.setVisible(true);
        nudgePage(managed.view.webContents);
      }
      this.enforceLiveCap();
      return;
    }
    if (this.attachedIds.has(tabId)) {
      this.enforceLiveCap();
      return;
    }
    this.window.contentView.addChildView(managed.view);
    this.attachedIds.add(tabId);
    if (!managed.view.webContents.isDestroyed()) {
      managed.view.webContents.setBackgroundThrottling(false);
      managed.view.setVisible(true);
      nudgePage(managed.view.webContents);
    }
    this.enforceLiveCap();
  }

  private park(tabId: string, options?: { keepAudio?: boolean }): void {
    const managed = this.views.get(tabId);
    const win = this.window;
    if (!managed || !win || win.isDestroyed()) return;
    if (!this.attachedIds.has(tabId) && !this.parkedIds.has(tabId)) {
      try {
        win.contentView.addChildView(managed.view);
      } catch {
        return;
      }
    }
    this.attachedIds.delete(tabId);
    this.parkedIds.add(tabId);
    const keepAudio = Boolean(options?.keepAudio || this.playingIds.has(tabId));
    if (!managed.view.webContents.isDestroyed()) {
      managed.view.webContents.setBackgroundThrottling(!keepAudio);
    }
    managed.view.setVisible(false);
    managed.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    this.enforceLiveCap();
  }

  private detach(tabId: string): void {
    if (!this.attachedIds.has(tabId) && !this.parkedIds.has(tabId)) return;
    this.park(tabId, { keepAudio: this.playingIds.has(tabId) });
  }

  private touchMru(tabId: string): void {
    this.mru = [tabId, ...this.mru.filter((id) => id !== tabId)].slice(0, 64);
  }

  private markPlaying(tabId: string): void {
    this.playingIds.add(tabId);
    this.cancelHibernate(tabId);
  }

  private cancelHibernate(tabId: string): void {
    const timer = this.discardTimers.get(tabId);
    if (!timer) return;
    clearTimeout(timer);
    this.discardTimers.delete(tabId);
  }

  private scheduleHibernate(tabId: string): void {
    if (this.discardTimers.has(tabId)) return;
    if (this.attachedIds.has(tabId) || this.playingIds.has(tabId)) return;
    const timer = setTimeout(() => {
      this.discardTimers.delete(tabId);
      if (!this.views.has(tabId)) return;
      if (this.attachedIds.has(tabId) || this.playingIds.has(tabId)) return;
      const managed = this.views.get(tabId);
      const wc = managed?.view.webContents;
      if (wc && !wc.isDestroyed() && wc.isCurrentlyAudible()) {
        this.markPlaying(tabId);
        if (!this.attachedIds.has(tabId)) this.park(tabId, { keepAudio: true });
        return;
      }
      this.discardTab(tabId);
    }, HIBERNATE_AFTER_MS);
    this.discardTimers.set(tabId, timer);
  }

  /** After 3 minutes off-screen, unload unless the tab still has audio. */
  private enforceLiveCap(): void {
    for (const id of [...this.views.keys()]) {
      if (this.attachedIds.has(id) || this.playingIds.has(id)) {
        this.cancelHibernate(id);
        continue;
      }
      this.scheduleHibernate(id);
    }
  }

  /** Helium Hibernate / Memory Saver: unload the renderer; reload on next open. */
  private discardTab(tabId: string): void {
    if (!this.views.has(tabId)) return;
    if (this.playingIds.has(tabId)) return;
    this.destroyTab(tabId);
    this.onDiscard?.(tabId);
  }

  private setBounds(tabId: string, bounds: ContentBounds): void {
    const managed = this.views.get(tabId);
    if (!managed) return;
    const rect: Rectangle = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    managed.view.setBounds(rect);
    this.applyFrameRadius(managed.view, rect);
  }

  /** Round page card: always clip guest corners to the floating card radius. */
  private applyFrameRadius(view: WebContentsView, _bounds: { x: number }): void {
    view.setBorderRadius(this.frameRadius > 0 ? this.frameRadius : 0);
  }

  private bindViewEvents(tabId: string, view: WebContentsView): void {
    const wc = view.webContents;
    const emit = () => this.emitUpdate(tabId);

    wc.on('page-title-updated', emit);
    wc.on('page-favicon-updated', (_e, favicons) => {
      const managed = this.views.get(tabId);
      if (!managed || !this.onUpdate) return;
      managed.favicon = pickFavicon(favicons);
      this.onUpdate(this.snapshot(tabId, managed.view));
      publishExtensionHost();
    });
    wc.on('did-navigate', emit);
    wc.on('did-navigate-in-page', emit);
    const handoff = (event: { preventDefault: () => void }, url: string) => {
      if (/^https:\/\/[a-p]{32}\.chromiumapp\.org\b/i.test(url)) {
        this.extensionReturns.set(wc.id, url);
        publishExtensionHostNow();
        completeExtensionRedirect(url);
        return;
      }
      if (handedOff.get(wc) === url) {
        handedOff.delete(wc);
        armWebStore(wc, url);
        return;
      }
      if (claimWebStoreNavigation(wc, url)) {
        event.preventDefault();
        return;
      }
      if (isGoogleSignIn(url)) {
        this.useGoogleAgent(event, wc, url);
        return;
      }
      const next = userAgentFor(url);
      const detach = wc.debugger.isAttached() && !isWebStore(url);
      const changeAgent = wc.getUserAgent() !== next;
      googlePresented.delete(wc);
      if (!detach && !changeAgent) {
        armWebStore(wc, url);
        return;
      }
      event.preventDefault();
      if (detach) releaseIdentity(wc);
      wc.setUserAgent(next);
      armWebStore(wc, url);
      handedOff.set(wc, url);
      if (!wc.isDestroyed()) void wc.loadURL(url, { userAgent: next }).catch(() => undefined);
    };
    wc.on('will-navigate', handoff);
    wc.on('will-redirect', handoff);
    wc.on('media-started-playing', () => {
      if (wc.isDestroyed() || !wc.isCurrentlyAudible()) return;
      this.markPlaying(tabId);
      wc.setBackgroundThrottling(false);
      if (!this.attachedIds.has(tabId)) this.park(tabId, { keepAudio: true });
      emit();
    });
    wc.on('media-paused', () => {
      this.playingIds.delete(tabId);
      emit();
      if (this.parkedIds.has(tabId)) this.detach(tabId);
    });
    wc.on('did-start-navigation', (_event, url, isInPlace, isMainFrame) => {
      if (!isMainFrame) return;
      if (!isInPlace) {
        this.playingIds.delete(tabId);
        if (this.parkedIds.has(tabId)) this.detach(tabId);
        this.pageLoading.set(tabId, true);
        emit();
        const managed = this.views.get(tabId);
        if (managed) managed.favicon = null;
      }
      this.notePage(wc, url);
      syncExtensionPage(wc.id, url);
    });
    wc.on('did-navigate', (_event, url) => {
      this.notePage(wc, url);
      syncExtensionPage(wc.id, url);
      armWebStore(wc, url);
      if (!isGoogleSignIn(url) && googlePresented.has(wc)) googlePresented.delete(wc);
      releaseWebStore(wc);
      emit();
    });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (!isMainFrame) return;
      this.notePage(wc, url);
      syncExtensionPage(wc.id, url);
      injectWebStore(wc);
      emit();
    });
    wc.on('did-fail-load', (_event, _code, _description, validatedURL, isMainFrame) => {
      if (isMainFrame) {
        this.pageLoading.set(tabId, false);
        emit();
      }
      if (isMainFrame && /^https:\/\/[a-p]{32}\.chromiumapp\.org\b/i.test(validatedURL) && !this.extensionReturns.has(wc.id)) {
        this.extensionReturns.set(wc.id, validatedURL);
        publishExtensionHostNow();
        completeExtensionRedirect(validatedURL);
      }
      emit();
    });
    const armEdge = () => {
      void wc.executeJavaScript(EDGE_PROBE).catch(() => undefined);
      void wc.executeJavaScript(DISMISS_PROBE).catch(() => undefined);
      void wc
        .insertCSS(PAGE_SCROLLBAR_CSS)
        .then((key) => {
          const previous = scrollbarKeys.get(wc);
          scrollbarKeys.set(wc, key);
          if (previous && previous !== key) {
            void wc.removeInsertedCSS(previous).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    };
    wc.on('dom-ready', armEdge);
    wc.on('did-finish-load', () => {
      this.pageLoading.set(tabId, false);
      emit();
      armEdge();
      finishWebStore(wc);
      injectWebStore(wc);
    });
    wc.on('console-message', (event) => {
      const text = event.message || '';
      if (text.includes('kairobrowser-edge:enter')) this.onEdge?.('enter');
      else if (text.includes('kairobrowser-edge:away')) this.onEdge?.('away');
      else if (text.includes('kairobrowser-dismiss')) this.onDismiss?.();
    });
    wc.on('context-menu', (event, params) => {
      event.preventDefault();
      const origin = view.getBounds();
      showPageMenu(wc, params, this.window, origin.x, origin.y);
    });
    wc.on('before-mouse-event', (_event, mouse) => {
      if ((mouse.type === 'mouseMove' || mouse.type === 'mouseDown') && this.window) {
        const origin = view.getBounds();
        noteSidebarPointer(this.window, origin.x + mouse.x);
      }
      if (mouse.type === 'mouseDown' && mouse.button !== 'right') this.onDismiss?.();
    });

    wc.on('render-process-gone', () => {
      this.onUpdate?.({
        ...this.snapshot(tabId, view),
        title: 'Crashed',
        isLoading: false,
      });
    });
  }

  private emitUpdate(tabId: string): void {
    const managed = this.views.get(tabId);
    if (!managed || !this.onUpdate) return;
    this.onUpdate(this.snapshot(tabId, managed.view));
    publishExtensionHost();
  }

  private snapshot(tabId: string, view: WebContentsView): TabNavigationEvent {
    const wc = view.webContents;
    return {
      tabId,
      url: wc.getURL() || 'about:blank',
      title: wc.getTitle() || 'New Tab',
      favicon: this.views.get(tabId)?.favicon ?? null,
      isLoading: this.pageLoading.get(tabId) === true,
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      playing: this.playingIds.has(tabId),
    };
  }
}

import { create } from 'zustand';
import { createJSONStorage, persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import {
  HOME_URL,
  NEW_TAB_URL,
  WORKSPACE_META,
  addressBarValue,
  isHomeUrl,
  isShellUrl,
  isSiteSettingsUrl,
  type DownloadEvent,
  type BookmarkGroup,
  type Favorite,
  type HistoryEntry,
  type QuoteSymbol,
  type SessionSnapshot,
  type DomainCheckAnchor,
  type SiteInfoAnchor,
  type SitePermission,
  type PageMenuState,
  type TabMenuState,
  type TabState,
  type WatchlistItem,
  type WorkspaceId,
  type WorkspaceState,
} from '../../shared/types';

const closedTabs: Array<{ url: string; title: string }> = [];

export function takeClosedTab(): { url: string; title: string } | null {
  return closedTabs.pop() ?? null;
}

function rememberClosed(tab: { url: string; title: string } | undefined): void {
  if (!tab || isHomeUrl(tab.url) || isShellUrl(tab.url)) return;
  closedTabs.push({ url: tab.url, title: tab.title });
  if (closedTabs.length > 25) closedTabs.shift();
}

function deferredLocalStorage<S>(): PersistStorage<S> {
  let timer = 0;
  let pending: { name: string; value: StorageValue<S> } | null = null;
  const flush = () => {
    timer = 0;
    if (!pending) return;
    const next = pending;
    pending = null;
    localStorage.setItem(next.name, JSON.stringify(next.value));
  };
  window.addEventListener('beforeunload', flush);
  return {
    getItem: (name) => {
      const raw = localStorage.getItem(name);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as StorageValue<S>;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      pending = { name, value };
      if (timer) return;
      timer = window.setTimeout(flush, 0);
    },
    removeItem: (name) => {
      pending = null;
      if (timer) window.clearTimeout(timer);
      timer = 0;
      localStorage.removeItem(name);
    },
  };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const DEFAULT_BOOKMARKS: { title: string; url: string }[] = [
  { title: 'pump.fun', url: 'https://pump.fun/' },
  { title: 'axiom.trade', url: 'https://axiom.trade/' },
  { title: 'padre.gg', url: 'https://trade.padre.gg/' },
  { title: 'gmgn.ai', url: 'https://gmgn.ai/r/roxxsol' },
  { title: 'fomo.family', url: 'https://fomo.family/r/Roxx_Sol' },
  { title: 'dexscreener.com', url: 'https://dexscreener.com/' },
  { title: 'app.moby.win', url: 'https://app.moby.win/' },
  { title: 'x.com', url: 'https://x.com/home' },
];
/** Defaults shipped before this version stay put. Later versions only add new ones. */
const BOOKMARK_SEED_VERSION = 2;

function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

function createTab(url: string, title = 'New Tab'): TabState {
  const home = isHomeUrl(url);
  return {
    id: uid('tab'),
    title: home ? 'Home' : isSiteSettingsUrl(url) ? 'Site settings' : title,
    url,
    favicon: null,
    isLoading: !isShellUrl(url),
    canGoBack: false,
    canGoForward: false,
  };
}

function createWorkspace(id: WorkspaceId): WorkspaceState {
  const meta = WORKSPACE_META[id];
  const tab = createTab(HOME_URL, 'Home');
  return {
    id,
    name: meta.name,
    tabs: [tab],
    activeTabId: tab.id,
    splitEnabled: false,
    secondaryTabId: null,
    splitRatio: 0.5,
  };
}

function initialWorkspaces(): Record<WorkspaceId, WorkspaceState> {
  return {
    solana: createWorkspace('solana'),
    memecoins: createWorkspace('memecoins'),
    research: createWorkspace('research'),
    social: createWorkspace('social'),
  };
}

function hasRestorableTabs(workspaces: Record<WorkspaceId, WorkspaceState>): boolean {
  for (const workspace of Object.values(workspaces)) {
    for (const tab of workspace.tabs) {
      if (!isShellUrl(tab.url)) return true;
    }
  }
  return false;
}

export interface PageHoldShot {
  side: 'full' | 'left' | 'right';
  url: string;
}

export interface BrowserStore {
  workspaces: Record<WorkspaceId, WorkspaceState>;
  activeWorkspaceId: WorkspaceId;
  compactMode: boolean;
  commandPaletteOpen: boolean;
  bookmarksBar: boolean;
  tabBar: boolean;
  sidebarTransparent: boolean;
  cryptoPrices: boolean;
  topBarPrices: boolean;
  topBarCoins: QuoteSymbol[];
  sidebarStyle: 'slide' | 'clean';
  /** Round/slide: keep the sidebar open and resize the page with it. */
  sidebarLocked: boolean;
  sidebarWidth: number;
  customizeOpen: boolean;
  browserPanel:
    | null
    | 'history'
    | 'downloads'
    | 'bookmarks'
    | 'settings'
    | 'about'
    | 'clear-data'
    | 'extensions';
  findOpen: boolean;
  pageZoom: number;
  pageHold: PageHoldShot[];
  downloads: DownloadEvent[];
  favorites: Favorite[];
  bookmarkGroups: BookmarkGroup[];
  bookmarksSeeded: boolean;
  bookmarkSeedVersion: number;
  history: HistoryEntry[];
  watchlist: WatchlistItem[];
  hydrated: boolean;
  addressDraft: string;
  showContractActions: boolean;
  tabMenu: TabMenuState | null;
  pageMenu: PageMenuState | null;
  downloadReady: boolean;
  downloadBurst: number;
  extensionsMenu: { x: number; y: number } | null;
  adblockMenu: { x: number; y: number } | null;
  bookmarkMenu: { x: number; y: number } | null;
  extensionsEpoch: number;
  mutedOrigins: string[];
  omnibox: { x: number; y: number; width: number; index: number } | null;
  quote: { symbol: QuoteSymbol; x: number; bottom: number } | null;
  siteInfo: SiteInfoAnchor | null;
  domainCheck: DomainCheckAnchor | null;
  sitePerms: Record<string, SitePermission>;
  /** Wallet fills the sidebar only. The open page stays where it is. */
  sidebarWallet: boolean;
  /** Tabs from the last run, waiting for Yes / No on launch. */
  sessionRestore: SessionSnapshot | null;

  setHydrated: (v: boolean) => void;
  setActiveWorkspace: (id: WorkspaceId) => void;
  toggleCompactMode: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleBookmarksBar: () => void;
  toggleTabBar: () => void;
  toggleSidebarTransparent: () => void;
  toggleCryptoPrices: () => void;
  toggleTopBarPrices: () => void;
  toggleTopBarCoin: (symbol: QuoteSymbol) => void;
  setSidebarStyle: (style: 'slide' | 'clean') => void;
  toggleSidebarLocked: () => void;
  setSidebarWidth: (width: number) => void;
  applyRoundChrome: (round: boolean) => void;
  setCustomizeOpen: (open: boolean) => void;
  setBrowserPanel: (panel: BrowserStore['browserPanel']) => void;
  openBrowserPanel: (panel: NonNullable<BrowserStore['browserPanel']>) => void;
  setFindOpen: (open: boolean) => void;
  setPageZoom: (zoom: number) => void;
  setPageHold: (shots: PageHoldShot[]) => void;
  pushDownload: (event: DownloadEvent) => void;
  setAddressDraft: (value: string) => void;
  setShowContractActions: (show: boolean) => void;
  setSitePermission: (origin: string, patch: Partial<SitePermission>) => void;
  resetSiteNotifications: (origin: string) => void;

  getActiveWorkspace: () => WorkspaceState;
  getActiveTab: () => TabState | null;

  addTab: (url?: string) => TabState;
  closeTab: (tabId: string) => string | null;
  setActiveTab: (tabId: string) => void;
  updateTab: (tabId: string, patch: Partial<TabState>) => void;
  toggleSplit: () => void;
  setSecondaryTab: (tabId: string | null) => void;
  setSplitRatio: (ratio: number) => void;
  setTabMenu: (menu: TabMenuState | null) => void;
  setPageMenu: (menu: PageMenuState | null) => void;
  setDownloadReady: (ready: boolean) => void;
  setExtensionsMenu: (menu: { x: number; y: number } | null) => void;
  setAdblockMenu: (menu: { x: number; y: number } | null) => void;
  setBookmarkMenu: (menu: { x: number; y: number } | null) => void;
  bumpExtensions: () => void;
  insertTabAfter: (tabId: string, spec?: { url?: string; title?: string; favicon?: string | null }) => TabState | null;
  moveTab: (tabId: string, index: number) => void;
  togglePinned: (tabId: string) => void;
  toggleTabMuted: (tabId: string) => boolean;
  toggleOriginMuted: (origin: string) => void;
  assignNewGroup: (tabId: string) => void;
  closeTabRange: (tabId: string, mode: 'other' | 'above' | 'below') => void;
  hibernateTab: (tabId: string) => void;
  hibernateOthers: (tabId: string) => void;
  splitBeside: (tabId: string) => void;
  pairSplit: (leftId: string, rightId: string, anchorId?: string) => void;
  releaseSplit: (tabId: string, place: 'above' | 'below') => void;

  addFavorite: (title: string, url: string, favicon?: string | null, groupId?: string | null) => void;
  placeBookmark: (groupId: string | null) => void;
  createBookmarkGroup: (name: string) => string;
  removeFavorite: (id: string) => void;
  removeBookmarkGroup: (id: string) => void;
  renameBookmarkGroup: (id: string, name: string) => void;
  addHistory: (title: string, url: string, favicon?: string | null) => void;
  clearHistory: () => void;
  addWatchlist: (address: string, label?: string) => void;
  removeWatchlist: (id: string) => void;

  applySession: (snapshot: SessionSnapshot) => void;
  acceptSessionRestore: () => void;
  declineSessionRestore: () => void;
  toSession: () => SessionSnapshot;
}

const windowParams =
  typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
const chromePanel = windowParams.get('panel') === 'chrome';

function slimFavicon(icon: string | null | undefined): string | null {
  if (!icon || icon.length > 2048 || icon.startsWith('data:')) return null;
  return icon;
}

function slimHistory(entries: HistoryEntry[]): HistoryEntry[] {
  const next = entries.length > 120 ? entries.slice(0, 120) : entries;
  if (!next.some((entry) => entry.favicon && (entry.favicon.length > 2048 || entry.favicon.startsWith('data:')))) {
    return next;
  }
  return next.map((entry) => ({ ...entry, favicon: slimFavicon(entry.favicon) }));
}
const incognitoWindow = windowParams.get('incognito') === '1';
const freshWindow = windowParams.get('fresh') === '1';
const PERSIST_KEY = 'kairobrowser-browser-v4';
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem(PERSIST_KEY) === null) {
    const previous = localStorage.getItem('tradeos-browser-v4');
    if (previous !== null) localStorage.setItem(PERSIST_KEY, previous);
  }
} catch {
  // A missing store just starts from the defaults.
}
const persistName = freshWindow
  ? `kairobrowser-window-${windowParams.get('wid') || 'fresh'}`
  : PERSIST_KEY;
const freshHasState =
  freshWindow && typeof sessionStorage !== 'undefined' && sessionStorage.getItem(persistName) !== null;

export const useBrowserStore = create<BrowserStore>()(
  persist(
    (set, get) => ({
      workspaces: initialWorkspaces(),
      activeWorkspaceId: 'solana',
      compactMode: true,
      commandPaletteOpen: false,
      bookmarksBar: false,
      tabBar: false,
      sidebarTransparent: true,
      cryptoPrices: true,
      topBarPrices: true,
      topBarCoins: ['SOL', 'BTC', 'ETH'],
      sidebarStyle: 'slide',
      sidebarLocked: false,
      sidebarWidth: 280,
      customizeOpen: false,
      browserPanel: null,
      findOpen: false,
      pageZoom: 1,
      pageHold: [],
      downloads: [],
      favorites: [],
      bookmarkGroups: [],
      bookmarksSeeded: false,
      bookmarkSeedVersion: 0,
      history: [],
      watchlist: [],
      hydrated: false,
      addressDraft: '',
      showContractActions: false,
      tabMenu: null,
      pageMenu: null,
      downloadReady: false,
      downloadBurst: 0,
      extensionsMenu: null,
      adblockMenu: null,
      bookmarkMenu: null,
      extensionsEpoch: 0,
      mutedOrigins: [],
      omnibox: null,
      quote: null,
      siteInfo: null,
      domainCheck: null,
      sitePerms: {},
      sidebarWallet: false,
      sessionRestore: null,

      setHydrated: (v) => set({ hydrated: v }),
      setActiveWorkspace: (id) => {
        if (id === 'memecoins') {
          set({ sidebarWallet: true });
          return;
        }
        const ws = get().workspaces[id];
        const tab = ws.tabs.find((item) => item.id === ws.activeTabId);
        const tabs = ws.tabs.map((item) =>
          item.hibernated &&
          (item.id === ws.activeTabId || (ws.splitEnabled && item.id === ws.secondaryTabId))
            ? { ...item, hibernated: false }
            : item,
        );
        set({
          activeWorkspaceId: id,
          sidebarWallet: false,
          workspaces: { ...get().workspaces, [id]: { ...ws, tabs } },
          showContractActions: false,
          omnibox: null,
          addressDraft: tab && !isHomeUrl(tab.url) ? addressBarValue(tab.url) : '',
        });
      },
      toggleCompactMode: () => set((s) => ({ compactMode: !s.compactMode })),
      setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
      toggleBookmarksBar: () => set((s) => ({ bookmarksBar: !s.bookmarksBar })),
      toggleTabBar: () => set((s) => ({ tabBar: !s.tabBar })),
      toggleSidebarTransparent: () => set((s) => ({ sidebarTransparent: !s.sidebarTransparent })),
      toggleCryptoPrices: () => set((s) => ({ cryptoPrices: !s.cryptoPrices })),
      toggleTopBarPrices: () => set((s) => ({ topBarPrices: !s.topBarPrices })),
      toggleTopBarCoin: (symbol) =>
        set((s) => ({
          topBarCoins: s.topBarCoins.includes(symbol)
            ? s.topBarCoins.filter((item) => item !== symbol)
            : [...s.topBarCoins, symbol],
        })),
      setSidebarStyle: (sidebarStyle) =>
        set({
          sidebarStyle,
          sidebarWallet: sidebarStyle === 'clean' ? false : get().sidebarWallet,
          sidebarLocked: sidebarStyle === 'clean' ? false : get().sidebarLocked,
        }),
      toggleSidebarLocked: () =>
        set((s) => ({
          sidebarLocked: s.sidebarStyle === 'clean' ? false : !s.sidebarLocked,
        })),
      setSidebarWidth: (width) =>
        set({
          sidebarWidth: Math.max(220, Math.min(420, Math.round(width))),
        }),
      applyRoundChrome: (round) => {
        if (!round) return;
        set({
          sidebarStyle: 'slide',
          bookmarksBar: false,
          tabBar: false,
          topBarPrices: false,
          sidebarWallet: false,
        });
      },
      setCustomizeOpen: (open) => set({ customizeOpen: open }),
      setBrowserPanel: (panel) => set({ browserPanel: panel }),
      openBrowserPanel: (browserPanel) =>
        set({
          browserPanel,
          downloadReady: browserPanel === 'downloads' ? false : get().downloadReady,
          commandPaletteOpen: false,
          tabMenu: null,
          pageMenu: null,
          extensionsMenu: null,
          adblockMenu: null,
          bookmarkMenu: null,
          omnibox: null,
          quote: null,
        }),
      setFindOpen: (open) => set({ findOpen: open }),
      setPageZoom: (pageZoom) => set({ pageZoom }),
      setPageHold: (pageHold) => set({ pageHold }),
      pushDownload: (event) =>
        set((s) => ({
          downloads: [event, ...s.downloads.filter((item) => item.id !== event.id)].slice(0, 40),
        })),
      setAddressDraft: (value) => set({ addressDraft: value }),
      setShowContractActions: (show) => set({ showContractActions: show }),
      setSitePermission: (origin, patch) =>
        set((s) => {
          const current = s.sitePerms[origin] ?? {
            notifications: 'allow' as const,
            fingerprint: true,
            thirdParty: false,
          };
          return { sitePerms: { ...s.sitePerms, [origin]: { ...current, ...patch } } };
        }),
      resetSiteNotifications: (origin) =>
        set((s) => {
          const current = s.sitePerms[origin] ?? {
            notifications: 'allow' as const,
            fingerprint: true,
            thirdParty: false,
          };
          return { sitePerms: { ...s.sitePerms, [origin]: { ...current, notifications: 'ask' } } };
        }),

      getActiveWorkspace: () => get().workspaces[get().activeWorkspaceId],

      getActiveTab: () => {
        const ws = get().getActiveWorkspace();
        return ws.tabs.find((t) => t.id === ws.activeTabId) ?? null;
      },

      addTab: (url) => {
        const wsId = get().activeWorkspaceId;
        const tab = createTab(url ?? NEW_TAB_URL, 'Home');
        set((s) => {
          const ws = s.workspaces[wsId];
          return {
            workspaces: {
              ...s.workspaces,
              [wsId]: {
                ...ws,
                tabs: [...ws.tabs, tab],
                activeTabId: tab.id,
              },
            },
            addressDraft: addressBarValue(tab.url),
            showContractActions: false,
            omnibox: null,
          };
        });
        return tab;
      },

      closeTab: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        rememberClosed(ws.tabs.find((tab) => tab.id === tabId));
        if (ws.tabs.length <= 1) {
          const tab = createTab(NEW_TAB_URL, 'Home');
          set((s) => ({
            workspaces: {
              ...s.workspaces,
              [wsId]: {
                ...ws,
                tabs: [tab],
                activeTabId: tab.id,
                secondaryTabId:
                  ws.secondaryTabId === tabId ? null : ws.secondaryTabId,
                splitEnabled:
                  ws.secondaryTabId === tabId ? false : ws.splitEnabled,
              },
            },
            addressDraft: addressBarValue(tab.url),
            omnibox: null,
          }));
          return tab.id;
        }

        const idx = ws.tabs.findIndex((t) => t.id === tabId);
        let nextTabs = ws.tabs.filter((t) => t.id !== tabId);
        let nextActive = ws.activeTabId;
        if (ws.activeTabId === tabId) {
          const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0];
          nextActive = fallback?.id ?? null;
        }
        const splitStays = ws.splitEnabled && ws.secondaryTabId !== tabId;
        const awake = new Set<string>();
        if (nextActive) awake.add(nextActive);
        if (splitStays && ws.secondaryTabId) awake.add(ws.secondaryTabId);
        nextTabs = nextTabs.map((tab) =>
          awake.has(tab.id) && tab.hibernated ? { ...tab, hibernated: false } : tab,
        );

        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...ws,
              tabs: nextTabs,
              activeTabId: nextActive,
              secondaryTabId:
                ws.secondaryTabId === tabId ? null : ws.secondaryTabId,
              splitEnabled:
                ws.secondaryTabId === tabId ? false : ws.splitEnabled,
            },
          },
          addressDraft: addressBarValue(
            nextTabs.find((t) => t.id === nextActive)?.url ?? '',
          ),
          omnibox: null,
        }));

        return nextActive;
      },

      setActiveTab: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const tab = get().workspaces[wsId].tabs.find((t) => t.id === tabId);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              activeTabId: tabId,
              tabs: s.workspaces[wsId].tabs.map((item) =>
                item.id === tabId && item.hibernated ? { ...item, hibernated: false } : item,
              ),
            },
          },
          addressDraft: addressBarValue(tab?.url ?? ''),
          showContractActions: false,
          omnibox: null,
        }));
      },

      updateTab: (tabId, patch) => {
        set((s) => {
          const nextWorkspaces = { ...s.workspaces };
          for (const id of Object.keys(nextWorkspaces) as WorkspaceId[]) {
            const ws = nextWorkspaces[id];
            const idx = ws.tabs.findIndex((t) => t.id === tabId);
            if (idx === -1) continue;
            const tabs = [...ws.tabs];
            tabs[idx] = { ...tabs[idx], ...patch };
            nextWorkspaces[id] = { ...ws, tabs };
          }
          const active = s.getActiveTab();
          const addressDraft =
            active?.id === tabId && patch.url !== undefined
              ? addressBarValue(patch.url)
              : s.addressDraft;
          return { workspaces: nextWorkspaces, addressDraft };
        });
      },

      toggleSplit: () => {
        const wsId = get().activeWorkspaceId;
        set((s) => {
          const ws = s.workspaces[wsId];
          if (ws.splitEnabled) {
            return {
              workspaces: {
                ...s.workspaces,
                [wsId]: {
                  ...ws,
                  splitEnabled: false,
                  secondaryTabId: null,
                },
              },
            };
          }
          const other =
            ws.tabs.find((t) => t.id !== ws.activeTabId) ?? null;
          let secondaryTabId = other?.id ?? null;
          let tabs = ws.tabs;
          if (!secondaryTabId) {
            const tab = createTab(NEW_TAB_URL, 'Home');
            tabs = [...ws.tabs, tab];
            secondaryTabId = tab.id;
          }
          return {
            workspaces: {
              ...s.workspaces,
              [wsId]: {
                ...ws,
                tabs,
                splitEnabled: true,
                secondaryTabId,
              },
            },
          };
        });
      },

      setSecondaryTab: (tabId) => {
        const wsId = get().activeWorkspaceId;
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              secondaryTabId: tabId,
              splitEnabled: Boolean(tabId),
            },
          },
        }));
      },

      setSplitRatio: (ratio) => {
        const wsId = get().activeWorkspaceId;
        const clamped = Math.min(0.88, Math.max(0.12, ratio));
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: { ...s.workspaces[wsId], splitRatio: clamped },
          },
        }));
      },

      setTabMenu: (tabMenu) =>
        set(
          tabMenu
            ? { tabMenu, pageMenu: null, commandPaletteOpen: false, browserPanel: null, extensionsMenu: null, adblockMenu: null, bookmarkMenu: null }
            : { tabMenu: null },
        ),
      setPageMenu: (pageMenu) =>
        set(
          pageMenu
            ? {
                pageMenu,
                tabMenu: null,
                commandPaletteOpen: false,
                browserPanel: null,
                extensionsMenu: null,
                adblockMenu: null,
                bookmarkMenu: null,
                omnibox: null,
                quote: null,
                siteInfo: null,
                domainCheck: null,
              }
            : { pageMenu: null },
        ),
      setDownloadReady: (downloadReady) =>
        set((s) => ({
          downloadReady,
          downloadBurst: downloadReady ? s.downloadBurst + 1 : s.downloadBurst,
        })),
      setExtensionsMenu: (extensionsMenu) =>
        set(
          extensionsMenu
            ? {
                extensionsMenu,
                adblockMenu: null,
                commandPaletteOpen: false,
                browserPanel: null,
                tabMenu: null,
                pageMenu: null,
                bookmarkMenu: null,
                omnibox: null,
                quote: null,
              }
            : { extensionsMenu: null },
        ),
      setAdblockMenu: (adblockMenu) =>
        set(
          adblockMenu
            ? {
                adblockMenu,
                commandPaletteOpen: false,
                browserPanel: null,
                tabMenu: null,
                pageMenu: null,
                extensionsMenu: null,
                bookmarkMenu: null,
                omnibox: null,
                quote: null,
                siteInfo: null,
                domainCheck: null,
              }
            : { adblockMenu: null },
        ),
      setBookmarkMenu: (bookmarkMenu) =>
        set(
          bookmarkMenu
            ? {
                bookmarkMenu,
                commandPaletteOpen: false,
                browserPanel: null,
                tabMenu: null,
                pageMenu: null,
                extensionsMenu: null,
                adblockMenu: null,
                omnibox: null,
                quote: null,
                siteInfo: null,
                domainCheck: null,
              }
            : { bookmarkMenu: null },
        ),
      bumpExtensions: () => set((s) => ({ extensionsEpoch: s.extensionsEpoch + 1 })),

      insertTabAfter: (tabId, spec) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        const index = ws.tabs.findIndex((tab) => tab.id === tabId);
        if (index < 0) return null;
        const url = spec?.url ?? NEW_TAB_URL;
        const tab = createTab(url, spec?.title ?? 'Home');
        if (spec?.favicon) tab.favicon = spec.favicon;
        if (spec?.title && !isHomeUrl(url)) tab.title = spec.title;
        const tabs = [...ws.tabs];
        tabs.splice(index + 1, 0, tab);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: { ...s.workspaces[wsId], tabs, activeTabId: tab.id },
          },
          addressDraft: addressBarValue(tab.url),
          showContractActions: false,
        }));
        return tab;
      },

      moveTab: (tabId, index) => {
        const wsId = get().activeWorkspaceId;
        set((s) => {
          const ws = s.workspaces[wsId];
          const from = ws.tabs.findIndex((tab) => tab.id === tabId);
          if (from < 0 || index < 0 || from === index) return {};
          const tabs = [...ws.tabs];
          const [item] = tabs.splice(from, 1);
          tabs.splice(Math.min(index, tabs.length), 0, item);
          return {
            workspaces: {
              ...s.workspaces,
              [wsId]: { ...ws, tabs },
            },
          };
        });
      },

      togglePinned: (tabId) => {
        const wsId = get().activeWorkspaceId;
        set((s) => {
          const ws = s.workspaces[wsId];
          const tabs = ws.tabs.map((tab) =>
            tab.id === tabId ? { ...tab, pinned: !tab.pinned } : tab,
          );
          const pinned = tabs.filter((tab) => tab.pinned);
          const rest = tabs.filter((tab) => !tab.pinned);
          return {
            workspaces: {
              ...s.workspaces,
              [wsId]: { ...ws, tabs: [...pinned, ...rest] },
            },
          };
        });
      },

      toggleTabMuted: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const current = get().workspaces[wsId].tabs.find((tab) => tab.id === tabId);
        let origin: string | null = null;
        if (current && !isHomeUrl(current.url)) {
          try {
            origin = new URL(current.url).origin;
          } catch {
            origin = null;
          }
        }
        const siteOn = origin != null && get().mutedOrigins.includes(origin);
        if (current && siteOn && origin) {
          const keep = origin;
          set((s) => {
            const workspaces = { ...s.workspaces };
            for (const id of Object.keys(workspaces) as WorkspaceId[]) {
              const ws = workspaces[id];
              workspaces[id] = {
                ...ws,
                tabs: ws.tabs.map((tab) => {
                  try {
                    if (new URL(tab.url).origin !== keep) return tab;
                  } catch {
                    return tab;
                  }
                  return { ...tab, muted: tab.id !== tabId };
                }),
              };
            }
            return {
              mutedOrigins: s.mutedOrigins.filter((item) => item !== keep),
              workspaces,
            };
          });
          return false;
        }
        const next = !current?.muted;
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              tabs: s.workspaces[wsId].tabs.map((tab) =>
                tab.id === tabId ? { ...tab, muted: next } : tab,
              ),
            },
          },
        }));
        return next;
      },

      toggleOriginMuted: (origin) => {
        set((s) => {
          const on = s.mutedOrigins.includes(origin);
          const mutedOrigins = on
            ? s.mutedOrigins.filter((item) => item !== origin)
            : [...s.mutedOrigins, origin];
          const workspaces = { ...s.workspaces };
          for (const id of Object.keys(workspaces) as WorkspaceId[]) {
            const ws = workspaces[id];
            workspaces[id] = {
              ...ws,
              tabs: ws.tabs.map((tab) => {
                try {
                  if (new URL(tab.url).origin !== origin) return tab;
                } catch {
                  return tab;
                }
                return { ...tab, muted: !on };
              }),
            };
          }
          return { mutedOrigins, workspaces };
        });
      },

      assignNewGroup: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const current = get().workspaces[wsId].tabs.find((tab) => tab.id === tabId);
        if (!current) return;
        const title = isHomeUrl(current.url) ? 'New group' : current.title || 'New group';
        const groupId = uid('grp');
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              tabs: s.workspaces[wsId].tabs.map((tab) =>
                tab.id === tabId ? { ...tab, groupId, groupTitle: title.slice(0, 28) } : tab,
              ),
            },
          },
        }));
      },

      closeTabRange: (tabId, mode) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        const index = ws.tabs.findIndex((tab) => tab.id === tabId);
        if (index < 0) return;
        const drop = new Set(
          ws.tabs
            .filter((tab, itemIndex) => {
              if (tab.pinned || tab.id === tabId) return false;
              if (mode === 'above') return itemIndex < index;
              if (mode === 'below') return itemIndex > index;
              return true;
            })
            .map((tab) => tab.id),
        );
        if (drop.size === 0) return;
        let tabs = ws.tabs.filter((tab) => !drop.has(tab.id));
        if (tabs.length === 0) tabs = [createTab(NEW_TAB_URL, 'Home')];
        const activeStill = tabs.some((tab) => tab.id === ws.activeTabId);
        const activeTabId = activeStill ? ws.activeTabId : tabId;
        const secondaryGone = ws.secondaryTabId != null && !tabs.some((tab) => tab.id === ws.secondaryTabId);
        const awake = new Set<string>();
        if (activeTabId) awake.add(activeTabId);
        if (!secondaryGone && ws.secondaryTabId) awake.add(ws.secondaryTabId);
        tabs = tabs.map((tab) =>
          awake.has(tab.id) && tab.hibernated ? { ...tab, hibernated: false } : tab,
        );
        const active = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...ws,
              tabs,
              activeTabId: active?.id ?? null,
              secondaryTabId: secondaryGone ? null : ws.secondaryTabId,
              splitEnabled: secondaryGone ? false : ws.splitEnabled,
            },
          },
          addressDraft: addressBarValue(active?.url ?? ''),
        }));
      },

      hibernateTab: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        const target = ws.tabs.find((item) => item.id === tabId);
        if (!target || target.hibernated || isShellUrl(target.url)) return;
        let tabs = ws.tabs.map((item) =>
          item.id === tabId ? { ...item, hibernated: true, isLoading: false } : item,
        );
        let activeTabId = ws.activeTabId;
        let secondaryTabId = ws.secondaryTabId;
        let splitEnabled = ws.splitEnabled;
        if (secondaryTabId === tabId) {
          secondaryTabId = null;
          splitEnabled = false;
        }
        if (activeTabId === tabId) {
          let next = tabs.find((item) => item.id !== tabId && !item.hibernated) ?? null;
          if (!next) {
            const home = createTab(NEW_TAB_URL, 'Home');
            tabs = [...tabs, home];
            next = home;
          }
          activeTabId = next.id;
          if (next.hibernated) {
            const idx = tabs.findIndex((item) => item.id === next.id);
            if (idx >= 0) tabs[idx] = { ...tabs[idx], hibernated: false };
          }
        }
        const active = tabs.find((item) => item.id === activeTabId);
        set({
          workspaces: {
            ...get().workspaces,
            [wsId]: {
              ...ws,
              tabs,
              activeTabId,
              secondaryTabId,
              splitEnabled,
            },
          },
          addressDraft: addressBarValue(active?.url ?? ''),
          showContractActions: false,
        });
      },

      hibernateOthers: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const tab = get().workspaces[wsId].tabs.find((item) => item.id === tabId);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              activeTabId: tabId,
              tabs: s.workspaces[wsId].tabs.map((item) => ({
                ...item,
                hibernated: item.id !== tabId,
              })),
            },
          },
          addressDraft: addressBarValue(tab?.url ?? ''),
          showContractActions: false,
        }));
      },

      pairSplit: (leftId, rightId, anchorId) => {
        if (!leftId || !rightId || leftId === rightId) return;
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        const left = ws.tabs.find((tab) => tab.id === leftId);
        const right = ws.tabs.find((tab) => tab.id === rightId);
        if (!left || !right) return;
        const anchor = anchorId === rightId ? rightId : leftId;
        const movingId = anchor === leftId ? rightId : leftId;
        const moving = movingId === leftId ? left : right;
        const tabs = ws.tabs
          .filter((tab) => tab.id !== movingId)
          .map((tab) => (tab.id === anchor ? { ...tab, hibernated: false } : tab));
        const at = tabs.findIndex((tab) => tab.id === anchor);
        tabs.splice(anchor === leftId ? at + 1 : Math.max(0, at), 0, { ...moving, hibernated: false });
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              activeTabId: leftId,
              secondaryTabId: rightId,
              splitEnabled: true,
              tabs,
            },
          },
          addressDraft: addressBarValue(left.url),
          showContractActions: false,
        }));
      },

      releaseSplit: (tabId, place) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        if (!ws.splitEnabled || !ws.secondaryTabId) return;
        const partnerId =
          tabId === ws.activeTabId ? ws.secondaryTabId : tabId === ws.secondaryTabId ? ws.activeTabId : null;
        if (!partnerId) return;
        const dragged = ws.tabs.find((tab) => tab.id === tabId);
        if (!dragged) return;
        const tabs = ws.tabs.filter((tab) => tab.id !== tabId);
        const at = tabs.findIndex((tab) => tab.id === partnerId);
        if (at >= 0) tabs.splice(place === 'above' ? at : at + 1, 0, dragged);
        else tabs.push(dragged);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...s.workspaces[wsId],
              tabs,
              splitEnabled: false,
              secondaryTabId: null,
            },
          },
        }));
      },

      splitBeside: (tabId) => {
        const wsId = get().activeWorkspaceId;
        const ws = get().workspaces[wsId];
        const index = ws.tabs.findIndex((tab) => tab.id === tabId);
        if (index < 0) return;
        const extra = createTab(NEW_TAB_URL, 'Home');
        const tabs = [...ws.tabs];
        tabs.splice(index + 1, 0, extra);
        set((s) => ({
          workspaces: {
            ...s.workspaces,
            [wsId]: {
              ...ws,
              tabs,
              activeTabId: tabId,
              secondaryTabId: extra.id,
              splitEnabled: true,
            },
          },
          addressDraft: addressBarValue(ws.tabs[index]?.url ?? ''),
        }));
      },

      addFavorite: (title, url, favicon = null, groupId = null) => {
        if (!url || isHomeUrl(url)) return;
        set((s) => {
          const existing = s.favorites.find((item) => item.url === url);
          const fav: Favorite = existing
            ? {
                ...existing,
                title: title || existing.title,
                favicon: favicon || existing.favicon,
                groupId,
              }
            : {
                id: uid('fav'),
                title,
                url,
                favicon,
                workspaceId: get().activeWorkspaceId,
                createdAt: Date.now(),
                groupId,
              };
          return {
            favorites: [fav, ...s.favorites.filter((item) => item.url !== url)].slice(0, 200),
          };
        });
      },

      placeBookmark: (groupId) => {
        const tab = get().getActiveTab();
        if (!tab || isHomeUrl(tab.url)) return;
        const existing = get().favorites.find((item) => item.url === tab.url);
        if (existing && (existing.groupId ?? null) === groupId) {
          get().removeFavorite(existing.id);
          return;
        }
        get().addFavorite(tab.title, tab.url, tab.favicon, groupId);
      },

      createBookmarkGroup: (name) => {
        const trimmed = name.trim().slice(0, 40);
        if (!trimmed) return '';
        const id = uid('grp');
        set((s) => ({
          bookmarkGroups: [
            ...s.bookmarkGroups,
            { id, name: trimmed, createdAt: Date.now() },
          ],
        }));
        return id;
      },

      removeFavorite: (id) =>
        set((s) => ({ favorites: s.favorites.filter((f) => f.id !== id) })),

      removeBookmarkGroup: (id) =>
        set((s) => ({
          bookmarkGroups: s.bookmarkGroups.filter((group) => group.id !== id),
          favorites: s.favorites.filter((item) => item.groupId !== id),
        })),

      renameBookmarkGroup: (id, name) => {
        const trimmed = name.trim().slice(0, 40);
        if (!trimmed) return;
        set((s) => ({
          bookmarkGroups: s.bookmarkGroups.map((group) =>
            group.id === id ? { ...group, name: trimmed } : group,
          ),
        }));
      },

      addHistory: (title, url, favicon = null) => {
        if (!url || url === 'about:blank' || isHomeUrl(url)) return;
        set((s) => {
          const previous = s.history.find((item) => item.url === url);
          const entry: HistoryEntry = {
            id: previous?.id ?? uid('hist'),
            title: title || previous?.title || url,
            url,
            visitedAt: Date.now(),
            workspaceId: get().activeWorkspaceId,
            visits: (previous?.visits ?? (previous ? 1 : 0)) + 1,
            favicon: slimFavicon(favicon || previous?.favicon),
          };
          return {
            history: [entry, ...s.history.filter((item) => item.url !== url)].slice(0, 120),
          };
        });
      },

      clearHistory: () => set({ history: [] }),

      addWatchlist: (address, label) => {
        const item: WatchlistItem = {
          id: uid('wl'),
          address,
          label: label || address.slice(0, 6) + '…' + address.slice(-4),
          createdAt: Date.now(),
        };
        set((s) => ({
          watchlist: [
            item,
            ...s.watchlist.filter((w) => w.address !== address),
          ].slice(0, 100),
        }));
      },

      removeWatchlist: (id) =>
        set((s) => ({ watchlist: s.watchlist.filter((w) => w.id !== id) })),

      applySession: (snapshot) => {
        set({
          workspaces: snapshot.workspaces,
          activeWorkspaceId: snapshot.activeWorkspaceId,
          compactMode: snapshot.compactMode,
          favorites: snapshot.favorites,
          history: snapshot.history,
          watchlist: snapshot.watchlist,
        });
      },

      acceptSessionRestore: () => {
        const pending = get().sessionRestore;
        if (!pending) return;
        const workspaces = { ...pending.workspaces } as Record<WorkspaceId, WorkspaceState>;
        for (const id of Object.keys(workspaces) as WorkspaceId[]) {
          const workspace = workspaces[id];
          workspaces[id] = {
            ...workspace,
            tabs: workspace.tabs.map((tab) => {
              const awake =
                tab.id === workspace.activeTabId ||
                (workspace.splitEnabled && tab.id === workspace.secondaryTabId);
              return awake && tab.hibernated ? { ...tab, hibernated: false } : tab;
            }),
          };
        }
        const active = workspaces[pending.activeWorkspaceId];
        const tab = active?.tabs.find((item) => item.id === active.activeTabId);
        set({
          sessionRestore: null,
          workspaces,
          activeWorkspaceId: pending.activeWorkspaceId,
          compactMode: pending.compactMode,
          addressDraft: addressBarValue(tab?.url ?? ''),
          omnibox: null,
          sidebarWallet: false,
        });
      },

      declineSessionRestore: () => {
        set({ sessionRestore: null });
      },

      toSession: () => {
        const s = get();
        return {
          version: 1 as const,
          workspaces: s.workspaces,
          activeWorkspaceId: s.activeWorkspaceId,
          compactMode: s.compactMode,
          favorites: s.favorites,
          history: s.history,
          watchlist: s.watchlist,
          savedAt: Date.now(),
        };
      },
    }),
    {
      name: persistName,
      storage:
        chromePanel || incognitoWindow
          ? createJSONStorage(() => memoryStorage())
          : freshWindow
            ? createJSONStorage(() => sessionStorage)
            : deferredLocalStorage(),
      partialize: (s) => ({
        workspaces: s.workspaces,
        activeWorkspaceId: s.activeWorkspaceId,
        compactMode: s.compactMode,
        bookmarksBar: s.bookmarksBar,
        tabBar: s.tabBar,
        sidebarTransparent: s.sidebarTransparent,
        cryptoPrices: s.cryptoPrices,
        topBarPrices: s.topBarPrices,
        topBarCoins: s.topBarCoins,
        sidebarStyle: s.sidebarStyle,
        sidebarLocked: s.sidebarLocked,
        sidebarWidth: s.sidebarWidth,
        mutedOrigins: s.mutedOrigins,
        sitePerms: s.sitePerms,
        favorites: s.favorites,
        bookmarkGroups: s.bookmarkGroups,
        bookmarksSeeded: s.bookmarksSeeded,
        bookmarkSeedVersion: s.bookmarkSeedVersion,
        history: slimHistory(s.history),
        watchlist: s.watchlist,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (chromePanel) {
          state.setHydrated(true);
          return;
        }
        if (incognitoWindow) {
          const openUrl = windowParams.get('open');
          if (openUrl && /^https?:\/\//i.test(openUrl)) {
            const ws = state.workspaces[state.activeWorkspaceId];
            const tab = ws.tabs[0];
            if (tab) {
              let title = openUrl;
              try {
                title = new URL(openUrl).hostname;
              } catch {
                title = openUrl;
              }
              state.updateTab(tab.id, { url: openUrl, title, isLoading: true });
              state.setAddressDraft(openUrl);
            }
          }
          state.setHydrated(true);
          return;
        }
        if (freshWindow && !freshHasState) {
          try {
            const raw = localStorage.getItem(PERSIST_KEY);
            const parsed = raw
              ? (JSON.parse(raw) as {
                  state?: {
                    favorites?: Favorite[];
                    bookmarkGroups?: BookmarkGroup[];
                    bookmarksSeeded?: boolean;
                    bookmarkSeedVersion?: number;
                    history?: HistoryEntry[];
                    bookmarksBar?: boolean;
                    tabBar?: boolean;
                    sidebarTransparent?: boolean;
                    cryptoPrices?: boolean;
                    topBarPrices?: boolean;
                    topBarCoins?: QuoteSymbol[];
                    sidebarStyle?: 'slide' | 'clean';
                    watchlist?: WatchlistItem[];
                    sitePerms?: Record<string, SitePermission>;
                  };
                })
              : null;
            const data = parsed?.state;
            if (data) {
              if (Array.isArray(data.favorites)) state.favorites = data.favorites;
              if (Array.isArray(data.bookmarkGroups)) state.bookmarkGroups = data.bookmarkGroups;
              if (typeof data.bookmarksSeeded === 'boolean') state.bookmarksSeeded = data.bookmarksSeeded;
              if (typeof data.bookmarkSeedVersion === 'number') state.bookmarkSeedVersion = data.bookmarkSeedVersion;
              if (Array.isArray(data.history)) state.history = data.history;
              if (typeof data.bookmarksBar === 'boolean') state.bookmarksBar = data.bookmarksBar;
              if (typeof data.tabBar === 'boolean') state.tabBar = data.tabBar;
              if (typeof data.sidebarTransparent === 'boolean') state.sidebarTransparent = data.sidebarTransparent;
              if (typeof data.cryptoPrices === 'boolean') state.cryptoPrices = data.cryptoPrices;
              if (typeof data.topBarPrices === 'boolean') state.topBarPrices = data.topBarPrices;
              if (Array.isArray(data.topBarCoins)) {
                state.topBarCoins = data.topBarCoins.filter(
                  (symbol): symbol is QuoteSymbol => symbol === 'SOL' || symbol === 'BTC' || symbol === 'ETH',
                );
              }
              if (data.sidebarStyle === 'slide' || data.sidebarStyle === 'clean') state.sidebarStyle = data.sidebarStyle;
              if (Array.isArray(data.watchlist)) state.watchlist = data.watchlist;
              if (data.sitePerms && typeof data.sitePerms === 'object') state.sitePerms = data.sitePerms;
            }
          } catch {
            // The main profile can be missing on a first launch.
          }
          const openUrl = windowParams.get('open');
          if (openUrl && /^https?:\/\//i.test(openUrl)) {
            const ws = state.workspaces[state.activeWorkspaceId];
            const tab = ws.tabs[0];
            if (tab) {
              let title = openUrl;
              try {
                title = new URL(openUrl).hostname;
              } catch {
                title = openUrl;
              }
              state.updateTab(tab.id, { url: openUrl, title, isLoading: true });
              state.setAddressDraft(openUrl);
            }
            state.setHydrated(true);
            return;
          }
        }
        const previousWorkspaces = state.workspaces;
        const previousActive = state.activeWorkspaceId;
        const restorable = !freshWindow && hasRestorableTabs(previousWorkspaces);
        state.workspaces = initialWorkspaces();
        state.activeWorkspaceId = 'solana';
        state.addressDraft = '';
        state.sidebarWallet = false;
        state.sessionRestore = restorable
          ? {
              version: 1,
              workspaces: previousWorkspaces,
              activeWorkspaceId: previousActive,
              compactMode: state.compactMode,
              favorites: state.favorites,
              history: state.history,
              watchlist: state.watchlist,
              savedAt: Date.now(),
            }
          : null;
        const openUrl = windowParams.get('open');
        if (openUrl && /^https?:\/\//i.test(openUrl)) state.addTab(openUrl);
        const seenSeed = state.bookmarkSeedVersion || (state.bookmarksSeeded ? 1 : 0);
        if (seenSeed < BOOKMARK_SEED_VERSION) {
          const catalog = seenSeed < 1 ? DEFAULT_BOOKMARKS : DEFAULT_BOOKMARKS.slice(4);
          const have = new Set(state.favorites.map((fav) => fav.url));
          const missing = catalog
            .filter((item) => !have.has(item.url))
            .map((item) => ({
              id: uid('fav'),
              title: item.title,
              url: item.url,
              favicon: null,
              workspaceId: 'solana' as WorkspaceId,
              createdAt: Date.now(),
            }));
          const favorites = [...state.favorites, ...missing].slice(0, 200);
          queueMicrotask(() => {
            useBrowserStore.setState({
              favorites,
              bookmarksSeeded: true,
              bookmarkSeedVersion: BOOKMARK_SEED_VERSION,
            });
          });
        }
        state.setHydrated(true);
        if (freshWindow && !freshHasState) {
          queueMicrotask(() => {
            const current = useBrowserStore.getState();
            useBrowserStore.setState({
              favorites: [...current.favorites],
              bookmarkGroups: [...current.bookmarkGroups],
              history: [...current.history],
              watchlist: [...current.watchlist],
            });
          });
        }
      },
    },
  ),
);

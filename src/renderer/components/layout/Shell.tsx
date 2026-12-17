import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  EXTENSIONS_URL,
  HOME_URL,
  addressBarValue,
  isHomeUrl,
  isShellUrl,
  isSiteSettingsUrl,
  type ChromeAction,
  type SidebarAction,
  type SidebarSnapshot,
} from '../../../shared/types';
import {
  addressTyping,
  chromeDismissGuarded,
  chromeUiBusy,
  pickChrome,
} from '../../services/chrome-sync';
import { getApi, isElectron } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useSidebarPeek } from '../../hooks/useSidebarPeek';
import { hideGuestPages } from '../../hooks/useViewSync';
import { focusNewTabSearch } from '../../services/focus-address';
import { presentChrome, releaseChrome } from '../../services/page-actions';
import { runTabCommand } from '../../services/tab-actions';
import { AppMenu } from '../menu/AppMenu';
import { BookmarkMenu } from '../menu/BookmarkGroupPicker';
import { BookmarksBar } from '../menu/BookmarksBar';
import { FindBar } from '../menu/FindBar';
import { AdblockPopup } from '../menu/AdblockPopup';
import { ExtensionsPopup } from '../menu/ExtensionsPopup';
import { MenuPanels } from '../menu/MenuPanels';
import { PageContextMenu } from '../menu/PageContextMenu';
import { SessionRestorePrompt } from '../menu/SessionRestorePrompt';
import { TabContextMenu } from '../menu/TabContextMenu';
import { isIncognitoWindow } from '../../incognito';
import { ROUND_FRAME_INSET, setWindowTransparent, useTheme } from '../../theme';
import { ContentArea } from './ContentArea';
import { CleanSidebar } from './CleanSidebar';
import { Sidebar } from './Sidebar';
import { TabBar } from './TabBar';
import { TopBar } from './TopBar';

const homeReturn = new Map<string, string>();

export function Shell() {
  const addTab = useBrowserStore((s) => s.addTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const setActiveTab = useBrowserStore((s) => s.setActiveTab);
  const toggleSplit = useBrowserStore((s) => s.toggleSplit);
  const setAddressDraft = useBrowserStore((s) => s.setAddressDraft);
  const updateTab = useBrowserStore((s) => s.updateTab);
  const addHistory = useBrowserStore((s) => s.addHistory);
  const getActiveTab = useBrowserStore((s) => s.getActiveTab);
  const sidebarStyle = useBrowserStore((s) => s.sidebarStyle);
  const sidebarLocked = useBrowserStore((s) => s.sidebarLocked);
  const sidebarWidth = useBrowserStore((s) => s.sidebarWidth);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const sidebarWallet = useBrowserStore((s) => s.sidebarWallet);
  const sidebarTransparent = useBrowserStore((s) => s.sidebarTransparent);
  const cryptoPrices = useBrowserStore((s) => s.cryptoPrices);
  const theme = useTheme();
  const roundFrame = theme.corners === 'round';
  const workspaces = useBrowserStore((s) => s.workspaces);
  const favorites = useBrowserStore((s) => s.favorites);
  const bookmarkGroups = useBrowserStore((s) => s.bookmarkGroups);
  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);

  const menuOpen = useBrowserStore((s) => s.commandPaletteOpen);
  const browserPanel = useBrowserStore((s) => s.browserPanel);
  const omnibox = useBrowserStore((s) => s.omnibox);
  const quote = useBrowserStore((s) => s.quote);
  const tabMenu = useBrowserStore((s) => s.tabMenu);
  const pageMenu = useBrowserStore((s) => s.pageMenu);
  const extensionsMenu = useBrowserStore((s) => s.extensionsMenu);
  const adblockMenu = useBrowserStore((s) => s.adblockMenu);
  const bookmarkMenu = useBrowserStore((s) => s.bookmarkMenu);
  const siteInfo = useBrowserStore((s) => s.siteInfo);
  const domainCheck = useBrowserStore((s) => s.domainCheck);
  const sitePerms = useBrowserStore((s) => s.sitePerms);
  const hydrated = useBrowserStore((s) => s.hydrated);
  const setTabMenu = useBrowserStore((s) => s.setTabMenu);
  const cleanSidebar = !roundFrame && sidebarStyle === 'clean';
  const slideLocked = roundFrame || sidebarStyle === 'slide' ? sidebarLocked && !cleanSidebar : false;
  const autoHide = !cleanSidebar && !slideLocked;
  const { peeking, open, scheduleClose } = useSidebarPeek(autoHide);
  const sidebarExpanded = cleanSidebar ? sidebarWallet : slideLocked ? true : peeking;
  const windowGlass = sidebarTransparent && sidebarStyle !== 'clean';
  // Transparent mode: paint the sidebar in this window. A separate WebContentsView
  // overlay kills window alpha on Wayland, so top-bar glass goes solid black.
  const inlineSidebar = !isElectron() || windowGlass;
  // Same for menus/popups — chrome overlay WebContentsView also kills glass.
  const inlineChrome = !isElectron() || windowGlass;
  const activeUrl = useBrowserStore((s) => {
    const ws = s.workspaces[s.activeWorkspaceId];
    return ws?.tabs.find((tab) => tab.id === ws.activeTabId)?.url ?? '';
  });
  // Sharp + glass over Home: overlay the shell art so backdrop-blur can frost it
  // (same trick as the homepage search bar). Round always keeps the floating page
  // card clear of the sidebar so locked Round layout stays inset + guttered.
  const overShellArt = !roundFrame && windowGlass && isShellUrl(activeUrl);
  const sidebarOpen =
    !cleanSidebar && (slideLocked || (inlineSidebar && sidebarExpanded));
  const sidebarDocked = sidebarOpen && !overShellArt;
  // Round: floating page card with gutters; locked sidebar leaves a chrome gap.
  const pageLeftInset = roundFrame
    ? sidebarDocked
      ? sidebarWidth + ROUND_FRAME_INSET
      : ROUND_FRAME_INSET
    : sidebarDocked
      ? sidebarWidth
      : 0;
  const electron = isElectron();

  useEffect(() => {
    if (roundFrame) useBrowserStore.getState().applyRoundChrome(true);
  }, [roundFrame]);

  useEffect(() => {
    setWindowTransparent(sidebarTransparent && sidebarStyle !== 'clean');
  }, [sidebarTransparent, sidebarStyle]);
  const quoteTimer = useRef<number | null>(null);
  const holdQuote = useCallback(() => {
    if (quoteTimer.current !== null) window.clearTimeout(quoteTimer.current);
    quoteTimer.current = null;
  }, []);
  const releaseQuote = useCallback(() => {
    holdQuote();
    quoteTimer.current = window.setTimeout(() => {
      useBrowserStore.setState({ quote: null });
      quoteTimer.current = null;
    }, 180);
  }, [holdQuote]);

  const navigateActive = useCallback(
    (url: string) => {
      const tab = getActiveTab();
      if (!tab) return;
      useBrowserStore.setState({ siteInfo: null, domainCheck: null });
      if (isShellUrl(url)) {
        const home = isHomeUrl(url);
        setAddressDraft(addressBarValue(url));
        updateTab(tab.id, {
          url,
          title: home ? 'Home' : isSiteSettingsUrl(url) ? 'Site settings' : 'Extensions',
          favicon: null,
          isLoading: false,
          canGoBack: !isShellUrl(tab.url) || tab.canGoBack,
        });
        if (!isShellUrl(tab.url)) {
          homeReturn.set(tab.id, tab.url);
          hideGuestPages();
        }
        return;
      }
      setAddressDraft(url);
      let title = url;
      try {
        title = new URL(url).hostname;
      } catch {
        // keep url
      }
      updateTab(tab.id, {
        url,
        title,
        isLoading: true,
      });
      if (!isElectron()) {
        const tabId = tab.id;
        window.setTimeout(() => {
          const current = useBrowserStore
            .getState()
            .getActiveWorkspace()
            .tabs.find((item) => item.id === tabId);
          if (current?.url === url && current.isLoading) updateTab(tabId, { isLoading: false });
        }, 1400);
      }
      if (!isElectron() && !isIncognitoWindow()) {
        addHistory(title, url);
      }
      void getApi().navigate(tab.id, url);
    },
    [addHistory, getActiveTab, setAddressDraft, updateTab],
  );

  const handleNewTab = useCallback(
    (url?: string) => {
      const tab = addTab(url);
      if (isShellUrl(tab.url)) hideGuestPages();
      else void getApi().createTab(tab.id, tab.url);
      setAddressDraft(addressBarValue(tab.url));
      if (isHomeUrl(tab.url)) focusNewTabSearch(true);
    },
    [addTab, setAddressDraft],
  );

  const handleCloseTab = useCallback(
    (tabId?: string) => {
      const active = getActiveTab();
      const id = tabId ?? active?.id;
      if (!id) return;
      const next = closeTab(id);
      void getApi().destroyTab(id);
      if (next && next !== id) {
        const nextTab = useBrowserStore
          .getState()
          .getActiveWorkspace()
          .tabs.find((t) => t.id === next);
        if (nextTab) setAddressDraft(addressBarValue(nextTab.url));
      }
    },
    [closeTab, getActiveTab, setAddressDraft],
  );

  const shortcuts = useMemo(
    () => ({
      onNewTab: (url?: string) => handleNewTab(url),
      onCloseTab: () => handleCloseTab(),
      onToggleSplit: () => toggleSplit(),
      onNavigate: (url: string) => navigateActive(url),
    }),
    [handleCloseTab, handleNewTab, navigateActive, toggleSplit],
  );

  useKeyboardShortcuts(shortcuts);

  useEffect(() => {
    if (!electron) return;
    return getApi().onTabMoved(({ url, title }) => {
      const tab = useBrowserStore.getState().addTab(url || undefined);
      if (title && url) useBrowserStore.getState().updateTab(tab.id, { title });
      if (isShellUrl(tab.url)) hideGuestPages();
      else void getApi().createTab(tab.id, tab.url);
      setAddressDraft(addressBarValue(tab.url));
      if (isHomeUrl(tab.url)) focusNewTabSearch(true);
    });
  }, [electron, setAddressDraft]);

  useEffect(() => {
    if (!electron) return;
    return getApi().onTabDragClose((tabId) => {
      handleCloseTab(tabId);
    });
  }, [electron, handleCloseTab]);

  useEffect(() => {
    if (!electron) return;
    void import('../../services/tab-drag').then((mod) => {
      void mod.ensureWindowId();
    });
  }, [electron]);

  useEffect(() => {
    if (!electron || !hydrated) return;
    if (new URLSearchParams(window.location.search).get('panel') === 'chrome') return;
    const list = Object.entries(sitePerms).map(([origin, perm]) => ({ origin, ...perm }));
    void getApi().setSitePermissions(list);
  }, [electron, hydrated, sitePerms]);

  useEffect(() => {
    if (!electron) return;
    return getApi().onPageMenu((menu) => {
      useBrowserStore.getState().setPageMenu(menu);
    });
  }, [electron]);

  useEffect(() => {
    if (!electron) return;
    return getApi().onDownloadUpdated((event) => {
      const store = useBrowserStore.getState();
      store.pushDownload(event);
      if (event.state === 'completed' && store.browserPanel !== 'downloads') store.setDownloadReady(true);
    });
  }, [electron]);

  const pointerWasPast = useRef(false);
  useEffect(() => {
    if (!electron || !autoHide) return;
    const onMove = (event: MouseEvent) => {
      if (event.clientX <= 4) {
        pointerWasPast.current = false;
        open();
        return;
      }
      const past = event.clientX > sidebarWidth + 16;
      if (past && !pointerWasPast.current) scheduleClose();
      pointerWasPast.current = past;
    };
    window.addEventListener('mousemove', onMove, true);
    return () => window.removeEventListener('mousemove', onMove, true);
  }, [autoHide, electron, open, scheduleClose, sidebarWidth]);

  useEffect(() => {
    if (!electron || !autoHide) return;
    return getApi().onSidebarEdge((phase) => {
      if (phase === 'enter') {
        open();
        return;
      }
      scheduleClose();
      useBrowserStore.setState({ quote: null });
    });
  }, [autoHide, electron, open, scheduleClose]);

  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    const publish = () => {
      const state = useBrowserStore.getState();
      const snapshot: SidebarSnapshot = {
        activeWorkspaceId: state.activeWorkspaceId,
        workspaces: state.workspaces,
        favorites: state.favorites,
        bookmarkGroups: state.bookmarkGroups,
        sidebarWallet: state.sidebarWallet,
        sidebarTransparent: state.sidebarTransparent,
        cryptoPrices: state.cryptoPrices,
        sidebarLocked: state.sidebarLocked,
        sidebarWidth: state.sidebarWidth,
        roundFrame,
      };
      api.publishSidebarState(snapshot);
    };
    let sidebarTimer = 0;
    const publishSoon = () => {
      if (sidebarTimer) return;
      sidebarTimer = window.setTimeout(() => {
        sidebarTimer = 0;
        publish();
      }, 0);
    };
    publish();
    const unsubStore = useBrowserStore.subscribe(publishSoon);
    const unsubAction = api.onSidebarAction((action: SidebarAction) => {
      if (action.type === 'hello') {
        publish();
        return;
      }
      if (action.type === 'enter') {
        open();
        return;
      }
      if (action.type === 'leave') {
        if (useBrowserStore.getState().sidebarLocked) return;
        if (!useBrowserStore.getState().tabMenu) scheduleClose();
        return;
      }
      if (action.type === 'menu') {
        useBrowserStore.setState({
          commandPaletteOpen: true,
          browserPanel: null,
          extensionsMenu: null,
          adblockMenu: null,
          tabMenu: null,
          pageMenu: null,
          omnibox: null,
          quote: null,
        });
        return;
      }
      if (action.type === 'downloads') {
        const store = useBrowserStore.getState();
        if (store.browserPanel === 'downloads') {
          store.setBrowserPanel(null);
          return;
        }
        store.setExtensionsMenu(null);
        store.setAdblockMenu(null);
        store.openBrowserPanel('downloads');
        return;
      }
      if (action.type === 'extensions') {
        const store = useBrowserStore.getState();
        if (store.extensionsMenu) {
          store.setExtensionsMenu(null);
          return;
        }
        store.setAdblockMenu(null);
        store.setBrowserPanel(null);
        store.setExtensionsMenu({ x: action.x, y: action.y });
        return;
      }
      if (action.type === 'adblock') {
        const store = useBrowserStore.getState();
        if (store.adblockMenu) {
          store.setAdblockMenu(null);
          return;
        }
        store.setExtensionsMenu(null);
        store.setBrowserPanel(null);
        store.setAdblockMenu({ x: action.x, y: action.y });
        return;
      }
      if (action.type === 'bookmark-menu') {
        const store = useBrowserStore.getState();
        if (store.bookmarkMenu) {
          store.setBookmarkMenu(null);
          return;
        }
        store.setBookmarkMenu({ x: action.x, y: action.y });
        return;
      }
      if (action.type === 'toggle-lock') {
        useBrowserStore.getState().toggleSidebarLocked();
        return;
      }
      if (action.type === 'resize') {
        useBrowserStore.getState().setSidebarWidth(action.width);
        return;
      }
      if (action.type === 'quote') {
        holdQuote();
        useBrowserStore.setState({
          quote: { symbol: action.symbol, x: action.x, bottom: action.bottom },
          commandPaletteOpen: false,
          browserPanel: null,
          extensionsMenu: null,
          adblockMenu: null,
          tabMenu: null,
          pageMenu: null,
          omnibox: null,
        });
        return;
      }
      if (action.type === 'quote-close') {
        releaseQuote();
        return;
      }
      if (action.type === 'set-workspace') {
        useBrowserStore.getState().setActiveWorkspace(action.id);
        return;
      }
      if (action.type === 'select-tab') {
        setActiveTab(action.id);
        return;
      }
      if (action.type === 'close-tab') {
        handleCloseTab(action.id);
        return;
      }
      if (action.type === 'new-tab') handleNewTab();
      if (action.type === 'open-url') handleNewTab(action.url);
      if (action.type === 'go-back') {
        const tab = getActiveTab();
        if (!tab) return;
        if (isShellUrl(tab.url)) {
          const previous = homeReturn.get(tab.id);
          if (previous) navigateActive(previous);
          return;
        }
        void getApi().goBack(tab.id);
        return;
      }
      if (action.type === 'go-forward') {
        const tab = getActiveTab();
        if (tab) void getApi().goForward(tab.id);
        return;
      }
      if (action.type === 'reload') {
        const tab = getActiveTab();
        if (!tab || isShellUrl(tab.url)) return;
        updateTab(tab.id, { isLoading: true });
        void getApi().reload(tab.id);
        return;
      }
      if (action.type === 'stop') {
        const tab = getActiveTab();
        if (tab) void getApi().stop(tab.id);
        return;
      }
      if (action.type === 'delete-favorite') useBrowserStore.getState().removeFavorite(action.id);
      if (action.type === 'delete-group') useBrowserStore.getState().removeBookmarkGroup(action.id);
      if (action.type === 'rename-group') useBrowserStore.getState().renameBookmarkGroup(action.id, action.name);
      if (action.type === 'move-tab') useBrowserStore.getState().moveTab(action.id, action.index);
      if (action.type === 'split-tabs') {
        useBrowserStore.getState().pairSplit(action.leftId, action.rightId, action.anchorId);
      }
      if (action.type === 'release-split') {
        useBrowserStore.getState().releaseSplit(action.tabId, action.place);
      }
      if (action.type === 'toggle-split') toggleSplit();
      if (action.type === 'tab-menu') {
        useBrowserStore.getState().setTabMenu({ tabId: action.id, x: action.x, y: action.y });
      }
    });
    return () => {
      if (sidebarTimer) window.clearTimeout(sidebarTimer);
      unsubStore();
      unsubAction();
    };
  }, [
    electron,
    handleCloseTab,
    handleNewTab,
    holdQuote,
    navigateActive,
    open,
    releaseQuote,
    roundFrame,
    scheduleClose,
    setActiveTab,
  ]);

  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    let last = '';
    let applying = false;
    let publishTimer = 0;
    const flush = () => {
      publishTimer = 0;
      if (applying) return;
      const state = useBrowserStore.getState();
      // Typing normally pauses sync so live keystrokes stay local — but opening
      // the star/bookmark (or any chrome UI) must still reach the overlay.
      if (addressTyping() && !chromeUiBusy(state)) return;
      const snapshot = pickChrome(state);
      const raw = JSON.stringify(snapshot);
      if (raw === last) return;
      last = raw;
      api.publishChromeState(snapshot);
    };
    const publish = () => {
      if (publishTimer) return;
      publishTimer = window.setTimeout(flush, 0);
    };
    publish();
    const unsubStore = useBrowserStore.subscribe(publish);
    const unsubAction = api.onChromeAction((action: ChromeAction) => {
      if (action.type === 'hello') {
        last = '';
        publish();
        return;
      }
      if (action.type === 'sync') {
        const raw = JSON.stringify(action.snapshot);
        if (raw === last) return;
        last = raw;
        applying = true;
        const {
          workspaces: _workspaces,
          activeWorkspaceId: _activeWorkspaceId,
          addressDraft: _addressDraft,
          ...rest
        } = action.snapshot;
        useBrowserStore.setState(rest);
        applying = false;
        return;
      }
      if (action.type === 'navigate') {
        useBrowserStore.setState({ omnibox: null });
        navigateActive(action.url);
        return;
      }
      if (action.type === 'new-tab') {
        handleNewTab(action.url);
        return;
      }
      if (action.type === 'toggle-split') toggleSplit();
      if (action.type === 'set-workspace') setActiveWorkspace(action.id);
      if (action.type === 'tab-command') void runTabCommand(action.tabId, action.command);
      if (action.type === 'close-tab') handleCloseTab(action.tabId);
      if (action.type === 'close-tab-menu') useBrowserStore.getState().setTabMenu(null);
      if (action.type === 'close-page-menu') useBrowserStore.getState().setPageMenu(null);
      if (action.type === 'page-menu-command') {
        useBrowserStore.getState().setPageMenu(null);
        void getApi().runPageMenu(action.command);
      }
      if (action.type === 'close-extensions-menu') useBrowserStore.getState().setExtensionsMenu(null);
      if (action.type === 'close-bookmark-menu') useBrowserStore.getState().setBookmarkMenu(null);
      if (action.type === 'extensions-changed') useBrowserStore.getState().bumpExtensions();
      if (action.type === 'quote-hold') holdQuote();
      if (action.type === 'quote-close') releaseQuote();
    });
    const unsubDismiss = api.onChromeDismiss(() => {
      if (chromeDismissGuarded()) return;
      const state = useBrowserStore.getState();
      if (!state.commandPaletteOpen && !state.browserPanel && !state.tabMenu && !state.pageMenu && !state.extensionsMenu && !state.adblockMenu && !state.bookmarkMenu && !state.omnibox && !state.quote && !state.siteInfo && !state.domainCheck) return;
      holdQuote();
      useBrowserStore.setState({
        commandPaletteOpen: false,
        browserPanel: null,
        tabMenu: null,
        pageMenu: null,
        extensionsMenu: null,
        adblockMenu: null,
        bookmarkMenu: null,
        omnibox: null,
        quote: null,
        siteInfo: null,
        domainCheck: null,
      });
    });
    return () => {
      if (publishTimer) window.clearTimeout(publishTimer);
      holdQuote();
      unsubStore();
      unsubAction();
      unsubDismiss();
    };
  }, [
    electron,
    handleCloseTab,
    handleNewTab,
    holdQuote,
    navigateActive,
    releaseQuote,
    setActiveWorkspace,
    toggleSplit,
  ]);

  const chromeBusy = Boolean(
    menuOpen ||
      browserPanel ||
      extensionsMenu ||
      adblockMenu ||
      bookmarkMenu ||
      tabMenu ||
      pageMenu ||
      omnibox ||
      siteInfo ||
      domainCheck,
  );

  useEffect(() => {
    if (!electron || !windowGlass) return;
    void getApi().placeChromeOverlay({ kind: 'show', mode: 'off' });
    if (chromeBusy) void presentChrome();
    else void releaseChrome();
  }, [chromeBusy, electron, windowGlass]);

  useEffect(() => {
    if (!electron || windowGlass) return;
    const api = getApi();
    const header = document.querySelector('header');
    const y = header ? Math.round(header.getBoundingClientRect().bottom) : 44;
    if (pageMenu) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 280,
        height: 320,
        x: pageMenu.x,
        y: pageMenu.y,
      });
      return;
    }
    if (tabMenu) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 280,
        height: 460,
        x: tabMenu.x,
        y: tabMenu.y,
      });
      return;
    }
    if (adblockMenu) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        anchor: roundFrame ? 'bottom' : undefined,
        width: 300,
        height: 340,
        x: adblockMenu.x,
        y: adblockMenu.y,
      });
      return;
    }
    if (extensionsMenu) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        anchor: roundFrame ? 'bottom' : undefined,
        width: 360,
        height: 420,
        x: extensionsMenu.x,
        y: extensionsMenu.y,
      });
      return;
    }
    if (bookmarkMenu) {
      const groups = useBrowserStore.getState().bookmarkGroups.length;
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 220,
        height: Math.min(320, 80 + groups * 32),
        x: bookmarkMenu.x,
        y: bookmarkMenu.y,
      });
      return;
    }
    if (browserPanel === 'downloads') {
      const button = document.querySelector('[data-downloads-anchor]');
      const rect = button instanceof HTMLElement ? button.getBoundingClientRect() : null;
      const right = rect
        ? Math.round(rect.right)
        : roundFrame
          ? sidebarWidth - 8
          : window.innerWidth - 8;
      const edge = roundFrame
        ? rect
          ? Math.round(rect.top - 6)
          : window.innerHeight - 48
        : rect
          ? Math.round(rect.bottom + 6)
          : y;
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        anchor: roundFrame ? 'bottom' : 'right',
        width: 448,
        height: 220,
        x: right,
        y: edge,
      });
      return;
    }
    if (browserPanel) {
      void api.placeChromeOverlay({ kind: 'show', mode: 'dialog', width: 448, height: 220, y });
      return;
    }
    if (menuOpen) {
      if (roundFrame) {
        // Round menu button sits at the bottom of the sidebar — open upward.
        const button = document.querySelector('[data-menu-anchor]');
        const rect = button instanceof HTMLElement ? button.getBoundingClientRect() : null;
        void api.placeChromeOverlay({
          kind: 'show',
          mode: 'context',
          anchor: 'bottom',
          width: 620,
          height: 420,
          x: rect ? Math.round(rect.left) : 8,
          y: rect ? Math.round(rect.top - 6) : window.innerHeight - 48,
        });
      } else {
        void api.placeChromeOverlay({ kind: 'show', mode: 'menu', width: 612, height: 420, y });
      }
      return;
    }
    if (domainCheck) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 340,
        height: 460,
        x: domainCheck.x,
        y: domainCheck.y,
      });
      return;
    }
    if (siteInfo) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 340,
        height: 420,
        x: siteInfo.x,
        y: siteInfo.y,
      });
      return;
    }
    if (omnibox) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: omnibox.width,
        height: 280,
        x: omnibox.x,
        y: omnibox.y,
        keepFocus: true,
      });
      return;
    }
    if (quote) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        anchor: 'bottom',
        width: 312,
        height: 252,
        x: quote.x,
        y: quote.bottom,
      });
      return;
    }
    void api.placeChromeOverlay({ kind: 'show', mode: 'off' });
  }, [
    browserPanel,
    electron,
    windowGlass,
    adblockMenu,
    extensionsMenu,
    bookmarkMenu,
    menuOpen,
    omnibox?.x,
    omnibox?.y,
    omnibox?.width,
    domainCheck,
    quote,
    siteInfo,
    tabMenu,
    pageMenu,
    roundFrame,
    sidebarWidth,
  ]);

  useEffect(() => {
    if (!electron) return;
    void getApi().setSidebarHotExtra(quote ? 340 : 0);
  }, [electron, quote]);

  const roundPad = ROUND_FRAME_INSET;

  useEffect(() => {
    if (!electron) return;
    if (windowGlass) {
      void getApi().setSidebarOverlay(false);
      if (!sidebarExpanded) useBrowserStore.setState({ quote: null });
      return;
    }
    void getApi().setSidebarOverlay(sidebarExpanded, sidebarWidth);
    if (!sidebarExpanded) useBrowserStore.setState({ quote: null });
  }, [electron, sidebarExpanded, sidebarWidth, windowGlass]);

  return (
    <div
      className={`relative h-full w-full overflow-hidden text-ink ${
        windowGlass
          ? roundFrame
            ? 'chrome-glass'
            : 'bg-transparent'
          : roundFrame
            ? 'bg-surface-1'
            : 'bg-surface-0'
      }`}
    >
      <div
        className={`relative flex h-full w-full overflow-hidden ${
          windowGlass ? 'bg-transparent' : roundFrame ? 'bg-surface-1' : 'bg-surface-0'
        }`}
      >
        {inlineSidebar && autoHide && !peeking && (
          <div
            className="no-drag absolute bottom-0 left-0 top-11 z-30 w-4 bg-transparent"
            onMouseEnter={open}
            aria-hidden
          />
        )}

        {cleanSidebar && (
          <CleanSidebar
            transparent={false}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            walletOpen={sidebarWallet}
            favorites={favorites}
            onSetWorkspace={setActiveWorkspace}
            onNewTab={() => handleNewTab()}
            onSelectTab={(id) => {
              setActiveTab(id);
              void getApi().focusTab(id);
            }}
            onCloseTab={(id) => handleCloseTab(id)}
            onOpenBookmark={(url) => handleNewTab(url)}
          />
        )}

        {inlineSidebar && (!cleanSidebar || sidebarWallet) && (
          <Sidebar
            floating
            expanded={sidebarExpanded}
            width={sidebarWidth}
            locked={slideLocked}
            roundFrame={roundFrame}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            walletOpen={sidebarWallet}
            transparent={sidebarTransparent}
            cryptoPrices={cryptoPrices}
            onSetWorkspace={setActiveWorkspace}
            onMouseEnter={autoHide ? open : undefined}
            onMouseLeave={autoHide ? scheduleClose : undefined}
            onNewTab={() => handleNewTab()}
            onCloseTab={(id) => handleCloseTab(id)}
            onSelectTab={(id) => {
              setActiveTab(id);
              void getApi().focusTab(id);
            }}
            favorites={favorites}
            bookmarkGroups={bookmarkGroups}
            onOpenBookmark={(url) => handleNewTab(url)}
            onDeleteFavorite={(id) => useBrowserStore.getState().removeFavorite(id)}
            onDeleteGroup={(id) => useBrowserStore.getState().removeBookmarkGroup(id)}
            onRenameGroup={(id, name) => useBrowserStore.getState().renameBookmarkGroup(id, name)}
            onMoveTab={(id, index) => useBrowserStore.getState().moveTab(id, index)}
            onSplitTabs={(leftId, rightId, anchorId) => {
              useBrowserStore.getState().pairSplit(leftId, rightId, anchorId);
            }}
            onCloseSplit={(tabId, place) => useBrowserStore.getState().releaseSplit(tabId, place)}
            onTabContext={(id, x, y) => setTabMenu({ tabId: id, x, y })}
            onToggleLock={() => useBrowserStore.getState().toggleSidebarLocked()}
            onResize={(width) => useBrowserStore.getState().setSidebarWidth(width)}
            onMenu={() =>
              useBrowserStore.setState({
                commandPaletteOpen: true,
                browserPanel: null,
                extensionsMenu: null,
                adblockMenu: null,
              })
            }
            onDownloads={() => {
              const store = useBrowserStore.getState();
              if (store.browserPanel === 'downloads') {
                store.setBrowserPanel(null);
                return;
              }
              store.setExtensionsMenu(null);
              store.setAdblockMenu(null);
              store.openBrowserPanel('downloads');
            }}
            onExtensions={(x, y) => {
              const store = useBrowserStore.getState();
              if (store.extensionsMenu) {
                store.setExtensionsMenu(null);
                return;
              }
              store.setAdblockMenu(null);
              store.setBrowserPanel(null);
              store.setExtensionsMenu({ x, y });
            }}
            onAdblock={(x, y) => {
              const store = useBrowserStore.getState();
              if (store.adblockMenu) {
                store.setAdblockMenu(null);
                return;
              }
              store.setExtensionsMenu(null);
              store.setBrowserPanel(null);
              store.setAdblockMenu({ x, y });
            }}
            onBack={() => {
              const tab = getActiveTab();
              if (!tab) return;
              if (isShellUrl(tab.url)) {
                const previous = homeReturn.get(tab.id);
                if (previous) navigateActive(previous);
                return;
              }
              void getApi().goBack(tab.id);
            }}
            onForward={() => {
              const tab = getActiveTab();
              if (tab) void getApi().goForward(tab.id);
            }}
            onReload={() => {
              const tab = getActiveTab();
              if (!tab || isShellUrl(tab.url)) return;
              updateTab(tab.id, { isLoading: true });
              void getApi().reload(tab.id);
            }}
            onStop={() => {
              const tab = getActiveTab();
              if (tab) void getApi().stop(tab.id);
            }}
          />
        )}

        {inlineChrome && pageMenu && (
          <PageContextMenu
            menu={pageMenu}
            onClose={() => useBrowserStore.getState().setPageMenu(null)}
            onCommand={(command) => {
              useBrowserStore.getState().setPageMenu(null);
              void getApi().runPageMenu(command);
            }}
          />
        )}

        {inlineChrome && tabMenu && (
          <TabContextMenu
            tabId={tabMenu.tabId}
            x={tabMenu.x}
            y={tabMenu.y}
            onClose={() => setTabMenu(null)}
            onCommand={(command) => void runTabCommand(tabMenu.tabId, command)}
          />
        )}

        {inlineChrome && bookmarkMenu && (
          <BookmarkMenu
            x={bookmarkMenu.x}
            y={bookmarkMenu.y}
            onClose={() => useBrowserStore.getState().setBookmarkMenu(null)}
          />
        )}

        {inlineChrome && adblockMenu && (
          <AdblockPopup
            x={adblockMenu.x}
            y={adblockMenu.y}
            onClose={() => useBrowserStore.getState().setAdblockMenu(null)}
          />
        )}

        {inlineChrome && extensionsMenu && (
          <ExtensionsPopup
            x={extensionsMenu.x}
            y={extensionsMenu.y}
            onClose={() => useBrowserStore.getState().setExtensionsMenu(null)}
            onManage={() => {
              useBrowserStore.getState().setExtensionsMenu(null);
              navigateActive(EXTENSIONS_URL);
            }}
          />
        )}

        {inlineChrome && menuOpen && roundFrame && <RoundBottomAppMenu
          onClose={() => useBrowserStore.setState({ commandPaletteOpen: false })}
          onNavigate={navigateActive}
          onNewTab={(url) => handleNewTab(url)}
          onToggleSplit={toggleSplit}
        />}

        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col"
          style={
            roundFrame
              ? {
                  paddingTop: roundPad,
                  paddingRight: roundPad,
                  paddingBottom: roundPad,
                  paddingLeft: pageLeftInset,
                }
              : undefined
          }
        >
          {!roundFrame && (
            <TopBar
              onNavigate={navigateActive}
              onNewTab={handleNewTab}
              onBack={() => {
                const tab = getActiveTab();
                if (!tab) return;
                if (isShellUrl(tab.url)) {
                  const previous = homeReturn.get(tab.id);
                  if (previous) navigateActive(previous);
                  return;
                }
                void getApi().goBack(tab.id);
              }}
              onForward={() => {
                const tab = getActiveTab();
                if (tab) void getApi().goForward(tab.id);
              }}
              onReload={() => {
                const tab = getActiveTab();
                if (!tab || isShellUrl(tab.url)) return;
                updateTab(tab.id, { isLoading: true });
                void getApi().reload(tab.id);
                if (!isElectron()) {
                  const tabId = tab.id;
                  window.setTimeout(() => {
                    const current = useBrowserStore
                      .getState()
                      .getActiveWorkspace()
                      .tabs.find((item) => item.id === tabId);
                    if (current?.isLoading) updateTab(tabId, { isLoading: false });
                  }, 1400);
                }
              }}
              onHome={() => navigateActive(HOME_URL)}
              onStop={() => {
                const tab = getActiveTab();
                if (tab) void getApi().stop(tab.id);
              }}
              onToggleSplit={toggleSplit}
            />
          )}
          {!roundFrame && (
            <TabBar
              onNavigate={navigateActive}
              onOpenBookmark={(url) => handleNewTab(url)}
              leading={sidebarExpanded ? sidebarWidth : 0}
            />
          )}
          {!roundFrame && <BookmarksBar onOpen={(url) => handleNewTab(url)} />}
          <div
            className={
              roundFrame
                ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--kairo-frame-radius)] ring-1 ring-white/10'
                : 'contents'
            }
          >
            <FindBar />
            <ContentArea leftInset={roundFrame ? 0 : pageLeftInset} onNavigate={navigateActive} />
          </div>
        </div>
        {inlineChrome && (
          <MenuPanels
            onNavigate={navigateActive}
            onOpenBookmark={(url) => handleNewTab(url)}
          />
        )}
        <SessionRestorePrompt />
      </div>
    </div>
  );
}

/** Round sidebar menu button is at the bottom — park AppMenu just above it. */
function RoundBottomAppMenu({
  onClose,
  onNavigate,
  onNewTab,
  onToggleSplit,
}: {
  onClose: () => void;
  onNavigate: (url: string) => void;
  onNewTab: (url?: string) => void;
  onToggleSplit: () => void;
}) {
  const [pos, setPos] = useState({ left: 8, bottom: 56 });
  useLayoutEffect(() => {
    const button = document.querySelector('[data-menu-anchor]');
    if (!(button instanceof HTMLElement)) return;
    const rect = button.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.round(rect.left)),
      bottom: Math.max(8, Math.round(window.innerHeight - rect.top + 6)),
    });
  }, []);
  return (
    <div className="fixed z-[80]" style={{ left: pos.left, bottom: pos.bottom }}>
      <AppMenu
        open
        floating={false}
        flyoutSide="right"
        onClose={onClose}
        onNavigate={onNavigate}
        onNewTab={onNewTab}
        onToggleSplit={onToggleSplit}
      />
    </div>
  );
}

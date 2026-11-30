import { useCallback, useEffect, useMemo, useRef } from 'react';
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
import { chromeDismissGuarded, pickChrome } from '../../services/chrome-sync';
import { getApi, isElectron } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useSidebarPeek } from '../../hooks/useSidebarPeek';
import { focusAddressBar } from '../../services/focus-address';
import { runTabCommand } from '../../services/tab-actions';
import { BookmarksBar } from '../menu/BookmarksBar';
import { FindBar } from '../menu/FindBar';
import { ExtensionsPopup } from '../menu/ExtensionsPopup';
import { MenuPanels } from '../menu/MenuPanels';
import { TabContextMenu } from '../menu/TabContextMenu';
import { isIncognitoWindow } from '../../incognito';
import { ContentArea } from './ContentArea';
import { CleanSidebar } from './CleanSidebar';
import { SIDEBAR_WIDTH, Sidebar } from './Sidebar';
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
  const compactMode = useBrowserStore((s) => s.compactMode);
  const sidebarStyle = useBrowserStore((s) => s.sidebarStyle);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const sidebarWallet = useBrowserStore((s) => s.sidebarWallet);
  const sidebarTransparent = useBrowserStore((s) => s.sidebarTransparent);
  const cryptoPrices = useBrowserStore((s) => s.cryptoPrices);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const favorites = useBrowserStore((s) => s.favorites);
  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);

  const menuOpen = useBrowserStore((s) => s.commandPaletteOpen);
  const browserPanel = useBrowserStore((s) => s.browserPanel);
  const omnibox = useBrowserStore((s) => s.omnibox);
  const quote = useBrowserStore((s) => s.quote);
  const tabMenu = useBrowserStore((s) => s.tabMenu);
  const extensionsMenu = useBrowserStore((s) => s.extensionsMenu);
  const siteInfo = useBrowserStore((s) => s.siteInfo);
  const sitePerms = useBrowserStore((s) => s.sitePerms);
  const hydrated = useBrowserStore((s) => s.hydrated);
  const setTabMenu = useBrowserStore((s) => s.setTabMenu);
  const cleanSidebar = sidebarStyle === 'clean';
  const autoHide = !cleanSidebar && compactMode;
  const { peeking, open, scheduleClose } = useSidebarPeek(autoHide);
  const sidebarExpanded = cleanSidebar ? sidebarWallet : !autoHide || peeking;
  const electron = isElectron();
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
      useBrowserStore.setState({ siteInfo: null });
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
      void getApi().createTab(tab.id, tab.url);
      setAddressDraft(addressBarValue(tab.url));
      if (isHomeUrl(tab.url)) focusAddressBar();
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
      onNewTab: () => handleNewTab(),
      onCloseTab: () => handleCloseTab(),
      onToggleSplit: () => toggleSplit(),
    }),
    [handleCloseTab, handleNewTab, toggleSplit],
  );

  useKeyboardShortcuts(shortcuts);

  useEffect(() => {
    if (!electron || !hydrated) return;
    if (new URLSearchParams(window.location.search).get('panel') === 'chrome') return;
    const list = Object.entries(sitePerms).map(([origin, perm]) => ({ origin, ...perm }));
    void getApi().setSitePermissions(list);
  }, [electron, hydrated, sitePerms]);

  useEffect(() => {
    if (!electron) return;
    return getApi().onDownloadUpdated((event) => {
      useBrowserStore.getState().pushDownload(event);
    });
  }, [electron]);

  useEffect(() => {
    if (!electron || !autoHide) return;
    return getApi().onSidebarEdge((phase) => {
    if (phase === 'enter') open();
    else {
      scheduleClose();
      useBrowserStore.setState({ quote: null });
    }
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
        sidebarWallet: state.sidebarWallet,
        sidebarTransparent: state.sidebarTransparent,
        cryptoPrices: state.cryptoPrices,
      };
      api.publishSidebarState(snapshot);
    };
    publish();
    const unsubStore = useBrowserStore.subscribe(publish);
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
        if (!useBrowserStore.getState().tabMenu && !useBrowserStore.getState().quote) scheduleClose();
        return;
      }
      if (action.type === 'quote') {
        holdQuote();
        open();
        useBrowserStore.setState({
          quote: { symbol: action.symbol, x: action.x, bottom: action.bottom },
          commandPaletteOpen: false,
          browserPanel: null,
          extensionsMenu: null,
          tabMenu: null,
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
      if (action.type === 'open-url') navigateActive(action.url);
      if (action.type === 'tab-menu') {
        open();
        useBrowserStore.getState().setTabMenu({ tabId: action.id, x: action.x, y: action.y });
      }
    });
    return () => {
      unsubStore();
      unsubAction();
    };
  }, [electron, handleCloseTab, handleNewTab, holdQuote, navigateActive, open, releaseQuote, scheduleClose, setActiveTab]);

  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    let last = '';
    let applying = false;
    const publish = () => {
      if (applying) return;
      const snapshot = pickChrome(useBrowserStore.getState());
      const raw = JSON.stringify(snapshot);
      if (raw === last) return;
      last = raw;
      api.publishChromeState(snapshot);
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
      if (action.type === 'close-tab-menu') useBrowserStore.getState().setTabMenu(null);
      if (action.type === 'close-extensions-menu') useBrowserStore.getState().setExtensionsMenu(null);
      if (action.type === 'extensions-changed') useBrowserStore.getState().bumpExtensions();
      if (action.type === 'quote-hold') holdQuote();
      if (action.type === 'quote-close') releaseQuote();
    });
    const unsubDismiss = api.onChromeDismiss(() => {
      if (chromeDismissGuarded()) return;
      const state = useBrowserStore.getState();
      if (!state.commandPaletteOpen && !state.browserPanel && !state.tabMenu && !state.extensionsMenu && !state.omnibox && !state.quote && !state.siteInfo) return;
      holdQuote();
      useBrowserStore.setState({
        commandPaletteOpen: false,
        browserPanel: null,
        tabMenu: null,
        extensionsMenu: null,
        omnibox: null,
        quote: null,
        siteInfo: null,
      });
    });
    return () => {
      holdQuote();
      unsubStore();
      unsubAction();
      unsubDismiss();
    };
  }, [electron, handleNewTab, holdQuote, navigateActive, releaseQuote, setActiveWorkspace, toggleSplit]);

  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    const header = document.querySelector('header');
    const y = header ? Math.round(header.getBoundingClientRect().bottom) : 44;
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
    if (extensionsMenu) {
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        width: 360,
        height: 420,
        x: extensionsMenu.x,
        y: extensionsMenu.y,
      });
      return;
    }
    if (browserPanel === 'downloads') {
      const button = document.querySelector('[data-downloads-anchor]');
      const rect = button instanceof HTMLElement ? button.getBoundingClientRect() : null;
      const right = rect ? Math.round(rect.right) : window.innerWidth - 8;
      const top = rect ? Math.round(rect.bottom + 6) : y;
      void api.placeChromeOverlay({
        kind: 'show',
        mode: 'context',
        anchor: 'right',
        width: 448,
        height: 220,
        x: right,
        y: top,
      });
      return;
    }
    if (browserPanel) {
      void api.placeChromeOverlay({ kind: 'show', mode: 'dialog', width: 448, height: 220, y });
      return;
    }
    if (menuOpen) {
      void api.placeChromeOverlay({ kind: 'show', mode: 'menu', width: 612, height: 420, y });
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
    extensionsMenu,
    menuOpen,
    omnibox?.x,
    omnibox?.y,
    omnibox?.width,
    quote,
    siteInfo,
    tabMenu,
  ]);

  useEffect(() => {
    if (!electron) return;
    void getApi().setSidebarHotExtra(quote ? 340 : 0);
  }, [electron, quote]);

  useEffect(() => {
    if (!electron) return;
    void getApi().setSidebarOverlay(sidebarExpanded);
    if (!sidebarExpanded) useBrowserStore.setState({ quote: null });
  }, [electron, sidebarExpanded]);

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-surface-0 text-ink">
      {!electron && autoHide && !peeking && (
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
          onOpenBookmark={navigateActive}
        />
      )}

      {!electron && (!cleanSidebar || sidebarWallet) && (
        <Sidebar
          floating
          expanded={sidebarExpanded}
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
          onOpenBookmark={navigateActive}
          onTabContext={(id, x, y) => setTabMenu({ tabId: id, x, y })}
        />
      )}

      {!electron && tabMenu && (
        <TabContextMenu
          tabId={tabMenu.tabId}
          x={tabMenu.x}
          y={tabMenu.y}
          onClose={() => setTabMenu(null)}
          onCommand={(command) => void runTabCommand(tabMenu.tabId, command)}
        />
      )}

      {!electron && extensionsMenu && (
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

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onSidebarPeek={autoHide ? open : undefined}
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
        <TabBar onNavigate={navigateActive} leading={sidebarExpanded ? SIDEBAR_WIDTH : 0} />
        <BookmarksBar onNavigate={navigateActive} />
        <FindBar />
        <ContentArea onNavigate={navigateActive} />
      </div>
      {!electron && <MenuPanels onNavigate={navigateActive} />}
    </div>
  );
}

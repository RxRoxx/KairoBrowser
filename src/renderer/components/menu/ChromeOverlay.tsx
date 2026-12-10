import { useEffect, useLayoutEffect } from 'react';
import { applyRemoteChrome, chromeMaySync, pickChrome } from '../../services/chrome-sync';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import { EXTENSIONS_URL, isHomeUrl, type TabMenuCommand } from '../../../shared/types';
import { isIncognitoWindow } from '../../incognito';
import { QuoteCard } from '../layout/QuoteCard';
import { AddressSuggestions } from '../navigation/AddressSuggestions';
import { DomainCheckMenu } from '../navigation/DomainCheckMenu';
import { SiteInfoMenu } from '../navigation/SiteInfoMenu';
import { buildSuggestions } from '../navigation/suggestions';
import { BookmarkMenu } from './BookmarkGroupPicker';
import { AppMenu } from './AppMenu';
import { AdblockPopup } from './AdblockPopup';
import { ExtensionsPopup } from './ExtensionsPopup';
import { MenuPanels } from './MenuPanels';
import { PageContextMenu } from './PageContextMenu';
import { TabContextMenu } from './TabContextMenu';

/** Menu and dialogs painted above the page, so the page view never has to hide. */
export function ChromeOverlay() {
  const menuOpen = useBrowserStore((s) => s.commandPaletteOpen);
  const panel = useBrowserStore((s) => s.browserPanel);
  const tabMenu = useBrowserStore((s) => s.tabMenu);
  const pageMenu = useBrowserStore((s) => s.pageMenu);
  const extensionsMenu = useBrowserStore((s) => s.extensionsMenu);
  const adblockMenu = useBrowserStore((s) => s.adblockMenu);
  const bookmarkMenu = useBrowserStore((s) => s.bookmarkMenu);
  const omnibox = useBrowserStore((s) => s.omnibox);
  const quote = useBrowserStore((s) => s.quote);
  const siteInfo = useBrowserStore((s) => s.siteInfo);
  const domainCheck = useBrowserStore((s) => s.domainCheck);
  const addressDraft = useBrowserStore((s) => s.addressDraft);
  const history = useBrowserStore((s) => s.history);
  const historyCount = history.length;
  const favoriteCount = useBrowserStore((s) => s.favorites.length);

  useEffect(() => {
    const nodes = [document.documentElement, document.body, document.getElementById('root')].filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );
    for (const node of nodes) {
      node.style.background = 'transparent';
      node.style.width = 'auto';
      node.style.height = 'auto';
      node.style.minWidth = '0';
      node.style.minHeight = '0';
      node.style.margin = '0';
      node.style.overflow = 'hidden';
    }
  }, []);

  useEffect(() => {
    const api = getApi();
    const unsubState = api.onChromeState((snapshot) => {
      applyRemoteChrome(snapshot);
    });
    api.sendChromeAction({ type: 'hello' });
    const unsubStore = useBrowserStore.subscribe(() => {
      if (!chromeMaySync()) return;
      api.sendChromeAction({ type: 'sync', snapshot: pickChrome(useBrowserStore.getState()) });
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const state = useBrowserStore.getState();
      state.setTabMenu(null);
      state.setPageMenu(null);
      state.setExtensionsMenu(null);
      state.setAdblockMenu(null);
      state.setBookmarkMenu(null);
      state.setBrowserPanel(null);
      state.setCommandPaletteOpen(false);
      useBrowserStore.setState({ omnibox: null, quote: null, siteInfo: null, domainCheck: null });
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsubState();
      unsubStore();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useLayoutEffect(() => {
    if (!menuOpen && !panel && !tabMenu && !pageMenu && !extensionsMenu && !adblockMenu && !bookmarkMenu && !omnibox && !quote && !siteInfo && !domainCheck) return;
    if (pageMenu) {
      const menu = document.querySelector('[data-page-menu]');
      const height = menu instanceof HTMLElement ? Math.ceil(menu.offsetHeight) : 0;
      const width = menu instanceof HTMLElement ? Math.ceil(menu.offsetWidth) : 0;
      void getApi().placeChromeOverlay({
        kind: 'resize',
        mode: 'context',
        width: width >= 160 ? width : 260,
        height: height >= 40 ? height : 280,
        x: pageMenu.x,
        y: pageMenu.y,
      });
      return;
    }
    if (tabMenu) {
      const menu = document.querySelector('[data-tab-menu]');
      const height = menu instanceof HTMLElement ? Math.ceil(menu.offsetHeight) : 0;
      const width = menu instanceof HTMLElement ? Math.ceil(menu.offsetWidth) : 0;
      void getApi().placeChromeOverlay({
        kind: 'resize',
        mode: 'context',
        width: width >= 120 ? width : 280,
        height: height >= 80 ? height : 460,
        x: tabMenu.x,
        y: tabMenu.y,
      });
      return;
    }
    if (bookmarkMenu) {
      const place = () => {
        const menu = document.querySelector('[data-bookmark-menu]');
        if (!(menu instanceof HTMLElement)) return;
        const height = Math.ceil(menu.offsetHeight);
        const width = Math.ceil(menu.offsetWidth);
        void getApi().placeChromeOverlay({
          kind: 'resize',
          mode: 'context',
          width: width >= 120 ? width : 220,
          height: height >= 80 ? height : 96,
          x: bookmarkMenu.x,
          y: bookmarkMenu.y,
        });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const menu = document.querySelector('[data-bookmark-menu]');
        if (menu instanceof HTMLElement) {
          observer.observe(menu);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (adblockMenu) {
      const place = () => {
        const menu = document.querySelector('[data-adblock-popup]');
        if (!(menu instanceof HTMLElement)) return;
        const height = Math.ceil(menu.offsetHeight);
        const width = Math.ceil(menu.offsetWidth);
        void getApi().placeChromeOverlay({
          kind: 'resize',
          mode: 'context',
          width: width >= 120 ? width : 300,
          height: height >= 80 ? height : 340,
          x: adblockMenu.x,
          y: adblockMenu.y,
        });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const menu = document.querySelector('[data-adblock-popup]');
        if (menu instanceof HTMLElement) {
          observer.observe(menu);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (extensionsMenu) {
      const place = () => {
        const menu = document.querySelector('[data-extensions-popup]');
        if (!(menu instanceof HTMLElement)) return;
        const height = Math.ceil(menu.offsetHeight);
        const width = Math.ceil(menu.offsetWidth);
        void getApi().placeChromeOverlay({
          kind: 'resize',
          mode: 'context',
          width: width >= 120 ? width : 360,
          height: height >= 80 ? height : 280,
          x: extensionsMenu.x,
          y: extensionsMenu.y,
        });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const menu = document.querySelector('[data-extensions-popup]');
        if (menu instanceof HTMLElement) {
          observer.observe(menu);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (domainCheck && !menuOpen && !panel) {
      const place = () => {
        const box = document.querySelector('[data-domain-check]');
        if (!(box instanceof HTMLElement)) return;
        const height = Math.ceil(box.offsetHeight);
        const width = Math.ceil(box.offsetWidth);
        if (width < 80 || height < 40) return;
        void getApi().placeChromeOverlay({
          kind: 'resize',
          mode: 'context',
          width,
          height,
          x: domainCheck.x,
          y: domainCheck.y,
        });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const box = document.querySelector('[data-domain-check]');
        if (box instanceof HTMLElement) {
          observer.observe(box);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (siteInfo && !menuOpen && !panel) {
      const place = () => {
        const box = document.querySelector('[data-site-info]');
        if (!(box instanceof HTMLElement)) return;
        const height = Math.ceil(box.offsetHeight);
        const width = Math.ceil(box.offsetWidth);
        if (width < 80 || height < 40) return;
        void getApi().placeChromeOverlay({
          kind: 'resize',
          mode: 'context',
          width,
          height,
          x: siteInfo.x,
          y: siteInfo.y,
        });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const box = document.querySelector('[data-site-info]');
        if (box instanceof HTMLElement) {
          observer.observe(box);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (omnibox && !menuOpen && !panel) {
      const place = () => {
        const box = document.querySelector('[data-omnibox]');
        if (!(box instanceof HTMLElement)) return;
        const height = Math.ceil(box.offsetHeight);
        const width = Math.ceil(box.offsetWidth);
        if (width < 80 || height < 28) return;
        void getApi().placeChromeOverlay({ kind: 'resize', mode: 'context', width, height });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const box = document.querySelector('[data-omnibox]');
        if (box instanceof HTMLElement) {
          observer.observe(box);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (quote && !omnibox && !menuOpen && !panel) {
      const place = () => {
        const box = document.querySelector('[data-quote]');
        if (!(box instanceof HTMLElement)) return;
        const height = Math.ceil(box.offsetHeight);
        const width = Math.ceil(box.offsetWidth);
        if (width < 180 || height < 120) return;
        void getApi().placeChromeOverlay({ kind: 'resize', mode: 'context', width, height });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const box = document.querySelector('[data-quote]');
        if (box instanceof HTMLElement) {
          observer.observe(box);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (panel === 'downloads') {
      const place = () => {
        const box = document.querySelector('[data-chrome-box]');
        if (!(box instanceof HTMLElement)) return;
        const height = Math.ceil(box.offsetHeight);
        const width = Math.ceil(box.offsetWidth);
        if (width < 80 || height < 40) return;
        void getApi().placeChromeOverlay({ kind: 'resize', mode: 'context', width, height });
      };
      const observer = new ResizeObserver(place);
      let frames = 0;
      let raf = 0;
      const watch = () => {
        const box = document.querySelector('[data-chrome-box]');
        if (box instanceof HTMLElement) {
          observer.observe(box);
          place();
          return;
        }
        frames += 1;
        if (frames < 30) raf = requestAnimationFrame(watch);
      };
      raf = requestAnimationFrame(watch);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(raf);
      };
    }
    if (!panel) {
      const menu = document.querySelector('[data-chrome-menu]');
      const height = menu instanceof HTMLElement ? Math.ceil(menu.offsetHeight) : 0;
      void getApi().placeChromeOverlay({
        kind: 'resize',
        mode: 'menu',
        width: 612,
        height: height >= 80 ? height : 420,
      });
      return;
    }
    const place = () => {
      const box = document.querySelector('[data-chrome-box]');
      if (!(box instanceof HTMLElement)) return;
      const height = Math.ceil(box.offsetHeight);
      const width = Math.ceil(box.offsetWidth);
      if (width >= 80 && height >= 40) {
        void getApi().placeChromeOverlay({ kind: 'resize', mode: 'dialog', width, height });
      }
    };
    const observer = new ResizeObserver(place);
    let frames = 0;
    let raf = 0;
    const watch = () => {
      const box = document.querySelector('[data-chrome-box]');
      if (box instanceof HTMLElement) {
        observer.observe(box);
        place();
        return;
      }
      frames += 1;
      if (frames < 30) raf = requestAnimationFrame(watch);
    };
    raf = requestAnimationFrame(watch);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [adblockMenu, bookmarkMenu, domainCheck, extensionsMenu, favoriteCount, historyCount, menuOpen, omnibox, pageMenu, panel, quote, siteInfo, tabMenu]);

  const onNavigate = (url: string) => {
    getApi().sendChromeAction({ type: 'navigate', url });
  };

  if (bookmarkMenu) {
    return (
      <BookmarkMenu
        placed
        x={bookmarkMenu.x}
        y={bookmarkMenu.y}
        onClose={() => {
          useBrowserStore.getState().setBookmarkMenu(null);
          getApi().sendChromeAction({ type: 'close-bookmark-menu' });
        }}
      />
    );
  }

  if (adblockMenu) {
    return (
      <AdblockPopup
        placed
        x={adblockMenu.x}
        y={adblockMenu.y}
        onClose={() => useBrowserStore.getState().setAdblockMenu(null)}
      />
    );
  }

  if (extensionsMenu) {
    return (
      <ExtensionsPopup
        placed
        x={extensionsMenu.x}
        y={extensionsMenu.y}
        onClose={() => {
          useBrowserStore.getState().setExtensionsMenu(null);
          getApi().sendChromeAction({ type: 'close-extensions-menu' });
        }}
        onManage={() => {
          getApi().sendChromeAction({ type: 'navigate', url: EXTENSIONS_URL });
          useBrowserStore.getState().setExtensionsMenu(null);
          getApi().sendChromeAction({ type: 'close-extensions-menu' });
        }}
      />
    );
  }

  if (pageMenu) {
    return (
      <PageContextMenu
        placed
        menu={pageMenu}
        onClose={() => {
          useBrowserStore.getState().setPageMenu(null);
          getApi().sendChromeAction({ type: 'close-page-menu' });
        }}
        onCommand={(command) => {
          useBrowserStore.getState().setPageMenu(null);
          getApi().sendChromeAction({ type: 'page-menu-command', command });
        }}
      />
    );
  }

  if (tabMenu) {
    return (
      <TabContextMenu
        placed
        tabId={tabMenu.tabId}
        x={tabMenu.x}
        y={tabMenu.y}
        onClose={() => {
          useBrowserStore.getState().setTabMenu(null);
          getApi().sendChromeAction({ type: 'close-tab-menu' });
        }}
        onCommand={(command: TabMenuCommand) => {
          const tabId = tabMenu.tabId;
          // Move must run here (overlay IPC). Relaying via Shell used to drop the request.
          if (command === 'move-other' || command === 'move-window') {
            void (async () => {
              const state = useBrowserStore.getState();
              const tab = state.workspaces[state.activeWorkspaceId].tabs.find((item) => item.id === tabId);
              state.setTabMenu(null);
              getApi().sendChromeAction({ type: 'close-tab-menu' });
              if (!tab) return;
              if (command === 'move-other') {
                const moved = await getApi().moveTabToWindow({ url: tab.url, title: tab.title });
                if (moved) getApi().sendChromeAction({ type: 'close-tab', tabId });
                return;
              }
              const url = isHomeUrl(tab.url) ? undefined : tab.url;
              await getApi().openWindow(isIncognitoWindow(), url);
              getApi().sendChromeAction({ type: 'close-tab', tabId });
            })();
            return;
          }
          getApi().sendChromeAction({ type: 'tab-command', tabId, command });
        }}
      />
    );
  }

  if (panel) {
    return (
      <MenuPanels
        embedded
        onNavigate={onNavigate}
        onOpenBookmark={(url) => getApi().sendChromeAction({ type: 'new-tab', url })}
      />
    );
  }

  if (menuOpen) {
    const roundMenu = document.documentElement.dataset.corners === 'round';
    return (
      <div className={`flex w-full items-start ${roundMenu ? 'justify-start' : 'justify-end'}`}>
        <AppMenu
          open
          floating={false}
          flyoutSide={roundMenu ? 'right' : 'left'}
          onClose={() => useBrowserStore.getState().setCommandPaletteOpen(false)}
          onNavigate={onNavigate}
          onNewTab={(url) => getApi().sendChromeAction({ type: 'new-tab', url })}
          onToggleSplit={() => getApi().sendChromeAction({ type: 'toggle-split' })}
          onSetWorkspace={(id) => getApi().sendChromeAction({ type: 'set-workspace', id })}
        />
      </div>
    );
  }

  if (domainCheck) {
    return <DomainCheckMenu mint={domainCheck.mint} placed />;
  }

  if (siteInfo) {
    return <SiteInfoMenu url={siteInfo.url} placed />;
  }

  if (omnibox) {
    const rows = buildSuggestions(history, addressDraft);
    if (rows.length === 0) return null;
    return (
      <div style={{ width: omnibox.width }}>
        <AddressSuggestions
          rows={rows}
          index={omnibox.index}
          onPick={(url) => {
            useBrowserStore.setState({ omnibox: null });
            onNavigate(url);
          }}
        />
      </div>
    );
  }

  if (quote) {
    return (
      <QuoteCard
        symbol={quote.symbol}
        onEnter={() => getApi().sendChromeAction({ type: 'quote-hold' })}
        onLeave={() => getApi().sendChromeAction({ type: 'quote-close' })}
      />
    );
  }

  return null;
}

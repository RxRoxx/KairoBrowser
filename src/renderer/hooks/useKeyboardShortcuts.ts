import { useEffect } from 'react';
import { HOME_URL, isHomeUrl, isShellUrl } from '../../shared/types';
import { matchShortcut, type ShortcutId } from '../../shared/shortcuts';
import { getApi, isElectron } from '../services/ipc';
import { focusAddressBar } from '../services/focus-address';
import { copyText, runDevtools, runFind, runFullscreen, runPrint, runSave, runZoom } from '../services/page-actions';
import { takeClosedTab, useBrowserStore } from '../stores/browser-store';

const WORKSPACES = {
  'workspace-1': 'solana',
  'workspace-2': 'memecoins',
  'workspace-3': 'research',
  'workspace-4': 'social',
} as const;

const TAB_INDEX: Partial<Record<ShortcutId, number>> = {
  'tab-1': 0,
  'tab-2': 1,
  'tab-3': 2,
  'tab-4': 3,
  'tab-5': 4,
  'tab-6': 5,
  'tab-7': 6,
  'tab-8': 7,
};

export function useKeyboardShortcuts(handlers: {
  onNewTab: (url?: string) => void;
  onCloseTab: () => void;
  onToggleSplit: () => void;
  onNavigate: (url: string) => void;
}) {
  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);
  const toggleCompactMode = useBrowserStore((s) => s.toggleCompactMode);
  const cleanSidebar = useBrowserStore((s) => s.sidebarStyle === 'clean');

  useEffect(() => {
    const run = (id: ShortcutId) => {
      const store = useBrowserStore.getState();
      const tab = store.getActiveTab();
      const workspace = store.getActiveWorkspace();

      if (id === 'new-tab') {
        handlers.onNewTab();
        return;
      }
      if (id === 'close-tab') {
        handlers.onCloseTab();
        return;
      }
      if (id === 'reopen-tab') {
        const closed = takeClosedTab();
        if (closed) handlers.onNewTab(closed.url);
        return;
      }
      if (id === 'next-tab' || id === 'previous-tab') {
        const tabs = workspace.tabs;
        if (tabs.length < 2) return;
        const index = tabs.findIndex((item) => item.id === workspace.activeTabId);
        const step = id === 'next-tab' ? 1 : -1;
        const next = tabs[(index + step + tabs.length) % tabs.length];
        if (!next) return;
        store.setActiveTab(next.id);
        void getApi().focusTab(next.id);
        return;
      }
      if (id === 'last-tab' || id in TAB_INDEX) {
        const tabs = workspace.tabs;
        const next = id === 'last-tab' ? tabs[tabs.length - 1] : tabs[TAB_INDEX[id] ?? -1];
        if (!next) return;
        store.setActiveTab(next.id);
        void getApi().focusTab(next.id);
        return;
      }
      if (id === 'new-window') {
        void getApi().openWindow(false);
        return;
      }
      if (id === 'incognito') {
        void getApi().openWindow(true);
        return;
      }
      if (id in WORKSPACES) {
        setActiveWorkspace(WORKSPACES[id as keyof typeof WORKSPACES]);
        return;
      }
      if (id === 'back' && tab) {
        void getApi().goBack(tab.id);
        return;
      }
      if (id === 'forward' && tab) {
        void getApi().goForward(tab.id);
        return;
      }
      if ((id === 'reload' || id === 'reload-hard') && tab) {
        void getApi().reload(tab.id, id === 'reload-hard');
        return;
      }
      if (id === 'stop' && tab) {
        void getApi().stop(tab.id);
        return;
      }
      if (id === 'home') {
        handlers.onNavigate(HOME_URL);
        return;
      }
      if (id === 'focus-address') {
        focusAddressBar();
        return;
      }
      if (id === 'search') {
        useBrowserStore.setState({ commandPaletteOpen: !store.commandPaletteOpen, browserPanel: null });
        return;
      }
      if (id === 'history') {
        store.openBrowserPanel('history');
        return;
      }
      if (id === 'downloads') {
        store.openBrowserPanel('downloads');
        return;
      }
      if (id === 'clear-data') {
        store.openBrowserPanel('clear-data');
        return;
      }
      if (id === 'bookmark' && tab && !isHomeUrl(tab.url)) {
        store.addFavorite(tab.title, tab.url, tab.favicon);
        return;
      }
      if (id === 'bookmarks-bar') {
        store.toggleBookmarksBar();
        return;
      }
      if (id === 'bookmarks') {
        store.openBrowserPanel('bookmarks');
        return;
      }
      if (id === 'sidebar') {
        if (!cleanSidebar) toggleCompactMode();
        return;
      }
      if (id === 'find') {
        store.setFindOpen(true);
        return;
      }
      if (id === 'find-next' || id === 'find-prev') {
        store.setFindOpen(true);
        runFind('', true, id === 'find-next');
        return;
      }
      if (id === 'print') {
        void runPrint();
        return;
      }
      if (id === 'save') {
        void runSave();
        return;
      }
      if (id === 'source' && tab && !isShellUrl(tab.url)) {
        handlers.onNewTab(`view-source:${tab.url}`);
        return;
      }
      if (id === 'split') {
        handlers.onToggleSplit();
        return;
      }
      if (id === 'zoom-in' || id === 'zoom-out' || id === 'zoom-reset') {
        const action = id === 'zoom-in' ? 'zoom-in' : id === 'zoom-out' ? 'zoom-out' : 'zoom-reset';
        void runZoom(action);
        return;
      }
      if (id === 'fullscreen') {
        void runFullscreen();
        return;
      }
      if (id === 'devtools' || id === 'console' || id === 'inspect') {
        void runDevtools();
        return;
      }
      if (id === 'copy-url' && tab && !isHomeUrl(tab.url)) {
        void copyText(tab.url);
      }
    };

    if (isElectron()) {
      return getApi().onShortcut(run);
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const id = matchShortcut({
        key: event.key,
        ctrl: event.metaKey || event.ctrlKey,
        shift: event.shiftKey,
        alt: event.altKey,
        repeat: event.repeat,
      });
      if (!id) return;
      event.preventDefault();
      run(id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers, setActiveWorkspace, cleanSidebar, toggleCompactMode]);
}

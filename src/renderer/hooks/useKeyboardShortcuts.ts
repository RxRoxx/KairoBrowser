import { useEffect } from 'react';
import { isHomeUrl, type WorkspaceId } from '../../shared/types';
import { getApi } from '../services/ipc';
import { runPrint, runSave, runZoom } from '../services/page-actions';
import { useBrowserStore } from '../stores/browser-store';

const WORKSPACE_BY_DIGIT: Record<string, WorkspaceId> = {
  '1': 'solana',
  '2': 'memecoins',
  '3': 'research',
  '4': 'social',
};

export function useKeyboardShortcuts(handlers: {
  onNewTab: () => void;
  onCloseTab: () => void;
  onToggleSplit: () => void;
}) {
  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);
  const toggleCompactMode = useBrowserStore((s) => s.toggleCompactMode);
  const cleanSidebar = useBrowserStore((s) => s.sidebarStyle === 'clean');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      const key = e.key.toLowerCase();

      if (key === 'k') {
        e.preventDefault();
        const open = useBrowserStore.getState().commandPaletteOpen;
        useBrowserStore.setState({ commandPaletteOpen: !open, browserPanel: null });
        return;
      }

      const store = useBrowserStore.getState();
      const tab = store.getActiveTab();

      if (e.shiftKey && key === 'n') {
        e.preventDefault();
        void getApi().openWindow(true);
        return;
      }
      if (key === 'n') {
        e.preventDefault();
        void getApi().openWindow(false);
        return;
      }
      if (key === 'j') {
        e.preventDefault();
        useBrowserStore.getState().openBrowserPanel('downloads');
        return;
      }
      if (key === 'h') {
        e.preventDefault();
        useBrowserStore.getState().openBrowserPanel('history');
        return;
      }
      if (e.shiftKey && (key === 'delete' || key === 'backspace')) {
        e.preventDefault();
        useBrowserStore.getState().openBrowserPanel('clear-data');
        return;
      }
      if (key === 'p') {
        e.preventDefault();
        void runPrint();
        return;
      }
      if (key === 's') {
        e.preventDefault();
        void runSave();
        return;
      }
      if (key === 'f') {
        e.preventDefault();
        store.setFindOpen(true);
        return;
      }
      if (key === 'd') {
        e.preventDefault();
        if (tab && !isHomeUrl(tab.url)) store.addFavorite(tab.title, tab.url, tab.favicon);
        return;
      }
      if (key === '=' || key === '+') {
        e.preventDefault();
        void runZoom('zoom-in');
        return;
      }
      if (key === '-') {
        e.preventDefault();
        void runZoom('zoom-out');
        return;
      }
      if (key === '0') {
        e.preventDefault();
        void runZoom('zoom-reset');
        return;
      }

      if (key === 't') {
        e.preventDefault();
        handlers.onNewTab();
        return;
      }

      if (key === 'w') {
        e.preventDefault();
        handlers.onCloseTab();
        return;
      }

      if (key === 'b') {
        e.preventDefault();
        if (!cleanSidebar) toggleCompactMode();
        return;
      }

      if (key === '\\') {
        e.preventDefault();
        handlers.onToggleSplit();
        return;
      }

      if (WORKSPACE_BY_DIGIT[e.key]) {
        e.preventDefault();
        setActiveWorkspace(WORKSPACE_BY_DIGIT[e.key]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handlers,
    setActiveWorkspace,
    cleanSidebar,
    toggleCompactMode,
  ]);
}

import {
  Columns2,
  Download,
  EllipsisVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  Star,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BrowserExtension } from '../../../shared/extensions';
import { isHomeUrl } from '../../../shared/types';
import { isIncognitoWindow } from '../../incognito';
import { guardChromeDismiss } from '../../services/chrome-sync';
import { getApi, isElectron } from '../../services/ipc';
import { AppMenu } from '../menu/AppMenu';
import { useBrowserStore } from '../../stores/browser-store';
import { IconButton } from '../common/IconButton';
import { Logo } from '../common/Logo';
import { AddressBar } from '../navigation/AddressBar';
import { NavControls } from '../navigation/NavControls';

interface Props {
  onSidebarPeek?: () => void;
  onNavigate: (url: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onHome: () => void;
  onToggleSplit: () => void;
  onNewTab: (url?: string) => void;
}

export function TopBar({
  onSidebarPeek,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onStop,
  onHome,
  onToggleSplit,
  onNewTab,
}: Props) {
  const compactMode = useBrowserStore((s) => s.compactMode);
  const cleanSidebar = useBrowserStore((s) => s.sidebarStyle === 'clean');
  const toggleCompactMode = useBrowserStore((s) => s.toggleCompactMode);
  const menuOpen = useBrowserStore((s) => s.commandPaletteOpen);
  const panelOpen = useBrowserStore((s) => s.browserPanel);
  const setMenuOpen = useBrowserStore((s) => s.setCommandPaletteOpen);
  const menuRef = useRef<HTMLDivElement>(null);
  const extensionsWasOpen = useRef(false);
  const extensionsMenu = useBrowserStore((s) => s.extensionsMenu);
  const extensionsEpoch = useBrowserStore((s) => s.extensionsEpoch);
  const [pinnedExtensions, setPinnedExtensions] = useState<BrowserExtension[]>([]);
  const addFavorite = useBrowserStore((s) => s.addFavorite);
  const removeFavorite = useBrowserStore((s) => s.removeFavorite);
  const favorites = useBrowserStore((s) => s.favorites);
  const setSplitRatio = useBrowserStore((s) => s.setSplitRatio);
  const tab = useBrowserStore((s) => s.getActiveTab());
  const ws = useBrowserStore((s) => s.getActiveWorkspace());

  useEffect(() => {
    let alive = true;
    void getApi()
      .listExtensions()
      .then((catalog) => {
        if (alive) setPinnedExtensions(catalog.items.filter((item) => item.enabled && item.pinned));
      });
    return () => {
      alive = false;
    };
  }, [extensionsEpoch]);

  useEffect(() => {
    if (!menuOpen && !panelOpen && !extensionsMenu) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target;
      if (menuRef.current?.contains(target as Node)) return;
      if (target instanceof Element && target.closest('[data-menu-panel], [data-extensions-popup]')) return;
      useBrowserStore.setState({ commandPaletteOpen: false, browserPanel: null, extensionsMenu: null });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        useBrowserStore.setState({ commandPaletteOpen: false, browserPanel: null });
      }
    };
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [extensionsMenu, menuOpen, panelOpen]);

  return (
    <header className="drag-region flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-2 chrome-blur">
      <div className="no-drag flex items-center gap-2" onMouseEnter={onSidebarPeek}>
        {!cleanSidebar && (
          <IconButton
            title={
              compactMode
                ? 'Fixar sidebar (⌘B) — agora abre ao hover na esquerda'
                : 'Auto-hide sidebar (⌘B) — slide ao hover'
            }
            onClick={toggleCompactMode}
          >
            {compactMode ? (
              <PanelLeftOpen size={14} strokeWidth={1.75} />
            ) : (
              <PanelLeftClose size={14} strokeWidth={1.75} />
            )}
          </IconButton>
        )}

        {!cleanSidebar && compactMode && (
          <div className="mr-1 flex items-center border-r border-line-soft pr-2">
            <Logo className="h-6" />
          </div>
        )}
      </div>

      <NavControls
        onBack={onBack}
        onForward={onForward}
        onReload={onReload}
        onStop={onStop}
        onHome={onHome}
      />

      <div className="flex min-w-0 flex-1 justify-center px-4">
        <AddressBar onNavigate={onNavigate} />
      </div>

      <div className="no-drag flex items-center gap-0.5">
        <IconButton
          title={
            tab && favorites.some((fav) => fav.url === tab.url)
              ? 'Remover dos favoritos'
              : 'Adicionar aos favoritos'
          }
          active={Boolean(tab && favorites.some((fav) => fav.url === tab.url))}
          onClick={() => {
            if (!tab || isHomeUrl(tab.url)) return;
            const existing = favorites.find((fav) => fav.url === tab.url);
            if (existing) removeFavorite(existing.id);
            else addFavorite(tab.title, tab.url, tab.favicon);
          }}
        >
          <Star
            size={14}
            strokeWidth={1.75}
            fill={tab && favorites.some((fav) => fav.url === tab.url) ? 'currentColor' : 'none'}
          />
        </IconButton>
        {pinnedExtensions.map((item) => (
          <IconButton
            key={item.id}
            title={item.name}
            onClick={() => void getApi().openExtension(item.id)}
          >
            {item.icon ? (
              <img src={item.icon} alt="" className="h-4 w-4 object-contain" />
            ) : (
              <span className="text-[11px]">{item.name.charAt(0).toUpperCase()}</span>
            )}
          </IconButton>
        ))}
        <IconButton
          title="Extensões"
          active={Boolean(extensionsMenu)}
          onMouseDown={() => {
            guardChromeDismiss();
            extensionsWasOpen.current = useBrowserStore.getState().extensionsMenu !== null;
          }}
          onClick={(event) => {
            if (extensionsWasOpen.current) {
              extensionsWasOpen.current = false;
              useBrowserStore.getState().setExtensionsMenu(null);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            const width = 360;
            useBrowserStore.getState().setExtensionsMenu({
              x: Math.max(8, rect.right - width),
              y: rect.bottom + 6,
            });
          }}
        >
          <Puzzle size={14} strokeWidth={1.75} />
        </IconButton>
        <IconButton
          title="Downloads"
          data-downloads-anchor=""
          active={panelOpen === 'downloads'}
          onMouseDown={() => guardChromeDismiss()}
          onClick={() => {
            const store = useBrowserStore.getState();
            if (store.browserPanel === 'downloads') {
              store.setBrowserPanel(null);
              return;
            }
            store.setExtensionsMenu(null);
            store.openBrowserPanel('downloads');
          }}
        >
          <Download size={14} strokeWidth={1.75} />
        </IconButton>
        <IconButton
          title="Split view (⌘\\)"
          active={ws.splitEnabled}
          onClick={onToggleSplit}
        >
          <Columns2 size={14} strokeWidth={1.75} />
        </IconButton>
        {ws.splitEnabled && (
          <div className="ml-0.5 flex items-center gap-0.5 rounded-md border border-line px-1">
            <button
              type="button"
              className="px-1 text-[11px] text-ink-faint hover:text-ink"
              title="Painel esquerdo menor"
              onClick={() => setSplitRatio(ws.splitRatio - 0.05)}
            >
              ‹
            </button>
            <span className="w-8 text-center font-mono text-[10px] text-ink-faint">
              {Math.round(ws.splitRatio * 100)}
            </span>
            <button
              type="button"
              className="px-1 text-[11px] text-ink-faint hover:text-ink"
              title="Painel esquerdo maior"
              onClick={() => setSplitRatio(ws.splitRatio + 0.05)}
            >
              ›
            </button>
          </div>
        )}
        {isIncognitoWindow() && (
          <span className="mr-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink">
            Incognito
          </span>
        )}
        <div ref={menuRef} className="relative">
          <IconButton
            title="Customize and control KairoBrowser"
            active={menuOpen}
            onMouseDown={() => guardChromeDismiss()}
            onClick={() => {
              if (menuOpen) {
                setMenuOpen(false);
                return;
              }
              useBrowserStore.setState({
                commandPaletteOpen: true,
                browserPanel: null,
                extensionsMenu: null,
                omnibox: null,
                quote: null,
              });
            }}
          >
            <EllipsisVertical size={16} strokeWidth={1.75} />
          </IconButton>
          {!isElectron() && (
            <AppMenu
              open={menuOpen}
              onClose={() => setMenuOpen(false)}
              onNavigate={onNavigate}
              onNewTab={onNewTab}
              onToggleSplit={onToggleSplit}
            />
          )}
        </div>
      </div>
    </header>
  );
}

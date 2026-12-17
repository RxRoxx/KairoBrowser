import { House, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { addressBarValue, isHomeUrl, isShellUrl, type Favorite } from '../../../shared/types';
import { focusNewTabSearch } from '../../services/focus-address';
import { getApi } from '../../services/ipc';
import {
  acceptForeignTab,
  currentWindowId,
  ensureWindowId,
  readTabDrag,
  TAB_DRAG_MIME,
  trackTabPointer,
} from '../../services/tab-drag';
import { useBrowserStore } from '../../stores/browser-store';

export function TabBar({
  onNavigate,
  onOpenBookmark,
  leading = 0,
}: {
  onNavigate: (url: string) => void;
  onOpenBookmark?: (url: string) => void;
  leading?: number;
}) {
  const shown = useBrowserStore((s) => s.tabBar);
  const clean = useBrowserStore((s) => s.sidebarStyle === 'clean');
  const favorites = useBrowserStore((s) => s.favorites);
  const workspace = useBrowserStore((s) => s.workspaces[s.activeWorkspaceId]);
  const bookmarks = favorites.filter((fav) => fav.url && !isHomeUrl(fav.url) && !fav.groupId).slice(0, 12);
  const setActiveTab = useBrowserStore((s) => s.setActiveTab);
  const addTab = useBrowserStore((s) => s.addTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const setAddressDraft = useBrowserStore((s) => s.setAddressDraft);
  const setTabMenu = useBrowserStore((s) => s.setTabMenu);
  const moveTab = useBrowserStore((s) => s.moveTab);
  const pairSplit = useBrowserStore((s) => s.pairSplit);
  const releaseSplit = useBrowserStore((s) => s.releaseSplit);
  const draggingTab = useRef<string | null>(null);
  const [tabDrop, setTabDrop] = useState<null | { id: string; edge: 'before' | 'after' | 'left' | 'right' }>(null);
  const [foreignHover, setForeignHover] = useState(false);

  useEffect(() => {
    void ensureWindowId();
  }, []);

  if (!shown || clean || !workspace) return null;

  const select = (id: string) => {
    setActiveTab(id);
    void getApi().focusTab(id);
  };

  const open = () => {
    const tab = addTab();
    if (!isShellUrl(tab.url)) void getApi().createTab(tab.id, tab.url);
    setAddressDraft(addressBarValue(tab.url));
    focusNewTabSearch(true);
  };

  const close = (id: string) => {
    const next = closeTab(id);
    void getApi().destroyTab(id);
    if (next && next !== id) {
      const nextTab = useBrowserStore.getState().getActiveWorkspace().tabs.find((tab) => tab.id === next);
      if (nextTab) setAddressDraft(addressBarValue(nextTab.url));
    }
  };

  const isForeignDrag = (transfer: DataTransfer | null) => {
    if (!transfer?.types) return false;
    return [...transfer.types].includes(TAB_DRAG_MIME);
  };

  return (
    <div
      className={`no-drag flex h-9 shrink-0 items-center gap-1 border-b border-line-soft chrome-blur pr-1.5 transition-[padding] duration-200 ${
        foreignHover ? 'ring-1 ring-inset ring-ink/40' : ''
      }`}
      style={{ paddingLeft: leading + 6 }}
      onDragOver={(event) => {
        if (!isForeignDrag(event.dataTransfer) && !draggingTab.current) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (isForeignDrag(event.dataTransfer)) setForeignHover(true);
      }}
      onDragLeave={() => setForeignHover(false)}
      onDrop={(event) => {
        event.preventDefault();
        const foreign = readTabDrag(event.dataTransfer);
        if (foreign && foreign.windowId !== currentWindowId()) {
          void acceptForeignTab(foreign);
        } else {
          const id = draggingTab.current || foreign?.tabId || event.dataTransfer.getData('text/plain') || '';
          const from = workspace.tabs.findIndex((item) => item.id === id);
          if (id && from >= 0 && from !== workspace.tabs.length - 1) moveTab(id, workspace.tabs.length - 1);
        }
        draggingTab.current = null;
        setTabDrop(null);
        setForeignHover(false);
      }}
    >
      {bookmarks.length > 0 && (
        <div className="flex shrink-0 items-center">
          {bookmarks.map((fav) => (
            <BookmarkMark
              key={fav.id}
              favorite={fav}
              onOpen={() => (onOpenBookmark ?? onNavigate)(fav.url)}
            />
          ))}
          <span className="mx-1 h-4 w-px shrink-0 bg-line" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {workspace.tabs.map((tab) => {
          const partnerId = workspace.splitEnabled ? workspace.secondaryTabId : null;
          if (partnerId && tab.id === partnerId) return null;
          const partner =
            partnerId && tab.id === workspace.activeTabId
              ? (workspace.tabs.find((item) => item.id === partnerId) ?? null)
              : null;
          const chip = (item: typeof tab, beside: boolean) => {
            const paired = Boolean(partnerId && (item.id === workspace.activeTabId || item.id === partnerId));
            return (
            <TabChip
              key={item.id}
              tabId={item.id}
              title={item.title || 'Tab'}
              url={item.url}
              favicon={item.favicon}
              active={item.id === workspace.activeTabId}
              beside={beside}
              loading={item.isLoading}
              dropEdge={tabDrop?.id === item.id ? tabDrop.edge : null}
              onSelect={() => select(item.id)}
              onClose={() => close(item.id)}
              onContext={(x, y) => {
                select(item.id);
                setTabMenu({ tabId: item.id, x, y });
              }}
              onPointerDown={(event) => {
                trackTabPointer(
                  event,
                  item.id,
                  (hover) => {
                    setTabDrop(hover ? { id: hover.id, edge: hover.side } : null);
                  },
                  (hover, delta) => {
                    const vertical = Math.abs(delta.dy) >= 12 && Math.abs(delta.dy) > Math.abs(delta.dx);
                    if (paired && vertical) {
                      releaseSplit(item.id, delta.dy < 0 ? 'above' : 'below');
                      return;
                    }
                    if (!hover) return;
                    const left = hover.side === 'left' ? item.id : hover.id;
                    const right = hover.side === 'left' ? hover.id : item.id;
                    pairSplit(left, right, hover.id);
                  },
                );
              }}
            />
            );
          };
          if (!partner) return chip(tab, false);
          return (
            <div key={tab.id} className="flex shrink-0 items-center gap-0.5">
              {chip(tab, true)}
              {chip(partner, true)}
            </div>
          );
        })}
        <button
          type="button"
          title="New tab"
          onClick={open}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-surface-3 hover:text-ink"
        >
          <Plus size={14} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

function bookmarkSources(fav: Favorite): string[] {
  const sources: string[] = [];
  if (fav.favicon) sources.push(fav.favicon);
  try {
    const url = new URL(fav.url);
    sources.push(`${url.origin}/favicon.svg`);
    sources.push(`${url.origin}/favicon.ico`);
    if (url.hostname) sources.push(`https://icons.duckduckgo.com/ip3/${url.hostname}.ico`);
  } catch {
    // A bookmark without a URL keeps the letter.
  }
  return sources;
}

function BookmarkMark({ favorite, onOpen }: { favorite: Favorite; onOpen: () => void }) {
  const sources = bookmarkSources(favorite);
  const [index, setIndex] = useState(0);
  const src = sources[index];
  const letter = (favorite.title || favorite.url).replace(/^https?:\/\//, '').charAt(0).toUpperCase();
  return (
    <button
      type="button"
      title={favorite.title || favorite.url}
      onClick={onOpen}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-surface-3"
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="h-4 w-4 rounded-sm object-contain"
          onError={() => setIndex((current) => current + 1)}
        />
      ) : (
        <span className="text-[11px] font-medium text-ink">{letter}</span>
      )}
    </button>
  );
}

function hostIcon(url: string): string | null {
  if (isShellUrl(url)) return null;
  try {
    const host = new URL(url).hostname;
    if (!host) return null;
    return `https://icons.duckduckgo.com/ip3/${host}.ico`;
  } catch {
    return null;
  }
}

function TabChip({
  tabId,
  title,
  url,
  favicon,
  active,
  beside = false,
  loading,
  dropEdge,
  onSelect,
  onClose,
  onContext,
  onPointerDown,
}: {
  tabId: string;
  title: string;
  url: string;
  favicon: string | null;
  active: boolean;
  beside?: boolean;
  loading: boolean;
  dropEdge: 'before' | 'after' | 'left' | 'right' | null;
  onSelect: () => void;
  onClose: () => void;
  onContext: (x: number, y: number) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const [siteFailed, setSiteFailed] = useState(false);
  const [hostFailed, setHostFailed] = useState(false);
  useEffect(() => {
    setSiteFailed(false);
    setHostFailed(false);
  }, [favicon, url]);
  const home = isHomeUrl(url);
  const fallback = hostIcon(url);
  const src = home || isShellUrl(url) ? null : favicon && !siteFailed ? favicon : fallback && !hostFailed ? fallback : null;
  return (
    <div
      role="button"
      tabIndex={0}
      data-tab-id={tabId}
      onPointerDown={onPointerDown}
      onClick={onSelect}
      onMouseDown={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        onClose();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onContext(event.clientX, event.clientY);
      }}
      className={`group relative flex h-7 shrink-0 cursor-grab items-center gap-1.5 rounded-md px-2 active:cursor-grabbing ${
        beside ? 'w-[132px]' : 'w-[168px]'
      } ${active ? 'bg-surface-3 text-ink' : 'text-ink-soft hover:bg-surface-2'} ${
        dropEdge === 'before' ? 'border-l border-ink/70' : ''
      } ${dropEdge === 'after' ? 'border-r border-ink/70' : ''} ${
        dropEdge === 'left' || dropEdge === 'right' ? 'ring-1 ring-white/40' : ''
      }`}
    >
      {(dropEdge === 'left' || dropEdge === 'right') && (
        <span
          className={`pointer-events-none absolute inset-y-0 w-1/2 rounded-md bg-white/20 ${
            dropEdge === 'left' ? 'left-0' : 'right-0'
          }`}
        />
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
        {home ? (
          <House size={13} strokeWidth={1.75} className="shrink-0 text-ink-soft" />
        ) : src ? (
          <img
            src={src}
            alt=""
            className="h-3.5 w-3.5 shrink-0 rounded-sm object-contain"
            onError={() => {
              if (favicon && !siteFailed) setSiteFailed(true);
              else setHostFailed(true);
            }}
          />
        ) : (
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${loading ? 'animate-pulse bg-accent' : 'bg-ink-faint/60'}`} />
        )}
        <span className="truncate text-[12px]">{title}</span>
      </div>
      <button
        type="button"
        title="Close"
        draggable={false}
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded opacity-0 hover:bg-white/10 group-hover:opacity-100"
      >
        <X size={11} className="text-ink-faint hover:text-danger" />
      </button>
    </div>
  );
}

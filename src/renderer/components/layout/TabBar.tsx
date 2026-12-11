import { House, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { addressBarValue, isHomeUrl, isShellUrl, type Favorite } from '../../../shared/types';
import { focusNewTabSearch } from '../../services/focus-address';
import { getApi } from '../../services/ipc';
import {
  acceptForeignTab,
  currentWindowId,
  ensureWindowId,
  readTabDrag,
  TAB_DRAG_MIME,
  writeTabDrag,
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
  const draggingTab = useRef<string | null>(null);
  const [tabDrop, setTabDrop] = useState<null | { id: string; after: boolean }>(null);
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

  const dropForeignOrReorder = async (
    transfer: DataTransfer | null,
    index: number,
    after: boolean,
  ) => {
    const foreign = readTabDrag(transfer);
    if (foreign && foreign.windowId !== currentWindowId()) {
      await acceptForeignTab(foreign);
      draggingTab.current = null;
      setTabDrop(null);
      setForeignHover(false);
      return;
    }
    const id = draggingTab.current || foreign?.tabId || transfer?.getData('text/plain') || '';
    const from = workspace.tabs.findIndex((item) => item.id === id);
    if (id && from >= 0) {
      let to = index + (after ? 1 : 0);
      if (from < to) to -= 1;
      if (from !== to) moveTab(id, to);
    }
    draggingTab.current = null;
    setTabDrop(null);
    setForeignHover(false);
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
        void dropForeignOrReorder(event.dataTransfer, workspace.tabs.length, true);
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
        {workspace.tabs.map((tab, index) => (
          <TabChip
            key={tab.id}
            title={tab.title || 'Tab'}
            url={tab.url}
            favicon={tab.favicon}
            active={tab.id === workspace.activeTabId}
            loading={tab.isLoading}
            dropEdge={tabDrop?.id === tab.id ? (tabDrop.after ? 'after' : 'before') : null}
            onSelect={() => select(tab.id)}
            onClose={() => close(tab.id)}
            onContext={(x, y) => {
              select(tab.id);
              setTabMenu({ tabId: tab.id, x, y });
            }}
            onDragStart={(transfer) => {
              draggingTab.current = tab.id;
              writeTabDrag(transfer, {
                tabId: tab.id,
                url: tab.url,
                title: tab.title || '',
                favicon: tab.favicon,
                windowId: currentWindowId(),
              });
            }}
            onDragOver={(after) => setTabDrop({ id: tab.id, after })}
            onDrop={(transfer, after) => {
              void dropForeignOrReorder(transfer, index, after);
            }}
            onDragEnd={() => {
              draggingTab.current = null;
              setTabDrop(null);
              setForeignHover(false);
            }}
          />
        ))}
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
  title,
  url,
  favicon,
  active,
  loading,
  dropEdge,
  onSelect,
  onClose,
  onContext,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  title: string;
  url: string;
  favicon: string | null;
  active: boolean;
  loading: boolean;
  dropEdge: 'before' | 'after' | null;
  onSelect: () => void;
  onClose: () => void;
  onContext: (x: number, y: number) => void;
  onDragStart: (transfer: DataTransfer) => void;
  onDragOver: (after: boolean) => void;
  onDrop: (transfer: DataTransfer, after: boolean) => void;
  onDragEnd: () => void;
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
      draggable
      onDragStart={(event) => {
        onDragStart(event.dataTransfer);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        const rect = event.currentTarget.getBoundingClientRect();
        onDragOver(event.clientX > rect.left + rect.width / 2);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onDrop(event.dataTransfer, event.clientX > rect.left + rect.width / 2);
      }}
      onDragEnd={onDragEnd}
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
      className={`group flex h-7 w-[168px] shrink-0 cursor-grab items-center gap-1.5 rounded-md px-2 active:cursor-grabbing ${
        active ? 'bg-surface-3 text-ink' : 'text-ink-soft hover:bg-surface-2'
      } ${dropEdge === 'before' ? 'border-l border-ink/70' : ''} ${dropEdge === 'after' ? 'border-r border-ink/70' : ''}`}
    >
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

import clsx from 'clsx';
import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  Folder,
  House,
  Loader2,
  Lock,
  LockOpen,
  Menu,
  MessageCircle,
  Plus,
  Puzzle,
  RotateCw,
  Search,
  Shield,
  Star,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { cleanLink, parseAddressBarInput } from '../../../shared/address';
import {
  isHomeUrl,
  isShellUrl,
  WORKSPACE_META,
  type BookmarkGroup,
  type Favorite,
  type TabState,
  type WorkspaceId,
  type WorkspaceState,
} from '../../../shared/types';
import { guardChromeDismiss } from '../../services/chrome-sync';
import { getApi, isElectron } from '../../services/ipc';
import { trackTabPointer } from '../../services/tab-drag';
import { useBrowserStore } from '../../stores/browser-store';
import { Logo } from '../common/Logo';
import { FrameMeter } from './FrameMeter';
import { PriceStack } from './PriceStack';

const IN_OVERLAY_PANEL =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('panel') === 'sidebar';
const WalletPanel = lazy(() =>
  import('./WalletPanel').then((module) => ({ default: module.WalletPanel })),
);

const WORKSPACE_ICONS: Record<WorkspaceId, typeof AppWindow> = {
  solana: AppWindow,
  memecoins: Wallet,
  research: FlaskConical,
  social: MessageCircle,
};

const ORDER: WorkspaceId[] = ['solana', 'memecoins', 'research', 'social'];

export const SIDEBAR_WIDTH = 280;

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

function tabIconSources(tab: TabState): string[] {
  const sources: string[] = [];
  if (tab.favicon) sources.push(tab.favicon);
  if (isHomeUrl(tab.url) || isShellUrl(tab.url)) return sources;
  try {
    const host = new URL(tab.url).hostname;
    if (host) sources.push(`https://icons.duckduckgo.com/ip3/${host}.ico`);
  } catch {
    // A tab without a URL keeps the letter.
  }
  return sources;
}

function TabGlyph({ tab }: { tab: TabState }) {
  const sources = tabIconSources(tab);
  const [index, setIndex] = useState(0);
  const src = sources[index];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className="h-4 w-4 shrink-0 rounded-sm object-contain"
        onError={() => setIndex((current) => current + 1)}
      />
    );
  }
  if (isHomeUrl(tab.url)) {
    return <House size={14} strokeWidth={1.75} className="shrink-0 text-ink-faint" />;
  }
  const letter = (tab.title || 'T').replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || 'T';
  return <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[11px] text-ink-faint">{letter}</span>;
}

function SidebarSearch({
  url,
  showFav = false,
  favorites = [],
  onNavigate,
}: {
  url: string;
  showFav?: boolean;
  favorites?: Favorite[];
  onNavigate?: (url: string) => void;
}) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const bookmarkWasOpen = useRef(false);
  const bookmarkMenu = useBrowserStore((s) => (IN_OVERLAY_PANEL ? null : s.bookmarkMenu));
  const current = isHomeUrl(url) || isShellUrl(url) ? '' : url;
  const shown = focused ? value : cleanLink(current);
  const starred = Boolean(current && favorites.some((fav) => fav.url === current));
  const electron = isElectron();
  const remoteFav = electron && IN_OVERLAY_PANEL;

  const openFav = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 220;
    const x = Math.max(8, Math.round(rect.right - width));
    const y = Math.round(rect.bottom + 6);
    if (remoteFav) {
      getApi().sendSidebarAction({ type: 'bookmark-menu', x, y });
      return;
    }
    if (bookmarkWasOpen.current) {
      bookmarkWasOpen.current = false;
      useBrowserStore.getState().setBookmarkMenu(null);
      return;
    }
    useBrowserStore.getState().setBookmarkMenu({ x, y });
  };

  return (
    <form
      className="no-drag px-2 pt-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        const raw = (focused ? value : current).trim();
        if (!raw) return;
        onNavigate?.(parseAddressBarInput(raw).url);
        setValue('');
        setFocused(false);
        (event.currentTarget.querySelector('input') as HTMLInputElement | null)?.blur();
      }}
    >
      <label
        data-sidebar-search=""
        className="flex h-8 items-center gap-2 rounded-md bg-white/10 px-2.5 ring-1 ring-white/12"
      >
        <Search size={13} className="shrink-0 text-ink-faint" />
        <input
          value={shown}
          placeholder="Search"
          spellCheck={false}
          autoComplete="off"
          onFocus={(event) => {
            setFocused(true);
            setValue(current);
            requestAnimationFrame(() => event.target.select());
          }}
          onBlur={() => {
            setFocused(false);
            setValue('');
          }}
          onChange={(event) => setValue(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-faint"
        />
        {showFav && (
          <button
            type="button"
            title="Bookmarks"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              guardChromeDismiss();
              bookmarkWasOpen.current = !remoteFav && useBrowserStore.getState().bookmarkMenu !== null;
            }}
            onClick={openFav}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ${
              (!remoteFav && bookmarkMenu) || starred
                ? 'text-ink'
                : 'text-ink-faint hover:bg-white/10 hover:text-ink'
            }`}
          >
            <Star size={14} strokeWidth={1.75} fill={starred ? 'currentColor' : 'none'} />
          </button>
        )}
      </label>
    </form>
  );
}

function BookmarkMark({ favorite }: { favorite: Favorite }) {
  const sources = bookmarkSources(favorite);
  const [index, setIndex] = useState(0);
  const src = sources[index];
  const letter = (favorite.title || favorite.url).replace(/^https?:\/\//, '').charAt(0).toUpperCase();
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className="h-4 w-4 shrink-0 rounded-sm object-contain"
        onError={() => setIndex((current) => current + 1)}
      />
    );
  }
  return <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[11px] font-medium text-ink">{letter}</span>;
}

function BookmarkPill({
  favorite,
  onOpen,
  onContextMenu,
  glass = false,
}: {
  favorite: Favorite;
  onOpen?: (url: string) => void;
  onContextMenu?: (event: MouseEvent) => void;
  glass?: boolean;
}) {
  const sources = bookmarkSources(favorite);
  const [index, setIndex] = useState(0);
  const src = sources[index];
  const letter = (favorite.title || favorite.url).replace(/^https?:\/\//, '').charAt(0).toUpperCase();
  return (
    <button
      type="button"
      title={favorite.title || favorite.url}
      onClick={() => onOpen?.(favorite.url)}
      onContextMenu={onContextMenu}
      className={clsx(
        'relative flex aspect-square items-center justify-center rounded-md transition-transform duration-200 ease-out hover:z-10 hover:scale-110',
        glass
          ? 'bg-white/10 ring-1 ring-white/12 hover:bg-white/16'
          : 'bg-surface-2 hover:bg-surface-3',
      )}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="h-[18px] w-[18px] rounded-sm object-contain"
          onError={() => setIndex((current) => current + 1)}
        />
      ) : (
        <span className="text-[12px] font-medium text-ink">{letter}</span>
      )}
    </button>
  );
}

function BookmarkFolders({
  favorites,
  groups,
  onOpen,
  onContextFavorite,
  onContextGroup,
}: {
  favorites: Favorite[];
  groups: BookmarkGroup[];
  onOpen?: (url: string) => void;
  onContextFavorite?: (favorite: Favorite, event: MouseEvent) => void;
  onContextGroup?: (id: string, event: MouseEvent) => void;
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const pages = favorites.filter((fav) => fav.url && !isHomeUrl(fav.url));
  const sections = groups.map((group) => ({
    id: group.id,
    name: group.name,
    items: pages.filter((fav) => fav.groupId === group.id),
  }));
  if (sections.length === 0) return null;
  return (
    <div className="mb-2 space-y-1.5">
      {sections.map((section) => {
        const open = opened[section.id] === true;
        return (
          <div key={section.id} className="rounded-md bg-white/[0.05] py-0.5">
            <button
              type="button"
              onClick={() => setOpened((current) => ({ ...current, [section.id]: !open }))}
              onContextMenu={(event) => onContextGroup?.(section.id, event)}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-ink"
            >
              <Folder size={14} strokeWidth={1.75} className="shrink-0 text-ink-soft" />
              <span className="min-w-0 flex-1 truncate text-left">{section.name}</span>
              {open ? (
                <ChevronUp size={14} className="shrink-0 text-ink-faint" />
              ) : (
                <ChevronDown size={14} className="shrink-0 text-ink-faint" />
              )}
            </button>
            {open &&
              section.items.map((fav) => (
                <button
                  key={fav.id}
                  type="button"
                  title={fav.title || fav.url}
                  onClick={() => onOpen?.(fav.url)}
                  onContextMenu={(event) => onContextFavorite?.(fav, event)}
                  className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] text-ink-soft hover:bg-white/[0.06] hover:text-ink"
                >
                  <BookmarkMark favorite={fav} />
                  <span className="truncate">{fav.title || 'Bookmark'}</span>
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}

interface Props {
  expanded: boolean;
  /** Covers the page instead of pushing it. */
  floating?: boolean;
  width?: number;
  locked?: boolean;
  roundFrame?: boolean;
  workspaces: Record<WorkspaceId, WorkspaceState>;
  activeWorkspaceId: WorkspaceId;
  walletOpen?: boolean;
  transparent?: boolean;
  cryptoPrices?: boolean;
  onSetWorkspace: (id: WorkspaceId) => void;
  onNewTab: () => void;
  onCloseTab: (tabId: string) => void;
  onSelectTab: (tabId: string) => void;
  favorites?: Favorite[];
  bookmarkGroups?: BookmarkGroup[];
  onOpenBookmark?: (url: string) => void;
  onDeleteFavorite?: (id: string) => void;
  onDeleteGroup?: (id: string) => void;
  onRenameGroup?: (id: string, name: string) => void;
  onMoveTab?: (id: string, index: number) => void;
  onSplitTabs?: (leftId: string, rightId: string, anchorId: string) => void;
  onCloseSplit?: (tabId: string, place: 'above' | 'below') => void;
  onTabContext?: (tabId: string, x: number, y: number) => void;
  onToggleLock?: () => void;
  onResize?: (width: number) => void;
  onMenu?: () => void;
  onDownloads?: () => void;
  onExtensions?: (x: number, y: number) => void;
  onAdblock?: (x: number, y: number) => void;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  onStop?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function Sidebar({
  expanded,
  floating = false,
  width = SIDEBAR_WIDTH,
  locked = false,
  roundFrame = false,
  workspaces,
  activeWorkspaceId,
  walletOpen = false,
  transparent = true,
  cryptoPrices = true,
  onSetWorkspace,
  onNewTab,
  onCloseTab,
  onSelectTab,
  favorites = [],
  bookmarkGroups = [],
  onOpenBookmark,
  onDeleteFavorite,
  onDeleteGroup,
  onRenameGroup,
  onSplitTabs,
  onCloseSplit,
  onTabContext,
  onToggleLock,
  onResize,
  onMenu,
  onDownloads,
  onExtensions,
  onAdblock,
  onBack,
  onForward,
  onReload,
  onStop,
  onMouseEnter,
  onMouseLeave,
}: Props) {
  const [walletMounted, setWalletMounted] = useState(walletOpen);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    if (walletOpen) {
      setWalletMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setWalletMounted(false), 8_000);
    return () => window.clearTimeout(timer);
  }, [walletOpen]);

  const panelWidth = Math.max(220, Math.min(420, Math.round(width)));
  const ws = workspaces[activeWorkspaceId];
  const activeTab = ws.tabs.find((tab) => tab.id === ws.activeTabId);
  const pills = favorites.filter((fav) => fav.url && !isHomeUrl(fav.url) && !fav.groupId).slice(0, 8);
  const [tabDrop, setTabDrop] = useState<
    | null
    | { id: string; kind: 'reorder'; after: boolean }
    | { id: string; kind: 'split'; side: 'left' | 'right' }
  >(null);

  const [bookmarkMenu, setBookmarkMenu] = useState<null | {
    kind: 'favorite' | 'group';
    id: string;
    name: string;
    x: number;
    y: number;
    renaming: boolean;
  }>(null);

  const openBookmarkMenu = (kind: 'favorite' | 'group', id: string, event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 148;
    const menuHeight = kind === 'group' ? 72 : 40;
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8));
    const y = event.clientY + menuHeight > window.innerHeight ? event.clientY - menuHeight : event.clientY;
    const name = kind === 'group' ? (bookmarkGroups.find((group) => group.id === id)?.name ?? '') : '';
    setBookmarkMenu({ kind, id, name, x, y, renaming: false });
  };

  const bookmarkMenuOpen = bookmarkMenu !== null;
  useEffect(() => {
    if (!bookmarkMenuOpen) return;
    const close = () => setBookmarkMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [bookmarkMenuOpen]);

  useEffect(() => {
    if (!resizing || !onResize) return;
    const onMove = (event: globalThis.MouseEvent) => {
      onResize(event.clientX);
    };
    const onUp = () => setResizing(false);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [onResize, resizing]);

  return (
    <aside
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      data-kairo-sidebar=""
      className={clsx(
        'z-40 h-full shrink-0 overflow-hidden',
        transparent
          ? // Round: Shell chrome-glass already frosts the strip — don't stack a second tint.
            // Sharp: same recipe as the homepage search bar over the home art.
            roundFrame
            ? 'bg-transparent'
            : 'bg-black/45 shadow-[0_20px_60px_rgba(0,0,0,0.45)] ring-1 ring-white/12 backdrop-blur-2xl'
          : 'bg-surface-1',
        floating ? 'absolute inset-y-0 left-0' : 'relative',
        !resizing && 'transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        expanded
          ? roundFrame
            ? ''
            : transparent
              ? ''
              : 'border-r border-line-soft'
          : 'w-0 border-0',
      )}
      style={expanded ? { width: panelWidth } : undefined}
      aria-hidden={!expanded}
    >
      <div
        className={clsx(
          'relative z-10 flex h-full flex-col',
          !resizing && 'transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          expanded ? 'translate-x-0' : '-translate-x-3',
        )}
        style={{ width: panelWidth }}
      >
        <div
          className={clsx(
            'drag-region flex h-11 items-center justify-between gap-1 px-2.5',
            transparent ? 'border-b border-white/10' : 'border-b border-line-soft',
          )}
        >
          <div className="no-drag flex min-w-0 items-center">
            <Logo className="h-[18px]" />
          </div>
          <div className="no-drag flex shrink-0 items-center gap-0.5">
            {roundFrame && (
              <>
                <button
                  type="button"
                  title="Back"
                  disabled={!activeTab?.canGoBack}
                  onClick={onBack}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                >
                  <ArrowLeft size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Forward"
                  disabled={!activeTab?.canGoForward}
                  onClick={onForward}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                >
                  <ArrowRight size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title={activeTab?.isLoading ? 'Stop' : 'Reload'}
                  onClick={activeTab?.isLoading ? onStop : onReload}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
                >
                  <RotateCw
                    size={13}
                    strokeWidth={1.75}
                    className={activeTab?.isLoading ? 'animate-spin' : undefined}
                  />
                </button>
              </>
            )}
            {onToggleLock && (
              <button
                type="button"
                title={locked ? 'Unlock sidebar' : 'Lock sidebar'}
                onClick={onToggleLock}
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
              >
                {locked ? (
                  <Lock size={14} strokeWidth={1.75} />
                ) : (
                  <LockOpen size={14} strokeWidth={1.75} />
                )}
              </button>
            )}
          </div>
        </div>

        <div
          className={clsx(
            'no-drag flex gap-1 px-2 py-2',
            transparent ? 'border-b border-white/10' : 'border-b border-line-soft',
          )}
        >
          {ORDER.map((id) => {
            const Icon = WORKSPACE_ICONS[id];
            const active = id === 'memecoins' ? walletOpen : !walletOpen && id === activeWorkspaceId;
            return (
              <button
                key={id}
                type="button"
                title={`${WORKSPACE_META[id].name} (⌘${ORDER.indexOf(id) + 1})`}
                onClick={() => onSetWorkspace(id)}
                className={clsx(
                  'relative flex h-8 flex-1 items-center justify-center rounded-md transition-[transform,color,background-color] duration-200 ease-out hover:z-10 hover:scale-110',
                  transparent
                    ? active
                      ? 'bg-white/16 text-ink ring-1 ring-white/15'
                      : 'text-ink-faint hover:bg-white/10 hover:text-ink'
                    : active
                      ? 'bg-surface-3 text-ink'
                      : 'text-ink-faint hover:bg-surface-2 hover:text-ink-soft',
                )}
              >
                <Icon size={15} strokeWidth={1.75} />
              </button>
            );
          })}
        </div>

        {(walletOpen || walletMounted) && (
          <div className={walletOpen ? 'flex min-h-0 flex-1 flex-col' : 'hidden'} aria-hidden={!walletOpen}>
            <Suspense
              fallback={
                walletOpen ? (
                  <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-ink-faint">
                    <Loader2 size={18} strokeWidth={1.75} className="animate-spin" />
                    <span className="text-[12.5px]">Loading wallet</span>
                  </div>
                ) : null
              }
            >
              <WalletPanel onOpen={onOpenBookmark} />
            </Suspense>
          </div>
        )}
        {!walletOpen && (
          <>
        <SidebarSearch
          url={activeTab?.url ?? ''}
          showFav={roundFrame}
          favorites={favorites}
          onNavigate={onOpenBookmark}
        />
        <div className="no-drag px-2 pt-2">
          <span className="block px-1.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Bookmarks
          </span>
          {pills.length > 0 && (
            <div className="grid grid-cols-4 gap-1.5 pb-2">
              {pills.map((fav) => (
                <BookmarkPill
                  key={fav.id}
                  favorite={fav}
                  glass={transparent}
                  onOpen={onOpenBookmark}
                  onContextMenu={(event) => openBookmarkMenu('favorite', fav.id, event)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="no-drag flex-1 overflow-y-auto px-2 pb-3 pt-1">
          <BookmarkFolders
            favorites={favorites}
            groups={bookmarkGroups}
            onOpen={onOpenBookmark}
            onContextFavorite={(fav, event) => openBookmarkMenu('favorite', fav.id, event)}
            onContextGroup={(id, event) => openBookmarkMenu('group', id, event)}
          />
          <p className="px-2.5 pb-1 pt-3 text-[12px] font-medium text-ink-faint">Tabs</p>
          <div className="space-y-0.5">
          {ws.tabs.map((tab, index) => {
            const partnerId = ws.splitEnabled ? ws.secondaryTabId : null;
            if (partnerId && tab.id === partnerId) return null;
            const partner =
              partnerId && tab.id === ws.activeTabId
                ? (ws.tabs.find((item) => item.id === partnerId) ?? null)
                : null;
            const previous = ws.tabs[index - 1];
            const showGroup = Boolean(tab.groupId) && tab.groupId !== previous?.groupId;
            const row = (item: TabState, beside: boolean) => {
              const active = item.id === ws.activeTabId;
              const paired = Boolean(partnerId && (item.id === ws.activeTabId || item.id === partnerId));
              const dropping = tabDrop?.id === item.id;
              return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                data-tab-id={item.id}
                onPointerDown={(event) => {
                  trackTabPointer(
                    event,
                    item.id,
                    (hover) => {
                      setTabDrop(hover ? { id: hover.id, kind: 'split', side: hover.side } : null);
                    },
                    (hover, delta) => {
                      const vertical = Math.abs(delta.dy) >= 12 && Math.abs(delta.dy) > Math.abs(delta.dx);
                      if (paired && vertical) {
                        onCloseSplit?.(item.id, delta.dy < 0 ? 'above' : 'below');
                        return;
                      }
                      if (!hover) return;
                      const left = hover.side === 'left' ? item.id : hover.id;
                      const right = hover.side === 'left' ? hover.id : item.id;
                      onSplitTabs?.(left, right, hover.id);
                    },
                  );
                }}
                onMouseDown={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  onCloseTab(item.id);
                }}
                onClick={() => onSelectTab(item.id)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onSelectTab(item.id);
                  onTabContext?.(item.id, event.clientX, event.clientY);
                }}
                className={clsx(
                  'group relative flex h-8 min-w-0 cursor-grab items-center rounded-md px-2 active:cursor-grabbing',
                  'transition-colors',
                  beside ? 'flex-1' : 'w-full',
                  active
                    ? transparent
                      ? 'bg-white/16 text-ink ring-1 ring-white/12'
                      : 'bg-white/[0.12] text-ink'
                    : 'text-ink-soft hover:bg-white/10',
                  item.hibernated && 'opacity-50',
                  dropping && tabDrop?.kind === 'reorder' && tabDrop.after && 'border-b border-ink/70',
                  dropping && tabDrop?.kind === 'reorder' && !tabDrop.after && 'border-t border-ink/70',
                  dropping && tabDrop?.kind === 'split' && 'ring-1 ring-white/30',
                )}
              >
                {dropping && tabDrop?.kind === 'split' && (
                  <span
                    className={clsx(
                      'pointer-events-none absolute inset-y-0 w-1/2 rounded-md bg-white/20',
                      tabDrop.side === 'left' ? 'left-0' : 'right-0',
                    )}
                  />
                )}
                <div className={clsx('flex min-w-0 flex-1 items-center text-left', beside ? 'gap-1.5 pr-3' : 'gap-2.5 pr-4')}>
                  <TabGlyph tab={item} />
                  <span className="truncate text-[13px]">{item.title || 'Tab'}</span>
                  {item.muted && <VolumeX size={12} className="shrink-0 text-ink-faint" />}
                </div>
                <button
                  type="button"
                  draggable={false}
                  className="absolute right-1 flex h-5 w-5 items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100"
                  onPointerDown={(event) => event.stopPropagation()}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onCloseTab(item.id);
                  }}
                  title="Close"
                >
                  <X size={12} className="text-ink-faint hover:text-danger" />
                </button>
              </div>
              );
            };
            return (
              <div key={tab.id}>
                {showGroup && (
                  <div className="px-2.5 pb-1 pt-3 text-[12px] font-medium text-ink-faint">
                    {tab.groupTitle || 'Group'}
                  </div>
                )}
                {partner ? (
                  <div className="flex gap-0.5">{row(tab, true)}{row(partner, true)}</div>
                ) : (
                  row(tab, false)
                )}
              </div>
            );
          })}
          </div>
          <button
            type="button"
            onClick={onNewTab}
            className="mt-1 flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] text-ink-soft transition-colors hover:bg-white/[0.06] hover:text-ink"
          >
            <Plus size={15} strokeWidth={1.75} />
            New Tab
          </button>
        </div>
        {roundFrame ? (
          <div
            className={clsx(
              'no-drag flex items-center gap-0.5 px-2 py-1.5',
              transparent ? 'border-t border-white/10' : 'border-t border-line-soft',
            )}
          >
            {onExtensions && (
              <button
                type="button"
                title="Extensions"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  // Round chrome sits at the bottom — open popups upward.
                  onExtensions(Math.round(rect.left), Math.round(rect.top - 6));
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
              >
                <Puzzle size={14} strokeWidth={1.75} />
              </button>
            )}
            {onAdblock && (
              <button
                type="button"
                title="KairoAdBlocker"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  onAdblock(Math.round(rect.left), Math.round(rect.top - 6));
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
              >
                <Shield size={14} strokeWidth={1.75} />
              </button>
            )}
            {onDownloads && (
              <button
                type="button"
                title="Downloads"
                data-downloads-anchor=""
                onClick={onDownloads}
                className="flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
              >
                <Download size={14} strokeWidth={1.75} />
              </button>
            )}
            {onMenu && (
              <button
                type="button"
                title="Menu"
                data-menu-anchor=""
                onClick={onMenu}
                className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-white/10 hover:text-ink"
              >
                <Menu size={15} strokeWidth={1.75} />
              </button>
            )}
          </div>
        ) : (
          <FrameMeter />
        )}
        <PriceStack onOpen={onOpenBookmark} showPrices={cryptoPrices} />
          </>
        )}
        {onResize && expanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Resize sidebar"
            onMouseDown={(event) => {
              event.preventDefault();
              setResizing(true);
            }}
            className="absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize bg-transparent"
          />
        )}
      </div>
      {bookmarkMenu &&
        createPortal(
          <div
            className="fixed z-[80] min-w-[148px] overflow-hidden rounded-lg border border-line bg-surface-1 py-1 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]"
            style={{ left: bookmarkMenu.x, top: bookmarkMenu.y }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {bookmarkMenu.renaming ? (
              <form
                className="px-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  onRenameGroup?.(bookmarkMenu.id, bookmarkMenu.name);
                  setBookmarkMenu(null);
                }}
              >
                <input
                  autoFocus
                  value={bookmarkMenu.name}
                  onChange={(event) =>
                    setBookmarkMenu((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    )
                  }
                  onFocus={(event) => event.currentTarget.select()}
                  spellCheck={false}
                  className="h-7 w-full rounded-md bg-white/[0.08] px-2 text-[13px] text-ink outline-none"
                />
              </form>
            ) : (
              <>
                {bookmarkMenu.kind === 'group' && (
                  <button
                    type="button"
                    className="flex h-8 w-full items-center px-3 text-left text-[13px] hover:bg-white/[0.06]"
                    onClick={() =>
                      setBookmarkMenu((current) => (current ? { ...current, renaming: true } : current))
                    }
                  >
                    Rename
                  </button>
                )}
                <button
                  type="button"
                  className="flex h-8 w-full items-center px-3 text-left text-[13px] hover:bg-white/[0.06]"
                  onClick={() => {
                    if (bookmarkMenu.kind === 'group') onDeleteGroup?.(bookmarkMenu.id);
                    else onDeleteFavorite?.(bookmarkMenu.id);
                    setBookmarkMenu(null);
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </aside>
  );
}

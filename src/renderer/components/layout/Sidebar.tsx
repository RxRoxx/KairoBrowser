import clsx from 'clsx';
import { useState } from 'react';
import {
  AppWindow,
  FlaskConical,
  House,
  MessageCircle,
  Plus,
  Search,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { cleanLink, parseAddressBarInput } from '../../../shared/address';
import {
  isHomeUrl,
  isShellUrl,
  WORKSPACE_META,
  type Favorite,
  type TabState,
  type WorkspaceId,
  type WorkspaceState,
} from '../../../shared/types';
import { Logo } from '../common/Logo';
import { FrameMeter } from './FrameMeter';
import { PriceStack } from './PriceStack';
import { WalletPanel } from './WalletPanel';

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

function SidebarSearch({ url, onNavigate }: { url: string; onNavigate?: (url: string) => void }) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const current = isHomeUrl(url) || isShellUrl(url) ? '' : url;
  const shown = focused ? value : cleanLink(current);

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
      <label className="flex h-8 items-center gap-2 rounded-lg bg-white/[0.08] px-2.5">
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
      </label>
    </form>
  );
}

function BookmarkPill({
  favorite,
  onOpen,
}: {
  favorite: Favorite;
  onOpen?: (url: string) => void;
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
      className="relative flex aspect-square items-center justify-center rounded-lg bg-surface-2 transition-transform duration-200 ease-out hover:z-10 hover:scale-110 hover:bg-surface-3"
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

interface Props {
  expanded: boolean;
  /** Covers the page instead of pushing it. */
  floating?: boolean;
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
  onOpenBookmark?: (url: string) => void;
  onTabContext?: (tabId: string, x: number, y: number) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function Sidebar({
  expanded,
  floating = false,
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
  onOpenBookmark,
  onTabContext,
  onMouseEnter,
  onMouseLeave,
}: Props) {
  const ws = workspaces[activeWorkspaceId];
  const pills = favorites.filter((fav) => fav.url && !isHomeUrl(fav.url)).slice(0, 12);
  const activeTab = ws.tabs.find((tab) => tab.id === ws.activeTabId);

  return (
    <aside
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={clsx(
        'z-40 h-full shrink-0 overflow-hidden',
        transparent ? 'sidebar-glass' : 'bg-surface-1',
        floating ? 'absolute inset-y-0 left-0' : 'relative',
        'transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        expanded ? 'w-[280px] border-r border-line-soft' : 'w-0 border-0',
      )}
      aria-hidden={!expanded}
    >
      <div
        className={clsx(
          'flex h-full w-[280px] flex-col',
          'transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          expanded ? 'translate-x-0' : '-translate-x-3',
        )}
      >
        <div className="drag-region flex h-11 items-center border-b border-line-soft px-3">
          <div className="no-drag flex items-center">
            <Logo className="h-7" />
          </div>
        </div>

        <div className="no-drag flex gap-1 border-b border-line-soft px-2 py-2">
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
                  'relative flex h-8 flex-1 items-center justify-center rounded-md transition-[transform,color] duration-200 ease-out hover:z-10 hover:scale-110',
                  active
                    ? 'bg-surface-3 text-ink'
                    : 'text-ink-faint hover:bg-surface-2 hover:text-ink-soft',
                )}
              >
                <Icon size={15} strokeWidth={1.75} />
              </button>
            );
          })}
        </div>

        {walletOpen ? (
          <WalletPanel onOpen={onOpenBookmark} />
        ) : (
          <>
        <SidebarSearch url={activeTab?.url ?? ''} onNavigate={onOpenBookmark} />
        <div className="no-drag px-2 pt-2">
          <span className="block px-1.5 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            Bookmarks
          </span>
          {pills.length > 0 && (
            <div className="grid grid-cols-4 gap-1.5 pb-2">
              {pills.map((fav) => (
                <BookmarkPill key={fav.id} favorite={fav} onOpen={onOpenBookmark} />
              ))}
            </div>
          )}
        </div>
        <div className="no-drag flex-1 overflow-y-auto px-2 pb-3 pt-1">
          <button
            type="button"
            onClick={onNewTab}
            className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] text-ink-soft transition-[transform,color] duration-200 ease-out hover:scale-[1.04] hover:bg-white/[0.06] hover:text-ink"
          >
            <Plus size={15} strokeWidth={1.75} />
            New Tab
          </button>
          <p className="px-2.5 pb-1 pt-3 text-[12px] font-medium text-ink-faint">Tabs</p>
          <div className="space-y-0.5">
          {ws.tabs.map((tab, index) => {
            const active = tab.id === ws.activeTabId;
            const secondary = tab.id === ws.secondaryTabId && ws.splitEnabled;
            const previous = ws.tabs[index - 1];
            const showGroup = Boolean(tab.groupId) && tab.groupId !== previous?.groupId;
            return (
              <div key={tab.id}>
                {showGroup && (
                  <div className="px-2.5 pb-1 pt-3 text-[12px] font-medium text-ink-faint">
                    {tab.groupTitle || 'Group'}
                  </div>
                )}
              <div
                onMouseDown={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  onCloseTab(tab.id);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onSelectTab(tab.id);
                  onTabContext?.(tab.id, event.clientX, event.clientY);
                }}
                className={clsx(
                  'group relative flex h-8 origin-left items-center rounded-lg px-2 transition-[transform,color] duration-200 ease-out hover:scale-[1.04]',
                  active ? 'bg-white/[0.12] text-ink' : 'text-ink-soft hover:bg-white/[0.06]',
                  secondary && !active && 'ring-1 ring-white/15',
                  tab.hibernated && 'opacity-50',
                )}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2.5 pr-4 text-left"
                  onClick={() => onSelectTab(tab.id)}
                >
                  <TabGlyph tab={tab} />
                  <span className="truncate text-[13px]">{tab.title || 'Tab'}</span>
                  {tab.muted && <VolumeX size={12} className="shrink-0 text-ink-faint" />}
                </button>
                <button
                  type="button"
                  className="absolute right-1.5 flex h-5 w-5 items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => onCloseTab(tab.id)}
                  title="Fechar"
                >
                  <X size={12} className="text-ink-faint hover:text-danger" />
                </button>
              </div>
              </div>
            );
          })}
          </div>
        </div>
        <FrameMeter />
        <PriceStack onOpen={onOpenBookmark} showPrices={cryptoPrices} />
          </>
        )}
      </div>
    </aside>
  );
}

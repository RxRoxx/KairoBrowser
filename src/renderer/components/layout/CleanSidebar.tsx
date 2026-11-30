import clsx from 'clsx';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { AppWindow, FlaskConical, House, MessageCircle, Plus, Search, Wallet } from 'lucide-react';
import {
  isHomeUrl,
  isShellUrl,
  WORKSPACE_META,
  type Favorite,
  type TabState,
  type WorkspaceId,
  type WorkspaceState,
} from '../../../shared/types';

const WORKSPACE_ICONS: Record<WorkspaceId, typeof AppWindow> = {
  solana: AppWindow,
  memecoins: Wallet,
  research: FlaskConical,
  social: MessageCircle,
};

const ORDER: WorkspaceId[] = ['solana', 'memecoins', 'research', 'social'];

function faviconSources(url: string, favicon?: string | null): string[] {
  const sources: string[] = [];
  if (favicon && !favicon.startsWith('chrome')) sources.push(favicon);
  if (!url || isHomeUrl(url) || isShellUrl(url)) return sources;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (host) {
      sources.push(`https://www.google.com/s2/favicons?domain=${host}&sz=64`);
      sources.push(`${parsed.origin}/favicon.ico`);
      sources.push(`https://icons.duckduckgo.com/ip3/${host}.ico`);
    }
  } catch {
    // Keep the letter when the address is not a URL.
  }
  return [...new Set(sources)];
}

function RailIcon({ sources, fallback }: { sources: string[]; fallback: string }) {
  const signature = sources.join('\n');
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState(signature);
  if (seen !== signature) {
    setSeen(signature);
    setIndex(0);
  }
  const src = sources[index];
  const advance = () => setIndex((current) => current + 1);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        className="h-5 w-5 rounded-sm object-contain"
        onError={advance}
        onLoad={(event) => {
          if (event.currentTarget.naturalWidth <= 1) advance();
        }}
      />
    );
  }
  return <span className="text-[13px] font-medium text-ink">{fallback}</span>;
}

function RailButton({
  title,
  active = false,
  onClick,
  onMouseDown,
  children,
}: {
  title: string;
  active?: boolean;
  onClick: () => void;
  onMouseDown?: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      onMouseDown={onMouseDown}
      className={clsx(
        'relative flex h-9 w-9 shrink-0 items-center justify-center text-ink-soft transition-[transform,color] duration-200 ease-out hover:z-10 hover:scale-125 hover:text-ink',
        active && 'text-ink',
      )}
    >
      {active && <span className="absolute left-0 h-4 w-[3px] rounded-full bg-white" />}
      {children}
    </button>
  );
}

interface Props {
  transparent: boolean;
  workspaces: Record<WorkspaceId, WorkspaceState>;
  activeWorkspaceId: WorkspaceId;
  walletOpen?: boolean;
  favorites?: Favorite[];
  onSetWorkspace: (id: WorkspaceId) => void;
  onNewTab: () => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onOpenBookmark?: (url: string) => void;
}

export function CleanSidebar({
  transparent,
  workspaces,
  activeWorkspaceId,
  walletOpen = false,
  favorites = [],
  onSetWorkspace,
  onNewTab,
  onSelectTab,
  onCloseTab,
  onOpenBookmark,
}: Props) {
  const ws = workspaces[activeWorkspaceId];
  const pins = favorites.filter((fav) => fav.url && !isHomeUrl(fav.url));

  return (
    <div className="flex h-full w-16 shrink-0">
      <div
        className={clsx(
          'flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 py-3',
          transparent ? 'bg-transparent' : 'bg-surface-1',
        )}
      >
        <RailButton
          title="Search"
          onClick={() => document.getElementById('kairo-address')?.focus()}
        >
          <Search size={20} strokeWidth={1.75} />
        </RailButton>

        {pins.length > 0 && <span className="my-1.5 h-px w-5 bg-white/15" />}
        {pins.map((fav) => (
          <RailButton
            key={fav.id}
            title={fav.title || fav.url}
            onClick={() => onOpenBookmark?.(fav.url)}
          >
            <RailIcon
              sources={faviconSources(fav.url, fav.favicon)}
              fallback={(fav.title || fav.url).replace(/^https?:\/\//, '').charAt(0).toUpperCase() || '•'}
            />
          </RailButton>
        ))}

        <span className="my-1.5 h-px w-5 bg-white/15" />

        <div className="no-drag flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto pb-1">
          {ws.tabs.map((tab) => (
            <TabButton
              key={tab.id}
              tab={tab}
              active={tab.id === ws.activeTabId}
              onSelect={onSelectTab}
              onClose={onCloseTab}
            />
          ))}
          <RailButton title="New tab" onClick={onNewTab}>
            <Plus size={20} strokeWidth={1.75} />
          </RailButton>
        </div>

        <span className="my-1.5 h-px w-5 bg-white/15" />

        {ORDER.map((id) => {
          const Icon = WORKSPACE_ICONS[id];
          const active = id === 'memecoins' ? walletOpen : !walletOpen && id === activeWorkspaceId;
          return (
            <RailButton
              key={id}
              title={WORKSPACE_META[id].name}
              active={active}
              onClick={() => onSetWorkspace(id)}
            >
              <Icon size={20} strokeWidth={1.75} />
            </RailButton>
          );
        })}
      </div>
    </div>
  );
}

function TabButton({
  tab,
  active,
  onSelect,
  onClose,
}: {
  tab: TabState;
  active: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}) {
  const letter = (tab.title || 'T').replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || 'T';
  return (
    <RailButton
      title={tab.title || 'Tab'}
      active={active}
      onClick={() => onSelect(tab.id)}
      onMouseDown={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        onClose(tab.id);
      }}
    >
      {isHomeUrl(tab.url) ? (
        <House size={20} strokeWidth={1.75} />
      ) : (
        <RailIcon sources={faviconSources(tab.url, tab.favicon)} fallback={letter} />
      )}
    </RailButton>
  );
}

import { FolderOpen, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { SHORTCUTS } from '../../../shared/shortcuts';
import { HOME_URL, isHomeUrl } from '../../../shared/types';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

export function MenuPanels({
  onNavigate,
  onOpenBookmark,
  embedded = false,
}: {
  onNavigate: (url: string) => void;
  onOpenBookmark?: (url: string) => void;
  embedded?: boolean;
}) {
  const panel = useBrowserStore((s) => s.browserPanel);
  const setPanel = useBrowserStore((s) => s.setBrowserPanel);
  const history = useBrowserStore((s) => s.history);
  const favorites = useBrowserStore((s) => s.favorites);
  const removeFavorite = useBrowserStore((s) => s.removeFavorite);
  const downloads = useBrowserStore((s) => s.downloads);
  const setCustomizeOpen = useBrowserStore((s) => s.setCustomizeOpen);

  if (!panel) return null;

  const close = () => setPanel(null);
  const open = (url: string) => {
    onNavigate(url);
    close();
  };
  const openBookmark = (url: string) => {
    (onOpenBookmark ?? onNavigate)(url);
    close();
  };

  const card = (
      <section
        className={
          embedded
            ? 'flex w-[28rem] flex-col overflow-hidden border border-line bg-surface-1 text-ink'
            : 'relative z-10 flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden border border-line bg-surface-1 text-ink shadow-[0_24px_80px_rgba(0,0,0,0.45)]'
        }
      >
        <header className="flex h-11 items-center justify-between border-b border-line-soft px-4">
          <h2 className="text-[13px] font-medium">{titleFor(panel)}</h2>
          <button
            type="button"
            title="Close"
            onClick={close}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-surface-3 hover:text-ink"
          >
            <X size={14} />
          </button>
        </header>
        <div className={embedded ? 'max-h-[520px] overflow-y-auto p-3' : 'min-h-0 flex-1 overflow-y-auto p-3'}>
          {panel === 'history' && (
            <List
              empty="No pages in history."
              rows={history.map((entry) => ({
                id: entry.id,
                title: entry.title || entry.url,
                detail: entry.url,
                onOpen: () => open(entry.url),
              }))}
            />
          )}
          {panel === 'bookmarks' && (
            <List
              empty="No bookmarks yet. Use Bookmark this tab in the menu."
              rows={favorites
                .filter((fav) => !isHomeUrl(fav.url))
                .map((fav) => ({
                  id: fav.id,
                  title: fav.title || fav.url,
                  detail: fav.url,
                  onOpen: () => openBookmark(fav.url),
                  onRemove: () => removeFavorite(fav.id),
                }))}
            />
          )}
          {panel === 'downloads' && <DownloadList items={downloads} />}
          {panel === 'about' && (
            <div className="px-1 py-2 text-[13px] leading-relaxed text-ink-soft">
              <p className="text-[15px] font-medium text-ink">KairoBrowser</p>
              <p className="mt-1">Version 0.1.0</p>
              <p className="mt-3">
                A desktop browser. Search on the home page is powered by DuckDuckGo. Pages open in a separate view,
                not inside this window’s interface.
              </p>
            </div>
          )}
          {panel === 'settings' && (
            <div className="flex flex-col gap-3 px-1 py-1 text-[13px]">
              <p className="text-ink-soft">Search engine: DuckDuckGo</p>
              <p className="text-ink-soft">New tabs open the KairoBrowser home page.</p>
              <button
                type="button"
                className="h-9 rounded-lg bg-surface-3 text-ink hover:bg-surface-4"
                onClick={() => {
                  setCustomizeOpen(true);
                  onNavigate(HOME_URL);
                  close();
                }}
              >
                Customize appearance
              </button>
              <ShortcutList />
            </div>
          )}
          {panel === 'clear-data' && <ClearData onDone={close} />}
        </div>
      </section>
  );

  if (embedded) return <div data-chrome-box data-menu-panel className="inline-flex">{card}</div>;

  return createPortal(
    <div data-menu-panel className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-6">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={close} />
      {card}
    </div>,
    document.body,
  );
}

function ShortcutList() {
  const groups: string[] = [];
  for (const row of SHORTCUTS) {
    if (!groups.includes(row.group)) groups.push(row.group);
  }
  return (
    <div className="mt-1 border-t border-line-soft pt-3">
      <h3 className="px-1 text-[13px] font-medium text-ink">Keyboard shortcuts</h3>
      {groups.map((group) => (
        <section key={group} className="mt-3">
          <h4 className="px-1 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{group}</h4>
          <ul className="mt-1">
            {SHORTCUTS.filter((row) => row.group === group).map((row) => (
              <li key={row.id} className="flex h-8 items-center justify-between gap-3 px-1">
                <span className="truncate text-ink">{row.label}</span>
                <span className="shrink-0 text-[12px] text-ink-soft">{row.keys}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function titleFor(panel: string): string {
  switch (panel) {
    case 'history':
      return 'History';
    case 'downloads':
      return 'Downloads';
    case 'bookmarks':
      return 'Bookmarks';
    case 'extensions':
      return 'Extensions';
    case 'about':
      return 'About KairoBrowser';
    case 'settings':
      return 'Settings';
    case 'clear-data':
      return 'Delete browsing data';
    default:
      return '';
  }
}

function DownloadList({
  items,
}: {
  items: Array<{
    id: string;
    filename: string;
    state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
    receivedBytes: number;
    totalBytes: number;
    savePath?: string;
  }>;
}) {
  if (!items.length) {
    return <p className="px-1 py-2 text-[13px] text-ink-faint">No downloads yet. Files you save from a page show up here.</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const known = item.totalBytes > 0;
        const ratio = known ? Math.min(1, item.receivedBytes / item.totalBytes) : 0;
        const progressing = item.state === 'progressing';
        const reveal = () => {
          if (item.savePath) void getApi().openExternal(`show-file:${item.savePath}`);
        };
        return (
          <li key={item.id} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-surface-3">
            <button
              type="button"
              title={item.savePath ? 'Show in folder' : 'Waiting for a folder'}
              disabled={!item.savePath}
              onClick={reveal}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-3 text-ink hover:bg-surface-4 disabled:opacity-40"
            >
              <FolderOpen size={15} strokeWidth={1.75} />
            </button>
            <div className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{item.filename}</span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10">
                {progressing && !known ? (
                  <span className="load-shine block h-full w-1/3 rounded-full" />
                ) : (
                  <span
                    className="block h-full rounded-full bg-accent transition-[width] duration-200"
                    style={{ width: `${progressing || item.state === 'completed' ? Math.round((item.state === 'completed' ? 1 : ratio) * 100) : 0}%` }}
                  />
                )}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function List({
  rows,
  empty,
}: {
  empty: string;
  rows: Array<{ id: string; title: string; detail: string; onOpen?: () => void; onRemove?: () => void }>;
}) {
  if (!rows.length) return <p className="px-1 py-2 text-[13px] text-ink-faint">{empty}</p>;
  return (
    <ul className="flex flex-col">
      {rows.map((row) => (
        <li key={row.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-3">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={row.onOpen} disabled={!row.onOpen}>
            <span className="block truncate text-[13px]">{row.title}</span>
            <span className="block truncate text-[11px] text-ink-faint">{row.detail}</span>
          </button>
          {row.onRemove && (
            <button type="button" className="text-[11px] text-ink-faint hover:text-danger" onClick={row.onRemove}>
              Remove
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ClearData({ onDone }: { onDone: () => void }) {
  const [history, setHistory] = useState(true);
  const [cookies, setCookies] = useState(true);
  const [cache, setCache] = useState(true);
  const clearHistory = useBrowserStore((s) => s.clearHistory);

  return (
    <form
      className="flex flex-col gap-3 px-1 py-1 text-[13px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (history) clearHistory();
        void getApi().clearBrowsingData({ cookies, cache });
        onDone();
      }}
    >
      <p className="text-ink-soft">
        This removes the selected data from this window. In an Incognito window, only that window is cleared.
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} />
        Browsing history
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={cookies} onChange={(event) => setCookies(event.target.checked)} />
        Cookies
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={cache} onChange={(event) => setCache(event.target.checked)} />
        Cached images and files
      </label>
      <button type="submit" className="mt-1 h-9 rounded-lg bg-surface-3 text-ink hover:bg-surface-4">
        Delete data
      </button>
    </form>
  );
}

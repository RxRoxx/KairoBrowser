import clsx from 'clsx';
import {
  AppWindow,
  Check,
  ChevronRight,
  Download,
  EyeOff,
  History,
  Info,
  Layers,
  Maximize2,
  Minus,
  Palette,
  Plus,
  Printer,
  Puzzle,
  Search,
  Settings,
  Share2,
  SquarePlus,
  Star,
  Trash2,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { EXTENSIONS_URL, HOME_URL, isHomeUrl, type WorkspaceId } from '../../../shared/types';
import { isIncognitoWindow } from '../../incognito';
import { getApi } from '../../services/ipc';
import { copyText, runDevtools, runFullscreen, runPrint, runSave, runZoom } from '../../services/page-actions';
import { useBrowserStore } from '../../stores/browser-store';
import { BookmarkGroupPicker } from './BookmarkGroupPicker';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (url: string) => void;
  onNewTab: (url?: string) => void;
  onToggleSplit: () => void;
  floating?: boolean;
  /** Side the submenu flyout opens toward. Round sidebar menu uses right. */
  flyoutSide?: 'left' | 'right';
  onFlyoutChange?: (open: boolean) => void;
  onSetWorkspace?: (id: WorkspaceId) => void;
}

type Submenu = 'history' | 'bookmarks' | 'groups' | 'find' | 'share' | 'tools';

function shortcutLabel(): string {
  return getApi().platform === 'darwin' ? '⌘' : 'Ctrl';
}

export function AppMenu({
  open,
  onClose,
  onNavigate,
  onNewTab,
  onToggleSplit,
  floating = true,
  flyoutSide = 'left',
  onFlyoutChange,
}: Props) {
  const mod = shortcutLabel();
  const [submenu, setSubmenu] = useState<Submenu | null>(null);
  const [zoom, setZoom] = useState(100);
  const history = useBrowserStore((s) => s.history);
  const favorites = useBrowserStore((s) => s.favorites);
  const bookmarksBar = useBrowserStore((s) => s.bookmarksBar);
  const toggleBookmarksBar = useBrowserStore((s) => s.toggleBookmarksBar);
  const addFavorite = useBrowserStore((s) => s.addFavorite);
  const openBrowserPanel = useBrowserStore((s) => s.openBrowserPanel);
  const setFindOpen = useBrowserStore((s) => s.setFindOpen);
  const setCustomizeOpen = useBrowserStore((s) => s.setCustomizeOpen);

  useEffect(() => {
    if (!open) setSubmenu(null);
  }, [open]);

  useEffect(() => {
    onFlyoutChange?.(open && submenu !== null);
  }, [onFlyoutChange, open, submenu]);

  useEffect(() => {
    if (!open) return;
    void runZoom('zoom-get').then((factor) => setZoom(Math.round(factor * 100)));
  }, [open]);

  if (!open) return null;

  const tab = useBrowserStore.getState().getActiveTab();
  const pageUrl = tab && !isHomeUrl(tab.url) ? tab.url : '';

  const run = (action: () => void) => {
    action();
    onClose();
  };

  const openPanel = (panel: NonNullable<ReturnType<typeof useBrowserStore.getState>['browserPanel']>) => {
    openBrowserPanel(panel);
  };

  const command = (action: 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'print' | 'save' | 'devtools' | 'fullscreen') => {
    if (action === 'zoom-in' || action === 'zoom-out' || action === 'zoom-reset') {
      void runZoom(action).then((factor) => setZoom(Math.round(factor * 100)));
      return;
    }
    if (action === 'print') void runPrint();
    if (action === 'save') void runSave();
    if (action === 'devtools') void runDevtools();
    if (action === 'fullscreen') void runFullscreen();
  };

  const bookmarkThis = () => {
    const current = useBrowserStore.getState().getActiveTab();
    if (current && !isHomeUrl(current.url)) addFavorite(current.title, current.url, current.favicon);
  };

  const bookmarkAll = () => {
    const ws = useBrowserStore.getState().getActiveWorkspace();
    for (const item of ws.tabs) {
      if (!isHomeUrl(item.url)) addFavorite(item.title, item.url, item.favicon);
    }
  };

  const copyLink = () => {
    if (!pageUrl) return;
    void copyText(pageUrl);
  };

  const closeSub = () => setSubmenu(null);

  return (
    <div className={floating ? 'absolute right-0 top-full z-50 mt-1 flex items-start' : 'relative flex items-start'}>
      {submenu === 'history' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          {history.slice(0, 6).map((entry) => (
            <Row
              key={entry.id}
              icon={History}
              label={entry.title || entry.url}
              onClick={() => run(() => onNavigate(entry.url))}
            />
          ))}
          {history.length === 0 && <p className="px-3 py-2 text-[12px] text-ink-faint">No history yet</p>}
          <Divider />
          <Row icon={History} label="Show full history" shortcut={`${mod}+H`} onClick={() => openPanel('history')} />
        </Flyout>
      )}
      {submenu === 'bookmarks' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          <BookmarkGroupPicker onDone={onClose} />
          <Divider />
          <Row
            icon={Star}
            label="Bookmark this tab"
            shortcut={`${mod}+D`}
            disabled={!pageUrl}
            onClick={() => run(bookmarkThis)}
          />
          <Row icon={Star} label="Bookmark all tabs" onClick={() => run(bookmarkAll)} />
          <Row
            icon={bookmarksBar ? Check : Star}
            label="Show bookmarks bar"
            onClick={() => {
              toggleBookmarksBar();
            }}
          />
          <Divider />
          {favorites.slice(0, 6).map((fav) => (
            <Row
              key={fav.id}
              icon={Star}
              label={fav.title || fav.url}
              onClick={() => run(() => onNewTab(fav.url))}
            />
          ))}
          <Row icon={Star} label="Show all bookmarks" shortcut={`${mod}+Shift+O`} onClick={() => openPanel('bookmarks')} />
        </Flyout>
      )}
      {submenu === 'groups' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          <BookmarkGroupPicker onDone={onClose} />
        </Flyout>
      )}
      {submenu === 'find' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          <Row
            icon={Search}
            label="Find"
            shortcut={`${mod}+F`}
            onClick={() =>
              run(() => {
                setFindOpen(true);
              })
            }
          />
          <Row icon={Share2} label="Copy link" disabled={!pageUrl} onClick={() => run(copyLink)} />
        </Flyout>
      )}
      {submenu === 'share' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          <Row
            icon={Download}
            label="Save page as..."
            shortcut={`${mod}+S`}
            disabled={!pageUrl}
            onClick={() => run(() => command('save'))}
          />
          <Row icon={Share2} label="Copy link" disabled={!pageUrl} onClick={() => run(copyLink)} />
        </Flyout>
      )}
      {submenu === 'tools' && (
        <Flyout sharp={!floating} side={flyoutSide}>
          <Row icon={Layers} label="Split view" shortcut={`${mod}+\\`} onClick={() => run(onToggleSplit)} />
          <Row icon={Wrench} label="Developer tools" onClick={() => run(() => command('devtools'))} />
        </Flyout>
      )}
      <div
        data-chrome-menu=""
        className={
          floating
            ? 'max-h-[calc(100vh-3.5rem)] w-[320px] overflow-y-auto rounded-xl border border-line bg-surface-1 py-1.5 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]'
            : 'max-h-[640px] w-[320px] shrink-0 overflow-y-auto border border-line bg-surface-1 py-1.5 text-ink'
        }
      >
      <Row icon={SquarePlus} label="New tab" shortcut={`${mod}+T`} onMouseEnter={closeSub} onClick={() => run(() => onNewTab())} />
      <Row
        icon={AppWindow}
        label="New window"
        shortcut={`${mod}+N`}
        onMouseEnter={closeSub}
        onClick={() => run(() => void getApi().openWindow(false))}
      />
      <Row
        icon={EyeOff}
        label="New Incognito window"
        shortcut={`${mod}+Shift+N`}
        onMouseEnter={closeSub}
        onClick={() => run(() => void getApi().openWindow(true))}
      />
      <Divider />
      <Row
        icon={History}
        label="History"
        submenu
        active={submenu === 'history'}
        onMouseEnter={() => setSubmenu('history')}
        onClick={() => setSubmenu('history')}
      />
      <Row
        icon={Download}
        label="Downloads"
        shortcut={`${mod}+J`}
        onMouseEnter={closeSub}
        onClick={() => openPanel('downloads')}
      />
      <Row
        icon={Star}
        label="Bookmarks"
        submenu
        active={submenu === 'bookmarks'}
        onMouseEnter={() => setSubmenu('bookmarks')}
        onClick={() => setSubmenu('bookmarks')}
      />
      <Row
        icon={Layers}
        label="Tab groups"
        submenu
        active={submenu === 'groups'}
        onMouseEnter={() => setSubmenu('groups')}
        onClick={() => setSubmenu('groups')}
      />
      <Row icon={Puzzle} label="Extensions" onMouseEnter={closeSub} onClick={() => run(() => onNavigate(EXTENSIONS_URL))} />
      <Row
        icon={Trash2}
        label="Delete browsing data..."
        shortcut={`${mod}+Shift+Del`}
        onMouseEnter={closeSub}
        onClick={() => openPanel('clear-data')}
      />
      <Divider />
      <div className="flex items-center gap-2 px-3 py-1.5" onMouseEnter={closeSub}>
        <Search size={15} className="shrink-0 text-ink-faint" />
        <span className="flex-1 text-[13px]">Zoom</span>
        <button
          type="button"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-ink hover:bg-surface-4"
          title="Zoom out"
          onClick={() => command('zoom-out')}
        >
          <Minus size={13} />
        </button>
        <button
          type="button"
          className="w-12 text-center text-[12px] text-ink-soft hover:text-ink"
          title="Reset zoom"
          onClick={() => command('zoom-reset')}
        >
          {zoom}%
        </button>
        <button
          type="button"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-ink hover:bg-surface-4"
          title="Zoom in"
          onClick={() => command('zoom-in')}
        >
          <Plus size={13} />
        </button>
        <button
          type="button"
          className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-surface-3 hover:text-ink"
          title="Full screen"
          onClick={() => command('fullscreen')}
        >
          <Maximize2 size={14} />
        </button>
      </div>
      <Divider />
      <Row icon={Printer} label="Print..." shortcut={`${mod}+P`} onMouseEnter={closeSub} onClick={() => run(() => command('print'))} />
      <Row
        icon={Search}
        label="Find and edit"
        submenu
        active={submenu === 'find'}
        onMouseEnter={() => setSubmenu('find')}
        onClick={() => setSubmenu('find')}
      />
      <Row
        icon={Share2}
        label="Cast, save, and share"
        submenu
        active={submenu === 'share'}
        onMouseEnter={() => setSubmenu('share')}
        onClick={() => setSubmenu('share')}
      />
      <Row
        icon={Wrench}
        label="More tools"
        submenu
        active={submenu === 'tools'}
        onMouseEnter={() => setSubmenu('tools')}
        onClick={() => setSubmenu('tools')}
      />
      <Divider />
      <Row icon={Info} label="About KairoBrowser" onMouseEnter={closeSub} onClick={() => openPanel('about')} />
      <Row
        icon={Palette}
        label="Customize KairoBrowser"
        onMouseEnter={closeSub}
        onClick={() =>
          run(() => {
            setCustomizeOpen(true);
            onNavigate(HOME_URL);
          })
        }
      />
      <Row icon={Settings} label="Settings" onMouseEnter={closeSub} onClick={() => openPanel('settings')} />
      {isIncognitoWindow() && (
        <p className="px-3 pb-1 pt-2 text-[11px] text-ink-faint">Incognito — history stays in this window</p>
      )}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="my-1 h-px bg-line-soft" />;
}

function Flyout({
  sharp,
  side = 'left',
  children,
}: {
  sharp?: boolean;
  side?: 'left' | 'right';
  children: ReactNode;
}) {
  const edge =
    side === 'right'
      ? 'absolute top-0 left-[calc(100%+4px)]'
      : 'absolute top-0 right-[calc(100%+4px)]';
  return (
    <div
      className={
        sharp
          ? `${edge} max-h-[640px] w-[280px] overflow-y-auto border border-line bg-surface-1 py-1.5 text-ink`
          : 'mr-1 max-h-[calc(100vh-3.5rem)] w-[280px] overflow-y-auto rounded-xl border border-line bg-surface-1 py-1.5 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]'
      }
    >
      {children}
    </div>
  );
}

function Row({
  icon: Icon,
  label,
  shortcut,
  submenu,
  active,
  disabled,
  onClick,
  onMouseEnter,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  submenu?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
      className={clsx(
        'flex h-8 w-full items-center gap-3 px-3 text-left text-[13px]',
        active ? 'bg-surface-3' : 'hover:bg-surface-3',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      <Icon size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut && <span className="shrink-0 text-[11px] text-ink-faint">{shortcut}</span>}
      {submenu && <ChevronRight size={14} className="shrink-0 text-ink-faint" />}
    </button>
  );
}

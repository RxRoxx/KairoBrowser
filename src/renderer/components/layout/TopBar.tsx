import {
  Columns2,
  Download,
  EllipsisVertical,
  PanelLeftOpen,
  Puzzle,
  Shield,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { BrowserExtension } from '../../../shared/extensions';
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
  const cleanSidebar = useBrowserStore((s) => s.sidebarStyle === 'clean');
  const windowGlass = useBrowserStore(
    (s) => s.sidebarTransparent && s.sidebarStyle !== 'clean',
  );
  const menuOpen = useBrowserStore((s) => s.commandPaletteOpen);
  const panelOpen = useBrowserStore((s) => s.browserPanel);
  const downloadReady = useBrowserStore((s) => s.downloadReady);
  const downloadBurst = useBrowserStore((s) => s.downloadBurst);
  const setMenuOpen = useBrowserStore((s) => s.setCommandPaletteOpen);
  const menuRef = useRef<HTMLDivElement>(null);
  const extensionsWasOpen = useRef(false);
  const adblockWasOpen = useRef(false);
  const extensionsMenu = useBrowserStore((s) => s.extensionsMenu);
  const adblockMenu = useBrowserStore((s) => s.adblockMenu);
  const extensionsEpoch = useBrowserStore((s) => s.extensionsEpoch);
  const [adblock, setAdblock] = useState({ enabled: true, blocked: 0 });
  const [pinnedExtensions, setPinnedExtensions] = useState<BrowserExtension[]>([]);
  const setSplitRatio = useBrowserStore((s) => s.setSplitRatio);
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
    if (!isElectron()) return;
    let alive = true;
    const tick = () => {
      void getApi().adblockState().then((state) => {
        if (alive) setAdblock(state);
      });
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen && !panelOpen && !extensionsMenu && !adblockMenu) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target;
      if (menuRef.current?.contains(target as Node)) return;
      if (target instanceof Element && target.closest('[data-menu-panel], [data-extensions-popup], [data-adblock-popup]')) return;
      useBrowserStore.setState({ commandPaletteOpen: false, browserPanel: null, extensionsMenu: null, adblockMenu: null });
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
  }, [adblockMenu, extensionsMenu, menuOpen, panelOpen]);

  return (
    <header className="drag-region flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-2 chrome-blur">
      <div className="no-drag flex items-center gap-2" onMouseEnter={onSidebarPeek}>
        {!cleanSidebar && (
          <IconButton title="Opens when the pointer reaches the left edge">
            <PanelLeftOpen size={14} strokeWidth={1.75} />
          </IconButton>
        )}

        {!cleanSidebar && (
          <div className="mr-1 flex items-center border-r border-line-soft pr-2">
            <Logo className="h-[18px]" />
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
          title="Extensions"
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
        <button
          type="button"
          title="KairoAdBlocker"
          onMouseDown={() => {
            guardChromeDismiss();
            adblockWasOpen.current = useBrowserStore.getState().adblockMenu !== null;
          }}
          onClick={(event) => {
            if (adblockWasOpen.current) {
              adblockWasOpen.current = false;
              useBrowserStore.getState().setAdblockMenu(null);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            const width = 300;
            useBrowserStore.getState().setAdblockMenu({
              x: Math.max(8, rect.right - width),
              y: rect.bottom + 6,
            });
          }}
          className={`no-drag inline-flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-surface-3 hover:text-ink ${
            adblockMenu || adblock.enabled ? 'text-ink' : 'text-ink-soft opacity-50'
          } ${adblockMenu ? 'bg-surface-3' : ''}`}
        >
          <Shield size={14} strokeWidth={1.75} />
          <span className="min-w-4 text-[10px] tabular-nums">
            {adblock.blocked > 9999 ? `${Math.floor(adblock.blocked / 1000)}k` : adblock.blocked}
          </span>
        </button>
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
          <DownloadMark ready={downloadReady} burst={downloadBurst} />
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
              title="Smaller left pane"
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
              title="Larger left pane"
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
                adblockMenu: null,
                bookmarkMenu: null,
                omnibox: null,
                quote: null,
              });
            }}
          >
            <EllipsisVertical size={16} strokeWidth={1.75} />
          </IconButton>
          {(!isElectron() || windowGlass) && (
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

const enterEase = [0.16, 1, 0.3, 1] as const;
const exitEase = [0.7, 0, 0.84, 0] as const;

function DownloadMark({ ready, burst }: { ready: boolean; burst: number }) {
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!ready || burst === 0) {
      setChecking(false);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setChecking(false);
      return;
    }
    setChecking(true);
    const id = window.setTimeout(() => setChecking(false), 420);
    return () => window.clearTimeout(id);
  }, [burst, ready]);

  const glyph = checking ? (
    <motion.span
      key={`check-${burst}`}
      className="absolute inset-0 flex items-center justify-center text-[#3dd68c]"
      initial={{ opacity: 0, scale: 0.55, filter: 'blur(2px)' }}
      animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.55, filter: 'blur(2px)', transition: { duration: 0.16, ease: exitEase } }}
      transition={{
        type: 'spring',
        visualDuration: 0.26,
        bounce: 0,
        opacity: { duration: 0.16, ease: enterEase },
        filter: { duration: 0.16, ease: enterEase },
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <motion.path
          d="M4 12.5l5 5L20 6.5"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{
            pathLength: { duration: 0.24, ease: enterEase, delay: 0.04 },
            opacity: { duration: 0.12, delay: 0.04 },
          }}
        />
      </svg>
    </motion.span>
  ) : (
    <motion.span
      key={ready ? 'ready' : 'idle'}
      className="absolute inset-0 flex items-center justify-center"
      initial={burst === 0 ? false : { opacity: 0, scale: 0.55, filter: 'blur(2px)' }}
      animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.55, filter: 'blur(2px)', transition: { duration: 0.16, ease: exitEase } }}
      transition={{
        type: 'spring',
        visualDuration: 0.26,
        bounce: 0,
        opacity: { duration: 0.16, ease: enterEase },
        filter: { duration: 0.16, ease: enterEase },
      }}
    >
      <Download size={14} strokeWidth={1.75} className={ready ? 'text-[#3dd68c]' : undefined} />
    </motion.span>
  );

  return (
    <span className="relative inline-flex h-3.5 w-3.5 items-center justify-center">
      <AnimatePresence mode="wait" initial={false}>
        {glyph}
      </AnimatePresence>
    </span>
  );
}

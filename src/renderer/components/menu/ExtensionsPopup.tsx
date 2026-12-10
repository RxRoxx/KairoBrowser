import { MoreVertical, Pin, PinOff, Settings, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BrowserExtension } from '../../../shared/extensions';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

function siteHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function hasSiteAccess(hosts: string[], pageUrl: string): boolean {
  const host = siteHost(pageUrl);
  if (!host || !pageUrl.startsWith('http')) return false;
  return hosts.some((pattern) => {
    if (pattern === '<all_urls>' || pattern === '*://*/*' || pattern === 'http://*/*' || pattern === 'https://*/*') {
      return true;
    }
    const match = pattern.match(/^(?:\*|https?):\/\/(\*|[^/]+)/);
    if (!match) return false;
    const patternHost = match[1];
    if (patternHost === '*') return true;
    if (patternHost.startsWith('*.')) {
      const rest = patternHost.slice(2);
      return host === rest || host.endsWith(`.${rest}`);
    }
    return host === patternHost;
  });
}

export function notifyExtensionsChanged(): void {
  const panel = new URLSearchParams(window.location.search).get('panel');
  if (panel === 'chrome') {
    getApi().sendChromeAction({ type: 'extensions-changed' });
    return;
  }
  useBrowserStore.getState().bumpExtensions();
}

function Row({
  item,
  onOpen,
  onPin,
  onManage,
  onRemove,
}: {
  item: BrowserExtension;
  onOpen: () => void;
  onPin: () => void;
  onManage: () => void;
  onRemove: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setMenu(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  return (
    <div className="relative flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-white/5">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        {item.icon ? (
          <img src={item.icon} alt="" className="h-7 w-7 shrink-0 rounded-md object-contain" />
        ) : (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-3 text-[12px]">
            {item.name.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="truncate text-[14px]">{item.name}</span>
      </button>
      <button
        type="button"
        title={item.pinned ? 'Unpin' : 'Pin'}
        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
        onClick={onPin}
      >
        {item.pinned ? <Pin size={15} strokeWidth={1.75} /> : <PinOff size={15} strokeWidth={1.75} />}
      </button>
      <button
        ref={buttonRef}
        type="button"
        title="More"
        className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
        onClick={() => setMenu((open) => !open)}
      >
        <MoreVertical size={15} strokeWidth={1.75} />
      </button>
      {menu && (
        <div
          ref={menuRef}
          className="absolute right-0 top-9 z-10 w-44 border border-line bg-surface-2 py-1 text-[13px] shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
        >
          <button type="button" className="block w-full px-3 py-1.5 text-left hover:bg-white/10" onClick={onManage}>
            Manage extension
          </button>
          <button type="button" className="block w-full px-3 py-1.5 text-left hover:bg-white/10" onClick={onRemove}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

export function ExtensionsPopup({
  x,
  y,
  placed = false,
  onClose,
  onManage,
}: {
  x: number;
  y: number;
  placed?: boolean;
  onClose: () => void;
  onManage: () => void;
}) {
  const [items, setItems] = useState<BrowserExtension[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!placed) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || cardRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onClose, placed]);
  const pageUrl = useBrowserStore((s) => {
    const ws = s.workspaces[s.activeWorkspaceId];
    return ws?.tabs.find((tab) => tab.id === ws.activeTabId)?.url ?? '';
  });

  const refresh = async () => {
    const catalog = await getApi().listExtensions();
    setItems(catalog.items.filter((item) => item.enabled));
  };

  useEffect(() => {
    void refresh();
  }, []);

  const pin = async (item: BrowserExtension) => {
    await getApi().setExtensionPinned(item.id, !item.pinned);
    notifyExtensionsChanged();
    await refresh();
  };

  const remove = async (item: BrowserExtension) => {
    await getApi().removeExtension(item.id);
    notifyExtensionsChanged();
    await refresh();
  };

  const open = async (item: BrowserExtension) => {
    const result = await getApi().openExtension(item.id);
    if (result.ok) onClose();
  };

  const full = items.filter((item) => hasSiteAccess(item.hosts, pageUrl));
  const none = items.filter((item) => !hasSiteAccess(item.hosts, pageUrl));

  const section = (title: string, copy: string, rows: BrowserExtension[]) => {
    if (!rows.length) return null;
    return (
      <section className="px-3 pb-3">
        <h3 className="px-1 text-[15px] font-medium">{title}</h3>
        <p className="px-1 pb-2 pt-1 text-[13px] leading-snug text-ink-soft">{copy}</p>
        {rows.map((item) => (
          <Row
            key={item.id}
            item={item}
            onOpen={() => void open(item)}
            onPin={() => void pin(item)}
            onManage={onManage}
            onRemove={() => void remove(item)}
          />
        ))}
      </section>
    );
  };

  const card = (
    <div
      ref={cardRef}
      data-extensions-popup
      className="w-[360px] border border-line bg-surface-1 text-ink shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
    >
      <header className="flex h-12 items-center justify-between px-4">
        <h2 className="text-[22px] font-medium tracking-tight">Extensions</h2>
        <button
          type="button"
          title="Close"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
        >
          <X size={16} />
        </button>
      </header>
      <div className="max-h-[420px] overflow-x-hidden overflow-y-auto">
        {items.length === 0 && (
          <p className="px-4 pb-3 text-[13px] text-ink-soft">No extensions installed.</p>
        )}
        {section(
          'Full access',
          'These extensions can see and change information on this site.',
          full,
        )}
        {section(
          'No access needed',
          "These extensions don't need to see and change information on this site.",
          none,
        )}
      </div>
      <button
        type="button"
        onClick={onManage}
        className="flex h-12 w-full items-center gap-3 border-t border-line px-4 text-left text-[14px] hover:bg-white/5"
      >
        <Settings size={16} strokeWidth={1.75} />
        Manage extensions
      </button>
    </div>
  );

  if (placed) return card;

  const openAbove = y > window.innerHeight / 2;
  return createPortal(
    <div
      className="fixed z-[90]"
      style={
        openAbove
          ? { left: Math.max(8, x), bottom: Math.max(8, window.innerHeight - y) }
          : { left: Math.max(8, x), top: Math.max(8, y) }
      }
      data-menu-panel
    >
      {card}
    </div>,
    document.body,
  );
}

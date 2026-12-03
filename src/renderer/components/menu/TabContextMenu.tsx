import { Columns2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { TabMenuCommand } from '../../../shared/types';
import { tabMenuState } from '../../services/tab-actions';
import { useBrowserStore } from '../../stores/browser-store';

const shortcutMod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

interface Item {
  command: TabMenuCommand;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  icon?: boolean;
}

interface Props {
  tabId: string;
  x: number;
  y: number;
  /** Electron paints this in a view already placed at x,y. */
  placed?: boolean;
  onCommand: (command: TabMenuCommand) => void;
  onClose: () => void;
}

export function TabContextMenu({ tabId, x, y, placed = false, onCommand, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const mutedOrigins = useBrowserStore((s) => s.mutedOrigins);
  const ws = workspaces[activeWorkspaceId];
  const tab = ws?.tabs.find((item) => item.id === tabId) ?? null;

  useEffect(() => {
    if (!tab) onClose();
  }, [onClose, tab]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || placed) return;
    const rect = node.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - 8) {
      node.style.top = `${Math.max(8, window.innerHeight - rect.height - 8)}px`;
    }
    if (rect.right > window.innerWidth - 8) {
      node.style.left = `${Math.max(8, window.innerWidth - rect.width - 8)}px`;
    }
  }, [placed, tabId, x, y]);

  if (!tab || !ws) return null;
  const flags = tabMenuState(ws.tabs, tab, mutedOrigins ?? []);
  const items: Array<Item | 'divider'> = [
    { command: 'new-below', label: 'New tab below' },
    { command: 'split', label: 'Add tab to new split view', icon: true },
    { command: 'group', label: 'Add tab to new group' },
    { command: 'move-other', label: 'Move tab to other window' },
    { command: 'move-window', label: 'Move tab to new window' },
    'divider',
    { command: 'copy-url', label: 'Copy URL', disabled: !flags.canCopy },
    'divider',
    { command: 'reload', label: 'Reload', shortcut: `${shortcutMod}R` },
    { command: 'duplicate', label: 'Duplicate' },
    { command: 'pin', label: flags.pinned ? 'Unpin' : 'Pin' },
    { command: 'mute-tab', label: flags.tabMuted ? 'Unmute tab' : 'Mute tab' },
    {
      command: 'mute-site',
      label: flags.siteMuted ? 'Unmute site' : 'Mute site',
      disabled: !flags.canMuteSite,
    },
    'divider',
    {
      command: 'hibernate',
      label: 'Hibernate',
      disabled: !flags.canHibernateThis || Boolean(tab.hibernated),
    },
    { command: 'hibernate-others', label: 'Hibernate other tabs', disabled: !flags.canHibernate },
    'divider',
    { command: 'close', label: 'Close', shortcut: `${shortcutMod}W` },
    { command: 'close-others', label: 'Close other tabs', disabled: !flags.canCloseOthers },
    { command: 'close-above', label: 'Close tabs above', disabled: !flags.canCloseAbove },
    { command: 'close-below', label: 'Close tabs below', disabled: !flags.canCloseBelow },
  ];

  const menu = (
    <div
      ref={ref}
      data-tab-menu=""
      onContextMenu={(event) => event.preventDefault()}
      className={
        placed
          ? 'w-[280px] rounded-lg border border-line bg-surface-1 py-1 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]'
          : 'fixed z-[80] w-[280px] rounded-lg border border-line bg-surface-1 py-1 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]'
      }
      style={placed ? undefined : { left: x, top: y }}
    >
      {items.map((item, index) => {
        if (item === 'divider') {
          return <div key={`d-${index}`} className="my-1 h-px bg-line-soft" />;
        }
        return (
          <button
            key={item.command}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              if (item.command === 'copy-url') void navigator.clipboard.writeText(tab.url);
              onCommand(item.command);
            }}
            className="flex h-8 w-full items-center gap-2 px-3 text-left text-[13px] text-ink enabled:hover:bg-surface-3 disabled:text-ink-faint/45"
          >
            {item.icon ? <Columns2 size={14} strokeWidth={1.75} className="shrink-0" /> : null}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.shortcut ? (
              <span className="shrink-0 text-[12px] text-ink-faint">{item.shortcut}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (placed) return menu;
  return createPortal(menu, document.body);
}

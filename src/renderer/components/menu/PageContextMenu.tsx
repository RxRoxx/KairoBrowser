import { useEffect, useRef } from 'react';
import type { PageMenuCommand, PageMenuState } from '../../../shared/types';

interface Item {
  command: PageMenuCommand;
  label: string;
  shortcut?: string;
  disabled?: boolean;
}

interface Props {
  menu: PageMenuState;
  placed?: boolean;
  onCommand: (command: PageMenuCommand) => void;
  onClose: () => void;
}

export function PageContextMenu({ menu, placed = false, onCommand, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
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

  const items: Array<Item | 'divider'> = [];
  if (menu.image) {
    items.push(
      { command: 'open-image', label: 'Open image in new tab' },
      { command: 'save-image', label: 'Save image as...', disabled: !menu.canSaveImage },
      { command: 'copy-image', label: 'Copy image' },
      { command: 'copy-image-address', label: 'Copy image address' },
      'divider',
    );
  } else if (menu.link) {
    items.push(
      { command: 'open-link', label: 'Open link in new tab' },
      { command: 'copy-link', label: 'Copy link address' },
      'divider',
    );
  } else if (menu.editable) {
    items.push(
      { command: 'cut', label: 'Cut', disabled: !menu.canCut },
      { command: 'copy', label: 'Copy', disabled: !menu.canCopy },
      { command: 'paste', label: 'Paste', disabled: !menu.canPaste },
      'divider',
    );
  } else if (menu.selection) {
    items.push({ command: 'copy-selection', label: 'Copy' }, 'divider');
  }
  if (!menu.image) {
    items.push(
      { command: 'back', label: 'Back', shortcut: 'Alt+Left', disabled: !menu.canGoBack },
      { command: 'reload', label: 'Reload', shortcut: 'Ctrl+R' },
      'divider',
      { command: 'save', label: 'Save as...', shortcut: 'Ctrl+S' },
      { command: 'print', label: 'Print...', shortcut: 'Ctrl+P' },
      'divider',
      { command: 'source', label: 'View page source', shortcut: 'Ctrl+U' },
    );
  }
  items.push({ command: 'inspect', label: 'Inspect' });

  return (
    <div
      ref={ref}
      data-page-menu=""
      onContextMenu={(event) => event.preventDefault()}
      className={
        placed
          ? 'min-w-[232px] border border-white/10 bg-[#2a2a2e] py-1.5 text-ink shadow-[0_12px_40px_rgba(0,0,0,0.55)]'
          : 'fixed z-[80] min-w-[232px] border border-white/10 bg-[#2a2a2e] py-1.5 text-ink shadow-[0_12px_40px_rgba(0,0,0,0.55)]'
      }
      style={placed ? undefined : { left: menu.x, top: menu.y }}
    >
      {items.map((item, index) => {
        if (item === 'divider') return <div key={`d-${index}`} className="my-1.5 h-px bg-white/10" />;
        return (
          <button
            key={`${item.command}-${index}`}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onCommand(item.command);
            }}
            className="flex h-[30px] w-full items-center gap-8 px-4 text-left text-[13px] text-[#f1f1f1] enabled:hover:bg-white/10 disabled:text-white/30"
          >
            <span className="min-w-0 flex-1 whitespace-nowrap">{item.label}</span>
            {item.shortcut ? (
              <span className="shrink-0 text-[12px] text-white/45">{item.shortcut}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

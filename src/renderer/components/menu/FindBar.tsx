import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { runFind } from '../../services/page-actions';
import { useBrowserStore } from '../../stores/browser-store';

export function FindBar() {
  const open = useBrowserStore((s) => s.findOpen);
  const setOpen = useBrowserStore((s) => s.setFindOpen);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [open]);

  if (!open) return null;

  const find = (value: string) => {
    runFind(value);
  };

  const close = () => {
    find('');
    setOpen(false);
  };

  return (
    <form
      className="no-drag flex h-10 shrink-0 items-center gap-2 border-b border-line-soft bg-surface-1 px-3"
      onSubmit={(event) => {
        event.preventDefault();
        find(text);
      }}
    >
      <span className="text-[12px] text-ink-faint">Find</span>
      <input
        ref={inputRef}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          find(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
        placeholder="Find in page"
        className="h-7 min-w-0 flex-1 rounded-md bg-surface-0 px-2 text-[13px] text-ink outline-none"
      />
      <button type="button" title="Close" onClick={close} className="text-ink-faint hover:text-ink">
        <X size={14} />
      </button>
    </form>
  );
}

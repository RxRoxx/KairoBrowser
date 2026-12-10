import { Check, Folder, Plus, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isHomeUrl } from '../../../shared/types';
import { useBrowserStore } from '../../stores/browser-store';

/** Files the open page into Favorites or a named bookmark group. */
export function BookmarkGroupPicker({ onDone }: { onDone?: () => void }) {
  const groups = useBrowserStore((s) => s.bookmarkGroups) ?? [];
  const favorites = useBrowserStore((s) => s.favorites);
  const tab = useBrowserStore((s) => s.getActiveTab());
  const placeBookmark = useBrowserStore((s) => s.placeBookmark);
  const createBookmarkGroup = useBrowserStore((s) => s.createBookmarkGroup);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const pageUrl = tab && !isHomeUrl(tab.url) ? tab.url : '';
  const current = favorites.find((item) => item.url === pageUrl);
  const currentGroup = current ? (current.groupId ?? null) : undefined;

  const choose = (groupId: string | null) => {
    if (!pageUrl) return;
    placeBookmark(groupId);
    onDone?.();
  };

  const submit = () => {
    const id = createBookmarkGroup(name);
    if (!id) return;
    if (pageUrl) placeBookmark(id);
    onDone?.();
  };

  return (
    <>
      <button
        type="button"
        disabled={!pageUrl}
        onClick={() => choose(null)}
        className="flex h-8 w-full items-center gap-3 px-3 text-left text-[13px] hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {currentGroup === null ? (
          <Check size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
        ) : (
          <Star size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
        )}
        <span className="min-w-0 flex-1 truncate">Bookmark</span>
      </button>
      {groups.map((group) => (
        <button
          key={group.id}
          type="button"
          disabled={!pageUrl}
          onClick={() => choose(group.id)}
          className="flex h-8 w-full items-center gap-3 px-3 text-left text-[13px] hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {currentGroup === group.id ? (
            <Check size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
          ) : (
            <Folder size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
          )}
          <span className="min-w-0 flex-1 truncate">{group.name}</span>
        </button>
      ))}
      {naming ? (
        <form
          className="px-3 py-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <input
            autoFocus
            value={name}
            placeholder="Group name"
            spellCheck={false}
            onChange={(event) => setName(event.target.value)}
            className="h-8 w-full rounded-md bg-white/[0.08] px-2 text-[13px] text-ink outline-none placeholder:text-ink-faint"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setNaming(true)}
          className="flex h-8 w-full items-center gap-3 px-3 text-left text-[13px] hover:bg-surface-3"
        >
          <Plus size={15} className="shrink-0 text-ink-soft" strokeWidth={1.75} />
          <span className="min-w-0 flex-1 truncate">Create group</span>
        </button>
      )}
    </>
  );
}

/** Painted above the page. The toolbar itself cannot cover the page view. */
export function BookmarkMenu({
  x,
  y,
  placed = false,
  onClose,
}: {
  x: number;
  y: number;
  placed?: boolean;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (cardRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[title="Bookmarks"]')) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    // Defer so the opening click does not immediately dismiss the menu.
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown, true);
    }, 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const card = (
    <div
      ref={cardRef}
      data-bookmark-menu
      className="w-[220px] rounded-xl border border-line bg-surface-1 py-1.5 text-ink shadow-[0_16px_50px_rgba(0,0,0,0.45)]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <BookmarkGroupPicker onDone={onClose} />
    </div>
  );
  if (placed) return card;
  return createPortal(
    <div className="fixed z-[90]" style={{ left: x, top: y }}>
      {card}
    </div>,
    document.body,
  );
}

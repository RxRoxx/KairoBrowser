import { isHomeUrl } from '../../../shared/types';
import { useBrowserStore } from '../../stores/browser-store';

export function BookmarksBar({ onNavigate }: { onNavigate: (url: string) => void }) {
  const shown = useBrowserStore((s) => s.bookmarksBar);
  const favorites = useBrowserStore((s) => s.favorites);
  if (!shown) return null;
  const items = favorites.filter((fav) => !isHomeUrl(fav.url) && !fav.groupId).slice(0, 12);
  return (
    <div className="no-drag flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-line-soft bg-surface-1 px-2">
      {items.length === 0 && (
        <span className="px-1 text-[12px] text-ink-faint">Bookmarks you save appear here</span>
      )}
      {items.map((fav) => (
        <button
          key={fav.id}
          type="button"
          title={fav.url}
          onClick={() => onNavigate(fav.url)}
          className="max-w-[160px] truncate rounded-md px-2 py-1 text-[12px] text-ink-soft hover:bg-surface-3 hover:text-ink"
        >
          {fav.title || fav.url}
        </button>
      ))}
    </div>
  );
}

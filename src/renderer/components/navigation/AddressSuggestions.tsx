import { Search } from 'lucide-react';
import type { SuggestRow } from './suggestions';

function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="text-accent">{text.slice(at, at + needle.length)}</span>
      {text.slice(at + needle.length)}
    </>
  );
}

export function AddressSuggestions({
  rows,
  index,
  onPick,
}: {
  rows: SuggestRow[];
  index: number;
  onPick: (url: string) => void;
}) {
  if (rows.length === 0) return null;
  const selected = Math.min(Math.max(index, 0), rows.length - 1);
  return (
    <div data-omnibox className="w-full overflow-hidden rounded-xl border border-line bg-surface-1 py-1 shadow-2xl">
      {rows.map((row, rowIndex) => {
        const icon = row.favicon || (row.host ? `https://icons.duckduckgo.com/ip3/${row.host}.ico` : '');
        return (
          <button
            key={row.id}
            type="button"
            className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left ${
              rowIndex === selected ? 'bg-surface-3' : 'hover:bg-surface-2'
            }`}
            onMouseDown={(event) => {
              event.preventDefault();
              onPick(row.url);
            }}
          >
            {row.kind === 'search' ? (
              <Search size={14} className="shrink-0 text-ink-faint" />
            ) : icon ? (
              <img src={icon} alt="" className="h-4 w-4 shrink-0 rounded-sm" />
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full bg-ink-faint/40" />
            )}
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
              {row.kind === 'history' && row.visits > 1 && (
                <span className="text-ink-faint">({row.visits}) </span>
              )}
              <Highlight text={row.title} query={row.query} />
              {row.kind === 'history' && (
                <span className="text-ink-soft">
                  {' '}
                  — <Highlight text={row.host} query={row.query} />
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

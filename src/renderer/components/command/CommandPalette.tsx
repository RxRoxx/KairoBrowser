import { useEffect, useMemo, useState } from 'react';
import {
  Clock3,
  Columns2,
  Globe2,
  PanelLeft,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { parseAddressBarInput } from '../../../shared/address';
import type { WorkspaceId } from '../../../shared/types';
import { WORKSPACE_META } from '../../../shared/types';
import { useBrowserStore } from '../../stores/browser-store';

interface Props {
  onNavigate: (url: string) => void;
  onNewTab: (url?: string) => void;
  onToggleSplit: () => void;
}

type CommandItem = {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  run: () => void;
};

export function CommandPalette({ onNavigate, onNewTab, onToggleSplit }: Props) {
  const open = useBrowserStore((s) => s.commandPaletteOpen);
  const setOpen = useBrowserStore((s) => s.setCommandPaletteOpen);
  const favorites = useBrowserStore((s) => s.favorites);
  const history = useBrowserStore((s) => s.history);
  const watchlist = useBrowserStore((s) => s.watchlist);
  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);
  const toggleCompactMode = useBrowserStore((s) => s.toggleCompactMode);
  const cleanSidebar = useBrowserStore((s) => s.sidebarStyle === 'clean');
  const clearHistory = useBrowserStore((s) => s.clearHistory);

  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setIndex(0);
    }
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: CommandItem[] = [];

    if (query.trim()) {
      const parsed = parseAddressBarInput(query);
      list.push({
        id: 'go',
        label:
          parsed.kind === 'solana'
            ? `Abrir contrato no Dexscreener`
            : parsed.kind === 'url'
              ? `Ir para ${parsed.url}`
              : `Pesquisar “${query.trim()}”`,
        hint: parsed.kind.toUpperCase(),
        icon: Globe2,
        run: () => {
          onNavigate(parsed.url);
          setOpen(false);
        },
      });
    }

    list.push(
      {
        id: 'new-tab',
        label: 'Nova tab',
        hint: '⌘T',
        icon: Sparkles,
        run: () => {
          onNewTab();
          setOpen(false);
        },
      },
      {
        id: 'split',
        label: 'Alternar split view',
        hint: '⌘\\',
        icon: Columns2,
        run: () => {
          onToggleSplit();
          setOpen(false);
        },
      },
      ...(cleanSidebar
        ? []
        : [
            {
              id: 'compact',
              label: 'Alternar modo compacto',
              hint: '⌘B',
              icon: PanelLeft,
              run: () => {
                toggleCompactMode();
                setOpen(false);
              },
            },
          ]),
    );

    (Object.keys(WORKSPACE_META) as WorkspaceId[]).forEach((id, i) => {
      list.push({
        id: `ws-${id}`,
        label: `Workspace ${WORKSPACE_META[id].name}`,
        hint: `⌘${i + 1}`,
        icon: Sparkles,
        run: () => {
          setActiveWorkspace(id);
          setOpen(false);
        },
      });
    });

    for (const fav of favorites.slice(0, 8)) {
      list.push({
        id: `fav-${fav.id}`,
        label: fav.title,
        hint: 'Favorito',
        icon: Star,
        run: () => {
          onNavigate(fav.url);
          setOpen(false);
        },
      });
    }

    for (const item of watchlist.slice(0, 6)) {
      list.push({
        id: `wl-${item.id}`,
        label: item.label,
        hint: 'Watchlist',
        icon: Star,
        run: () => {
          onNavigate(`https://dexscreener.com/solana/${item.address}`);
          setOpen(false);
        },
      });
    }

    for (const h of history.slice(0, 10)) {
      list.push({
        id: `hist-${h.id}`,
        label: h.title,
        hint: 'Histórico',
        icon: Clock3,
        run: () => {
          onNavigate(h.url);
          setOpen(false);
        },
      });
    }

    if (history.length) {
      list.push({
        id: 'clear-history',
        label: 'Limpar histórico',
        icon: Trash2,
        run: () => {
          clearHistory();
          setOpen(false);
        },
      });
    }

    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint?.toLowerCase().includes(q) ||
        item.id === 'go',
    );
  }, [
    cleanSidebar,
    clearHistory,
    favorites,
    history,
    onNavigate,
    onNewTab,
    onToggleSplit,
    query,
    setActiveWorkspace,
    setOpen,
    toggleCompactMode,
    watchlist,
  ]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        items[index]?.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items, open, setOpen]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[14vh] backdrop-blur-[2px]">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Fechar"
        onClick={() => setOpen(false)}
      />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface-1 shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
        <div className="flex items-center gap-2 border-b border-line-soft px-3">
          <Search size={15} className="text-ink-faint" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Comandos, URLs, favoritos, histórico…"
            className="h-11 w-full bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-faint"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-faint">
            ESC
          </kbd>
        </div>
        <div className="max-h-[420px] overflow-y-auto p-1.5">
          {items.length === 0 && (
            <p className="px-3 py-6 text-center text-ink-faint">
              Sem resultados
            </p>
          )}
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setIndex(i)}
              onClick={() => item.run()}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                i === index
                  ? 'bg-surface-3 text-ink'
                  : 'text-ink-soft hover:bg-surface-2'
              }`}
            >
              <item.icon size={14} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate text-[12.5px]">
                {item.label}
              </span>
              {item.hint && (
                <span className="shrink-0 text-[10.5px] uppercase tracking-wide text-ink-faint">
                  {item.hint}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

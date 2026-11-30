import { ExternalLink, ScanSearch, Star, Waypoints } from 'lucide-react';
import { solanaQuickLinks } from '../../../shared/address';
import { useBrowserStore } from '../../stores/browser-store';

interface Props {
  address: string;
  onOpen: (url: string) => void;
}

export function ContractActions({ address, onOpen }: Props) {
  const addWatchlist = useBrowserStore((s) => s.addWatchlist);
  const links = solanaQuickLinks(address);

  const actions = [
    {
      label: 'Abrir no Dexscreener',
      url: links.dexscreener,
      icon: ScanSearch,
    },
    {
      label: 'Abrir no Jupiter',
      url: links.jupiter,
      icon: Waypoints,
    },
    {
      label: 'Abrir no Solscan',
      url: links.solscan,
      icon: ExternalLink,
    },
  ];

  return (
    <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 overflow-hidden rounded-lg border border-line bg-surface-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
      <div className="border-b border-line-soft px-3 py-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
          Contrato Solana
        </p>
        <p className="mt-0.5 truncate font-mono text-[12px] text-accent">
          {address}
        </p>
      </div>
      <div className="p-1">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12.5px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
            onClick={() => onOpen(action.url)}
          >
            <action.icon size={14} className="text-accent" strokeWidth={1.75} />
            {action.label}
          </button>
        ))}
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12.5px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
          onClick={() => addWatchlist(address)}
        >
          <Star size={14} className="text-warn" strokeWidth={1.75} />
          Adicionar à watchlist
        </button>
      </div>
    </div>
  );
}

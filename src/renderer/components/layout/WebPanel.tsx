import { ExternalLink, Globe2, PanelsTopLeft } from 'lucide-react';
import type { TabState } from '../../../shared/types';
import { isSolanaAddress, solanaQuickLinks } from '../../../shared/address';
import { useBrowserStore } from '../../stores/browser-store';

interface Props {
  tab: TabState;
  className?: string;
}

export function WebPanel({ tab, className }: Props) {
  const addWatchlist = useBrowserStore((s) => s.addWatchlist);
  const updateTab = useBrowserStore((s) => s.updateTab);
  const addHistory = useBrowserStore((s) => s.addHistory);

  let host = tab.url;
  try {
    host = new URL(tab.url).hostname;
  } catch {
    // keep raw
  }

  const maybeCa = tab.url.split('/').pop() ?? '';
  const ca = isSolanaAddress(maybeCa) ? maybeCa.trim() : null;
  const links = ca ? solanaQuickLinks(ca) : null;

  return (
    <div
      className={`relative flex h-full min-w-0 flex-col overflow-hidden bg-surface-0 ${className ?? ''}`}
    >
      <div className="flex items-center gap-2 border-b border-line-soft px-3 py-2 text-[11px] text-ink-faint">
        <PanelsTopLeft size={13} className="text-accent" />
        Pré-visualização web — navegação real completa na app Electron (`npm start`)
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-2xl border border-line bg-surface-1 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-dim text-accent">
              <Globe2 size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-faint">
                Tab ativa
              </p>
              <h2 className="mt-1 truncate text-[16px] font-semibold text-ink">
                {tab.title || host}
              </h2>
              <p className="mt-1 truncate font-mono text-[12px] text-accent">
                {tab.url}
              </p>
            </div>
          </div>

          <p className="mt-4 text-[12.5px] leading-relaxed text-ink-soft">
            O chrome (sidebar, workspaces, command palette, CA Solana) funciona
            aqui. Sites externos no desktop usam WebContentsView — no browser
            muitos bloqueiam iframe, por isso o conteúdo abre noutro separador.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={tab.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-[12.5px] font-semibold text-surface-0 transition-opacity hover:opacity-90"
              onClick={() => {
                updateTab(tab.id, { isLoading: false, title: host });
                addHistory(host, tab.url);
              }}
            >
              <ExternalLink size={14} />
              Abrir site
            </a>
            {links && (
              <>
                <a
                  href={links.dexscreener}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-line px-3 py-2 text-[12px] text-ink-soft hover:bg-surface-3 hover:text-ink"
                >
                  Dexscreener
                </a>
                <a
                  href={links.jupiter}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-line px-3 py-2 text-[12px] text-ink-soft hover:bg-surface-3 hover:text-ink"
                >
                  Jupiter
                </a>
                <a
                  href={links.solscan}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-line px-3 py-2 text-[12px] text-ink-soft hover:bg-surface-3 hover:text-ink"
                >
                  Solscan
                </a>
                <button
                  type="button"
                  className="rounded-lg border border-line px-3 py-2 text-[12px] text-ink-soft hover:bg-surface-3 hover:text-ink"
                  onClick={() => addWatchlist(ca!)}
                >
                  Watchlist
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Globe } from 'lucide-react';
import clsx from 'clsx';
import type { QuoteSymbol } from '../../../shared/types';
import { getApi, isElectron } from '../../services/ipc';
import { formatCompact, loadQuotes, QUOTE_SYMBOLS, type Quote } from '../../services/quotes';
import { CoinMark, QuoteCard } from './QuoteCard';

const X_URL = 'https://x.com/KairoOsBrowser';
const SITE_URL = 'https://kairobrowser.xyz';
const IN_OVERLAY_PANEL =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('panel') === 'sidebar';

const EMPTY: Quote[] = QUOTE_SYMBOLS.map((symbol) => ({
  symbol,
  price: Number.NaN,
  change: 0,
  high: Number.NaN,
  low: Number.NaN,
}));

function XMark() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden className="shrink-0 fill-current">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function formatChange(change: number): string {
  if (!Number.isFinite(change)) return '—';
  const sign = change > 0 ? '+' : '';
  return `${sign}${change.toFixed(2)}%`;
}

export function PriceStack({
  onOpen,
  showPrices = true,
}: {
  onOpen?: (url: string) => void;
  showPrices?: boolean;
}) {
  const [quotes, setQuotes] = useState<Quote[]>(EMPTY);
  const [hover, setHover] = useState<QuoteSymbol | null>(null);
  const [box, setBox] = useState<{ left: number; bottom: number } | null>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const electron = isElectron();

  useEffect(() => {
    if (!showPrices) return;
    let stop = false;
    const pull = () => {
      void loadQuotes()
        .then((next) => {
          if (!stop && next.length) setQuotes(next);
        })
        .catch(() => undefined);
    };
    pull();
    const id = window.setInterval(pull, 15000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [showPrices]);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  // Overlay sidebar talks to Shell via IPC. Inline glass sidebar lives in Shell,
  // and main drops SIDEBAR_ACTION from the same webContents — use a local portal.
  const remoteQuote = electron && IN_OVERLAY_PANEL;

  const show = (symbol: QuoteSymbol) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    const rect = stackRef.current?.getBoundingClientRect();
    if (rect) setBox({ left: rect.right - 6, bottom: window.innerHeight - rect.bottom });
    setHover(symbol);
    if (remoteQuote) {
      const place = stackRef.current?.getBoundingClientRect();
      getApi().sendSidebarAction({
        type: 'quote',
        symbol,
        x: Math.round((place?.right ?? 280) - 4),
        bottom: Math.round(place?.bottom ?? window.innerHeight - 8),
      });
    }
  };

  const openLink = (url: string) => {
    if (onOpen) onOpen(url);
    else if (remoteQuote) getApi().sendSidebarAction({ type: 'open-url', url });
    else window.open(url, '_blank', 'noopener');
  };

  const hide = () => {
    if (remoteQuote) {
      getApi().sendSidebarAction({ type: 'quote-close' });
      setHover(null);
      return;
    }
    timer.current = window.setTimeout(() => setHover(null), 180);
  };

  const card =
    !remoteQuote && hover && box
      ? createPortal(
          <div className="fixed z-[80]" style={{ left: box.left, bottom: box.bottom }}>
            <QuoteCard
              symbol={hover}
              onEnter={() => {
                if (timer.current !== null) window.clearTimeout(timer.current);
              }}
              onLeave={hide}
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      ref={stackRef}
      onMouseLeave={hide}
      className="no-drag shrink-0 border-t border-line-soft px-1.5 py-1.5"
    >
      <div className="mb-1 flex items-center gap-1 px-0.5">
        <button
          type="button"
          title={X_URL}
          onClick={() => openLink(X_URL)}
          className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-[11px] text-ink-soft hover:bg-white/10 hover:text-ink"
        >
          <XMark />
          <span className="truncate">KairoBrowser</span>
        </button>
        <button
          type="button"
          title={SITE_URL}
          onClick={() => openLink(SITE_URL)}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[11px] text-ink-soft hover:bg-white/10 hover:text-ink"
        >
          <Globe size={11} strokeWidth={1.75} />
          Site
        </button>
      </div>
      {showPrices && quotes.map((quote) => {
        const down = quote.change < 0;
        const tone = !Number.isFinite(quote.price)
          ? 'text-ink-faint'
          : down
            ? 'text-danger'
            : 'text-[#3dd68c]';
        return (
          <button
            key={quote.symbol}
            type="button"
            onMouseEnter={() => show(quote.symbol)}
            className={clsx(
              'flex w-full flex-col gap-0.5 rounded-md px-1.5 py-1 text-left',
              hover === quote.symbol ? 'bg-white/16 ring-1 ring-white/12' : 'hover:bg-white/10',
            )}
          >
            <span className="flex items-center gap-2">
              <CoinMark symbol={quote.symbol} size={14} />
              <span className="text-[12px] text-ink">{quote.symbol}</span>
              <span className={clsx('ml-auto text-[12px] tabular-nums', tone)}>
                {formatCompact(quote.price)}
              </span>
            </span>
            <span className="flex items-center gap-2 pl-6 text-[10px] tabular-nums text-ink-faint">
              <span className={tone}>{formatChange(quote.change)}</span>
              <span className="ml-auto">H {formatCompact(quote.high)}</span>
              <span>L {formatCompact(quote.low)}</span>
            </span>
          </button>
        );
      })}
      {card}
    </div>
  );
}

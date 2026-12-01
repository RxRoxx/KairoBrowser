import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, House, RotateCw } from 'lucide-react';
import type { QuoteSymbol } from '../../../shared/types';
import { formatCompact, loadQuotes, type Quote } from '../../services/quotes';
import { IconButton } from '../common/IconButton';
import { CoinMark } from '../layout/QuoteCard';
import { useBrowserStore } from '../../stores/browser-store';

const TOP_ORDER: QuoteSymbol[] = ['SOL', 'BTC', 'ETH'];

function TopBarPrices() {
  const cryptoPrices = useBrowserStore((s) => s.cryptoPrices);
  const enabled = useBrowserStore((s) => s.topBarPrices) && cryptoPrices;
  const coins = useBrowserStore((s) => s.topBarCoins);
  const [quotes, setQuotes] = useState<Quote[]>([]);

  useEffect(() => {
    if (!enabled || coins.length === 0) return;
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
  }, [enabled, coins]);

  if (!enabled) return null;
  const shown = TOP_ORDER.filter((symbol) => coins.includes(symbol));
  if (shown.length === 0) return null;

  return (
    <div className="flex items-center gap-1">
      {shown.map((symbol) => {
        const quote = quotes.find((item) => item.symbol === symbol);
        const change = quote?.change ?? Number.NaN;
        const tone = !Number.isFinite(change)
          ? 'text-ink-faint'
          : change < 0
            ? 'text-danger'
            : 'text-[#3dd68c]';
        return (
          <span
            key={symbol}
            title={symbol}
            className="flex items-center gap-1 rounded-md px-1 py-0.5 text-[11px] tabular-nums"
          >
            <CoinMark symbol={symbol} size={14} />
            <span className={tone}>{formatCompact(quote?.price ?? Number.NaN)}</span>
          </span>
        );
      })}
    </div>
  );
}

interface Props {
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onHome: () => void;
}

export function NavControls({
  onBack,
  onForward,
  onReload,
  onStop,
  onHome,
}: Props) {
  const tab = useBrowserStore((s) => s.getActiveTab());

  return (
    <div className="no-drag relative flex items-center gap-0.5">
      <IconButton
        title="Voltar"
        disabled={!tab?.canGoBack}
        onClick={onBack}
      >
        <ArrowLeft size={14} strokeWidth={1.75} />
      </IconButton>
      <IconButton
        title="Avançar"
        disabled={!tab?.canGoForward}
        onClick={onForward}
      >
        <ArrowRight size={14} strokeWidth={1.75} />
      </IconButton>
      <IconButton
        title={tab?.isLoading ? 'A atualizar' : 'Recarregar'}
        onClick={tab?.isLoading ? onStop : onReload}
      >
        <RotateCw
          size={13}
          strokeWidth={1.75}
          className={tab?.isLoading ? 'animate-spin' : undefined}
        />
      </IconButton>
      <IconButton title="Página inicial" onClick={onHome}>
        <House size={14} strokeWidth={1.75} />
      </IconButton>
      <div className="absolute left-full top-1/2 -translate-y-1/2 pl-1.5">
        <TopBarPrices />
      </div>
    </div>
  );
}

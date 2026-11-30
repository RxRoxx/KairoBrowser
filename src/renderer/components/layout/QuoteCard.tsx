import { useEffect, useState } from 'react';
import { ChartCandlestick, ChartLine } from 'lucide-react';
import clsx from 'clsx';
import type { QuoteSymbol } from '../../../shared/types';
import btcMark from '../../assets/btc.png';
import ethMark from '../../assets/eth.png';
import solMark from '../../assets/sol.png';
import {
  formatFull,
  loadCandles,
  loadQuotes,
  QUOTE_RANGES,
  type Candle,
  type QuoteRange,
} from '../../services/quotes';

const COIN_MARKS: Record<QuoteSymbol, string> = {
  BTC: btcMark,
  ETH: ethMark,
  SOL: solMark,
};

function CoinMark({ symbol, size = 14 }: { symbol: QuoteSymbol; size?: number }) {
  return (
    <img
      src={COIN_MARKS[symbol]}
      alt=""
      draggable={false}
      width={size}
      height={size}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

function Chart({ candles, line }: { candles: Candle[]; line: boolean }) {
  if (candles.length < 2) {
    return <div className="h-[112px] w-full rounded-md bg-surface-0" />;
  }
  const width = 288;
  const height = 112;
  const max = Math.max(...candles.map((candle) => candle.high));
  const min = Math.min(...candles.map((candle) => candle.low));
  const span = max - min || 1;
  const y = (price: number) => 8 + ((max - price) / span) * (height - 16);
  const slot = width / candles.length;
  const up = candles[candles.length - 1].close >= candles[0].open;
  const color = up ? '#3dd68c' : '#ff5d6c';
  if (line) {
    const points = candles
      .map((candle, index) => `${index * slot + slot / 2},${y(candle.close)}`)
      .join(' ');
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[112px] w-full">
        <polyline fill="none" stroke={color} strokeWidth="1.6" points={points} />
      </svg>
    );
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[112px] w-full">
      {candles.map((candle, index) => {
        const rising = candle.close >= candle.open;
        const ink = rising ? '#3dd68c' : '#ff5d6c';
        const x = index * slot + slot / 2;
        const top = y(Math.max(candle.open, candle.close));
        const bottom = y(Math.min(candle.open, candle.close));
        return (
          <g key={candle.time}>
            <line x1={x} x2={x} y1={y(candle.high)} y2={y(candle.low)} stroke={ink} strokeWidth="1" />
            <rect
              x={x - Math.max(1, slot * 0.28)}
              y={top}
              width={Math.max(1.4, slot * 0.56)}
              height={Math.max(1, bottom - top)}
              fill={ink}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function QuoteCard({
  symbol,
  onEnter,
  onLeave,
}: {
  symbol: QuoteSymbol;
  onEnter?: () => void;
  onLeave?: () => void;
}) {
  const [range, setRange] = useState<QuoteRange>('24h');
  const [line, setLine] = useState(false);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [price, setPrice] = useState<number | null>(null);
  const [change, setChange] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    void loadQuotes().then((quotes) => {
      const match = quotes.find((quote) => quote.symbol === symbol);
      if (stop || !match || !Number.isFinite(match.price)) return;
      setPrice(match.price);
      setChange(match.change);
    });
    return () => {
      stop = true;
    };
  }, [symbol]);

  useEffect(() => {
    let stop = false;
    setCandles([]);
    void loadCandles(symbol, range).then((next) => {
      if (!stop) setCandles(next);
    });
    return () => {
      stop = true;
    };
  }, [range, symbol]);

  const high = candles.length ? Math.max(...candles.map((candle) => candle.high)) : null;
  const low = candles.length ? Math.min(...candles.map((candle) => candle.low)) : null;
  const windowChange =
    candles.length > 1 ? ((candles[candles.length - 1].close - candles[0].open) / candles[0].open) * 100 : change;
  const shown = price ?? (candles.length ? candles[candles.length - 1].close : null);
  const down = (windowChange ?? 0) < 0;

  return (
    <div
      data-quote
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className="flex w-[312px] flex-col rounded-xl border border-line bg-surface-1 p-3 shadow-2xl"
    >
      <div className="flex h-7 items-center gap-2">
        <CoinMark symbol={symbol} />
        <span className="text-[13px] font-medium text-ink">{symbol}</span>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            className="flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-surface-3 hover:text-ink"
            onClick={() => setLine((value) => !value)}
            title={line ? 'Velas' : 'Linha'}
          >
            {line ? <ChartCandlestick size={13} /> : <ChartLine size={13} />}
          </button>
          {QUOTE_RANGES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRange(item)}
              className={clsx(
                'rounded-md px-1.5 py-0.5 text-[11px]',
                item === range ? 'bg-surface-3 text-ink' : 'text-ink-faint hover:text-ink-soft',
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2">
        <Chart candles={candles} line={line} />
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="space-y-0.5 text-[11px] text-ink-faint">
          <div>— HIGH {high == null ? '—' : formatFull(high)}</div>
          <div>— LOW {low == null ? '—' : formatFull(low)}</div>
        </div>
        <div className="text-right">
          <div className={clsx('text-[12px] tabular-nums', down ? 'text-danger' : 'text-[#3dd68c]')}>
            {windowChange == null || !Number.isFinite(windowChange)
              ? '—'
              : `${windowChange > 0 ? '+' : ''}${windowChange.toFixed(2)}%`}
          </div>
          <div className={clsx('whitespace-nowrap text-[26px] font-semibold leading-none tabular-nums', down ? 'text-danger' : 'text-[#3dd68c]')}>
            {shown == null ? '—' : formatFull(shown)}
          </div>
        </div>
      </div>
    </div>
  );
}

export { CoinMark };

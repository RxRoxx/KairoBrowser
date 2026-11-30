import type { QuoteSymbol } from '../../shared/types';

export type QuoteRange = '1m' | '1h' | '4h' | '24h';

export interface Quote {
  symbol: QuoteSymbol;
  price: number;
  change: number;
  high: number;
  low: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export const QUOTE_SYMBOLS: QuoteSymbol[] = ['BTC', 'ETH', 'SOL'];
export const QUOTE_RANGES: QuoteRange[] = ['1m', '1h', '4h', '24h'];

const PAIRS: Record<QuoteSymbol, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
};

const RANGES: Record<QuoteRange, { interval: string; limit: number }> = {
  '1m': { interval: '1m', limit: 48 },
  '1h': { interval: '1m', limit: 60 },
  '4h': { interval: '5m', limit: 48 },
  '24h': { interval: '15m', limit: 96 },
};

let tickerCache: { at: number; quotes: Quote[] } | null = null;
const candleCache = new Map<string, { at: number; candles: Candle[] }>();

export function formatCompact(price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (price >= 10000) return `$${(price / 1000).toFixed(1)}K`;
  if (price >= 1000) return `$${(price / 1000).toFixed(2)}K`;
  return `$${price.toFixed(2)}`;
}

export function formatFull(price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function loadQuotes(): Promise<Quote[]> {
  if (tickerCache && Date.now() - tickerCache.at < 12000) return tickerCache.quotes;
  const symbols = JSON.stringify(QUOTE_SYMBOLS.map((symbol) => PAIRS[symbol]));
  const response = await fetch(
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`,
  );
  if (!response.ok) return tickerCache?.quotes ?? [];
  const rows = (await response.json()) as {
    symbol: string;
    lastPrice: string;
    priceChangePercent: string;
    highPrice: string;
    lowPrice: string;
  }[];
  const byPair = new Map(rows.map((row) => [row.symbol, row]));
  const quotes = QUOTE_SYMBOLS.map((symbol) => {
    const row = byPair.get(PAIRS[symbol]);
    return {
      symbol,
      price: Number(row?.lastPrice),
      change: Number(row?.priceChangePercent),
      high: Number(row?.highPrice),
      low: Number(row?.lowPrice),
    };
  });
  tickerCache = { at: Date.now(), quotes };
  return quotes;
}

export async function loadCandles(symbol: QuoteSymbol, range: QuoteRange): Promise<Candle[]> {
  const key = `${symbol}:${range}`;
  const cached = candleCache.get(key);
  if (cached && Date.now() - cached.at < 20000) return cached.candles;
  const spec = RANGES[range];
  const response = await fetch(
    `https://api.binance.com/api/v3/klines?symbol=${PAIRS[symbol]}&interval=${spec.interval}&limit=${spec.limit}`,
  );
  if (!response.ok) return cached?.candles ?? [];
  const rows = (await response.json()) as [number, string, string, string, string][];
  const candles = rows.map((row) => ({
    time: row[0],
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
  }));
  candleCache.set(key, { at: Date.now(), candles });
  return candles;
}

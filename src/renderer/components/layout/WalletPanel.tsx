import clsx from 'clsx';
import { ArrowDownUp, ChevronDown, ChevronLeft, Loader2, RefreshCw, Shield } from 'lucide-react';
import dexLogo from '../../assets/dexscreener.png';
import { RollingNumber } from '../common/RollingNumber';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createMnemonic,
  explainWalletError,
  formatToken,
  formatUsd,
  importWallet,
  dexScreenerUrl,
  loadCoinDescription,
  loadPortfolio,
  emptyTradeHeat,
  loadRecentTrades,
  loadTokenOverview,
  loadTradeHeat,
  peekCoinDescription,
  peekPortfolio,
  peekRecentTrades,
  peekTokenOverview,
  peekTradeHeat,
  quoteSwap,
  sendAsset,
  swapPosition,
  SOL_MINT,
  USDC_MINT,
  walletFromMnemonic,
  type Holding,
  type Portfolio,
  type RecentTrade,
  type TokenOverview,
} from '../../services/wallet';
import { useWalletStore } from '../../stores/wallet-store';

type Screen = 'setup' | 'create' | 'import' | 'home' | 'receive' | 'send' | 'swap' | 'asset';

const EMPTY: Portfolio = {
  sol: 0,
  solUsd: 0,
  usdc: 0,
  usdt: 0,
  totalUsd: 0,
  changeUsd: 0,
  holdings: [],
};

export function WalletPanel({ onOpen }: { onOpen?: (url: string) => void }) {
  const publicKey = useWalletStore((s) => s.publicKey);
  const secretKey = useWalletStore((s) => s.secretKey);
  const setWallet = useWalletStore((s) => s.setWallet);
  const clearWallet = useWalletStore((s) => s.clearWallet);
  const [ready, setReady] = useState(useWalletStore.persist.hasHydrated());
  const [screen, setScreen] = useState<Screen>('setup');
  const view: Screen =
    publicKey && screen === 'setup'
      ? 'home'
      : !publicKey && screen !== 'create' && screen !== 'import'
        ? 'setup'
        : screen;
  const [phrase, setPhrase] = useState('');
  const [saved, setSaved] = useState(false);
  const [importText, setImportText] = useState('');
  const [portfolio, setPortfolio] = useState<Portfolio>(EMPTY);
  const [holdingsReady, setHoldingsReady] = useState(false);
  const [picked, setPicked] = useState<Holding | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [forgetArmed, setForgetArmed] = useState(false);
  const [assetId, setAssetId] = useState('SOL');
  const [amount, setAmount] = useState('');
  const [destination, setDestination] = useState('');
  const [signature, setSignature] = useState<string | null>(null);

  useEffect(() => {
    if (ready) return;
    return useWalletStore.persist.onFinishHydration(() => setReady(true));
  }, [ready]);

  useEffect(() => {
    if (!publicKey || !ready) return;
    let alive = true;
    const cached = peekPortfolio(publicKey);
    if (cached) {
      setPortfolio(cached);
      setHoldingsReady(true);
    } else {
      setPortfolio(EMPTY);
      setHoldingsReady(false);
    }
    setPicked(null);
    const pull = () => {
      setLoading(true);
      void loadPortfolio(publicKey, (partial) => {
        if (!alive) return;
        setPortfolio(partial);
        setHoldingsReady(true);
        setPicked((current) => current && (partial.holdings.find((holding) => holding.mint === current.mint) ?? current));
      })
        .then((next) => {
          if (!alive) return;
          setPortfolio(next);
          setHoldingsReady(true);
          setPicked((current) => current && (next.holdings.find((holding) => holding.mint === current.mint) ?? current));
          setError(null);
        })
        .catch((err: unknown) => {
          if (alive) setError(explainWalletError(err));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    };
    pull();
    const timer = window.setInterval(pull, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [publicKey, ready]);

  if (!ready) return <div className="min-h-0 flex-1" />;

  const words = phrase ? phrase.split(' ') : [];
  const assets = sendableAssets(portfolio);

  const copyAddress = async () => {
    if (!publicKey) return;
    try {
      await navigator.clipboard.writeText(publicKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      setError('Could not copy the address.');
    }
  };

  const startCreate = () => {
    setPhrase(createMnemonic());
    setSaved(false);
    setError(null);
    setScreen('create');
  };

  const confirmCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const wallet = await walletFromMnemonic(phrase);
      setPhrase('');
      setWallet(wallet.publicKey, wallet.secretKey);
      setScreen('home');
    } catch (err) {
      setError(explainWalletError(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const wallet = await importWallet(importText);
      setImportText('');
      setWallet(wallet.publicKey, wallet.secretKey);
      setScreen('home');
    } catch (err) {
      setError(explainWalletError(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmSend = async () => {
    if (!secretKey) return;
    const asset = assets.find((item) => item.id === assetId) ?? assets[0];
    if (!asset) return;
    setBusy(true);
    setError(null);
    setSignature(null);
    try {
      const sig = await sendAsset({
        secretKey,
        to: destination,
        amount,
        holding: asset.holding,
      });
      setSignature(sig);
      setAmount('');
      setDestination('');
      const next = await loadPortfolio(useWalletStore.getState().publicKey ?? '');
      setPortfolio(next);
    } catch (err) {
      setError(explainWalletError(err));
    } finally {
      setBusy(false);
    }
  };

  const openCoin = (item: Holding) => {
    setPicked(item);
    setError(null);
    setScreen('asset');
  };

  const refresh = () => {
    if (!publicKey) return;
    setLoading(true);
    void loadPortfolio(publicKey, (partial) => {
      setPortfolio(partial);
      setHoldingsReady(true);
    })
      .then((next) => {
        setPortfolio(next);
        setHoldingsReady(true);
        setError(null);
      })
      .catch((err: unknown) => setError(explainWalletError(err)))
      .finally(() => setLoading(false));
  };

  return (
    <div className="no-drag relative flex min-h-0 flex-1 flex-col">
      {view !== 'home' && (
      <div className="flex items-center gap-1 px-3 pb-1 pt-3">
        {view !== 'setup' && (
          <button
            type="button"
            title="Back"
            onClick={() => {
              setError(null);
              if (view === 'asset') setPicked(null);
              setScreen(publicKey ? 'home' : 'setup');
            }}
            className="flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft size={14} />
          </button>
        )}
        {view === 'asset' && picked ? (
          <span className="min-w-0 truncate text-[13px] text-ink">{picked.symbol}</span>
        ) : view !== 'send' && view !== 'receive' && view !== 'swap' ? (
          <span className="text-[13px] text-ink-soft">Wallet</span>
        ) : null}
      </div>
      )}

      <div className={`min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6 ${view === 'home' ? 'pt-4' : 'pt-2'}`}>
        {view === 'setup' && (
          <>
            <p className="px-0.5 text-[12.5px] leading-snug text-ink">
              A Solana wallet for your SOL, USDC, and tokens. Create a new one, or import a wallet you already use.
            </p>
            <PrivacyNote />
            <button type="button" onClick={startCreate} className={primaryBtn}>
              Create wallet
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setScreen('import');
              }}
              className={secondaryBtn}
            >
              Import wallet
            </button>
          </>
        )}

        {view === 'create' && (
          <>
            <p className="px-0.5 text-[12.5px] leading-snug text-ink">
              Write these 12 words down and keep them offline. They restore this wallet, and they will not be shown again.
            </p>
            <ol className="grid grid-cols-2 gap-1">
              {words.map((word, index) => (
                <li
                  key={`${word}-${index}`}
                  className="select-text truncate rounded-md border border-line bg-surface-2 px-1.5 py-1.5 text-[12px] text-ink"
                >
                  <span className="mr-1 text-ink-faint">{index + 1}</span>
                  {word}
                </li>
              ))}
            </ol>
            <PrivacyNote />
            <label className="flex items-start gap-2 px-0.5 text-[12.5px] text-ink">
              <input
                type="checkbox"
                checked={saved}
                onChange={(event) => setSaved(event.target.checked)}
                className="mt-0.5"
              />
              I saved my recovery phrase
            </label>
            <button
              type="button"
              disabled={!saved || busy}
              onClick={() => void confirmCreate()}
              className={primaryBtn}
            >
              {busy ? 'Creating…' : 'Continue'}
            </button>
          </>
        )}

        {view === 'import' && (
          <>
            <p className="px-0.5 text-[12.5px] leading-snug text-ink">
              Paste a 12 or 24 word recovery phrase, or a Solana private key. You can then see balances and send SOL and tokens.
            </p>
            <PrivacyNote />
            <textarea
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              rows={4}
              placeholder="word word word… or private key"
              className="w-full select-text resize-none rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[12.5px] text-ink outline-none placeholder:text-ink-faint"
            />
            <button
              type="button"
              disabled={busy || importText.trim().length < 8}
              onClick={() => void confirmImport()}
              className={primaryBtn}
            >
              {busy ? 'Importing…' : 'Import wallet'}
            </button>
          </>
        )}

        {publicKey && view === 'home' && (
          <WalletHome
            portfolio={portfolio}
            holdingsReady={holdingsReady}
            loading={loading}
            onRefresh={refresh}
            onReceive={() => setScreen('receive')}
            onSend={() => setScreen('send')}
            onSwap={() => setScreen('swap')}
            onCopy={() => void copyAddress()}
            onPick={openCoin}
            copied={copied}
            address={publicKey}
          />
        )}

        {publicKey && view === 'receive' && (
          <FlowShell title="Receive">
            <FlowField label="Your address">
              <p className="break-all text-[15px] font-medium leading-snug tracking-[-0.01em] text-ink">{publicKey}</p>
              <p className="text-[12px] leading-4 text-white/45">Send SOL or any Solana token to this address.</p>
            </FlowField>
            <div className="pt-2">
              <button type="button" onClick={() => void copyAddress()} className={flowBtn}>
                {copied ? 'Copied' : 'Copy address'}
              </button>
            </div>
          </FlowShell>
        )}

        {publicKey && view === 'swap' && (
          <SwapScreen
            portfolio={portfolio}
            secretKey={secretKey}
            onDone={async () => {
              const next = await loadPortfolio(publicKey);
              setPortfolio(next);
              setHoldingsReady(true);
            }}
            onOpenTx={(sig) => onOpen?.(`https://solscan.io/tx/${sig}`)}
          />
        )}

        {publicKey && view === 'send' && (
          <SendAsset
            assets={assets}
            assetId={assetId}
            amount={amount}
            destination={destination}
            busy={busy}
            signature={signature}
            solPrice={portfolio.sol > 0 ? portfolio.solUsd / portfolio.sol : 0}
            onAsset={(id) => {
              setAssetId(id);
              setAmount('');
            }}
            onAmount={setAmount}
            onDestination={setDestination}
            onSend={() => void confirmSend()}
            onOpenTx={(sig) => onOpen?.(`https://solscan.io/tx/${sig}`)}
          />
        )}

        {publicKey && view === 'asset' && picked && (
          <AssetPage
            item={picked}
            secretKey={secretKey}
            usdc={portfolio.usdc}
            onOpen={onOpen}
            onDone={async () => {
              const next = await loadPortfolio(publicKey);
              setPortfolio(next);
              setHoldingsReady(true);
              setPicked((current) => {
                if (!current) return null;
                return next.holdings.find((holding) => holding.mint === current.mint) ?? current;
              });
            }}
          />
        )}

        {error && view !== 'asset' && <p className="px-0.5 text-[11px] leading-snug text-danger">{error}</p>}
      </div>
      {publicKey && view === 'home' && (
        <div className="px-3 py-3">
          <button
            type="button"
            onClick={() => {
              if (!forgetArmed) {
                setForgetArmed(true);
                return;
              }
              clearWallet();
              setForgetArmed(false);
              setPortfolio(EMPTY);
              setScreen('setup');
            }}
            className="flex h-8 w-full items-center justify-center text-[12px] text-ink-faint hover:text-danger"
          >
            {forgetArmed ? 'Confirm log out' : 'Log out'}
          </button>
        </div>
      )}
    </div>
  );
}

function WalletHome({
  portfolio,
  holdingsReady,
  loading,
  onRefresh,
  onReceive,
  onSend,
  onSwap,
  onCopy,
  onPick,
  copied,
  address,
}: {
  portfolio: Portfolio;
  holdingsReady: boolean;
  loading: boolean;
  onRefresh: () => void;
  onReceive: () => void;
  onSend: () => void;
  onSwap: () => void;
  onCopy: () => void;
  onPick: (item: Holding) => void;
  copied: boolean;
  address: string;
}) {
  const positions = portfolio.holdings;
  const balance = Number.isFinite(portfolio.totalUsd) ? portfolio.totalUsd : 0;
  const name = `${address.slice(0, 4)}…${address.slice(-4)}`;
  const pnl = Number.isFinite(portfolio.changeUsd) ? portfolio.changeUsd : 0;
  const pnlText = `${pnl > 0 ? '+' : pnl < 0 ? '−' : ''}${money(Math.abs(pnl))}`;
  return (
    <div>
      <div className="flex justify-end">
        <button
          type="button"
          title="Refresh"
          onClick={onRefresh}
          className="flex h-7 w-7 items-center justify-center text-white/35 hover:text-ink"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} />
        </button>
      </div>
      <div className="flex flex-col items-start px-1 pb-1">
        <button
          type="button"
          onClick={onCopy}
          title={copied ? 'Copied' : address}
          className="text-[13px] text-white/70 hover:text-ink"
        >
          <span className="text-white/45">Wallet: </span>
          <span className="underline decoration-white/25 underline-offset-4">{copied ? 'Copied' : name}</span>
        </button>
        <RollingNumber
          value={balance}
          format={(value) => `$${figures.format(Math.abs(value))}`}
          size={figureSize(balance)}
          delta={false}
          label="Total balance"
          className="mt-2 w-full justify-start"
        />
        <div className="mt-5 flex w-full gap-2">
          <SharpAction label="Receive" onClick={onReceive} />
          <SharpAction label="Send" onClick={onSend} />
          <SharpAction label="Swap" onClick={onSwap} solid />
        </div>
        <div className="mt-4 w-full border-t border-white/10">
          <StatLine label="SOL" value={formatToken(portfolio.sol, 4)} hint={money(portfolio.solUsd)} />
          <StatLine label="USDC" value={formatToken(portfolio.usdc, 2)} />
          <StatLine label="24h PnL" value={pnlText} tone={pnl > 0 ? 'up' : pnl < 0 ? 'down' : undefined} />
        </div>
      </div>

      <section className="mt-6">
        <div className="flex items-baseline justify-between text-[11px] text-white/35">
          <span>Asset</span>
          <span>Value</span>
        </div>
        <div className="mt-1 border-t border-white/10">
          {positions.length === 0 ? (
            holdingsReady ? <p className="py-3 text-[12px] text-white/35">No active positions.</p> : null
          ) : (
            <div className="wallet-scroll max-h-[322px] overflow-y-auto">
              {positions.map((item) => (
                <PositionRow key={item.mint} item={item} onPick={onPick} />
              ))}
            </div>
          )}
        </div>
      </section>
      <LatestTrades owner={address} />
      <DailyTrades owner={address} />
    </div>
  );
}

function StatLine({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'up' | 'down';
}) {
  return (
    <div className="flex h-[46px] items-center justify-between gap-3 border-b border-white/10">
      <span className="text-[13px] text-ink">{label}</span>
      <span className="min-w-0 text-right">
        <span
          className={clsx(
            'block truncate text-[13px] leading-tight tabular-nums',
            tone === 'up' ? 'text-[#3dd68c]' : tone === 'down' ? 'text-danger' : 'text-ink',
          )}
        >
          {value}
        </span>
        {hint ? <span className="mt-0.5 block text-[11px] tabular-nums text-ink-faint">{hint}</span> : null}
      </span>
    </div>
  );
}

const figures = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function figureSize(amount: number): 'md' | 'lg' | 'xl' | '2xl' {
  const length = `$${figures.format(Math.abs(amount))}`.length;
  if (length > 14) return 'md';
  if (length > 11) return 'lg';
  if (length > 8) return 'xl';
  return '2xl';
}

function SharpAction({ label, onClick, solid }: { label: string; onClick: () => void; solid?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'h-16 min-w-0 flex-1 rounded-none px-2 text-[16px] font-medium',
        solid ? 'bg-white text-black hover:bg-white/85' : 'border border-white/15 text-white/70 hover:border-white/40 hover:text-ink',
      )}
    >
      {label}
    </button>
  );
}

function LatestTrades({ owner }: { owner: string }) {
  const [rows, setRows] = useState<RecentTrade[]>(() => peekRecentTrades(owner).slice(0, 7));
  const [ready, setReady] = useState(peekRecentTrades(owner).length > 0);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      void loadRecentTrades(owner, (next) => {
        if (!alive || next.length === 0) return;
        setRows(next.slice(0, 7));
        setReady(true);
      })
        .then((next) => {
          if (!alive) return;
          setRows((current) => (next.length === 0 && current.length > 0 ? current : next.slice(0, 7)));
          setReady(true);
        })
        .catch(() => {
          if (alive) setReady(true);
        });
    };
    pull();
    const timer = window.setInterval(pull, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [owner]);

  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between text-[11px] text-white/35">
        <span>Latest trades</span>
        <span>PnL</span>
      </div>
      <div className="mt-1 border-t border-white/10">
        {rows.length === 0 ? (
          ready ? <p className="py-3 text-[12px] text-white/35">No trades yet.</p> : null
        ) : (
          <div>
            {rows.map((row) => (
              <TradeHistoryRow key={row.id} row={row} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

const HEAT_COLUMNS = 20;

function DailyTrades({ owner }: { owner: string }) {
  const [heat, setHeat] = useState(() => peekTradeHeat(owner) ?? emptyTradeHeat());

  useEffect(() => {
    let alive = true;
    setHeat(peekTradeHeat(owner) ?? emptyTradeHeat());
    void loadTradeHeat(owner, (next) => {
      if (alive) setHeat(next);
    }).then((next) => {
      if (alive) setHeat(next);
    });
    return () => {
      alive = false;
    };
  }, [owner]);

  const origin = parseHeatStart(heat.start);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const max = Math.max(1, ...heat.pnl.map((value) => Math.abs(value)));
  const rows = Math.ceil(heat.count.length / HEAT_COLUMNS);
  let seenMonth = '';
  return (
    <section className="mt-6">
      <div className="text-[11px] text-white/35">Daily trades</div>
      <div
        className="mt-2 grid w-fit"
        style={{ gridTemplateColumns: `28px repeat(${HEAT_COLUMNS}, 8px)`, columnGap: 2, rowGap: 2 }}
      >
        {Array.from({ length: rows }, (_, row) => {
          const first = new Date(origin);
          first.setDate(origin.getDate() + row * HEAT_COLUMNS);
          const month = first.toLocaleString('en-US', { month: 'short' });
          const showMonth = month !== seenMonth;
          seenMonth = month;
          return (
            <div key={row} className="contents">
              <span className="self-center text-[9px] leading-none text-white/35">{showMonth ? month : ''}</span>
              {Array.from({ length: HEAT_COLUMNS }, (_, column) => {
                const index = row * HEAT_COLUMNS + column;
                const date = new Date(origin);
                date.setDate(origin.getDate() + index);
                const future = index >= heat.count.length || date.getTime() > today.getTime();
                const count = heat.count[index] ?? 0;
                const pnl = heat.pnl[index] ?? 0;
                const title = `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${formatUsd(pnl, true)}`;
                return (
                  <span
                    key={column}
                    title={future ? undefined : title}
                    className="h-[8px] w-[8px] rounded-[2px]"
                    style={{ backgroundColor: future ? 'transparent' : heatColor(count, pnl, max) }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function parseHeatStart(start: string): Date {
  const [year, month, day] = start.split('-').map(Number);
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

function heatColor(count: number, pnl: number, max: number): string {
  if (count <= 0) return '#2a2a2a';
  if (pnl === 0) return '#2c6d60';
  const level = Math.min(1, Math.abs(pnl) / max);
  if (pnl > 0) return level < 0.4 ? '#2f8f68' : '#3cae78';
  return level < 0.4 ? '#6d4a78' : '#a14b6a';
}

function formatTradeTime(at: number): string {
  return new Date(at * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function TradeHistoryRow({ row }: { row: RecentTrade }) {
  const up = (row.pnl ?? 0) >= 0;
  return (
    <div className="flex h-[46px] w-full items-center gap-3 border-b border-white/10">
      <TokenMark icon={row.icon} label={row.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-tight text-ink">{row.symbol}</span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-faint">{row.at ? formatTradeTime(row.at) : '—'}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-[13px] leading-tight tabular-nums ${row.pnl == null ? 'text-ink-faint' : up ? 'text-[#3dd68c]' : 'text-danger'}`}>
          {row.pnl == null ? '—' : formatUsd(row.pnl, true)}
        </span>
      </span>
    </div>
  );
}

function PositionRow({ item, onPick }: { item: Holding; onPick: (item: Holding) => void }) {
  const up = item.changeUsd >= 0;
  const name = item.name && item.name !== item.symbol ? item.name : item.symbol;
  return (
    <button
      type="button"
      onClick={() => onPick(item)}
      className="flex h-[46px] w-full items-center gap-3 border-b border-white/10 text-left hover:bg-white/[0.03]"
    >
      <TokenMark icon={item.icon} label={item.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-tight text-ink">{name}</span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-faint">
          {item.symbol} · {formatToken(item.amount, 2)}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[13px] leading-tight text-ink">{formatUsd(item.usd)}</span>
        <span className={`mt-0.5 block text-[11px] ${up ? 'text-[#3dd68c]' : 'text-danger'}`}>
          {formatUsd(item.changeUsd, true)}
        </span>
      </span>
    </button>
  );
}

function AssetPage({
  item,
  secretKey,
  usdc,
  onOpen,
  onDone,
}: {
  item: Holding;
  secretKey: string | null;
  usdc: number;
  onOpen?: (url: string) => void;
  onDone: () => Promise<void>;
}) {
  const [overview, setOverview] = useState<TokenOverview | null>(() => peekTokenOverview(item.mint));
  const [side, setSide] = useState<'buy' | 'sell' | null>(null);
  const [amount, setAmount] = useState('');
  const [sellAll, setSellAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = item.name && item.name !== item.symbol ? item.name : item.symbol;
  const unitPrice = overview && overview.price > 0 ? overview.price : item.amount > 0 ? item.usd / item.amount : 0;
  const change = overview?.change24h ?? null;

  useEffect(() => {
    let alive = true;
    const cached = peekTokenOverview(item.mint);
    setOverview(cached);
    void loadTokenOverview(item.mint).then((next) => {
      if (alive && next) setOverview(next);
    });
    return () => {
      alive = false;
    };
  }, [item.mint]);

  const choose = (next: 'buy' | 'sell') => {
    setSide(next);
    setAmount('');
    setSellAll(false);
    setConfirming(false);
    setError(null);
  };

  const run = async () => {
    if (!secretKey || !side) return;
    setBusy(true);
    setError(null);
    try {
      await swapPosition({
        secretKey,
        mint: item.mint,
        decimals: item.decimals,
        side,
        amount,
        sellAll: side === 'sell' && sellAll,
        tokenAmount: plainAmount(item.amount, item.decimals),
      });
      setAmount('');
      setSellAll(false);
      setConfirming(false);
      setSide(null);
      await onDone();
    } catch (err) {
      setError(explainWalletError(err));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <TokenMark icon={item.icon} label={item.symbol} size={56} />
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-medium leading-tight text-ink">{name}</span>
          <span className="mt-0.5 block truncate text-[12px] text-white/45">{item.symbol}</span>
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <RollingNumber
          value={unitPrice}
          format={formatPrice}
          size="lg"
          delta={false}
          label={`${item.symbol} price`}
          className="min-w-0 justify-start"
        />
        {change != null && (
          <p className={`shrink-0 pb-1 text-[12px] tabular-nums ${change > 0 ? 'text-[#3dd68c]' : change < 0 ? 'text-danger' : 'text-white/45'}`}>
            {signedPct(change)}
          </p>
        )}
      </div>

      <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-white/40">Quantity</dt>
          <dd className="truncate text-ink tabular-nums">{formatToken(item.amount, 4)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-white/40">Value</dt>
          <dd className="truncate text-ink tabular-nums">{formatUsd(item.usd)}</dd>
        </div>
      </dl>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!secretKey || busy}
          onClick={() => choose('buy')}
          className={clsx(
            'h-12 text-[15px] font-medium disabled:opacity-40',
            side === 'buy' ? 'bg-white text-black' : 'bg-[#1b6b45] text-white hover:bg-[#218056]',
          )}
        >
          Buy
        </button>
        <button
          type="button"
          disabled={!secretKey || busy}
          onClick={() => choose('sell')}
          className={clsx(
            'h-12 border text-[15px] font-medium disabled:opacity-40',
            side === 'sell' ? 'border-white bg-white text-black' : 'border-white/15 text-ink hover:border-white/40',
          )}
        >
          Sell
        </button>
      </div>
      {!secretKey && <p className="mt-2 text-[12px] text-white/40">Import the key on this device to trade.</p>}

      {side && secretKey && (
        <div className="mt-3 border border-white/10 p-3">
          {confirming ? (
            <>
              <p className="text-[13px] leading-snug text-ink">
                {side === 'buy'
                  ? `Spend ${amount} USDC on ${item.symbol}?`
                  : sellAll
                    ? `Sell all ${item.symbol} for USDC?`
                    : `Sell ${amount} USDC of ${item.symbol}?`}
              </p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="h-10 flex-1 border border-white/15 text-[14px] text-ink">
                  Cancel
                </button>
                <button type="button" disabled={busy} onClick={() => void run()} className={`${flowBtn} flex-1`}>
                  {busy ? 'Confirming…' : 'Confirm'}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[12px] text-white/45">{side === 'buy' ? 'You pay' : 'You receive'} · USDC</p>
              <div className="mt-2 flex items-center gap-2">
                <span className="shrink-0 text-[22px] font-medium text-white/70">$</span>
                <input
                  value={amount}
                  onChange={(event) => {
                    setSellAll(false);
                    setAmount(event.target.value);
                  }}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={side === 'buy' ? 'USDC to spend' : 'USDC to receive'}
                  className="h-9 min-w-0 flex-1 bg-transparent text-[22px] font-medium text-ink outline-none placeholder:text-white/25"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (side === 'buy') {
                      setSellAll(false);
                      setAmount(plainAmount(usdc, 6));
                    } else {
                      setSellAll(true);
                      setAmount(plainAmount(item.usd, 2));
                    }
                  }}
                  className="h-7 border border-white/15 px-2 text-[12px] text-white/60 hover:text-ink"
                >
                  Max
                </button>
              </div>
              <p className="mt-1 text-[12px] text-white/40">
                {side === 'buy' ? `Balance ${formatToken(usdc, 2)} USDC` : `Balance ${formatToken(item.amount, 4)} ${item.symbol}`}
              </p>
              <button
                type="button"
                disabled={busy || !amount.trim()}
                onClick={() => setConfirming(true)}
                className={`${flowBtn} mt-3`}
              >
                {side === 'buy' ? 'Buy' : 'Sell'}
              </button>
            </>
          )}
          {error && <p className="mt-2 text-[11px] leading-snug text-danger">{error}</p>}
        </div>
      )}

      <OverviewPanel overview={overview} />
      <CoinAbout mint={item.mint} onOpen={onOpen} />
    </div>
  );
}

function CoinAbout({ mint, onOpen }: { mint: string; onOpen?: (url: string) => void }) {
  const [description, setDescription] = useState<string | null>(() => peekCoinDescription(mint));
  const href = dexScreenerUrl(mint);

  useEffect(() => {
    let alive = true;
    const cached = peekCoinDescription(mint);
    setDescription(cached);
    void loadCoinDescription(mint).then((next) => {
      if (alive) setDescription(next);
    });
    return () => {
      alive = false;
    };
  }, [mint]);

  return (
    <section className="mt-5">
      {description && <p className="text-[13px] leading-5 text-white/70">{description}</p>}
      <button
        type="button"
        onClick={() => (onOpen ? onOpen(href) : window.open(href, '_blank', 'noopener'))}
        className={`${description ? 'mt-3' : ''} inline-flex items-center gap-2 text-[13px] text-white/80 hover:text-ink`}
      >
        <img src={dexLogo} alt="" width={16} height={16} className="h-4 w-4" />
        <span className="underline decoration-white/25 underline-offset-4">DexScreener</span>
      </button>
    </section>
  );
}

function OverviewPanel({ overview }: { overview: TokenOverview | null }) {
  const buys = overview?.buys24h ?? 0;
  const sells = overview?.sells24h ?? 0;
  const trades = buys + sells;
  const buyPct = trades > 0 ? Math.round((buys / trades) * 100) : null;
  const sellPct = buyPct == null ? null : 100 - buyPct;
  const stats: OverviewStat[] = [
    { label: 'Market cap', value: compactUsd(overview?.mcap) },
    { label: 'Liquidity', value: compactUsd(overview?.liquidity) },
    { label: 'Holders', value: compactCount(overview?.holders) },
    { label: 'FDV', value: compactUsd(overview?.fdv) },
    { label: 'Volume 24h', value: compactUsd(overview?.volume24h) },
    { label: '24h change', value: signedPct(overview?.change24h), tone: toneOf(overview?.change24h) },
    { label: 'Buy volume', value: compactUsd(overview?.buyVolume24h) },
    { label: 'Sell volume', value: compactUsd(overview?.sellVolume24h) },
    { label: 'Circ. supply', value: compactCount(overview?.circSupply) },
    { label: '1h change', value: signedPct(overview?.change1h), tone: toneOf(overview?.change1h) },
    { label: '6h change', value: signedPct(overview?.change6h), tone: toneOf(overview?.change6h) },
    { label: '5m change', value: signedPct(overview?.change5m), tone: toneOf(overview?.change5m) },
    { label: 'Top holders', value: overview?.topHoldersPct == null ? '—' : `${overview.topHoldersPct.toFixed(1)}%` },
    { label: 'Liquidity 24h', value: signedPct(overview?.liquidityChange24h), tone: toneOf(overview?.liquidityChange24h) },
    { label: 'Holders 24h', value: signedPct(overview?.holderChange24h), tone: toneOf(overview?.holderChange24h) },
    { label: 'Traders 24h', value: compactCount(overview?.traders24h) },
  ];
  const label = overview?.organicLabel ? overview.organicLabel.charAt(0).toUpperCase() + overview.organicLabel.slice(1) : null;

  return (
    <section className="mt-6">
      <h2 className="text-[18px] font-medium tracking-[-0.02em] text-ink">Overview</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className={overviewCard}>
          <p className="text-[11px] text-white/45">24h trades</p>
          <div className="mt-2 flex">
            <div className="min-w-0 flex-1 border-r border-white/10 pr-2">
              <p className="text-[11px] text-[#3dd68c]">Buys</p>
              <p className="text-[18px] font-medium leading-tight tabular-nums text-ink">{buyPct == null ? '—' : `${buyPct}%`}</p>
            </div>
            <div className="min-w-0 flex-1 pl-2">
              <p className="text-[11px] text-danger">Sells</p>
              <p className="text-[18px] font-medium leading-tight tabular-nums text-ink">{sellPct == null ? '—' : `${sellPct}%`}</p>
            </div>
          </div>
        </div>
        <div className={overviewCard}>
          <p className="text-[11px] text-white/45">Organic score</p>
          <div className="mt-2 flex items-center gap-2">
            <ScoreRing score={overview?.organicScore ?? null} />
            <p className="min-w-0 truncate text-[16px] font-medium leading-tight text-ink">{label ?? '—'}</p>
          </div>
        </div>
        {stats.map((stat) => (
          <div key={stat.label} className={overviewCard}>
            <p className="truncate text-[11px] text-white/45">{stat.label}</p>
            <p className={clsx('mt-2 truncate text-[18px] font-medium leading-tight tabular-nums', stat.tone === 'up' ? 'text-[#3dd68c]' : stat.tone === 'down' ? 'text-danger' : 'text-ink')}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

const overviewCard = 'min-w-0 border border-white/[0.08] bg-white/[0.03] px-2.5 py-2.5';

function ScoreRing({ score }: { score: number | null }) {
  const radius = 14;
  const turn = 2 * Math.PI * radius;
  const portion = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="shrink-0">
      <circle cx="20" cy="20" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
      <circle
        cx="20"
        cy="20"
        r={radius}
        fill="none"
        stroke="#7dcea0"
        strokeWidth="7"
        strokeDasharray={`${turn * portion} ${turn}`}
        transform="rotate(-90 20 20)"
      />
    </svg>
  );
}

interface OverviewStat {
  label: string;
  value: string;
  tone?: 'up' | 'down' | null;
}

function toneOf(value: number | null | undefined): 'up' | 'down' | null {
  if (value == null || value === 0) return null;
  return value > 0 ? 'up' : 'down';
}

function signedPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

function compactUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const body =
    abs >= 1e12 ? `${(abs / 1e12).toFixed(2)}T` : abs >= 1e9 ? `${(abs / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(2)}M` : abs >= 1e3 ? `${(abs / 1e3).toFixed(2)}K` : abs >= 100 ? abs.toFixed(0) : abs.toFixed(2);
  return `${value < 0 ? '−' : ''}$${body}`;
}

function compactCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  return Math.round(value).toLocaleString('en-US');
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1) return money(value);
  if (value >= 0.01) return `$${value.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
  return `$${value.toLocaleString('en-US', { maximumSignificantDigits: 4 })}`;
}

function plainAmount(amount: number, decimals: number): string {
  if (!(amount > 0)) return '';
  const digits = Math.min(Math.max(decimals, 0), 9);
  return amount.toFixed(digits).replace(/\.?0+$/, '');
}

function TokenMark({ icon, label, size = 32 }: { icon: string; label: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const letter = label.replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || '?';
  if (icon && !failed) {
    return (
      <img
        src={icon}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.38)) }}
      className="flex shrink-0 items-center justify-center rounded-full bg-surface-3 font-medium text-ink"
    >
      {letter}
    </span>
  );
}

function PrivacyNote() {
  return (
    <div className="flex gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2">
      <Shield size={14} className="mt-0.5 shrink-0 text-ink" />
      <div>
        <p className="text-[12px] font-medium text-ink">Fully private</p>
        <p className="mt-0.5 text-[11px] leading-snug text-ink-soft">
          The wallet is saved on this device only. We never have access to it, and we don't store any wallet info.
        </p>
      </div>
    </div>
  );
}

const SOL_SEND_RESERVE = 0.00005;

type Sendable = {
  id: string;
  name: string;
  symbol: string;
  amount: number;
  holding: Holding | null;
  icon: string;
};

const SOL_ICON =
  'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png';
const USDC_ICON =
  'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png';

type SwapToken = {
  mint: string;
  symbol: string;
  name: string;
  icon: string;
  amount: number;
  decimals: number;
  usd: number;
};

function swapTokens(portfolio: Portfolio): SwapToken[] {
  const sol: SwapToken = {
    mint: SOL_MINT,
    symbol: 'SOL',
    name: 'Solana',
    icon: SOL_ICON,
    amount: portfolio.sol,
    decimals: 9,
    usd: portfolio.solUsd,
  };
  const rest = portfolio.holdings
    .filter((item) => item.mint !== USDC_MINT && item.mint !== SOL_MINT)
    .map((item) => ({
      mint: item.mint,
      symbol: item.symbol,
      name: item.name,
      icon: item.icon,
      amount: item.amount,
      decimals: item.decimals,
      usd: item.usd,
    }));
  return [sol, ...rest];
}

function SwapScreen({
  portfolio,
  secretKey,
  onDone,
  onOpenTx,
}: {
  portfolio: Portfolio;
  secretKey: string | null;
  onDone: () => Promise<void>;
  onOpenTx: (signature: string) => void;
}) {
  const tokens = swapTokens(portfolio);
  const [mint, setMint] = useState(tokens[0]?.mint ?? SOL_MINT);
  const [payUsdc, setPayUsdc] = useState(false);
  const [amount, setAmount] = useState('');
  const [sellAll, setSellAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [menu, setMenu] = useState<'pay' | 'receive' | null>(null);
  const [quote, setQuote] = useState<{ out: number; minOut: number } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const token = tokens.find((item) => item.mint === mint) ?? tokens[0];
  const paySymbol = payUsdc ? 'USDC' : (token?.symbol ?? 'SOL');
  const receiveSymbol = payUsdc ? (token?.symbol ?? 'SOL') : 'USDC';
  const spendable = payUsdc ? portfolio.usdc : (token?.amount ?? 0);
  const decimals = payUsdc ? 6 : (token?.decimals ?? 9);

  useEffect(() => {
    if (!token || !amount.trim()) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    let alive = true;
    setQuoting(true);
    const timer = window.setTimeout(() => {
      void quoteSwap({
        mint: token.mint,
        decimals: token.decimals,
        side: payUsdc ? 'buy' : 'sell',
        amount,
        amountIsInput: !payUsdc,
      })
        .then((next) => {
          if (alive) setQuote(next);
        })
        .catch(() => {
          if (alive) setQuote(null);
        })
        .finally(() => {
          if (alive) setQuoting(false);
        });
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [amount, payUsdc, token?.mint, token?.decimals]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-swap-menu]')) return;
      setMenu(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  const flip = () => {
    setPayUsdc((value) => !value);
    setAmount('');
    setSellAll(false);
    setError(null);
    setConfirming(false);
    setMenu(null);
  };

  const choose = (side: 'pay' | 'receive', next: string) => {
    if (next === 'usdc') setPayUsdc(side === 'pay');
    else {
      setMint(next);
      setPayUsdc(side === 'receive');
    }
    setAmount('');
    setSellAll(false);
    setMenu(null);
  };

  const assetButton = (side: 'pay' | 'receive') => {
    const showingUsdc = side === 'pay' ? payUsdc : !payUsdc;
    const open = menu === side;
    const symbol = showingUsdc ? 'USDC' : (token?.symbol ?? 'SOL');
    const icon = showingUsdc ? USDC_ICON : (token?.icon ?? SOL_ICON);
    return (
      <div data-swap-menu className="relative">
        <button
          type="button"
          aria-label={symbol}
          aria-expanded={open}
          onClick={() => setMenu(open ? null : side)}
          className="flex h-8 items-center gap-1.5 bg-transparent pl-0.5 pr-0.5 text-[14px] font-medium text-ink"
        >
          <MiniMark icon={icon} label={symbol} />
          <span className="text-[14px] text-ink">{symbol}</span>
          <ChevronDown size={15} className={open ? 'rotate-180 text-ink' : 'text-ink'} />
        </button>
        {open && (
          <div className="absolute left-0 top-full z-30 mt-1.5 max-h-48 w-44 overflow-y-auto rounded-xl border border-line bg-surface-1 py-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => choose(side, 'usdc')}
              className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-white/[0.06]"
            >
              <MiniMark icon={USDC_ICON} label="USDC" />
              <span className="text-[13px] text-ink">USDC</span>
            </button>
            {tokens.map((item) => (
              <button
                key={item.mint}
                type="button"
                onClick={() => choose(side, item.mint)}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-white/[0.06]"
              >
                <MiniMark icon={item.icon} label={item.symbol} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{item.symbol}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const run = async () => {
    if (!secretKey || !token) return;
    setBusy(true);
    setError(null);
    try {
      const sig = await swapPosition({
        secretKey,
        mint: token.mint,
        decimals: token.decimals,
        side: payUsdc ? 'buy' : 'sell',
        amount,
        sellAll: !payUsdc && sellAll,
        tokenAmount: plainAmount(token.amount, token.decimals),
        amountIsInput: !payUsdc,
      });
      setSignature(sig);
      setAmount('');
      setSellAll(false);
      setConfirming(false);
      await onDone();
    } catch (err) {
      setError(explainWalletError(err));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const typed = Number(amount);
  const payUsd =
    !(typed > 0) ? null : payUsdc ? typed : token && token.amount > 0 ? typed * (token.usd / token.amount) : null;
  const rate = typed > 0 && quote ? quote.out / typed : null;

  return (
    <FlowShell title="Swap">
      <FlowField label="You pay" raised={menu === 'pay'}>
        <div className="flex items-center gap-3">
          <AmountPrefix symbol={paySymbol} />
          <input
            value={amount}
            onChange={(event) => {
              setSellAll(false);
              setAmount(event.target.value);
            }}
            inputMode="decimal"
            placeholder="0"
            aria-label={`Amount to pay in ${paySymbol}`}
            className={amountInput}
          />
          {assetButton('pay')}
        </div>
        <div className="flex min-h-[22px] flex-wrap items-center gap-2 text-[12px] leading-4 tabular-nums text-white/45">
          <p className="min-w-0 grow truncate">{payUsd == null ? '≈ —' : `≈ ${money(payUsd)}`}</p>
          <span className="ml-auto flex items-center gap-2">
            <span className="whitespace-nowrap">Balance {formatToken(spendable, payUsdc ? 2 : 4)}</span>
            <PortionButtons
              onHalf={() => {
                setSellAll(false);
                setAmount(plainAmount(spendable / 2, decimals));
              }}
              onMax={() => {
                setSellAll(!payUsdc);
                setAmount(plainAmount(spendable, decimals));
              }}
            />
          </span>
        </div>
      </FlowField>
      <div className="relative z-10 h-1">
        <button
          type="button"
          title="Flip"
          onClick={flip}
          className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center bg-transparent p-1 text-ink transition-transform duration-200 ease-out hover:scale-125 hover:text-white"
        >
          <ArrowDownUp size={14} />
        </button>
      </div>
      <FlowField label="You receive" raised={menu === 'receive'}>
        <div className="flex h-9 items-center gap-3">
          <AmountPrefix symbol={receiveSymbol} />
          {quoting ? (
            <span className="block h-7 w-[120px] animate-pulse bg-white/10" />
          ) : (
            <span className="min-w-0 flex-1 truncate text-[28px] font-medium leading-9 tracking-[-0.02em] text-ink tabular-nums">
              {quote ? formatToken(quote.out, payUsdc ? 4 : 2) : '0'}
            </span>
          )}
          {assetButton('receive')}
        </div>
        <p className="flex min-h-[22px] items-center gap-1.5 text-[12px] leading-4 text-white/45">
          {quoting ? 'Finding the best price…' : quote ? `1 ${paySymbol} = ${formatToken(rate ?? 0, 4)} ${receiveSymbol}` : 'Enter an amount'}
        </p>
      </FlowField>
      <dl className="flex flex-col gap-1 px-3 pb-1 pt-2 text-[13px] leading-5">
        <Detail label="Rate" value={rate == null ? '—' : `${formatToken(rate, 4)} ${receiveSymbol}`} />
        <Detail label="Max slippage" value="1%" />
        <Detail label="Receive at least" value={quote ? `${formatToken(quote.minOut, 4)} ${receiveSymbol}` : '—'} />
      </dl>
      {error && <p className="px-3 text-[11px] leading-snug text-danger">{error}</p>}
      {confirming ? (
        <div className="px-1 pt-2">
          <p className="px-2 text-[13px] leading-snug text-ink">
            {sellAll && !payUsdc ? `Swap all ${token?.symbol ?? ''} for USDC?` : `Swap ${amount} ${paySymbol} for ${receiveSymbol}?`}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="h-10 flex-1 border border-white/15 text-[14px] text-ink">
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={() => void run()} className={`${flowBtn} flex-1`}>
              {busy ? 'Swapping…' : 'Confirm'}
            </button>
          </div>
        </div>
      ) : (
        <div className="pt-2">
          <button
            type="button"
            disabled={busy || !secretKey || !amount.trim() || !quote}
            onClick={() => setConfirming(true)}
            className={flowBtn}
          >
            Swap
          </button>
        </div>
      )}
      {signature && (
        <button
          type="button"
          onClick={() => onOpenTx(signature)}
          className="truncate px-3 pb-1 text-left text-[11px] text-accent hover:underline"
        >
          {signature.slice(0, 8)}…{signature.slice(-6)}
        </button>
      )}
    </FlowShell>
  );
}

function SendAsset({
  assets,
  assetId,
  amount,
  destination,
  busy,
  signature,
  solPrice,
  onAsset,
  onAmount,
  onDestination,
  onSend,
  onOpenTx,
}: {
  assets: Sendable[];
  assetId: string;
  amount: string;
  destination: string;
  busy: boolean;
  signature: string | null;
  solPrice: number;
  onAsset: (id: string) => void;
  onAmount: (value: string) => void;
  onDestination: (value: string) => void;
  onSend: () => void;
  onOpenTx: (signature: string) => void;
}) {
  const asset = assets.find((item) => item.id === assetId) ?? assets[0];
  const decimals = asset?.id === 'SOL' ? 9 : asset?.holding?.decimals ?? 6;
  const spendable = asset ? (asset.id === 'SOL' ? Math.max(0, asset.amount - SOL_SEND_RESERVE) : asset.amount) : 0;
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typed = Number(amount);
  const usd =
    !(typed > 0) || !asset
      ? null
      : asset.id === 'SOL'
        ? typed * solPrice
        : asset.symbol === 'USDC' || asset.symbol === 'USDT'
          ? typed
          : asset.holding && asset.holding.amount > 0
            ? typed * (asset.holding.usd / asset.holding.amount)
            : null;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (pickerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const toggleMenu = () => setMenuOpen((open) => !open);

  return (
    <FlowShell title="Send">
      <FlowField label="You send" raised={menuOpen}>
        <div className="flex items-center gap-3">
          <AmountPrefix symbol={asset?.symbol ?? 'SOL'} />
          <input
            value={amount}
            onChange={(event) => onAmount(event.target.value)}
            inputMode="decimal"
            placeholder="0"
            aria-label={`Amount to send in ${asset?.symbol ?? 'SOL'}`}
            className={amountInput}
          />
          <div className="relative shrink-0" data-send-menu>
            <button
              ref={pickerRef}
              type="button"
              aria-label={`Token to send: ${asset?.symbol ?? 'SOL'}`}
              aria-expanded={menuOpen}
              onClick={toggleMenu}
              className="flex h-8 items-center gap-1.5 bg-transparent pl-0.5 pr-0.5 text-[14px] font-medium text-ink"
            >
              <MiniMark icon={asset?.icon ?? ''} label={asset?.symbol ?? 'SOL'} />
              <span>{asset?.symbol ?? 'SOL'}</span>
              <ChevronDown size={15} className={menuOpen ? 'rotate-180' : undefined} />
            </button>
            {menuOpen && (
              <div
                ref={menuRef}
                className="absolute right-0 top-full z-30 mt-1.5 max-h-56 w-48 overflow-y-auto rounded-xl border border-line bg-surface-1 py-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
              >
                {assets.map((item) => {
                  const selected = item.id === asset?.id;
                  const title = item.name && item.name !== item.symbol ? item.name : item.symbol;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onAsset(item.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 px-2 py-1.5 text-left ${selected ? 'bg-white/10' : 'hover:bg-white/[0.06]'}`}
                    >
                      <MiniMark icon={item.icon} label={item.symbol} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-ink">{title}</span>
                        {title !== item.symbol && <span className="block truncate text-[11px] text-ink-faint">{item.symbol}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="flex min-h-[22px] flex-wrap items-center gap-2 text-[12px] leading-4 tabular-nums text-white/45">
          <p className="min-w-0 grow truncate">{usd == null || usd === 0 ? '≈ —' : `≈ ${money(usd)}`}</p>
          <span className="ml-auto flex items-center gap-2">
            <span className="whitespace-nowrap">Balance {formatToken(spendable, asset?.id === 'SOL' ? 4 : 2)}</span>
            <PortionButtons
              onHalf={() => onAmount(plainAmount(spendable / 2, decimals))}
              onMax={() => onAmount(plainAmount(spendable, decimals))}
            />
          </span>
        </div>
      </FlowField>
      <FlowField label="Recipient">
        <input
          value={destination}
          onChange={(event) => onDestination(event.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder="Address"
          aria-label="Recipient address"
          className="h-9 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-white/25"
        />
      </FlowField>
      <div className="pt-2">
        <button
          type="button"
          disabled={busy || !amount.trim() || destination.trim().length < 32}
          onClick={onSend}
          className={flowBtn}
        >
          {busy ? 'Sending…' : 'Send'}
        </button>
      </div>
      {signature && (
        <button
          type="button"
          onClick={() => onOpenTx(signature)}
          className="truncate px-3 pb-1 text-left text-[11px] text-accent hover:underline"
        >
          {signature.slice(0, 8)}…{signature.slice(-6)}
        </button>
      )}
    </FlowShell>
  );
}

function MiniMark({ icon, label }: { icon: string; label: string }) {
  const [failed, setFailed] = useState(false);
  const letter = label.replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || '?';
  if (icon && !failed) {
    return <img src={icon} alt="" className="h-6 w-6 rounded-full object-cover" onError={() => setFailed(true)} />;
  }
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-3 text-[11px] font-medium text-ink">
      {letter}
    </span>
  );
}

function sendableAssets(portfolio: Portfolio): Sendable[] {
  const usdc: Holding = {
    mint: USDC_MINT,
    name: 'USD Coin',
    symbol: 'USDC',
    icon: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png',
    amount: portfolio.usdc,
    decimals: 6,
    programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    usd: portfolio.usdc,
    changeUsd: 0,
  };
  return [
    {
      id: 'SOL',
      name: 'Solana',
      symbol: 'SOL',
      amount: portfolio.sol,
      holding: null,
      icon: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png',
    },
    { id: USDC_MINT, name: 'USD Coin', symbol: 'USDC', amount: portfolio.usdc, holding: usdc, icon: usdc.icon },
    ...portfolio.holdings.map((item) => ({
      id: item.mint,
      name: item.name,
      symbol: item.symbol,
      amount: item.amount,
      holding: item,
      icon: item.icon,
    })),
  ];
}

function FlowShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-medium leading-[22px] tracking-[-0.009em] text-ink">{title}</h2>
        <span className="inline-flex h-6 shrink-0 items-center gap-1.5 border border-white/15 px-2 text-[12px] font-medium text-white/70">
          <span className="size-1.5 bg-[#3dd68c]" />
          Solana
        </span>
      </div>
      {children}
    </section>
  );
}

function FlowField({ label, raised, children }: { label: string; raised?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-2 border border-white/10 px-3 py-3 ${raised ? 'relative z-20' : ''}`}>
      <p className="text-[12px] font-medium leading-4 text-white/45">{label}</p>
      {children}
    </div>
  );
}

function PortionButtons({ onHalf, onMax }: { onHalf: () => void; onMax: () => void }) {
  return (
    <span className="flex shrink-0 items-center border border-white/15">
      <button type="button" onClick={onHalf} className="h-[22px] border-r border-white/15 px-2 text-[12px] font-medium text-white/55 hover:text-ink">
        50%
      </button>
      <button type="button" onClick={onMax} className="h-[22px] px-2 text-[12px] font-medium text-white/55 hover:text-ink">
        Max
      </button>
    </span>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="min-w-0 flex-1 text-white/45">{label}</dt>
      <dd className="font-medium text-ink tabular-nums">{value}</dd>
    </div>
  );
}

function money(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

function AmountPrefix({ symbol }: { symbol: string }) {
  const dollar = symbol === 'USDC';
  return (
    <span
      className={clsx(
        'shrink-0 font-medium leading-none',
        dollar ? 'text-[22px] text-white/70' : 'max-w-[4.5rem] truncate text-[13px] text-white/55',
      )}
    >
      {dollar ? '$' : symbol}
    </span>
  );
}

const amountInput =
  'h-9 min-w-0 flex-1 bg-transparent text-[28px] font-medium leading-9 tracking-[-0.02em] text-ink tabular-nums outline-none placeholder:text-white/25';

const flowBtn = clsx(
  'flex h-10 w-full items-center justify-center bg-[#1b6b45] text-[14px] font-medium text-white',
  'hover:bg-[#218056] disabled:cursor-not-allowed disabled:opacity-40',
);

const primaryBtn = clsx(
  'flex h-10 w-full items-center justify-center gap-1 rounded-lg bg-ink text-[13px] font-medium text-surface-0',
  'hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40',
);

const secondaryBtn = clsx(
  'flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-ink/30 bg-surface-3 text-[13px] font-medium text-ink',
  'hover:bg-surface-4 disabled:cursor-not-allowed disabled:opacity-40',
);

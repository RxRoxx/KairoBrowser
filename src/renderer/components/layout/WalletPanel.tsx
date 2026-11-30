import clsx from 'clsx';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronLeft, Copy, Loader2, RefreshCw, Shield, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createMnemonic,
  explainWalletError,
  formatToken,
  formatUsd,
  importWallet,
  loadPortfolio,
  loadRecentTrades,
  peekPortfolio,
  peekRecentTrades,
  sendAsset,
  swapPosition,
  USDC_MINT,
  walletFromMnemonic,
  type Holding,
  type Portfolio,
  type RecentTrade,
} from '../../services/wallet';
import { useWalletStore } from '../../stores/wallet-store';

type Screen = 'setup' | 'create' | 'import' | 'home' | 'receive' | 'send';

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
      })
        .then((next) => {
          if (!alive) return;
          setPortfolio(next);
          setHoldingsReady(true);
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
    setPicked((current) => (current?.mint === item.mint ? null : item));
  };

  return (
    <div className="no-drag relative flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 px-3 pb-1 pt-3">
        {view !== 'setup' && view !== 'home' && (
          <button
            type="button"
            title="Back"
            onClick={() => {
              setError(null);
              setScreen(publicKey ? 'home' : 'setup');
            }}
            className="flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft size={14} />
          </button>
        )}
        <span className={view === 'send' ? 'text-[15px] text-ink' : 'text-[13px] text-ink-soft'}>
          {view === 'send' ? 'Send Asset' : 'Wallet'}
        </span>
        {publicKey && view === 'home' && (
          <button
            type="button"
            title="Refresh"
            onClick={() => {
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
            }}
            className="ml-auto flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6 pt-2">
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
            onReceive={() => setScreen('receive')}
            onSend={() => setScreen('send')}
            onCopy={() => void copyAddress()}
            onPick={openCoin}
            copied={copied}
            address={publicKey}
          />
        )}

        {publicKey && view === 'receive' && (
          <>
            <p className="px-0.5 text-[12.5px] leading-snug text-ink">
              Send SOL or any Solana token to this address. Only you can see it.
            </p>
            <p className="break-all rounded-md bg-surface-2 px-2 py-2 font-mono text-[11px] leading-snug text-ink">
              {publicKey}
            </p>
            <button type="button" onClick={() => void copyAddress()} className={primaryBtn}>
              {copied ? 'Copied' : 'Copy address'}
            </button>
          </>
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

        {error && <p className="px-0.5 text-[11px] leading-snug text-danger">{error}</p>}
      </div>
      {publicKey && secretKey && view === 'home' && picked && (
        <TradePopup
          secretKey={secretKey}
          usdc={portfolio.usdc}
          item={picked}
          onClose={() => setPicked(null)}
          onDone={async () => {
            const next = await loadPortfolio(publicKey);
            setPortfolio(next);
            setHoldingsReady(true);
            setPicked((current) => {
              if (!current) return null;
              return next.holdings.find((holding) => holding.mint === current.mint) ?? null;
            });
          }}
        />
      )}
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
  onReceive,
  onSend,
  onCopy,
  onPick,
  copied,
  address,
}: {
  portfolio: Portfolio;
  holdingsReady: boolean;
  onReceive: () => void;
  onSend: () => void;
  onCopy: () => void;
  onPick: (item: Holding) => void;
  copied: boolean;
  address: string;
}) {
  const positions = portfolio.holdings;
  const up = portfolio.changeUsd >= 0;
  const tone = up ? 'text-[#3dd68c]' : 'text-danger';
  const stables = portfolio.usdc + portfolio.usdt;
  return (
    <div className="space-y-8">
      <div>
        <button
          type="button"
          onClick={onCopy}
          title={address}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-ink-faint hover:text-ink"
        >
          <span className="truncate font-mono">
            {address.slice(0, 4)}…{address.slice(-4)}
          </span>
          <Copy size={11} />
          {copied && <span>Copied</span>}
        </button>
        <p className="mt-5 text-[32px] font-medium leading-none tracking-tight text-ink">
          {formatUsd(portfolio.totalUsd)}
        </p>
        <p className={`mt-2 text-[13px] ${tone}`}>{formatUsd(portfolio.changeUsd, true)} today</p>
        <div className="mt-6 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] text-ink-faint">Tradeable</p>
            <p className="mt-1.5 text-[16px] leading-none text-ink">{formatUsd(portfolio.solUsd)}</p>
            <p className="mt-1 text-[12px] text-ink-faint">{formatToken(portfolio.sol, 3)} SOL</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-faint">Stables</p>
            <p className="mt-1.5 text-[16px] leading-none text-ink">{formatUsd(stables)}</p>
            <p className="mt-1 text-[12px] text-ink-faint">{formatToken(portfolio.usdc, 2)} USDC</p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onReceive} className={ghostBtn}>
            <ArrowDownLeft size={14} />
            Receive
          </button>
          <button type="button" onClick={onSend} className={ghostBtn}>
            <ArrowUpRight size={14} />
            Send
          </button>
        </div>
      </div>
      <section>
        <p className="text-[12px] text-ink-faint">Active positions</p>
        <div className="mt-2">
          {positions.length === 0 ? (
            holdingsReady ? <p className="py-2 text-[12px] text-ink-faint">No open positions.</p> : null
          ) : (
            positions.map((item) => <PositionRow key={item.mint} item={item} onPick={onPick} />)
          )}
        </div>
      </section>
      <LatestTrades owner={address} />
    </div>
  );
}

function LatestTrades({ owner }: { owner: string }) {
  const [rows, setRows] = useState<RecentTrade[]>(() => peekRecentTrades(owner));
  const [ready, setReady] = useState(peekRecentTrades(owner).length > 0);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      void loadRecentTrades(owner)
        .then((next) => {
          if (!alive) return;
          setRows(next);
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
    <section>
      <p className="text-[12px] text-ink-faint">Latest trades</p>
      <div className="mt-2">
        {rows.length === 0 ? (
          ready ? <p className="py-2 text-[12px] text-ink-faint">No trades yet.</p> : null
        ) : (
          rows.map((row) => <TradeHistoryRow key={row.id} row={row} />)
        )}
      </div>
    </section>
  );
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
    <div className="flex items-center gap-3 py-2">
      <TokenMark icon={row.icon} label={row.symbol} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-tight text-ink">{row.symbol}</span>
        {row.at ? <span className="mt-0.5 block text-[11px] text-ink-faint">{formatTradeTime(row.at)}</span> : null}
      </span>
      <span className={`shrink-0 text-[13px] ${row.pnl == null ? 'text-ink-faint' : up ? 'text-[#3dd68c]' : 'text-danger'}`}>
        {row.pnl == null ? '—' : formatUsd(row.pnl, true)}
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
      className="flex w-full items-center gap-3 rounded-lg py-2 text-left hover:bg-white/[0.04]"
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

function TradePopup({
  secretKey,
  usdc,
  item,
  onClose,
  onDone,
}: {
  secretKey: string;
  usdc: number;
  item: Holding;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [buyAmount, setBuyAmount] = useState('');
  const [sellAmount, setSellAmount] = useState('');
  const [sellAll, setSellAll] = useState(false);
  const [pending, setPending] = useState<'buy' | 'sell' | null>(null);
  const [phase, setPhase] = useState<'ask' | 'loading' | 'confirmed'>('ask');
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  const name = item.name && item.name !== item.symbol ? item.name : item.symbol;
  const busy = phase === 'loading';

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const trade = async () => {
    if (!pending || phase !== 'ask') return;
    const side = pending;
    const amount = side === 'buy' ? buyAmount : sellAmount;
    setPhase('loading');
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
      if (!mounted.current) return;
      setPhase('confirmed');
      await new Promise((resolve) => window.setTimeout(resolve, 900));
      if (!mounted.current) return;
      if (side === 'buy') setBuyAmount('');
      else {
        setSellAmount('');
        setSellAll(false);
      }
      setPending(null);
      setPhase('ask');
      onClose();
      await onDone();
    } catch (err) {
      if (!mounted.current) return;
      setPhase('ask');
      setError(explainWalletError(err));
    }
  };

  return (
    <div className="absolute inset-x-3 bottom-14 z-20 overflow-hidden rounded-2xl border border-line bg-surface-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
      <div className="relative p-4">
      <div className="flex items-center gap-2">
        <TokenMark icon={item.icon} label={item.symbol} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-ink">{name}</span>
          <span className="block truncate text-[12px] text-ink-faint">{item.symbol}</span>
        </span>
        <button
          type="button"
          title="Close"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
      <TradeRow
        label="Buy"
        unit="USDC"
        amount={buyAmount}
        onAmount={setBuyAmount}
        onMax={() => setBuyAmount(plainAmount(usdc, 6))}
        onTrade={() => setPending('buy')}
        disabled={busy || !buyAmount.trim()}
      />
      <TradeRow
        label="Sell"
        unit="USDC"
        amount={sellAmount}
        onAmount={(value) => {
          setSellAll(false);
          setSellAmount(value);
        }}
        onMax={() => {
          setSellAll(true);
          setSellAmount(plainAmount(item.usd, 2));
        }}
        onTrade={() => setPending('sell')}
        disabled={busy || !sellAmount.trim()}
      />
      {error && <p className="mt-2 text-[11px] leading-snug text-danger">{error}</p>}
      {pending && (
        <div className="absolute inset-0 z-10 flex items-center bg-surface-1 p-4">
          {phase === 'loading' ? (
            <div className="flex w-full flex-col items-center gap-2 py-3">
              <Loader2 size={22} className="animate-spin text-ink" />
            </div>
          ) : phase === 'confirmed' ? (
            <p className="w-full py-3 text-center text-[15px] font-medium text-ink">Confirmed</p>
          ) : (
            <div className="w-full">
              <p className="text-[13px] font-medium text-ink">
                {pending === 'buy' ? 'Confirm this buy?' : 'Confirm this sell?'}
              </p>
              <p className="mt-1 text-[12px] leading-snug text-ink-soft">
                {pending === 'buy'
                  ? `Spend ${buyAmount} USDC on ${item.symbol}.`
                  : sellAll
                  ? `Sell all ${item.symbol} for USDC.`
                  : `Sell ${sellAmount} USDC of ${item.symbol}.`}
              </p>
              {error && <p className="mt-2 text-[11px] leading-snug text-danger">{error}</p>}
              <div className="mt-3 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="h-8 flex-1 rounded-md border border-line text-[12px] font-medium text-ink-soft hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void trade()}
                  className="h-8 flex-1 rounded-md bg-ink text-[12px] font-medium text-surface-0 hover:opacity-90"
                >
                  Confirm
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

function TradeRow({
  label,
  unit,
  amount,
  onAmount,
  onMax,
  onTrade,
  disabled,
}: {
  label: string;
  unit: string;
  amount: string;
  onAmount: (value: string) => void;
  onMax: () => void;
  onTrade: () => void;
  disabled: boolean;
}) {
  return (
    <div className="mt-4">
      <p className="text-[12px] text-ink-faint">
        {label}
        <span className="ml-1">{unit}</span>
      </p>
      <div className="mt-1.5 flex gap-1.5">
        <input
          value={amount}
          onChange={(event) => onAmount(event.target.value)}
          inputMode="decimal"
          placeholder="0.00"
          aria-label={`${label} amount`}
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-2.5 text-[13px] text-ink outline-none placeholder:text-ink-faint"
        />
        <button
          type="button"
          onClick={onMax}
          className="h-9 shrink-0 rounded-lg border border-line px-2.5 text-[12px] text-ink-soft hover:text-ink"
        >
          Max
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onTrade}
          className="h-9 shrink-0 rounded-lg bg-ink px-2.5 text-[12px] text-surface-0 hover:opacity-90 disabled:opacity-40"
        >
          {label}
        </button>
      </div>
    </div>
  );
}

function plainAmount(amount: number, decimals: number): string {
  if (!(amount > 0)) return '';
  const digits = Math.min(Math.max(decimals, 0), 9);
  return amount.toFixed(digits).replace(/\.?0+$/, '');
}

function TokenMark({ icon, label }: { icon: string; label: string }) {
  const [failed, setFailed] = useState(false);
  const letter = label.replace(/[^a-z0-9]/gi, '').charAt(0).toUpperCase() || '?';
  if (icon && !failed) {
    return (
      <img
        src={icon}
        alt=""
        className="h-8 w-8 shrink-0 rounded-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[13px] font-medium text-ink">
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
    <div>
      <div className="relative z-10 rounded-2xl bg-white/[0.06] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-ink-soft">Asset</span>
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-ink-faint">{formatToken(spendable, asset?.id === 'SOL' ? 6 : 4)}</span>
            <button
              type="button"
              onClick={() => onAmount(plainAmount(spendable / 2, decimals))}
              className="h-6 rounded-md bg-white/10 px-2 text-[11px] text-ink-soft hover:text-ink"
            >
              Half
            </button>
            <button
              type="button"
              onClick={() => onAmount(plainAmount(spendable, decimals))}
              className="h-6 rounded-md bg-white/10 px-2 text-[11px] text-ink-soft hover:text-ink"
            >
              Max
            </button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button
            ref={pickerRef}
            type="button"
            aria-label="Asset"
            aria-expanded={menuOpen}
            onClick={toggleMenu}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/30 py-1 pl-1 pr-2"
          >
            <MiniMark icon={asset?.icon ?? ''} label={asset?.symbol ?? 'SOL'} />
            <span className="text-[14px] text-ink">{asset?.symbol ?? 'SOL'}</span>
            <ChevronDown size={14} className={menuOpen ? 'rotate-180 text-ink-faint' : 'text-ink-faint'} />
          </button>
          {menuOpen && (
            <div
              ref={menuRef}
              className="absolute left-0 right-0 top-full z-10 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface-1 py-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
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
                      {title !== item.symbol && (
                        <span className="block truncate text-[11px] text-ink-faint">{item.symbol}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <input
              value={amount}
              onChange={(event) => onAmount(event.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              aria-label="Amount"
              className="w-full bg-transparent text-right text-[28px] leading-none text-ink outline-none placeholder:text-ink-faint"
            />
            <p className="mt-1 text-right text-[12px] text-ink-faint">{usd == null || usd === 0 ? '—' : formatUsd(usd)}</p>
          </div>
        </div>
      </div>
      <p className="mb-2 mt-5 text-[13px] text-ink-soft">Recipient</p>
      <input
        value={destination}
        onChange={(event) => onDestination(event.target.value)}
        spellCheck={false}
        autoComplete="off"
        placeholder="Enter recipient address"
        className="h-12 w-full rounded-2xl bg-white/[0.06] px-3 text-[13px] text-ink outline-none placeholder:text-ink-faint"
      />
      <button
        type="button"
        disabled={busy || !amount.trim() || destination.trim().length < 32}
        onClick={onSend}
        className={`${primaryBtn} mt-4`}
      >
        {busy ? 'Sending…' : 'Send'}
      </button>
      {signature && (
        <button
          type="button"
          onClick={() => onOpenTx(signature)}
          className="mt-2 w-full truncate text-left text-[11px] text-accent hover:underline"
        >
          {signature.slice(0, 8)}…{signature.slice(-6)}
        </button>
      )}
    </div>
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

const primaryBtn = clsx(
  'flex h-10 w-full items-center justify-center gap-1 rounded-lg bg-ink text-[13px] font-medium text-surface-0',
  'hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40',
);

const secondaryBtn = clsx(
  'flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-ink/30 bg-surface-3 text-[13px] font-medium text-ink',
  'hover:bg-surface-4 disabled:cursor-not-allowed disabled:opacity-40',
);

const ghostBtn = clsx(
  'flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-line text-[13px] text-ink',
  'hover:bg-white/[0.04]',
);

import { generateMnemonic, mnemonicToSeed, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { HDKey } from 'micro-ed25519-hdkey';

const ENDPOINTS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const DERIVE_PATH = "m/44'/501'/0'/0'";

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

const KNOWN_SYMBOLS: Record<string, string> = {
  [USDC_MINT]: 'USDC',
  [USDT_MINT]: 'USDT',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'BONK',
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 'JUP',
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': 'RAY',
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: 'WIF',
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: 'mSOL',
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: 'jitoSOL',
  So11111111111111111111111111111111111111112: 'wSOL',
};

export interface Holding {
  mint: string;
  name: string;
  symbol: string;
  icon: string;
  amount: number;
  decimals: number;
  programId: string;
  usd: number;
  changeUsd: number;
}

export interface Portfolio {
  sol: number;
  solUsd: number;
  usdc: number;
  usdt: number;
  totalUsd: number;
  changeUsd: number;
  holdings: Holding[];
}

export interface WalletKeys {
  publicKey: string;
  secretKey: string;
}

export function createMnemonic(): string {
  return generateMnemonic(wordlist);
}

export async function importWallet(input: string): Promise<WalletKeys> {
  const text = input.trim().replace(/\s+/g, ' ');
  if (!text) throw new Error('Paste a recovery phrase or a private key.');
  if (text.includes(' ')) return walletFromMnemonic(text);
  return walletFromSecret(text);
}

export async function walletFromMnemonic(phrase: string): Promise<WalletKeys> {
  const mnemonic = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!validateMnemonic(mnemonic, wordlist)) throw new Error('That recovery phrase is not valid.');
  const seed = await mnemonicToSeed(mnemonic);
  const derived = HDKey.fromMasterSeed(seed).derive(DERIVE_PATH);
  const keypair = Keypair.fromSeed(derived.privateKey);
  return pack(keypair);
}

const portfolioCache = new Map<string, Portfolio>();

export function peekPortfolio(owner: string): Portfolio | null {
  return portfolioCache.get(owner) ?? null;
}

export interface RecentTrade {
  id: string;
  symbol: string;
  icon: string;
  pnl: number | null;
  /** Unix seconds, when the trade landed. */
  at: number | null;
}

const recentTradeCache = new Map<string, RecentTrade[]>();

export function peekRecentTrades(owner: string): RecentTrade[] {
  return recentTradeCache.get(owner) ?? [];
}

export async function loadRecentTrades(owner: string): Promise<RecentTrade[]> {
  const trades = await withConnection((connection) => readRecentTrades(connection, owner));
  recentTradeCache.set(owner, trades);
  return trades;
}

/** Holdings paint first. Prices and names fill in through `onPartial`. */
export async function loadPortfolio(
  owner: string,
  onPartial?: (portfolio: Portfolio) => void,
): Promise<Portfolio> {
  const had = portfolioCache.has(owner);
  try {
    const raw = await readHoldings(owner);
    const publish = (portfolio: Portfolio) => {
      if (had) return;
      portfolioCache.set(owner, portfolio);
      onPartial?.(portfolio);
    };
    publish(barePortfolio(raw));
    const mints = raw.holdings.map((item) => item.mint);
    let assets: Record<string, AssetInfo> = {};
    let meta: Record<string, TokenMeta> = {};
    await Promise.all([
      loadAssetInfo([SOL_MINT, ...mints]).then((value) => {
        assets = value;
        publish(decorate(raw, assets, meta));
      }),
      loadMeta(mints).then((value) => {
        meta = value;
        publish(decorate(raw, assets, meta));
      }),
    ]);
    const full = decorate(raw, assets, meta);
    portfolioCache.set(owner, full);
    return full;
  } catch {
    const fallback = await loadBalancesFromRpc(owner);
    portfolioCache.set(owner, fallback);
    return fallback;
  }
}

export async function sendAsset(args: {
  secretKey: string;
  to: string;
  amount: string;
  holding: Holding | null;
}): Promise<string> {
  let dest: PublicKey;
  try {
    dest = new PublicKey(args.to.trim());
  } catch {
    throw new Error('That Solana address is not valid.');
  }
  const keypair = Keypair.fromSecretKey(bs58.decode(args.secretKey));
  return withConnection(async (connection) => {
    const tx = new Transaction();
    if (!args.holding) {
      const lamports = toRaw(args.amount, 9);
      if (lamports <= 0n) throw new Error('Enter an amount greater than zero.');
      tx.add(
        SystemProgram.transfer({
          fromPubkey: keypair.publicKey,
          toPubkey: dest,
          lamports,
        }),
      );
    } else {
      const mint = new PublicKey(args.holding.mint);
      const programId = new PublicKey(args.holding.programId);
      const raw = toRaw(args.amount, args.holding.decimals);
      if (raw <= 0n) throw new Error('Enter an amount greater than zero.');
      const source = getAssociatedTokenAddressSync(mint, keypair.publicKey, false, programId);
      const destination = getAssociatedTokenAddressSync(mint, dest, false, programId);
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(
          keypair.publicKey,
          destination,
          dest,
          mint,
          programId,
        ),
      );
      tx.add(
        createTransferCheckedInstruction(
          source,
          mint,
          destination,
          keypair.publicKey,
          raw,
          args.holding.decimals,
          [],
          programId,
        ),
      );
    }
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    tx.feePayer = keypair.publicKey;
    tx.sign(keypair);
    const signature = await connection.sendRawTransaction(tx.serialize());
    await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
    return signature;
  });
}

export async function swapPosition(args: {
  secretKey: string;
  mint: string;
  decimals: number;
  side: 'buy' | 'sell';
  /** Buy and sell amounts are USDC. Sell Max passes the whole token balance instead. */
  amount: string;
  sellAll?: boolean;
  tokenAmount?: string;
}): Promise<string> {
  const keypair = Keypair.fromSecretKey(bs58.decode(args.secretKey));
  const buying = args.side === 'buy';
  const exactOut = args.side === 'sell' && !args.sellAll;
  const raw = buying || exactOut ? toRaw(args.amount, 6) : toRaw(args.tokenAmount ?? '', args.decimals);
  if (raw <= 0n) throw new Error('Enter an amount greater than zero.');
  const quoteUrl = new URL('https://lite-api.jup.ag/swap/v1/quote');
  quoteUrl.searchParams.set('inputMint', buying ? USDC_MINT : args.mint);
  quoteUrl.searchParams.set('outputMint', buying ? args.mint : USDC_MINT);
  quoteUrl.searchParams.set('amount', raw.toString());
  quoteUrl.searchParams.set('slippageBps', '100');
  if (exactOut) quoteUrl.searchParams.set('swapMode', 'ExactOut');
  const quoteResponse = await fetch(quoteUrl);
  const quote = (await quoteResponse.json()) as { error?: unknown; message?: unknown; outAmount?: string };
  if (!quoteResponse.ok || !quote.outAmount) throw new Error(swapError(quote));
  const swapResponse = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: keypair.publicKey.toBase58(),
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
    }),
  });
  const swap = (await swapResponse.json()) as { swapTransaction?: string; error?: unknown; message?: unknown };
  if (!swapResponse.ok || !swap.swapTransaction) throw new Error(swapError(swap));
  const tx = VersionedTransaction.deserialize(decodeBase64(swap.swapTransaction));
  tx.sign([keypair]);
  const signature = await sendSigned(tx.serialize());
  await watchSignature(signature);
  return signature;
}

async function sendSigned(raw: Uint8Array): Promise<string> {
  let last: unknown;
  for (const endpoint of ENDPOINTS) {
    try {
      const connection = new Connection(endpoint, 'confirmed');
      return await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 2 });
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error('The Solana network did not respond.');
}

/** The swap is already on the network. A slow status check must not turn it into an error. */
async function watchSignature(signature: string): Promise<void> {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    for (const endpoint of ENDPOINTS) {
      try {
        const connection = new Connection(endpoint, 'confirmed');
        const { value } = await connection.getSignatureStatuses([signature]);
        const row = value[0];
        if (row?.err) throw new Error('The swap was rejected.');
        if (row?.confirmationStatus === 'confirmed' || row?.confirmationStatus === 'finalized') return;
      } catch (error) {
        if (error instanceof Error && error.message === 'The swap was rejected.') throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
}

function swapError(body: { error?: unknown; message?: unknown }): string {
  const value = body.error ?? body.message;
  if (typeof value === 'string' && value.trim()) return value.trim();
  return 'No route for that swap.';
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function formatUsd(amount: number, signed = false): string {
  if (!Number.isFinite(amount)) return '—';
  const sign = amount < 0 ? '-' : signed && amount > 0 ? '+' : '';
  const abs = Math.abs(amount);
  const body =
    abs >= 10000 ? `$${(abs / 1000).toFixed(1)}K` : abs >= 1000 ? `$${(abs / 1000).toFixed(2)}K` : abs >= 100 ? `$${abs.toFixed(0)}` : `$${abs.toFixed(2)}`;
  return sign + body;
}

export function formatToken(amount: number, digits = 4): string {
  if (!Number.isFinite(amount)) return '—';
  return amount.toLocaleString('en-US', { maximumFractionDigits: digits });
}

export function explainWalletError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Não foi possível concluir.';
  if (/insufficient/i.test(message)) return 'Not enough SOL to cover the transfer and the network fee.';
  if (/403|blocked|blockhash|network|fetch|failed to fetch/i.test(message)) {
    return 'The Solana network did not respond.';
  }
  const line = message.split('\n')[0] ?? message;
  return line.length > 140 ? `${line.slice(0, 140)}…` : line;
}

function walletFromSecret(text: string): WalletKeys {
  let bytes: Uint8Array;
  if (text.startsWith('[')) {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'number')) {
      throw new Error('That private key is not valid.');
    }
    bytes = Uint8Array.from(parsed);
  } else {
    bytes = bs58.decode(text);
  }
  const keypair = bytes.length === 32 ? Keypair.fromSeed(bytes) : Keypair.fromSecretKey(bytes);
  return pack(keypair);
}

function pack(keypair: Keypair): WalletKeys {
  return {
    publicKey: keypair.publicKey.toBase58(),
    secretKey: bs58.encode(keypair.secretKey),
  };
}

function shortMint(mint: string): string {
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

interface JupiterAccount {
  uiAmount: number;
  decimals: number;
  programId: string;
}

interface RawHoldings {
  sol: number;
  usdc: number;
  usdt: number;
  holdings: Holding[];
}

interface AssetInfo {
  name: string;
  symbol: string;
  icon: string;
  usd: number;
  change: number;
}

interface TokenMeta {
  name: string;
  symbol: string;
  icon: string;
}

async function readHoldings(owner: string): Promise<RawHoldings> {
  const response = await fetch(`https://lite-api.jup.ag/ultra/v1/holdings/${owner}`);
  if (!response.ok) throw new Error(String(response.status));
  const data = (await response.json()) as {
    uiAmount?: number;
    tokens?: Record<string, JupiterAccount[]>;
  };
  let usdc = 0;
  let usdt = 0;
  const holdings: Holding[] = [];
  for (const [mint, accounts] of Object.entries(data.tokens ?? {})) {
    const amount = accounts.reduce((sum, item) => sum + Number(item.uiAmount || 0), 0);
    if (!(amount > 0)) continue;
    const sample = accounts.find((item) => item.uiAmount > 0) ?? accounts[0];
    if (!sample?.programId) continue;
    if (mint === USDC_MINT) {
      usdc = amount;
      continue;
    }
    if (mint === USDT_MINT) {
      usdt = amount;
      continue;
    }
    const symbol = KNOWN_SYMBOLS[mint] ?? shortMint(mint);
    holdings.push({
      mint,
      name: symbol,
      symbol,
      icon: '',
      amount,
      decimals: sample.decimals,
      programId: sample.programId,
      usd: 0,
      changeUsd: 0,
    });
  }
  return {
    sol: Number(data.uiAmount ?? 0),
    usdc,
    usdt,
    holdings: holdings.slice(0, 24),
  };
}

function barePortfolio(raw: RawHoldings): Portfolio {
  return {
    sol: raw.sol,
    solUsd: 0,
    usdc: raw.usdc,
    usdt: raw.usdt,
    totalUsd: raw.usdc + raw.usdt,
    changeUsd: 0,
    holdings: [...raw.holdings].sort((a, b) => b.amount - a.amount),
  };
}

function decorate(raw: RawHoldings, assets: Record<string, AssetInfo>, meta: Record<string, TokenMeta>): Portfolio {
  const solQuote = assets[SOL_MINT];
  const solUsd = raw.sol * (solQuote?.usd ?? 0);
  const solChange = moveUsd(solUsd, solQuote?.change ?? 0);
  const priced = raw.holdings.map((item) => {
    const quote = assets[item.mint];
    const info = meta[item.mint];
    const usd = item.amount * (quote?.usd ?? 0);
    return {
      ...item,
      name: info?.name || quote?.name || item.name,
      symbol: info?.symbol || quote?.symbol || item.symbol,
      icon: info?.icon || quote?.icon || item.icon,
      usd,
      changeUsd: moveUsd(usd, quote?.change ?? 0),
    };
  });
  priced.sort((a, b) => b.usd - a.usd || b.amount - a.amount);
  return {
    sol: raw.sol,
    solUsd,
    usdc: raw.usdc,
    usdt: raw.usdt,
    totalUsd: solUsd + raw.usdc + raw.usdt + priced.reduce((sum, item) => sum + item.usd, 0),
    changeUsd: solChange + priced.reduce((sum, item) => sum + item.changeUsd, 0),
    holdings: priced,
  };
}

async function loadBalancesFromRpc(owner: string): Promise<Portfolio> {
  return withConnection(async (connection) => {
    const key = new PublicKey(owner);
    const lamports = await connection.getBalance(key);
    const ata = getAssociatedTokenAddressSync(new PublicKey(USDC_MINT), key);
    const info = await connection.getAccountInfo(ata);
    const raw = info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : 0n;
    const holdings: RawHoldings = {
      sol: lamports / 1_000_000_000,
      usdc: Number(raw) / 1_000_000,
      usdt: 0,
      holdings: [],
    };
    return decorate(holdings, await loadAssetInfo([SOL_MINT]), {});
  });
}

async function loadAssetInfo(mints: string[]): Promise<Record<string, AssetInfo>> {
  const ids = [...new Set(mints)].filter(Boolean);
  if (ids.length === 0) return {};
  try {
    const response = await fetch(`https://datapi.jup.ag/v1/assets?ids=${ids.join(',')}`);
    if (!response.ok) return loadPriceInfo(ids);
    const data = (await response.json()) as {
      assets?: Array<{ id?: string; name?: string; symbol?: string; icon?: string; usdPrice?: number; priceChange24h?: number }>;
    };
    const out: Record<string, AssetInfo> = {};
    for (const row of data.assets ?? []) {
      if (!row.id) continue;
      out[row.id] = {
        name: row.name?.trim() || row.symbol?.trim() || '',
        symbol: row.symbol?.trim() || '',
        icon: row.icon?.trim() || '',
        usd: Number(row.usdPrice ?? 0),
        change: Number(row.priceChange24h ?? 0),
      };
    }
    if (Object.keys(out).length === 0) return loadPriceInfo(ids);
    return out;
  } catch {
    return loadPriceInfo(ids);
  }
}

async function loadPriceInfo(mints: string[]): Promise<Record<string, AssetInfo>> {
  const ids = [...new Set(mints)].filter(Boolean);
  if (ids.length === 0) return {};
  try {
    const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${ids.join(',')}`);
    if (!response.ok) return {};
    const data = (await response.json()) as Record<string, { usdPrice?: number; priceChange24h?: number }>;
    const out: Record<string, AssetInfo> = {};
    for (const id of ids) {
      const row = data[id];
      out[id] = {
        name: '',
        symbol: '',
        icon: '',
        usd: Number(row?.usdPrice ?? 0),
        change: Number(row?.priceChange24h ?? 0),
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function loadMeta(
  mints: string[],
): Promise<Record<string, { name: string; symbol: string; icon: string }>> {
  const ids = [...new Set(mints)].filter(Boolean);
  if (ids.length === 0) return {};
  try {
    const response = await fetch(
      `https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(ids.join(','))}`,
    );
    if (!response.ok) return {};
    const rows = (await response.json()) as Array<{ id?: string; name?: string; symbol?: string; icon?: string }>;
    const out: Record<string, { name: string; symbol: string; icon: string }> = {};
    for (const row of rows) {
      if (!row.id || out[row.id]) continue;
      out[row.id] = {
        name: row.name?.trim() || '',
        symbol: row.symbol?.trim() || '',
        icon: row.icon?.trim() || '',
      };
    }
    return out;
  } catch {
    return {};
  }
}

function moveUsd(usd: number, changePct: number): number {
  const ratio = 1 + changePct / 100;
  if (!(usd > 0) || !Number.isFinite(ratio) || ratio === 0) return 0;
  return usd - usd / ratio;
}

function toRaw(amount: string, decimals: number): bigint {
  const cleaned = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) throw new Error('Enter an amount greater than zero.');
  const [whole, frac = ''] = cleaned.split('.');
  if (frac.length > decimals) throw new Error('Too many decimal places.');
  const padded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(padded || '0');
}

interface BalanceRow {
  mint?: string;
  owner?: string;
  uiTokenAmount?: { uiAmount?: number | null };
}

type ParsedSwap = NonNullable<Awaited<ReturnType<Connection['getParsedTransactions']>>[number]>;

async function readRecentTrades(connection: Connection, owner: string): Promise<RecentTrade[]> {
  const signatures = await connection.getSignaturesForAddress(new PublicKey(owner), { limit: 30 });
  if (signatures.length === 0) return [];
  const ids = signatures.map((item) => item.signature);
  const stamps = signatures.map((item) => item.blockTime ?? null);
  const parsed = await mapLimit(ids, 4, async (signature) => {
    try {
      return await connection.getParsedTransaction(signature, { maxSupportedTransactionVersion: 1 });
    } catch {
      return null;
    }
  });
  const solPrice = (await loadAssetInfo([SOL_MINT]))[SOL_MINT]?.usd ?? 0;
  const fills = parsed.flatMap((tx, index) => {
    const fill = tx ? readFill(tx, owner, solPrice) : null;
    if (!fill) return [];
    return [{ ...fill, id: ids[index] ?? fill.mint, at: stamps[index] ?? tx?.blockTime ?? null }];
  });
  const newestLast = [...fills].reverse();
  const lots = new Map<string, { tokens: number; cost: number }>();
  const scored: Array<{ id: string; mint: string; pnl: number | null; bought: number; at: number | null }> = [];
  for (const fill of newestLast) {
    const lot = lots.get(fill.mint) ?? { tokens: 0, cost: 0 };
    if (fill.tokenDelta > 0 && fill.quoteUsd < 0) {
      lot.tokens += fill.tokenDelta;
      lot.cost += -fill.quoteUsd;
      lots.set(fill.mint, lot);
      scored.push({ id: fill.id, mint: fill.mint, pnl: fill.quoteUsd, bought: fill.tokenDelta, at: fill.at });
    } else if (fill.tokenDelta < 0 && fill.quoteUsd > 0) {
      const sold = -fill.tokenDelta;
      if (lot.tokens > 0) {
        const avg = lot.cost / lot.tokens;
        const used = Math.min(sold, lot.tokens);
        lot.cost = Math.max(0, lot.cost - avg * used);
        lot.tokens = Math.max(0, lot.tokens - used);
        lots.set(fill.mint, lot);
        scored.push({ id: fill.id, mint: fill.mint, pnl: fill.quoteUsd - avg * sold, bought: 0, at: fill.at });
      } else {
        scored.push({ id: fill.id, mint: fill.mint, pnl: null, bought: 0, at: fill.at });
      }
    }
  }
  const latest = scored.slice(-10).reverse();
  const assets = await loadAssetInfo(latest.map((item) => item.mint));
  return latest.map((item) => {
    const asset = assets[item.mint];
    const price = asset?.usd ?? 0;
    const pnl = item.bought > 0 && price > 0 ? item.bought * price + item.pnl! : item.pnl;
    return {
      id: item.id,
      symbol: asset?.symbol || `${item.mint.slice(0, 4)}…${item.mint.slice(-4)}`,
      icon: asset?.icon || '',
      pnl,
      at: item.at,
    };
  });
}

function readFill(tx: ParsedSwap, owner: string, solPrice: number): { mint: string; tokenDelta: number; quoteUsd: number } | null {
  try {
    if (!tx.meta || tx.meta.err) return null;
    const before = amountsByMint(tx.meta.preTokenBalances, owner);
    const after = amountsByMint(tx.meta.postTokenBalances, owner);
    const mints = new Set([...before.keys(), ...after.keys()]);
    let mint = '';
    let tokenDelta = 0;
    for (const id of mints) {
      if (id === USDC_MINT || id === USDT_MINT || id === SOL_MINT) continue;
      const delta = (after.get(id) ?? 0) - (before.get(id) ?? 0);
      if (Math.abs(delta) > Math.abs(tokenDelta)) {
        mint = id;
        tokenDelta = delta;
      }
    }
    if (!mint || Math.abs(tokenDelta) < 1e-9) return null;
    const usdc = (after.get(USDC_MINT) ?? 0) - (before.get(USDC_MINT) ?? 0);
    const usdt = (after.get(USDT_MINT) ?? 0) - (before.get(USDT_MINT) ?? 0);
    const wrapped = (after.get(SOL_MINT) ?? 0) - (before.get(SOL_MINT) ?? 0);
    const solUsd = (wrapped + nativeSolDelta(tx, owner)) * solPrice;
    const quoteUsd = [usdc, usdt, solUsd].reduce((best, value) => (Math.abs(value) > Math.abs(best) ? value : best));
    if (!(Math.abs(quoteUsd) > 0.01)) return null;
    if (tokenDelta > 0 && quoteUsd < 0) return { mint, tokenDelta, quoteUsd };
    if (tokenDelta < 0 && quoteUsd > 0) return { mint, tokenDelta, quoteUsd };
    return null;
  } catch {
    return null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await run(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function amountsByMint(rows: unknown, owner: string): Map<string, number> {
  const amounts = new Map<string, number>();
  if (!Array.isArray(rows)) return amounts;
  for (const row of rows as BalanceRow[]) {
    if (row.owner !== owner || !row.mint) continue;
    amounts.set(row.mint, (amounts.get(row.mint) ?? 0) + Number(row.uiTokenAmount?.uiAmount ?? 0));
  }
  return amounts;
}

function nativeSolDelta(tx: ParsedSwap, owner: string): number {
  if (!tx.meta) return 0;
  const index = tx.transaction.message.accountKeys.findIndex((key) => {
    if (typeof key === 'string') return key === owner;
    const pubkey = typeof key.pubkey === 'string' ? key.pubkey : key.pubkey.toBase58();
    return pubkey === owner;
  });
  if (index < 0) return 0;
  const delta = (tx.meta.postBalances[index] - tx.meta.preBalances[index]) / 1_000_000_000;
  return index === 0 ? delta + (tx.meta.fee ?? 0) / 1_000_000_000 : delta;
}

async function withConnection<T>(run: (connection: Connection) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const endpoint of ENDPOINTS) {
    try {
      return await run(new Connection(endpoint, 'confirmed'));
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error('The Solana network did not respond.');
}

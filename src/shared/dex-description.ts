const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface DexPair {
  pairAddress?: string;
  liquidity?: { usd?: number };
}

interface DexDetails {
  cms?: { description?: string | null };
  cmc?: { description?: string | null };
}

/** The token's own DexScreener text, or the market blurb when that is all they publish. */
export async function fetchDexDescription(
  mint: string,
  detailsUrl?: (pair: string) => string,
): Promise<string | null> {
  if (!MINT.test(mint)) return null;
  const pairsResponse = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`);
  if (!pairsResponse.ok) return null;
  const pairs = (await pairsResponse.json()) as DexPair[];
  if (!Array.isArray(pairs)) return null;
  const pair = [...pairs].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0)).find((item) => item.pairAddress);
  if (!pair?.pairAddress) return null;
  const url = detailsUrl
    ? detailsUrl(pair.pairAddress)
    : `https://io.dexscreener.com/dex/pair-details/v4/solana/${encodeURIComponent(pair.pairAddress)}`;
  const detailsResponse = await fetch(url);
  if (!detailsResponse.ok) return null;
  const body = (await detailsResponse.json()) as DexDetails;
  return plain(body.cms?.description) || plain(body.cmc?.description) || null;
}

function plain(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0 ? text : null;
}

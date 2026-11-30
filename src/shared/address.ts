import { NEW_TAB_URL, SEARCH_ENGINE, type ParsedAddressInput } from './types';

/** Base58 Solana pubkey / mint — 32–44 chars, no 0/O/I/l */
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const HAS_PROTOCOL = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const LOOKS_LIKE_HOST =
  /^(localhost|(\d{1,3}\.){3}\d{1,3}|([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})(:\d+)?(\/.*)?$/;

export function isSolanaAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!SOLANA_ADDRESS_RE.test(trimmed)) return false;
  // Filter short noise / common words that happen to match base58 charset
  if (trimmed.length < 32) return false;
  return true;
}

/** Mint address typed on its own, or sitting in a coin page path or query. */
export function solanaAddressInLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isSolanaAddress(trimmed)) return trimmed;

  let path = trimmed;
  let search = '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    path = url.pathname;
    search = url.search;
  } catch {
    const queryAt = trimmed.indexOf('?');
    if (queryAt >= 0) {
      path = trimmed.slice(0, queryAt);
      search = trimmed.slice(queryAt);
    }
  }

  const segments = path.split(/[/?#]/).filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    let part = segments[i];
    try {
      part = decodeURIComponent(part);
    } catch {
      // Keep the raw segment when it is not valid encoding.
    }
    if (isSolanaAddress(part)) return part;
  }

  if (search) {
    const params = new URLSearchParams(search);
    for (const key of ['address', 'token', 'mint', 'ca', 'coin']) {
      const found = params.get(key);
      if (found && isSolanaAddress(found)) return found.trim();
    }
  }
  return null;
}

export function solanaQuickLinks(address: string) {
  const a = address.trim();
  return {
    dexscreener: `https://dexscreener.com/solana/${a}`,
    jupiter: `https://jup.ag/swap/SOL-${a}`,
    solscan: `https://solscan.io/token/${a}`,
  };
}

/** Idle address bar: host and path, without the scheme or the query string. */
export function cleanLink(value: string): string {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
    return `${host}${path}`;
  } catch {
    return trimmed;
  }
}

export function parseAddressBarInput(raw: string): ParsedAddressInput {
  const input = raw.trim();
  if (!input) {
    return { kind: 'url', value: '', url: NEW_TAB_URL };
  }

  if (isSolanaAddress(input)) {
    return {
      kind: 'solana',
      value: input,
      url: solanaQuickLinks(input).dexscreener,
    };
  }

  if (HAS_PROTOCOL.test(input)) {
    try {
      const url = new URL(input);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return { kind: 'url', value: input, url: url.toString() };
      }
    } catch {
      // fall through to search
    }
    return {
      kind: 'search',
      value: input,
      url: `${SEARCH_ENGINE}${encodeURIComponent(input)}`,
    };
  }

  if (LOOKS_LIKE_HOST.test(input) && !input.includes(' ')) {
    return {
      kind: 'url',
      value: input,
      url: `https://${input}`,
    };
  }

  return {
    kind: 'search',
    value: input,
    url: `${SEARCH_ENGINE}${encodeURIComponent(input)}`,
  };
}

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface TokenSocial {
  type: string;
  url: string;
}

export interface TokenSite {
  website: string | null;
  domain: string | null;
  created: string | null;
  expires: string | null;
  updated: string | null;
  registrar: string | null;
  nameservers: string[];
  status: string[];
  socials: TokenSocial[];
}

interface DexPair {
  liquidity?: { usd?: number };
  info?: {
    websites?: { url?: string; label?: string }[];
    socials?: { type?: string; url?: string }[];
  };
}

const cache = new Map<string, TokenSite>();

export function peekTokenSite(mint: string): TokenSite | null {
  return cache.get(mint) ?? null;
}

export async function fetchTokenSite(mint: string): Promise<TokenSite> {
  const cached = cache.get(mint);
  if (cached) return cached;
  const site = await readTokenSite(mint);
  if (site.website || site.domain) cache.set(mint, site);
  return site;
}

function emptySite(): TokenSite {
  return {
    website: null,
    domain: null,
    created: null,
    expires: null,
    updated: null,
    registrar: null,
    nameservers: [],
    status: [],
    socials: [],
  };
}

async function readTokenSite(mint: string): Promise<TokenSite> {
  if (!MINT.test(mint)) return emptySite();
  const [listed, chain] = await Promise.all([readDexLinks(mint), readChainLinks(mint)]);
  const website = chain.website || listed.website;
  const socials = mergeSocials(chain.socials, listed.socials);
  if (!website) return { ...emptySite(), socials };
  let domain = '';
  try {
    domain = new URL(website).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return { ...emptySite(), website, socials };
  }
  const record = await lookupDomain(domain);
  return { ...emptySite(), ...record, website, domain, socials };
}

async function readDexLinks(mint: string): Promise<{ website: string | null; socials: TokenSocial[] }> {
  try {
    const response = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { website: null, socials: [] };
    const pairs = (await response.json()) as DexPair[];
    if (!Array.isArray(pairs)) return { website: null, socials: [] };
    const ranked = [...pairs].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
    const pair = ranked.find((item) => item.info?.websites?.some((site) => site.url)) ?? ranked[0];
    const website = pair?.info?.websites?.find((site) => site.url)?.url ?? null;
    const socials = (pair?.info?.socials ?? [])
      .filter((item): item is { type: string; url: string } => Boolean(item.type && item.url))
      .map((item) => ({ type: item.type, url: item.url }));
    return { website, socials };
  } catch {
    return { website: null, socials: [] };
  }
}

const METADATA_PROGRAM = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
const CHAIN_RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const SOCIAL_KEYS = ['twitter', 'telegram', 'discord', 'tiktok', 'instagram', 'youtube'] as const;

/** Website and socials declared in the token's on-chain metadata JSON. */
async function readChainLinks(mint: string): Promise<{ website: string | null; socials: TokenSocial[] }> {
  const none = { website: null as string | null, socials: [] as TokenSocial[] };
  try {
    const { Connection, PublicKey } = await import('@solana/web3.js');
    const key = new PublicKey(mint);
    const program = new PublicKey(METADATA_PROGRAM);
    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from('metadata'), program.toBuffer(), key.toBuffer()],
      program,
    );
    let blobs: Uint8Array[] = [];
    for (const endpoint of CHAIN_RPCS) {
      try {
        const connection = new Connection(endpoint, 'confirmed');
        const infos = await connection.getMultipleAccountsInfo([key, pda]);
        blobs = infos.flatMap((info) => (info?.data ? [info.data] : []));
        break;
      } catch {
        continue;
      }
    }
    for (const uri of metadataUris(blobs).slice(0, 3)) {
      const body = await fetchMetadataDocument(uri);
      if (!body) continue;
      const links = linksFromMetadata(body);
      if (links.website || links.socials.length) return links;
    }
  } catch {
    return none;
  }
  return none;
}

const IPFS_GATEWAYS = [
  'https://gateway.pinata.cloud/ipfs/',
  'https://ipfs.filebase.io/ipfs/',
  'https://nftstorage.link/ipfs/',
  'https://w3s.link/ipfs/',
  'https://ipfs.io/ipfs/',
];

const IMAGE_URI = /\.(png|jpe?g|gif|webp|svg|mp4|webm)$/i;

function ipfsPath(uri: string): string | null {
  const match = uri.match(/(?:ipfs:\/\/|\/ipfs\/)([^?#\s]+)/i);
  return match?.[1]?.replace(/[),.;]+$/, '') ?? null;
}

/** ipfs.io often answers 403 or 429, so the same CID is read from several gateways. */
async function fetchMetadataDocument(uri: string): Promise<unknown | null> {
  const path = ipfsPath(uri);
  const urls = path ? IPFS_GATEWAYS.map((gateway) => `${gateway}${path}`) : [uri];
  return new Promise((resolve) => {
    let pending = urls.length;
    let settled = false;
    const finish = (body: unknown | null) => {
      if (settled) return;
      settled = true;
      resolve(body);
    };
    for (const url of urls) {
      void fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'KairoBrowser' },
        signal: AbortSignal.timeout(8000),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.json() as Promise<unknown>;
        })
        .then((body) => {
          if (body && typeof body === 'object') finish(body);
          else {
            pending -= 1;
            if (pending === 0) finish(null);
          }
        })
        .catch(() => {
          pending -= 1;
          if (!settled && pending === 0) finish(null);
        });
    }
  });
}

function metadataUris(blobs: Uint8Array[]): string[] {
  const json: string[] = [];
  const other: string[] = [];
  const push = (url: string) => {
    const path = url.split('?')[0]?.toLowerCase() ?? '';
    if (IMAGE_URI.test(path)) return;
    const jsonLike = path.endsWith('.json') || path.includes('/metadata');
    const hosted = path.includes('/ipfs/') || path.includes('arweave.net/');
    if (!jsonLike && !hosted) return;
    const bucket = jsonLike ? json : other;
    if (json.includes(url) || other.includes(url)) return;
    bucket.push(url);
  };
  for (const blob of blobs) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(blob);
    for (const match of text.matchAll(/https?:\/\/[^\s\u0000-\u001f"'<>]{8,400}/g)) {
      push(match[0].replace(/[),.;]+$/, ''));
    }
    for (const match of text.matchAll(/ipfs:\/\/([^\s\u0000-\u001f"'<>]+)/g)) {
      push(`https://ipfs.io/ipfs/${match[1].replace(/[),.;]+$/, '')}`);
    }
  }
  return [...json, ...other];
}

function linksFromMetadata(body: unknown): { website: string | null; socials: TokenSocial[] } {
  if (!body || typeof body !== 'object') return { website: null, socials: [] };
  const record = body as Record<string, unknown>;
  const extensions =
    record.extensions && typeof record.extensions === 'object'
      ? (record.extensions as Record<string, unknown>)
      : {};
  const website =
    httpUrl(record.website) ||
    httpUrl(record.external_url) ||
    httpUrl(record.externalUrl) ||
    httpUrl(extensions.website) ||
    httpUrl(extensions.homepage);
  const socials: TokenSocial[] = [];
  for (const key of SOCIAL_KEYS) {
    const url = socialUrl(key, record[key] ?? extensions[key]);
    if (url) socials.push({ type: key, url });
  }
  return { website, socials };
}

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return /^https?:\/\//i.test(text) ? text : null;
}

function socialUrl(key: string, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return text;
  const handle = text.replace(/^@/, '');
  if (key === 'twitter' && /^[A-Za-z0-9_]{1,15}$/.test(handle)) return `https://x.com/${handle}`;
  if (key === 'telegram' && /^[A-Za-z0-9_]{3,64}$/.test(handle)) return `https://t.me/${handle}`;
  return null;
}

function mergeSocials(first: TokenSocial[], second: TokenSocial[]): TokenSocial[] {
  const seen = new Set<string>();
  const merged: TokenSocial[] = [];
  for (const item of [...first, ...second]) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    merged.push(item);
  }
  return merged;
}

async function lookupDomain(domain: string): Promise<Partial<TokenSite>> {
  const hosts = [domain];
  const labels = domain.split('.');
  if (labels.length > 2) hosts.push(labels.slice(-2).join('.'));
  for (const host of hosts) {
    try {
      const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(host)}`, {
        headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'KairoBrowser' },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const body = (await response.json()) as RdapDomain;
      return readRdap(body, host);
    } catch {
      continue;
    }
  }
  return {};
}

interface RdapDomain {
  ldhName?: string;
  status?: string[];
  events?: { eventAction?: string; eventDate?: string }[];
  nameservers?: { ldhName?: string }[];
  entities?: {
    roles?: string[];
    vcardArray?: [string, [string, Record<string, unknown>, string, string][]];
  }[];
}

function readRdap(body: RdapDomain, fallback: string): Partial<TokenSite> {
  const when = (action: string) => body.events?.find((event) => event.eventAction === action)?.eventDate ?? null;
  const registrar = body.entities?.find((entity) => entity.roles?.includes('registrar'));
  const card = registrar?.vcardArray?.[1] ?? [];
  const name = card.find((row) => row[0] === 'fn')?.[3] ?? null;
  return {
    domain: body.ldhName?.toLowerCase() || fallback,
    created: when('registration'),
    expires: when('expiration'),
    updated: when('last changed'),
    registrar: typeof name === 'string' ? name : null,
    nameservers: (body.nameservers ?? []).map((item) => item.ldhName).filter((item): item is string => Boolean(item)),
    status: body.status ?? [],
  };
}

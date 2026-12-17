export type WorkspaceId = 'solana' | 'memecoins' | 'research' | 'social';

export interface TabState {
  id: string;
  title: string;
  url: string;
  favicon: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  pinned?: boolean;
  muted?: boolean;
  hibernated?: boolean;
  groupId?: string | null;
  groupTitle?: string | null;
}

export interface WorkspaceState {
  id: WorkspaceId;
  name: string;
  tabs: TabState[];
  activeTabId: string | null;
  splitEnabled: boolean;
  secondaryTabId: string | null;
  splitRatio: number;
}

export interface BookmarkGroup {
  id: string;
  name: string;
  createdAt: number;
}

export interface Favorite {
  id: string;
  title: string;
  url: string;
  workspaceId: WorkspaceId;
  createdAt: number;
  favicon?: string | null;
  /** Empty means the Favorites folder. */
  groupId?: string | null;
}

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
  workspaceId: WorkspaceId;
  visits?: number;
  favicon?: string | null;
}

export interface WatchlistItem {
  id: string;
  address: string;
  label: string;
  createdAt: number;
}

export interface SessionSnapshot {
  version: 1;
  workspaces: Record<WorkspaceId, WorkspaceState>;
  activeWorkspaceId: WorkspaceId;
  compactMode: boolean;
  favorites: Favorite[];
  history: HistoryEntry[];
  watchlist: WatchlistItem[];
  savedAt: number;
}

export interface ContentBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SplitLayout {
  enabled: boolean;
  primaryTabId: string | null;
  secondaryTabId: string | null;
  ratio: number;
  bounds: ContentBounds;
}

export interface SidebarSnapshot {
  activeWorkspaceId: WorkspaceId;
  workspaces: Record<WorkspaceId, WorkspaceState>;
  favorites: Favorite[];
  bookmarkGroups?: BookmarkGroup[];
  sidebarWallet?: boolean;
  sidebarTransparent?: boolean;
  cryptoPrices?: boolean;
  sidebarLocked?: boolean;
  sidebarWidth?: number;
  roundFrame?: boolean;
}

export type QuoteSymbol = 'BTC' | 'ETH' | 'SOL';

export type SidebarAction =
  | { type: 'hello' }
  | { type: 'enter' }
  | { type: 'leave' }
  | { type: 'menu' }
  | { type: 'downloads' }
  | { type: 'extensions'; x: number; y: number }
  | { type: 'adblock'; x: number; y: number }
  | { type: 'bookmark-menu'; x: number; y: number }
  | { type: 'toggle-lock' }
  | { type: 'resize'; width: number }
  | { type: 'quote'; symbol: QuoteSymbol; x: number; bottom: number }
  | { type: 'quote-close' }
  | { type: 'set-workspace'; id: WorkspaceId }
  | { type: 'select-tab'; id: string }
  | { type: 'close-tab'; id: string }
  | { type: 'new-tab' }
  | { type: 'open-url'; url: string }
  | { type: 'go-back' }
  | { type: 'go-forward' }
  | { type: 'reload' }
  | { type: 'stop' }
  | { type: 'tab-menu'; id: string; x: number; y: number }
  | { type: 'delete-favorite'; id: string }
  | { type: 'delete-group'; id: string }
  | { type: 'rename-group'; id: string; name: string }
  | { type: 'move-tab'; id: string; index: number }
  | { type: 'split-tabs'; leftId: string; rightId: string; anchorId?: string }
  | { type: 'toggle-split' }
  | { type: 'release-split'; tabId: string; place: 'above' | 'below' };

export type SidebarEdgePhase = 'enter' | 'away';

export type BrowserPanelId =
  | 'history'
  | 'downloads'
  | 'bookmarks'
  | 'settings'
  | 'about'
  | 'clear-data'
  | 'extensions';

export interface TabMenuState {
  tabId: string;
  x: number;
  y: number;
}

export interface PageMenuState {
  x: number;
  y: number;
  image: boolean;
  link: boolean;
  editable: boolean;
  selection: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
  canSaveImage: boolean;
}

export type PageMenuCommand =
  | 'back'
  | 'reload'
  | 'save'
  | 'print'
  | 'source'
  | 'inspect'
  | 'open-image'
  | 'save-image'
  | 'copy-image'
  | 'copy-image-address'
  | 'open-link'
  | 'copy-link'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'copy-selection';

export type TabMenuCommand =
  | 'new-below'
  | 'split'
  | 'group'
  | 'move-window'
  | 'move-other'
  | 'copy-url'
  | 'reload'
  | 'duplicate'
  | 'pin'
  | 'mute-tab'
  | 'mute-site'
  | 'hibernate'
  | 'hibernate-others'
  | 'close'
  | 'close-others'
  | 'close-above'
  | 'close-below';

export type NotificationChoice = 'allow' | 'block' | 'ask';

export type PermissionChoice = 'ask' | 'allow' | 'block' | 'automatic';

export interface SitePermission {
  notifications: NotificationChoice;
  fingerprint: boolean;
  /** When true, this site may use third-party cookies. Blocked otherwise. */
  thirdParty: boolean;
  /** Site overrides. A missing key keeps the browser default. */
  grants?: Record<string, PermissionChoice>;
}

export interface SiteInfoAnchor {
  x: number;
  y: number;
  url: string;
}

export interface DomainCheckAnchor {
  x: number;
  y: number;
  mint: string;
}

export interface SiteSecurity {
  origin: string;
  host: string;
  secure: boolean;
  protocol: string;
  issuer: string;
  subject: string;
  validTo: string;
  cookies: number;
  bytes: number;
}

export interface ChromeSnapshot {
  workspaces: Record<WorkspaceId, WorkspaceState>;
  activeWorkspaceId: WorkspaceId;
  commandPaletteOpen: boolean;
  bookmarksBar: boolean;
  browserPanel: BrowserPanelId | null;
  findOpen: boolean;
  customizeOpen: boolean;
  favorites: Favorite[];
  history: HistoryEntry[];
  downloads: DownloadEvent[];
  addressDraft: string;
  pageZoom: number;
  bookmarkGroups: BookmarkGroup[];
  tabMenu: TabMenuState | null;
  pageMenu: PageMenuState | null;
  extensionsMenu: { x: number; y: number } | null;
  adblockMenu: { x: number; y: number } | null;
  bookmarkMenu: { x: number; y: number } | null;
  mutedOrigins: string[];
  omnibox: { x: number; y: number; width: number; index: number } | null;
  quote: { symbol: QuoteSymbol; x: number; bottom: number } | null;
  siteInfo: SiteInfoAnchor | null;
  domainCheck: DomainCheckAnchor | null;
  sitePerms: Record<string, SitePermission>;
}

export type ChromeAction =
  | { type: 'hello' }
  | { type: 'navigate'; url: string }
  | { type: 'new-tab'; url?: string }
  | { type: 'toggle-split' }
  | { type: 'set-workspace'; id: WorkspaceId }
  | { type: 'tab-command'; tabId: string; command: TabMenuCommand }
  | { type: 'close-tab'; tabId: string }
  | { type: 'close-tab-menu' }
  | { type: 'close-page-menu' }
  | { type: 'page-menu-command'; command: PageMenuCommand }
  | { type: 'close-extensions-menu' }
  | { type: 'close-bookmark-menu' }
  | { type: 'extensions-changed' }
  | { type: 'quote-hold' }
  | { type: 'quote-close' }
  | { type: 'sync'; snapshot: ChromeSnapshot };

export interface ChromeOverlayPlace {
  kind: 'show' | 'resize';
  mode: 'off' | 'menu' | 'dialog' | 'context';
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  /** When right, x is the right edge to keep pinned as the panel changes width. */
  anchor?: 'left' | 'right' | 'bottom';
  /** Suggestions sit above the page but typing stays in the address bar. */
  keepFocus?: boolean;
}

export type AddressKind = 'url' | 'search' | 'solana';

export interface ParsedAddressInput {
  kind: AddressKind;
  value: string;
  url: string;
}

export interface TabNavigationEvent {
  tabId: string;
  url: string;
  title: string;
  favicon: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  playing: boolean;
}

export type PageAction =
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'zoom-get'
  | 'find'
  | 'find-stop'
  | 'print'
  | 'save'
  | 'devtools'
  | 'fullscreen';

export interface PageCommand {
  tabId: string | null;
  action: PageAction;
  text?: string;
  findNext?: boolean;
  forward?: boolean;
}

export interface DownloadEvent {
  id: string;
  filename: string;
  url: string;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  receivedBytes: number;
  totalBytes: number;
  savePath?: string;
}

export const WORKSPACE_META: Record<
  WorkspaceId,
  { name: string; defaultUrl: string; shortcut: string }
> = {
  solana: {
    name: 'Tabs',
    defaultUrl: 'https://solscan.io',
    shortcut: '1',
  },
  memecoins: {
    name: 'Wallet',
    defaultUrl: 'https://dexscreener.com/solana',
    shortcut: '2',
  },
  research: {
    name: 'Research',
    defaultUrl: 'https://defillama.com/chain/Solana',
    shortcut: '3',
  },
  social: {
    name: 'Social',
    defaultUrl: 'https://www.reddit.com/r/solana',
    shortcut: '4',
  },
};

/** Página inicial interna. Não é carregada num WebContentsView. */
export const HOME_URL = 'kairobrowser://home';

/** Página de extensões, desenhada na shell como a homepage. */
export const EXTENSIONS_URL = 'kairobrowser://extensions';

/** Definições de um site, desenhadas na shell. */
export const SITE_SETTINGS_URL = 'kairobrowser://site';

/** Tabs saved before the rename still use the old scheme. */
function shellUrl(url: string): string {
  return url.replace(/^tradeos:\/\//, 'kairobrowser://');
}

export function isHomeUrl(url: string | null | undefined): boolean {
  return Boolean(url) && shellUrl(url as string) === HOME_URL;
}

export function isSiteSettingsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const next = shellUrl(url);
  return next === SITE_SETTINGS_URL || next.startsWith(`${SITE_SETTINGS_URL}?`);
}

export function siteSettingsOrigin(url: string): string {
  try {
    return new URL(url).searchParams.get('origin') ?? '';
  } catch {
    return '';
  }
}

export function siteOrigin(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isShellUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const next = shellUrl(url);
  return next === HOME_URL || next === EXTENSIONS_URL || isSiteSettingsUrl(url);
}

/** O que a barra de endereço mostra para um URL de tab. */
export function addressBarValue(url: string): string {
  if (isHomeUrl(url)) return '';
  if (isSiteSettingsUrl(url)) {
    const origin = siteSettingsOrigin(url);
    try {
      return origin ? `Site settings · ${new URL(origin).hostname}` : 'Site settings';
    } catch {
      return 'Site settings';
    }
  }
  return url;
}

/** Nova tab abre a homepage. */
export const NEW_TAB_URL = HOME_URL;

export function paneBounds(
  bounds: ContentBounds,
  side: 'full' | 'left' | 'right',
  ratio: number,
): ContentBounds {
  if (side === 'full') return bounds;
  const gap = 6;
  const leftWidth = Math.max(120, Math.floor(bounds.width * ratio) - gap / 2);
  const rightWidth = Math.max(120, bounds.width - leftWidth - gap);
  if (side === 'left') {
    return { x: bounds.x, y: bounds.y, width: leftWidth, height: bounds.height };
  }
  return {
    x: bounds.x + leftWidth + gap,
    y: bounds.y,
    width: rightWidth,
    height: bounds.height,
  };
}

/** Motor de pesquisa por defeito na barra de endereço. */
export const SEARCH_ENGINE = 'https://duckduckgo.com/?q=';

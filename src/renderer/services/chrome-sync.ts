import type { ChromeSnapshot } from '../../shared/types';
import { useBrowserStore, type BrowserStore } from '../stores/browser-store';

let mute = false;
let received = false;
let chromeGuardUntil = 0;

/** The click that opens a toolbar panel also asks the window to dismiss it. */
export function guardChromeDismiss(ms = 500): void {
  chromeGuardUntil = Date.now() + ms;
}

export function chromeDismissGuarded(): boolean {
  return Date.now() < chromeGuardUntil;
}

export function pickChrome(state: BrowserStore): ChromeSnapshot {
  return {
    workspaces: state.workspaces,
    activeWorkspaceId: state.activeWorkspaceId,
    commandPaletteOpen: state.commandPaletteOpen,
    bookmarksBar: state.bookmarksBar,
    browserPanel: state.browserPanel,
    findOpen: state.findOpen,
    customizeOpen: state.customizeOpen,
    favorites: state.favorites,
    bookmarkGroups: state.bookmarkGroups,
    history: state.history,
    downloads: state.downloads,
    addressDraft: state.addressDraft,
    pageZoom: state.pageZoom,
    tabMenu: state.tabMenu,
    extensionsMenu: state.extensionsMenu,
    bookmarkMenu: state.bookmarkMenu,
    mutedOrigins: state.mutedOrigins,
    omnibox: state.omnibox,
    quote: state.quote,
    siteInfo: state.siteInfo,
    domainCheck: state.domainCheck,
    sitePerms: state.sitePerms,
  };
}

export function applyRemoteChrome(snapshot: ChromeSnapshot): void {
  mute = true;
  useBrowserStore.setState(snapshot);
  mute = false;
  received = true;
}

export function chromeMaySync(): boolean {
  return received && !mute;
}

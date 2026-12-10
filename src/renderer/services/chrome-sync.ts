import type { ChromeSnapshot } from '../../shared/types';
import { useBrowserStore, type BrowserStore } from '../stores/browser-store';

let mute = false;
let received = false;
let chromeGuardUntil = 0;
let liveAddressDraft: string | null = null;

/** Typing stays out of the saved store. The overlay still needs the current text. */
export function setLiveAddressDraft(value: string | null): void {
  liveAddressDraft = value;
}

export function addressTyping(): boolean {
  return liveAddressDraft !== null;
}

/** The click that opens a toolbar panel also asks the window to dismiss it. */
export function guardChromeDismiss(ms = 500): void {
  chromeGuardUntil = Date.now() + ms;
}

export function chromeDismissGuarded(): boolean {
  return Date.now() < chromeGuardUntil;
}

/** Menus that must sync even while the address bar is focused/typing. */
export function chromeUiBusy(state: BrowserStore): boolean {
  return Boolean(
    state.commandPaletteOpen ||
      state.browserPanel ||
      state.tabMenu ||
      state.pageMenu ||
      state.extensionsMenu ||
      state.adblockMenu ||
      state.bookmarkMenu ||
      state.omnibox ||
      state.quote ||
      state.siteInfo ||
      state.domainCheck,
  );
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
    addressDraft: liveAddressDraft ?? state.addressDraft,
    pageZoom: state.pageZoom,
    tabMenu: state.tabMenu,
    pageMenu: state.pageMenu,
    extensionsMenu: state.extensionsMenu,
    adblockMenu: state.adblockMenu,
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

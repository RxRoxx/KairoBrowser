import { isHomeUrl, type TabMenuCommand, type TabState } from '../../shared/types';
import { isIncognitoWindow } from '../incognito';
import { focusNewTabSearch } from './focus-address';
import { getApi } from './ipc';
import { useBrowserStore } from '../stores/browser-store';

export function siteOrigin(url: string | null | undefined): string | null {
  if (!url || isHomeUrl(url)) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function tabIsMuted(tab: TabState, mutedOrigins: string[]): boolean {
  const origin = siteOrigin(tab.url);
  return Boolean(tab.muted) || (origin != null && mutedOrigins.includes(origin));
}

export function tabMenuState(tabs: TabState[], tab: TabState, mutedOrigins: string[]) {
  const index = tabs.findIndex((item) => item.id === tab.id);
  const unpinned = (item: TabState) => !item.pinned && item.id !== tab.id;
  return {
    canCopy: !isHomeUrl(tab.url),
    canMuteSite: siteOrigin(tab.url) != null,
    canCloseOthers: tabs.some(unpinned),
    canCloseAbove: tabs.slice(0, Math.max(0, index)).some((item) => !item.pinned),
    canCloseBelow: tabs.slice(index + 1).some((item) => !item.pinned),
    canHibernate: tabs.some((item) => item.id !== tab.id),
    canHibernateThis: !tab.hibernated && !isHomeUrl(tab.url),
    pinned: Boolean(tab.pinned),
    tabMuted: tabIsMuted(tab, mutedOrigins),
    siteMuted: (() => {
      const origin = siteOrigin(tab.url);
      return origin != null && mutedOrigins.includes(origin);
    })(),
  };
}

export async function runTabCommand(tabId: string, command: TabMenuCommand): Promise<void> {
  const store = useBrowserStore.getState();
  const ws = store.workspaces[store.activeWorkspaceId];
  const tab = ws.tabs.find((item) => item.id === tabId);
  store.setTabMenu(null);
  if (!tab) return;

  if (command === 'new-below') {
    const created = store.insertTabAfter(tabId);
    if (created && isHomeUrl(created.url)) focusNewTabSearch(true);
    return;
  }
  if (command === 'split') {
    store.splitBeside(tabId);
    return;
  }
  if (command === 'group') {
    store.assignNewGroup(tabId);
    return;
  }
  if (command === 'duplicate') {
    store.insertTabAfter(tabId, {
      url: tab.url,
      title: tab.title,
      favicon: tab.favicon,
    });
    return;
  }
  if (command === 'pin') {
    store.togglePinned(tabId);
    return;
  }
  if (command === 'mute-tab') {
    store.toggleTabMuted(tabId);
    return;
  }
  if (command === 'mute-site') {
    const origin = siteOrigin(tab.url);
    if (origin) store.toggleOriginMuted(origin);
    return;
  }
  if (command === 'hibernate') {
    store.hibernateTab(tabId);
    return;
  }
  if (command === 'hibernate-others') {
    store.hibernateOthers(tabId);
    return;
  }
  if (command === 'close') {
    store.closeTab(tabId);
    return;
  }
  if (command === 'close-others') {
    store.closeTabRange(tabId, 'other');
    return;
  }
  if (command === 'close-above') {
    store.closeTabRange(tabId, 'above');
    return;
  }
  if (command === 'close-below') {
    store.closeTabRange(tabId, 'below');
    return;
  }
  if (command === 'copy-url') {
    if (!isHomeUrl(tab.url)) await navigator.clipboard.writeText(tab.url);
    return;
  }
  if (command === 'reload') {
    if (tab.hibernated) {
      store.updateTab(tabId, { hibernated: false });
      store.setActiveTab(tabId);
      return;
    }
    if (!isHomeUrl(tab.url)) {
      store.updateTab(tabId, { isLoading: true });
      await getApi().reload(tabId);
    }
    return;
  }
  if (command === 'move-other') {
    const moved = await getApi().moveTabToWindow({ url: tab.url, title: tab.title });
    if (moved) store.closeTab(tabId);
    return;
  }
  if (command === 'move-window') {
    const url = isHomeUrl(tab.url) ? undefined : tab.url;
    await getApi().openWindow(isIncognitoWindow(), url);
    store.closeTab(tabId);
  }
}

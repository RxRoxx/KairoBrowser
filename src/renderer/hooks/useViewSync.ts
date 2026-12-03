import { useEffect, useRef, useState } from 'react';
import { isShellUrl, type ContentBounds, type SplitLayout } from '../../shared/types';
import { isIncognitoWindow } from '../incognito';
import { siteOrigin, tabIsMuted } from '../services/tab-actions';
import { getApi, isElectron } from '../services/ipc';
import { useBrowserStore } from '../stores/browser-store';

let latestBounds: ContentBounds = { x: 0, y: 0, width: 0, height: 0 };

/** Drop the page view before React paints the new tab, so Home shows at once. */
export function hideGuestPages(): void {
  if (!isElectron() || latestBounds.width < 10) return;
  const state = useBrowserStore.getState();
  const ws = state.workspaces[state.activeWorkspaceId];
  const primary = ws.tabs.find((tab) => tab.id === ws.activeTabId) ?? null;
  const secondary =
    ws.splitEnabled && ws.secondaryTabId
      ? (ws.tabs.find((tab) => tab.id === ws.secondaryTabId) ?? null)
      : null;
  const showSecondary = Boolean(secondary && !isShellUrl(secondary.url));
  const layout: SplitLayout = {
    enabled: showSecondary,
    primaryTabId: primary && !isShellUrl(primary.url) ? primary.id : null,
    secondaryTabId: showSecondary && secondary ? secondary.id : null,
    ratio: ws.splitRatio,
    bounds: latestBounds,
  };
  void getApi().setLayout(layout);
}

export function useViewSync(bounds: ContentBounds) {
  latestBounds = bounds;
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const updateTab = useBrowserStore((s) => s.updateTab);
  const addHistory = useBrowserStore((s) => s.addHistory);
  const addTab = useBrowserStore((s) => s.addTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const setActiveTab = useBrowserStore((s) => s.setActiveTab);
  const setAddressDraft = useBrowserStore((s) => s.setAddressDraft);
  const toSession = useBrowserStore((s) => s.toSession);
  const mutedOrigins = useBrowserStore((s) => s.mutedOrigins);

  const knownTabs = useRef(new Set<string>());
  const playing = useRef(new Set<string>());
  const warmUntil = useRef(new Map<string, number>());
  const showing = useRef<string[]>([]);
  const [sweep, setSweep] = useState(0);
  const ws = workspaces[activeWorkspaceId];
  const electron = isElectron();

  // A tab that just left the screen stays loaded for a short while, then its
  // process is dropped. The tab, its address and its title stay in the bar.
  useEffect(() => {
    if (!electron) return;
    const next: string[] = [];
    if (ws.activeTabId) next.push(ws.activeTabId);
    if (ws.splitEnabled && ws.secondaryTabId) next.push(ws.secondaryTabId);
    const until = Date.now() + 30_000;
    let arm = false;
    for (const id of showing.current) {
      if (!next.includes(id)) {
        warmUntil.current.set(id, until);
        arm = true;
      }
    }
    showing.current = next;
    if (!arm) return;
    const timer = window.setTimeout(() => setSweep((value) => value + 1), 30_000);
    return () => window.clearTimeout(timer);
  }, [electron, ws.activeTabId, ws.secondaryTabId, ws.splitEnabled]);

  // Create / destroy WebContentsViews to match store tabs
  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    const state = useBrowserStore.getState();
    const activeId = state.activeWorkspaceId;
    const visible = new Set<string>();
    const activeWs = state.workspaces[activeId];
    if (activeWs.activeTabId) visible.add(activeWs.activeTabId);
    if (activeWs.splitEnabled && activeWs.secondaryTabId) visible.add(activeWs.secondaryTabId);
    const now = Date.now();
    let changed = false;
    const nextWorkspaces = { ...state.workspaces };
    for (const id of Object.keys(nextWorkspaces) as Array<keyof typeof nextWorkspaces>) {
      const workspace = nextWorkspaces[id];
      let local = false;
      const tabs = workspace.tabs.map((tab) => {
        if (playing.current.has(tab.id)) {
          if (!tab.hibernated) return tab;
          local = true;
          changed = true;
          return { ...tab, hibernated: false };
        }
        if (tab.hibernated || tab.pinned || isShellUrl(tab.url)) return tab;
        const onScreen = id === activeId && visible.has(tab.id);
        const warm = (warmUntil.current.get(tab.id) ?? 0) > now;
        if (onScreen || warm) return tab;
        local = true;
        changed = true;
        return { ...tab, hibernated: true };
      });
      if (local) nextWorkspaces[id] = { ...workspace, tabs };
    }
    if (changed) useBrowserStore.setState({ workspaces: nextWorkspaces });

    const live = useBrowserStore.getState();
    const allTabIds = new Set<string>();

    for (const workspace of Object.values(live.workspaces)) {
      for (const tab of workspace.tabs) {
        allTabIds.add(tab.id);
        if (tab.hibernated || isShellUrl(tab.url)) {
          if (knownTabs.current.has(tab.id)) {
            knownTabs.current.delete(tab.id);
            void api.destroyTab(tab.id);
          }
          continue;
        }
        if (!knownTabs.current.has(tab.id)) {
          knownTabs.current.add(tab.id);
          const muted = tabIsMuted(tab, live.mutedOrigins);
          void api.createTab(tab.id, tab.url).then(() => {
            if (muted) void api.setAudioMuted(tab.id, true);
          });
        }
      }
    }

    for (const id of [...knownTabs.current]) {
      if (!allTabIds.has(id)) {
        knownTabs.current.delete(id);
        void api.destroyTab(id);
      }
    }
  }, [electron, sweep, workspaces]);

  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    for (const workspace of Object.values(useBrowserStore.getState().workspaces)) {
      for (const tab of workspace.tabs) {
        if (tab.hibernated || isShellUrl(tab.url) || !siteOrigin(tab.url)) continue;
        void api.setAudioMuted(tab.id, tabIsMuted(tab, mutedOrigins));
      }
    }
  }, [electron, mutedOrigins, workspaces]);

  // Push layout for active workspace. The page view stays attached while menus are open.
  useEffect(() => {
    if (!electron) return;
    if (bounds.width < 10 || bounds.height < 10) return;
    const api = getApi();
    const primary = ws.tabs.find((t) => t.id === ws.activeTabId && !t.hibernated) ?? null;
    const secondary =
      ws.splitEnabled && ws.secondaryTabId
        ? (ws.tabs.find((t) => t.id === ws.secondaryTabId && !t.hibernated) ?? null)
        : null;
    const split = Boolean(ws.splitEnabled && secondary);
    void api.setLayout({
      enabled: split,
      primaryTabId: primary && !isShellUrl(primary.url) ? primary.id : null,
      secondaryTabId: secondary && !isShellUrl(secondary.url) ? secondary.id : null,
      ratio: ws.splitRatio,
      bounds,
    });
  }, [
    bounds,
    electron,
    ws.activeTabId,
    ws.secondaryTabId,
    ws.splitEnabled,
    ws.splitRatio,
    ws.tabs,
    activeWorkspaceId,
  ]);

  // Listen for main-process tab updates
  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    const unsubTab = api.onTabUpdated((event) => {
      const current = Object.values(useBrowserStore.getState().workspaces)
        .flatMap((workspace) => workspace.tabs)
        .find((tab) => tab.id === event.tabId);
      if (current && isShellUrl(current.url)) return;

      if (event.playing) playing.current.add(event.tabId);
      else if (playing.current.delete(event.tabId)) setSweep((value) => value + 1);

      updateTab(event.tabId, {
        url: event.url,
        title: event.title,
        favicon: event.favicon,
        isLoading: event.isLoading,
        canGoBack: event.canGoBack,
        canGoForward: event.canGoForward,
      });

      const active = useBrowserStore.getState().getActiveTab();
      if (active?.id === event.tabId && !event.isLoading) {
        setAddressDraft(event.url);
        if (!isIncognitoWindow() && event.url && event.url !== 'about:blank') {
          addHistory(event.title, event.url, event.favicon);
        }
      }
    });

    const unsubNew = api.onNewWindowRequest((url) => {
      const tab = addTab(url);
      setActiveTab(tab.id);
      setAddressDraft(url);
    });
    const unsubClose = api.onExtensionCloseTab((tabId) => {
      closeTab(tabId);
    });

    return () => {
      unsubTab();
      unsubNew();
      unsubClose();
    };
  }, [
    addHistory,
    addTab,
    closeTab,
    electron,
    setActiveTab,
    setAddressDraft,
    updateTab,
  ]);

  // Persist session to disk periodically
  useEffect(() => {
    if (!electron || isIncognitoWindow()) return;
    const api = getApi();
    const timer = window.setInterval(() => {
      void api.saveSession(toSession());
    }, 15000);
    return () => window.clearInterval(timer);
  }, [electron, toSession]);

  // Save on unload
  useEffect(() => {
    if (!electron || isIncognitoWindow()) return;
    const api = getApi();
    const save = () => {
      void api.saveSession(useBrowserStore.getState().toSession());
    };
    window.addEventListener('beforeunload', save);
    return () => window.removeEventListener('beforeunload', save);
  }, [electron]);
}

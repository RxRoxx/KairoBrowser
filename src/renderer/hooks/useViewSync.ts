import { useEffect, useRef } from 'react';
import { isShellUrl, type ContentBounds } from '../../shared/types';
import { isIncognitoWindow } from '../incognito';
import { siteOrigin, tabIsMuted } from '../services/tab-actions';
import { getApi, isElectron } from '../services/ipc';
import { useBrowserStore } from '../stores/browser-store';

export function useViewSync(bounds: ContentBounds) {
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
  const ws = workspaces[activeWorkspaceId];
  const electron = isElectron();

  // Create / destroy WebContentsViews to match store tabs
  useEffect(() => {
    if (!electron) return;
    const api = getApi();
    const allTabIds = new Set<string>();

    for (const workspace of Object.values(workspaces)) {
      for (const tab of workspace.tabs) {
        allTabIds.add(tab.id);
        if (tab.hibernated) {
          if (knownTabs.current.has(tab.id)) {
            knownTabs.current.delete(tab.id);
            void api.destroyTab(tab.id);
          }
          continue;
        }
        if (!knownTabs.current.has(tab.id)) {
          knownTabs.current.add(tab.id);
          const muted = tabIsMuted(tab, useBrowserStore.getState().mutedOrigins);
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
  }, [electron, workspaces]);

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

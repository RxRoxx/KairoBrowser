import { useEffect, useState } from 'react';
import type { SidebarSnapshot } from '../../../shared/types';
import { getApi } from '../../services/ipc';
import { Sidebar } from './Sidebar';

/** Sidebar painted in its own view, above the page, so the page bounds stay put. */
export function SidebarPanel() {
  const [snapshot, setSnapshot] = useState<SidebarSnapshot | null>(null);

  useEffect(() => {
    const nodes = [document.documentElement, document.body, document.getElementById('root')];
    for (const node of nodes) {
      if (node instanceof HTMLElement) node.style.background = 'transparent';
    }
  }, []);

  useEffect(() => {
    const api = getApi();
    const unsub = api.onSidebarState(setSnapshot);
    api.sendSidebarAction({ type: 'hello' });
    return unsub;
  }, []);

  useEffect(() => {
    const api = getApi();
    let past = false;
    const onMove = (event: MouseEvent) => {
      const next = event.clientX > 296;
      if (!next) {
        past = false;
        return;
      }
      if (past) return;
      past = true;
      api.sendSidebarAction({ type: 'leave' });
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  if (!snapshot) {
    return <div className="h-full bg-surface-1" />;
  }

  const api = getApi();
  return (
    <Sidebar
      floating
      expanded
      workspaces={snapshot.workspaces}
      activeWorkspaceId={snapshot.activeWorkspaceId}
      walletOpen={Boolean(snapshot.sidebarWallet)}
      transparent={snapshot.sidebarTransparent !== false}
      cryptoPrices={snapshot.cryptoPrices !== false}
      onSetWorkspace={(id) =>
        api.sendSidebarAction({ type: 'set-workspace', id })
      }
      onNewTab={() => api.sendSidebarAction({ type: 'new-tab' })}
      onCloseTab={(id) => api.sendSidebarAction({ type: 'close-tab', id })}
      onSelectTab={(id) => api.sendSidebarAction({ type: 'select-tab', id })}
      favorites={snapshot.favorites ?? []}
      bookmarkGroups={snapshot.bookmarkGroups ?? []}
      onOpenBookmark={(url) => api.sendSidebarAction({ type: 'open-url', url })}
      onDeleteFavorite={(id) => api.sendSidebarAction({ type: 'delete-favorite', id })}
      onDeleteGroup={(id) => api.sendSidebarAction({ type: 'delete-group', id })}
      onRenameGroup={(id, name) => api.sendSidebarAction({ type: 'rename-group', id, name })}
      onMoveTab={(id, index) => api.sendSidebarAction({ type: 'move-tab', id, index })}
      onTabContext={(id, x, y) => api.sendSidebarAction({ type: 'tab-menu', id, x, y })}
      onMouseEnter={() => api.sendSidebarAction({ type: 'enter' })}
      onMouseLeave={() => api.sendSidebarAction({ type: 'leave' })}
    />
  );
}

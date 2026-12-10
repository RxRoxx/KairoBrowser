import { Shield, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdblockState } from '../../../shared/extensions';
import { getApi } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';

const EMPTY: AdblockState = {
  enabled: true,
  blocked: 0,
  pageBlocked: 0,
  pageHost: '',
  skipped: 0,
  ready: false,
};

function count(value: number): string {
  return value.toLocaleString('en-US');
}

export function AdblockPopup({
  x,
  y,
  placed = false,
  onClose,
}: {
  x: number;
  y: number;
  placed?: boolean;
  onClose: () => void;
}) {
  const [state, setState] = useState<AdblockState>(EMPTY);
  const pageUrl = useBrowserStore((s) => {
    const ws = s.workspaces[s.activeWorkspaceId];
    return ws?.tabs.find((tab) => tab.id === ws.activeTabId)?.url ?? '';
  });

  useEffect(() => {
    let alive = true;
    const tick = () => {
      void getApi().adblockState(pageUrl).then((next) => {
        if (alive) setState(next);
      });
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [pageUrl]);

  const toggle = () => {
    const next = !state.enabled;
    setState({ ...state, enabled: next });
    void getApi().setAdblockEnabled(next).then((saved) => {
      setState({ ...saved, pageBlocked: state.pageBlocked, pageHost: state.pageHost });
      return getApi().adblockState(pageUrl);
    }).then(setState);
  };

  const card = (
    <div data-adblock-popup className="w-[300px] border border-line bg-surface-1 text-ink shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
      <header className="flex h-12 items-center gap-2 px-4">
        <Shield size={16} strokeWidth={1.75} />
        <h2 className="min-w-0 flex-1 text-[15px] font-medium">KairoAdBlocker</h2>
        <button
          type="button"
          title="Close"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-soft hover:bg-white/10 hover:text-ink"
        >
          <X size={16} />
        </button>
      </header>
      <div className="px-4 pb-4">
        <p className="text-[28px] font-medium leading-none tabular-nums">{count(state.blocked)}</p>
        <p className="mt-1 text-[12px] text-ink-soft">ads blocked</p>
        <dl className="mt-4 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-soft">This page</dt>
            <dd className="tabular-nums">{state.pageHost ? count(state.pageBlocked) : '—'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-soft">YouTube skipped</dt>
            <dd className="tabular-nums">{count(state.skipped)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-soft">Lists</dt>
            <dd>{state.ready ? 'Ready' : 'Loading'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-soft">Protection</dt>
            <dd>{state.enabled ? 'On' : 'Off'}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[12px] leading-snug text-ink-soft">
          Ads on sites and ads at the start of YouTube videos.
        </p>
        <button
          type="button"
          onClick={toggle}
          className="mt-4 h-9 w-full rounded-md bg-white/10 text-[13px] hover:bg-white/15"
        >
          {state.enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
    </div>
  );

  if (placed) return card;

  const openAbove = y > window.innerHeight / 2;
  return createPortal(
    <div
      className="fixed z-[90]"
      style={
        openAbove
          ? { left: Math.max(8, x), bottom: Math.max(8, window.innerHeight - y) }
          : { left: Math.max(8, x), top: Math.max(8, y) }
      }
      data-menu-panel
    >
      {card}
    </div>,
    document.body,
  );
}

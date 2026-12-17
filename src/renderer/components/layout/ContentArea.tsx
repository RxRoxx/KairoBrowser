import { useEffect, useMemo, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { EXTENSIONS_URL, isShellUrl, isSiteSettingsUrl, paneBounds, type ContentBounds } from '../../../shared/types';
import { useContentBounds } from '../../hooks/useContentBounds';
import { useViewSync } from '../../hooks/useViewSync';
import { getApi, isElectron } from '../../services/ipc';
import { useBrowserStore } from '../../stores/browser-store';
import { ExtensionsPage } from '../menu/ExtensionsPage';
import { SiteSettingsPage } from '../menu/SiteSettingsPage';
import { HomePage } from './HomePage';
import { WebPanel } from './WebPanel';

function ShellPage({ url, onNavigate }: { url: string; onNavigate?: (url: string) => void }) {
  if (url === EXTENSIONS_URL) return <ExtensionsPage />;
  if (isSiteSettingsUrl(url)) return <SiteSettingsPage url={url} onBack={onNavigate} />;
  return <HomePage onNavigate={onNavigate} />;
}

/**
 * Scale the page from the top left, but lay it out larger or smaller first
 * so the homepage still covers the whole pane. CSS zoom alone shrinks the box
 * and leaves the theme color showing around it.
 */
function zoomFill(zoom: number, width: number, height: number): CSSProperties {
  const scale = zoom > 0 ? zoom : 1;
  return {
    width: width > 0 ? width / scale : `${100 / scale}%`,
    height: height > 0 ? height / scale : `${100 / scale}%`,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
  };
}

export function ContentArea({
  leftInset = 0,
  onNavigate,
}: {
  leftInset?: number;
  onNavigate?: (url: string) => void;
}) {
  const electron = isElectron();
  const { ref, bounds } = useContentBounds<HTMLDivElement>();
  const viewBounds = useMemo(
    () => ({
      x: bounds.x + leftInset,
      y: bounds.y,
      width: Math.max(0, bounds.width - leftInset),
      height: bounds.height,
    }),
    [bounds, leftInset],
  );
  useViewSync(viewBounds);

  const pageZoom = useBrowserStore((s) => s.pageZoom);
  const pageHold = useBrowserStore((s) => s.pageHold);
  const ws = useBrowserStore((s) => s.getActiveWorkspace());
  const primary = ws.tabs.find((t) => t.id === ws.activeTabId) ?? null;
  const secondary =
    ws.splitEnabled && ws.secondaryTabId
      ? (ws.tabs.find((t) => t.id === ws.secondaryTabId) ?? null)
      : null;

  const primaryShell = primary ? isShellUrl(primary.url) : false;
  const secondaryShell = secondary ? isShellUrl(secondary.url) : false;

  if (!electron) {
    if (!primary) {
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-surface-0 text-ink-faint">
          Sem tabs abertas
        </div>
      );
    }

    if (ws.splitEnabled && secondary) {
      return (
        <div className="flex min-h-0 flex-1 overflow-hidden bg-surface-0">
          <div
            className="relative min-h-0 min-w-0 overflow-hidden"
            style={{ width: `${ws.splitRatio * 100}%` }}
          >
            <div className="absolute left-0 top-0" style={zoomFill(pageZoom, 0, 0)}>
              {primaryShell ? <ShellPage url={primary.url} onNavigate={onNavigate} /> : <WebPanel tab={primary} />}
            </div>
          </div>
          <SplitDivider />
          <div
            className="relative min-h-0 min-w-0 overflow-hidden"
            style={{ width: `${(1 - ws.splitRatio) * 100}%` }}
          >
            <div className="absolute left-0 top-0" style={zoomFill(pageZoom, 0, 0)}>
              {secondaryShell ? (
                <ShellPage url={secondary.url} onNavigate={onNavigate} />
              ) : (
                <WebPanel tab={secondary} />
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="relative min-h-0 flex-1 overflow-hidden bg-surface-0">
        <div className="absolute left-0 top-0" style={zoomFill(pageZoom, 0, 0)}>
          {primaryShell ? <ShellPage url={primary.url} onNavigate={onNavigate} /> : <WebPanel tab={primary} />}
        </div>
      </div>
    );
  }

  const host: ContentBounds = {
    x: 0,
    y: 0,
    width: bounds.width,
    height: bounds.height,
  };
  const split = Boolean(ws.splitEnabled && secondary);
  useEffect(() => {
    if (!electron || !split) return;
    return getApi().onSplitDragPoint((point) => {
      if (bounds.width < 10) return;
      useBrowserStore.getState().setSplitRatio((point.x - bounds.x) / bounds.width);
      if (point.up) getApi().armSplitDrag(false);
    });
  }, [bounds.width, bounds.x, electron, split]);
  const leftPane = paneBounds(
    { x: 0, y: 0, width: bounds.width, height: bounds.height },
    'left',
    ws.splitRatio,
  );
  const shellPanes: Array<'full' | 'left' | 'right'> = [];
  if (split) {
    if (primaryShell) shellPanes.push('left');
    if (secondaryShell) shellPanes.push('right');
  } else if (primaryShell) shellPanes.push('full');

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-surface-0">
      <div
        ref={ref}
        className="absolute inset-0"
        // WebContentsView paints above this empty host region.
      />
      {split && bounds.width > 10 && (
        <SplitDivider
          className="absolute z-30"
          style={{ left: leftPane.width, top: 0, height: '100%' }}
        />
      )}
      {pageHold.map((shot) => {
        const rect = paneBounds(host, shot.side, ws.splitRatio);
        return (
          <img
            key={shot.side}
            alt=""
            src={shot.url}
            data-page-hold=""
            className="pointer-events-none absolute z-0"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width || '100%',
              height: rect.height || '100%',
              objectFit: 'fill',
            }}
          />
        );
      })}
      {/* Only mount Home when a shell pane needs it — keep artwork out of site tabs. */}
      {shellPanes.map((side) => {
        const rect = paneBounds(host, side, ws.splitRatio);
        const url = side === 'right' ? secondary?.url : primary?.url;
        if (!url) return null;
        return (
          <div
            key={side}
            className="absolute z-10"
            style={{
              left: rect.x,
              top: rect.y,
              ...zoomFill(pageZoom, rect.width, rect.height),
            }}
          >
            <ShellPage url={url} onNavigate={onNavigate} />
          </div>
        );
      })}
      {!ws.activeTabId && (
        <div className="absolute inset-0 flex items-center justify-center text-ink-faint">
          Sem tabs abertas
        </div>
      )}
    </div>
  );
}

function SplitDivider({ className = '', style }: { className?: string; style?: CSSProperties }) {
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const host = event.currentTarget.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const apply = (clientX: number) => {
      if (rect.width < 10) return;
      useBrowserStore.getState().setSplitRatio((clientX - rect.left) / rect.width);
    };
    apply(event.clientX);
    const electron = isElectron();
    if (electron) getApi().armSplitDrag(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pages forward the pointer while the drag stays armed.
    }
    const move = (ev: PointerEvent) => apply(ev.clientX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (electron) getApi().armSplitDrag(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize. Double-click to close the split."
      className={`flex h-full w-[6px] shrink-0 cursor-col-resize items-center justify-center bg-white/10 ${className}`}
      style={style}
      onPointerDown={onPointerDown}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        useBrowserStore.getState().toggleSplit();
      }}
    >
      <span className="pointer-events-none h-10 w-[2px] rounded-full bg-white/70" />
    </div>
  );
}

import { useMemo, type CSSProperties } from 'react';
import { EXTENSIONS_URL, isHomeUrl, isShellUrl, isSiteSettingsUrl, paneBounds, type ContentBounds } from '../../../shared/types';
import { useContentBounds } from '../../hooks/useContentBounds';
import { useViewSync } from '../../hooks/useViewSync';
import { isElectron } from '../../services/ipc';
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
            className="relative min-h-0 min-w-0 overflow-hidden border-r border-line"
            style={{ width: `${ws.splitRatio * 100}%` }}
          >
            <div className="absolute left-0 top-0" style={zoomFill(pageZoom, 0, 0)}>
              {primaryShell ? <ShellPage url={primary.url} onNavigate={onNavigate} /> : <WebPanel tab={primary} />}
            </div>
          </div>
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
  const homeFull = !split && primaryShell && isHomeUrl(primary?.url);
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
      <div
        className={split ? 'hidden' : 'absolute z-10'}
        style={{ left: 0, top: 0, ...zoomFill(pageZoom, host.width || bounds.width, host.height || bounds.height) }}
      >
        <HomePage onNavigate={onNavigate} showArtwork={homeFull} />
      </div>
      {shellPanes.map((side) => {
        const rect = paneBounds(host, side, ws.splitRatio);
        const url = side === 'right' ? secondary?.url : primary?.url;
        if (!url || (side === 'full' && isHomeUrl(url))) return null;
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
            <ShellPage url={url || ''} onNavigate={onNavigate} />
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

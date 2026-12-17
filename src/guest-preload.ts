import { ipcRenderer } from 'electron';
import { IpcChannels } from './shared/channels';
import type { ExtensionCatalog } from './shared/extensions';
import type { SidebarEdgePhase } from './shared/types';

const EDGE_PX = 4;
const CLEAR_PX = 280;

let zone: 'edge' | 'band' | 'page' | null = null;
let splitDrag = false;

ipcRenderer.on(IpcChannels.SPLIT_DRAG, (_event, active: boolean) => {
  splitDrag = Boolean(active);
});

function forwardSplitPointer(event: PointerEvent, up: boolean): void {
  if (!splitDrag) return;
  ipcRenderer.send(IpcChannels.SPLIT_DRAG_POINT, { x: event.clientX, y: event.clientY, up });
}

window.addEventListener('pointermove', (event) => forwardSplitPointer(event, false), true);
window.addEventListener('pointerup', (event) => forwardSplitPointer(event, true), true);
window.addEventListener('pointercancel', (event) => forwardSplitPointer(event, true), true);

function phaseFor(x: number): 'edge' | 'band' | 'page' {
  if (x <= EDGE_PX) return 'edge';
  if (x >= CLEAR_PX) return 'page';
  return 'band';
}

const storeJobs = new Map<number, Promise<void>>();

function onWebStore(): boolean {
  const host = location.hostname.replace(/^www\./, '');
  return host === 'chromewebstore.google.com' || host === 'chrome.google.com';
}

async function runStoreRequest(requestId: number, op: string, extensionId: string): Promise<void> {
  const catalog = (await ipcRenderer.invoke(IpcChannels.LIST_EXTENSIONS)) as ExtensionCatalog;
  const items = catalog?.items ?? [];
  const found = items.find((item) => item.storeId === extensionId || item.id === extensionId);
  const reply = (payload: { ok: boolean; status: string; error?: string }) => {
    window.postMessage({ source: 'kairo-store-result', id: requestId, ...payload }, '*');
  };
  if (op === 'status') {
    reply({
      ok: true,
      status: !found ? 'installable' : found.enabled ? 'installed' : 'disabled',
    });
    return;
  }
  if (op === 'remove') {
    if (found?.id) {
      const result = (await ipcRenderer.invoke(IpcChannels.REMOVE_EXTENSION, found.id)) as { ok?: boolean; error?: string };
      reply({ ok: Boolean(result?.ok), status: 'installable', error: result?.error });
    } else {
      reply({ ok: true, status: 'installable' });
    }
    return;
  }
  const result = (await ipcRenderer.invoke(IpcChannels.INSTALL_EXTENSION, extensionId)) as { ok?: boolean; error?: string };
  reply({
    ok: Boolean(result?.ok),
    status: result?.ok ? 'installed' : 'installable',
    error: result?.error,
  });
}

window.addEventListener('message', (event) => {
  if (!onWebStore() || event.origin !== location.origin) return;
  const data = event.data as { source?: string; id?: number; op?: string; extensionId?: string } | null;
  if (!data || data.source !== 'kairo-store' || typeof data.id !== 'number') return;
  if (data.op !== 'status' && data.op !== 'install' && data.op !== 'remove') return;
  if (typeof data.extensionId !== 'string' || !/^[a-p]{32}$/i.test(data.extensionId)) return;
  const requestId = data.id;
  if (storeJobs.has(requestId)) return;
  const job = runStoreRequest(requestId, data.op, data.extensionId.toLowerCase()).catch((error: unknown) => {
    window.postMessage(
      {
        source: 'kairo-store-result',
        id: requestId,
        ok: false,
        status: 'installable',
        error: error instanceof Error ? error.message : 'Could not add that extension.',
      },
      '*',
    );
  });
  storeJobs.set(requestId, job);
  window.setTimeout(() => storeJobs.delete(requestId), 30_000);
});

function mediaLive(): boolean {
  const nodes = document.querySelectorAll('video, audio');
  for (const node of nodes) {
    if (!(node instanceof HTMLMediaElement)) continue;
    if (!node.paused && !node.ended && node.currentTime > 0.2) return true;
  }
  return false;
}

let mediaReported = false;
function reportMedia(): void {
  const live = mediaLive();
  if (live === mediaReported) return;
  mediaReported = live;
  ipcRenderer.send(IpcChannels.GUEST_MEDIA, live);
}

document.addEventListener(
  'play',
  () => {
    reportMedia();
    window.setTimeout(reportMedia, 500);
  },
  true,
);
document.addEventListener('pause', () => reportMedia(), true);
document.addEventListener('ended', () => reportMedia(), true);

document.addEventListener(
  'mousemove',
  (event) => {
    const next = phaseFor(event.clientX);
    if (next === zone) return;
    zone = next;
    const phase: SidebarEdgePhase | null =
      next === 'edge' ? 'enter' : next === 'page' ? 'away' : null;
    if (phase) ipcRenderer.send(IpcChannels.SIDEBAR_EDGE, phase);
  },
  { capture: true, passive: true },
);

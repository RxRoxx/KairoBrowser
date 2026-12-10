import { isHomeUrl } from '../../shared/types';
import { useBrowserStore, type PageHoldShot } from '../stores/browser-store';
import { getApi, isElectron } from './ipc';

let chromeEpoch = 0;

export function bumpChromeEpoch(): number {
  chromeEpoch += 1;
  return chromeEpoch;
}

export function currentChromeEpoch(): number {
  return chromeEpoch;
}

export async function freezePage(): Promise<void> {
  if (!isElectron()) return;
  try {
    const state = useBrowserStore.getState();
    if (state.pageHold.length > 0) return;
    const ws = state.getActiveWorkspace();
    const primary = ws.tabs.find((tab) => tab.id === ws.activeTabId) ?? null;
    const secondary =
      ws.splitEnabled && ws.secondaryTabId
        ? (ws.tabs.find((tab) => tab.id === ws.secondaryTabId) ?? null)
        : null;
    const split = Boolean(ws.splitEnabled && secondary);
    const shots: PageHoldShot[] = [];
    const api = getApi();
    if (primary && !isHomeUrl(primary.url)) {
      const url = await api.captureTab(primary.id);
      if (url) shots.push({ side: split ? 'left' : 'full', url });
    }
    if (secondary && !isHomeUrl(secondary.url)) {
      const url = await api.captureTab(secondary.id);
      if (url) shots.push({ side: 'right', url });
    }
    if (shots.length) useBrowserStore.getState().setPageHold(shots);
  } catch {
    // The page can stay without a still; the panel still has to open.
  }
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    let frames = 0;
    const finish = () => requestAnimationFrame(() => resolve());
    const check = () => {
      const img = document.querySelector('img[data-page-hold]');
      if (img instanceof HTMLImageElement) {
        if (!img.complete) {
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
          return;
        }
        finish();
        return;
      }
      frames += 1;
      if (frames > 8) {
        resolve();
        return;
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

export async function presentChrome(): Promise<void> {
  if (!isElectron()) return;
  // Hide guest views first so inline menus (bookmark/star, extensions, …) are
  // visible and clickable immediately. Waiting on the still left them under the page.
  try {
    await getApi().setChromeHold(true, bumpChromeEpoch());
  } catch {
    await getApi().setLayout({
      enabled: false,
      primaryTabId: null,
      secondaryTabId: null,
      ratio: 0.5,
      bounds: { x: 0, y: 0, width: 0, height: 0 },
    });
  }
  await freezePage();
  if (useBrowserStore.getState().pageHold.length > 0) await waitForPaint();
}

/** Undo presentChrome so guest pages paint again after an inline glass popup. */
export async function releaseChrome(): Promise<void> {
  useBrowserStore.getState().setPageHold([]);
  if (!isElectron()) return;
  try {
    await getApi().setChromeHold(false, bumpChromeEpoch());
  } catch {
    /* layout sync will restore bounds */
  }
}

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

function nextZoom(current: number, direction: 'in' | 'out' | 'reset'): number {
  if (direction === 'reset') return 1;
  const index = ZOOM_STEPS.findIndex((step) => step >= current - 0.01);
  const nextIndex =
    direction === 'in'
      ? Math.min(ZOOM_STEPS.length - 1, Math.max(0, index) + 1)
      : Math.max(0, (index < 0 ? ZOOM_STEPS.length : index) - 1);
  return ZOOM_STEPS[nextIndex] ?? 1;
}

function activePageId(): string | null {
  const tab = useBrowserStore.getState().getActiveTab();
  if (!tab || isHomeUrl(tab.url) || !isElectron()) return null;
  return tab.id;
}

export async function runZoom(
  action: 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'zoom-get',
): Promise<number> {
  const tabId = activePageId();
  if (tabId) {
    const factor = await getApi().pageCommand({ tabId, action });
    if (typeof factor === 'number') return factor;
  }
  const current = useBrowserStore.getState().pageZoom;
  if (action === 'zoom-get') return current;
  const direction = action === 'zoom-in' ? 'in' : action === 'zoom-out' ? 'out' : 'reset';
  const next = nextZoom(current, direction);
  useBrowserStore.getState().setPageZoom(next);
  return next;
}

export async function runPrint(): Promise<void> {
  const tabId = activePageId();
  if (tabId) {
    await getApi().pageCommand({ tabId, action: 'print' });
    return;
  }
  window.print();
}

export async function runSave(): Promise<void> {
  const tabId = activePageId();
  if (!tabId) return;
  await getApi().pageCommand({ tabId, action: 'save' });
}

export async function runDevtools(): Promise<void> {
  const tab = useBrowserStore.getState().getActiveTab();
  if (!isElectron()) return;
  await getApi().pageCommand({ tabId: tab?.id ?? null, action: 'devtools' });
}

export async function runFullscreen(): Promise<void> {
  if (isElectron()) {
    const tab = useBrowserStore.getState().getActiveTab();
    await getApi().pageCommand({ tabId: tab?.id ?? null, action: 'fullscreen' });
    return;
  }
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

let lastFind = '';

export function runFind(text: string, next = false, forward = true): void {
  if (text) lastFind = text;
  const query = text || lastFind;
  const tabId = activePageId();
  if (tabId) {
    void getApi().pageCommand({
      tabId,
      action: query ? 'find' : 'find-stop',
      text: query,
      findNext: next,
      forward,
    });
    return;
  }
  const finder = window as Window & { find?: (query: string) => boolean };
  if (!text) {
    window.getSelection()?.removeAllRanges();
    return;
  }
  finder.find?.(text);
}

export async function copyText(text: string): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    el.remove();
  }
}

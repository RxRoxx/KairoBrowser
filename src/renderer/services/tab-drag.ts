import {
  decodeTabDrag,
  encodeTabDrag,
  horizontalGesture,
  sidebarGesture,
  TAB_DRAG_MIME,
  type TabDragPayload,
  type TabGesture,
} from '../../shared/tab-drag';
import { getApi } from './ipc';

export {
  TAB_DRAG_MIME,
  decodeTabDrag,
  encodeTabDrag,
  horizontalGesture,
  sidebarGesture,
  type TabDragPayload,
  type TabGesture,
};

let cachedWindowId = 0;

export async function ensureWindowId(): Promise<number> {
  if (cachedWindowId) return cachedWindowId;
  cachedWindowId = await getApi().getWindowId();
  return cachedWindowId;
}

export function currentWindowId(): number {
  return cachedWindowId;
}

export function readTabDrag(transfer: DataTransfer | null): TabDragPayload | null {
  if (!transfer) return null;
  return decodeTabDrag(transfer.getData(TAB_DRAG_MIME));
}

export function writeTabDrag(
  transfer: DataTransfer,
  payload: Omit<TabDragPayload, 'windowId'> & { windowId?: number },
): void {
  const windowId = payload.windowId || cachedWindowId;
  const body = encodeTabDrag({ ...payload, windowId });
  transfer.effectAllowed = 'move';
  transfer.setData(TAB_DRAG_MIME, body);
  transfer.setData('text/plain', payload.title || payload.url || payload.tabId);
  if (payload.url && /^https?:\/\//i.test(payload.url)) {
    transfer.setData('text/uri-list', payload.url);
  }
}

export type TabPointerHover = { id: string; side: 'left' | 'right' };
export type TabPointerDelta = { dx: number; dy: number };

function tabUnderPoint(x: number, y: number, ignore: HTMLElement): { id: string; rect: DOMRect } | null {
  const previous = ignore.style.pointerEvents;
  ignore.style.pointerEvents = 'none';
  const hit = document.elementFromPoint(x, y);
  ignore.style.pointerEvents = previous;
  const row = hit instanceof Element ? hit.closest('[data-tab-id]') : null;
  if (!(row instanceof HTMLElement) || row === ignore) return null;
  const id = row.dataset.tabId;
  if (!id) return null;
  return { id, rect: row.getBoundingClientRect() };
}

/**
 * Follow the pointer instead of the native tab drag. On Linux the native drop
 * often never arrives, so releasing over another tab would not open a split.
 */
export function trackTabPointer(
  event: { button: number; clientX: number; clientY: number; pointerId: number; currentTarget: EventTarget | null },
  tabId: string,
  onHover: (hover: TabPointerHover | null) => void,
  onDrop: (hover: TabPointerHover | null, delta: TabPointerDelta) => void,
): void {
  if (event.button !== 0) return;
  const host = event.currentTarget;
  if (!(host instanceof HTMLElement)) return;
  const startX = event.clientX;
  const startY = event.clientY;
  let moved = false;
  try {
    host.setPointerCapture(event.pointerId);
  } catch {
    // The row can still follow window pointer events.
  }
  const hoverAt = (x: number, y: number): TabPointerHover | null => {
    const under = tabUnderPoint(x, y, host);
    if (!under || under.id === tabId) return null;
    const side = x < under.rect.left + under.rect.width / 2 ? 'left' : 'right';
    return { id: under.id, side };
  };
  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
    moved = true;
    onHover(hoverAt(ev.clientX, ev.clientY));
  };
  const up = (ev: PointerEvent) => {
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerup', up);
    host.removeEventListener('pointercancel', up);
    if (!moved) return;
    const hover = hoverAt(ev.clientX, ev.clientY);
    const rect = host.getBoundingClientRect();
    const inside =
      ev.clientX >= rect.left &&
      ev.clientX <= rect.right &&
      ev.clientY >= rect.top &&
      ev.clientY <= rect.bottom;
    onHover(null);
    const delta = { dx: ev.clientX - startX, dy: ev.clientY - startY };
    const pulled = Math.abs(delta.dy) >= 12 && Math.abs(delta.dy) > Math.abs(delta.dx);
    if (hover) onDrop(hover, delta);
    else if (!inside || pulled) onDrop(null, delta);
    const suppress = (click: MouseEvent) => {
      click.preventDefault();
      click.stopPropagation();
      window.removeEventListener('click', suppress, true);
    };
    window.addEventListener('click', suppress, true);
  };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
}

/** Hand the dragged tab to this window's shell and close it on the source. */
export async function acceptForeignTab(payload: TabDragPayload): Promise<boolean> {
  const localId = cachedWindowId || (await ensureWindowId());
  if (!payload.windowId || payload.windowId === localId) return false;
  return getApi().offerTabDrag({ ...payload, windowId: payload.windowId });
}

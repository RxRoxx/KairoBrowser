import {
  decodeTabDrag,
  encodeTabDrag,
  TAB_DRAG_MIME,
  type TabDragPayload,
} from '../../shared/tab-drag';
import { getApi } from './ipc';

export { TAB_DRAG_MIME, decodeTabDrag, encodeTabDrag, type TabDragPayload };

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

/** Hand the dragged tab to this window's shell and close it on the source. */
export async function acceptForeignTab(payload: TabDragPayload): Promise<boolean> {
  const localId = cachedWindowId || (await ensureWindowId());
  if (!payload.windowId || payload.windowId === localId) return false;
  return getApi().offerTabDrag({ ...payload, windowId: payload.windowId });
}

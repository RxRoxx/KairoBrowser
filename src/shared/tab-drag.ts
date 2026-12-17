export const TAB_DRAG_MIME = 'application/x-kairobrowser-tab';

export interface TabDragPayload {
  tabId: string;
  url: string;
  title: string;
  windowId: number;
  favicon?: string | null;
}

export function encodeTabDrag(payload: TabDragPayload): string {
  return JSON.stringify(payload);
}

export type TabGesture =
  | { kind: 'split'; side: 'left' | 'right' }
  | { kind: 'reorder'; after: boolean };

const EDGE = 0.22;

/** Dropping on a tab splits with it. The outer edges still reorder. */
export function horizontalGesture(clientX: number, rect: { left: number; width: number }): TabGesture {
  const ratio = rect.width <= 0 ? 0.5 : (clientX - rect.left) / rect.width;
  if (ratio < EDGE) return { kind: 'reorder', after: false };
  if (ratio > 1 - EDGE) return { kind: 'reorder', after: true };
  return { kind: 'split', side: ratio < 0.5 ? 'left' : 'right' };
}

/** Dropping on a sidebar tab splits with it. The top and bottom edges still reorder. */
export function sidebarGesture(
  clientX: number,
  clientY: number,
  rect: { left: number; width: number; top: number; height: number },
): TabGesture {
  const y = rect.height <= 0 ? 0.5 : (clientY - rect.top) / rect.height;
  if (y < EDGE) return { kind: 'reorder', after: false };
  if (y > 1 - EDGE) return { kind: 'reorder', after: true };
  const x = rect.width <= 0 ? 0.5 : (clientX - rect.left) / rect.width;
  return { kind: 'split', side: x < 0.5 ? 'left' : 'right' };
}

export function decodeTabDrag(raw: string | null | undefined): TabDragPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TabDragPayload>;
    if (typeof parsed.tabId !== 'string' || typeof parsed.windowId !== 'number') return null;
    return {
      tabId: parsed.tabId,
      url: typeof parsed.url === 'string' ? parsed.url : '',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      windowId: parsed.windowId,
      favicon: typeof parsed.favicon === 'string' ? parsed.favicon : null,
    };
  } catch {
    return null;
  }
}

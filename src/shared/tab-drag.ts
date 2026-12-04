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

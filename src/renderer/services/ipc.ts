import { fetchTokenSite } from '../../shared/domain-check';
import type { KairoBrowserApi } from '../../preload';
import type { SiteSecurity } from '../../shared/types';
import { siteOrigin } from '../../shared/types';

const stub: KairoBrowserApi = {
  createTab: async () => null,
  destroyTab: async () => undefined,
  navigate: async () => undefined,
  goBack: async () => undefined,
  goForward: async () => undefined,
  reload: async () => undefined,
  setAudioMuted: async () => undefined,
  stop: async () => undefined,
  setLayout: async () => undefined,
  armSplitDrag: () => undefined,
  onSplitDragPoint: () => () => undefined,
  captureTab: async () => null,
  setChromeHold: async () => undefined,
  focusTab: async () => undefined,
  openExternal: async () => undefined,
  tokenDescription: async () => null,
  tokenSite: (mint) => fetchTokenSite(mint),
  getTabState: async () => null,
  saveSession: async () => undefined,
  loadSession: async () => null,
  setSidebarOverlay: async (_visible, _width) => undefined,
  setSidebarHotExtra: async () => undefined,
  getDeviceAccent: async () => '#d09db0',
  setChromeColor: async (_surface0, _surface1, _frameInset, _transparent) => undefined,
  openWindow: async (incognito, openUrl) => {
    const url = new URL(window.location.href);
    if (incognito) {
      url.searchParams.set('incognito', '1');
      url.searchParams.delete('fresh');
      url.searchParams.delete('wid');
    } else {
      url.searchParams.delete('incognito');
      url.searchParams.set('fresh', '1');
      url.searchParams.set('wid', String(Date.now()));
    }
    if (openUrl) url.searchParams.set('open', openUrl);
    else url.searchParams.delete('open');
    window.open(url.toString(), '_blank', 'noopener,width=1200,height=800');
  },
  pageCommand: async (command) => {
    if (command.action === 'print') window.print();
    if (command.action === 'fullscreen') {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }
    if (command.action === 'find' && command.text) {
      (window as Window & { find?: (query: string) => boolean }).find?.(command.text);
    }
    if (command.action === 'find-stop' || (command.action === 'find' && !command.text)) {
      window.getSelection()?.removeAllRanges();
    }
    return undefined;
  },
  clearBrowsingData: async () => undefined,
  getSiteInfo: async (url): Promise<SiteSecurity | null> => {
    const origin = siteOrigin(url);
    if (!origin) return null;
    const parsed = new URL(origin);
    const secure = parsed.protocol === 'https:';
    return {
      origin,
      host: parsed.hostname,
      secure,
      protocol: parsed.protocol.replace(':', ''),
      issuer: '',
      subject: parsed.hostname,
      validTo: '',
      cookies: 0,
      bytes: 0,
    };
  },
  clearSiteData: async () => undefined,
  setSitePermissions: async () => undefined,
  listExtensions: async () => ({ items: [], pinNew: true }),
  adblockState: async () => ({ enabled: true, blocked: 0, pageBlocked: 0, pageHost: '', skipped: 0, ready: false }),
  setAdblockEnabled: async (enabled) => ({ enabled, blocked: 0, pageBlocked: 0, pageHost: '', skipped: 0, ready: false }),
  installExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  loadUnpackedExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  removeExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  setExtensionEnabled: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  setExtensionPinned: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  setPinNewExtensions: async () => ({ items: [], pinNew: true }),
  updateExtensions: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  packExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  inspectExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  openExtension: async () => ({ ok: false, error: 'Chrome extensions load in the desktop app.' }),
  closeExtensionPopup: async () => undefined,
  publishSidebarState: () => undefined,
  sendSidebarAction: () => undefined,
  placeChromeOverlay: async () => undefined,
  publishChromeState: () => undefined,
  sendChromeAction: () => undefined,
  onChromeState: () => () => undefined,
  onChromeAction: () => () => undefined,
  onChromeDismiss: () => () => undefined,
  onSidebarAction: () => () => undefined,
  onSidebarState: () => () => undefined,
  onSidebarEdge: () => () => undefined,
  onTabUpdated: () => () => undefined,
  onTabDiscarded: () => () => undefined,
  onDownloadUpdated: () => () => undefined,
  onNewWindowRequest: () => () => undefined,
  onPageMenu: () => () => undefined,
  runPageMenu: async () => undefined,
  onExtensionCloseTab: () => () => undefined,
  onShortcut: () => () => undefined,
  moveTabToWindow: async () => false,
  onTabMoved: () => () => undefined,
  getWindowId: async () => 0,
  offerTabDrag: async () => false,
  onTabDragClose: () => () => undefined,
  platform: 'linux',
};

export function getApi(): KairoBrowserApi {
  return window.kairoBrowser ?? stub;
}

export function isElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.kairoBrowser);
}

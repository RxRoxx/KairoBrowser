import { session, type Session, type WebContents } from 'electron';
import {
  choiceAllows,
  fingerprintProtected,
  notificationAllowed,
  popupsAllowed,
  siteChoice,
  thirdPartyAllowed,
} from './site-info';
import { siteOrigin } from '../shared/types';
import { chromeUserAgent, edgeUserAgent, firefoxUserAgent, isGoogleSignIn, isPinterest } from './webstore';

const ALLOWED_PERMISSIONS = new Set([
  'clipboard-read',
  'clipboard-sanitized-write',
  'notifications',
  'fullscreen',
  'pointerLock',
  'media',
  'storage-access',
]);

function isPageUrl(url: string): boolean {
  return (
    url === 'about:blank' ||
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('chrome-extension://')
  );
}

/** Public suffixes that need one extra label, so sibling hosts stay one site. */
const MULTI_LABEL_SUFFIX = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'ltd.uk', 'plc.uk', 'me.uk', 'net.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.br', 'com.pt', 'com.mx', 'com.ar', 'com.tr', 'com.pl', 'com.pe', 'co.nz', 'co.za', 'co.kr', 'com.tw', 'com.hk', 'com.sg', 'com.my', 'co.in', 'com.co',
  'github.io', 'gitlab.io', 'blogspot.com', 'wordpress.com', 'web.app', 'firebaseapp.com',
  'netlify.app', 'vercel.app', 'pages.dev', 'workers.dev', 'herokuapp.com',
  'azurewebsites.net', 'cloudfront.net', 'amazonaws.com', 'appspot.com', 'myshopify.com', 'wixsite.com', 'notion.site',
]);

function registrableDomain(hostname: string): string {
  const parts = hostname.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (parts.length <= 1) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (parts.length >= 3 && MULTI_LABEL_SUFFIX.has(last2)) return parts.slice(-3).join('.');
  if (parts.length >= 4 && MULTI_LABEL_SUFFIX.has(parts.slice(-3).join('.'))) return parts.slice(-4).join('.');
  return last2;
}

function sameSite(pageUrl: string, requestUrl: string): boolean {
  const page = siteOrigin(pageUrl);
  const request = siteOrigin(requestUrl);
  if (!page || !request) return true;
  try {
    return registrableDomain(new URL(page).hostname) === registrableDomain(new URL(request).hostname);
  } catch {
    return true;
  }
}

function dropCookieHeaders(headers: Record<string, string | string[] | undefined>, name: string): void {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) delete headers[key];
  }
}

const hardened = new WeakSet<Session>();

export function hardenSession(ses: Session = session.defaultSession): void {
  if (hardened.has(ses)) return;
  hardened.add(ses);
  ses.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (details, callback) => {
    const page = (details as { initiator?: string }).initiator || details.referrer;
    const blockThird =
      details.resourceType !== 'mainFrame' &&
      Boolean(page) &&
      !sameSite(page, details.url) &&
      !thirdPartyAllowed(ses, page);
    const send = (headers: Record<string, string>) => {
      if (blockThird) dropCookieHeaders(headers, 'cookie');
      callback({ requestHeaders: headers });
    };
    try {
      if (isGoogleSignIn(details.url) || isGoogleSignIn(details.referrer)) {
        const headers = { ...details.requestHeaders };
        for (const key of Object.keys(headers)) {
          const name = key.toLowerCase();
          if (name === 'user-agent' || name.startsWith('sec-ch-ua')) delete headers[key];
        }
        headers['User-Agent'] = firefoxUserAgent();
        callback({ requestHeaders: headers });
        return;
      }
      // Replacing the header map drops a websocket handshake and cancels a
      // main-frame redirect, which sends the tab back to the previous page.
      // The page agent already applies, so leave those requests untouched.
      if (
        details.resourceType === 'mainFrame' ||
        details.resourceType === 'webSocket' ||
        details.url.startsWith('ws:') ||
        details.url.startsWith('wss:')
      ) {
        callback({});
        return;
      }
      if (!fingerprintProtected(ses, details.url)) {
        send({ ...details.requestHeaders });
        return;
      }
      const edge = isPinterest(details.url) || isPinterest(details.referrer);
      const headers = { ...details.requestHeaders };
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === 'user-agent') delete headers[key];
      }
      // Leave sec-ch-ua alone. Replacing it with a Google Chrome brand while
      // the page still reports Chromium makes login checks reject the browser.
      headers['User-Agent'] = edge ? edgeUserAgent() : chromeUserAgent();
      send(headers);
    } catch {
      send({ ...details.requestHeaders });
    }
  });

  ses.webRequest.onHeadersReceived({ urls: ['*://*/*'] }, (details, callback) => {
    try {
      const page = (details as { initiator?: string }).initiator || details.referrer;
      const blockThird =
        details.resourceType !== 'mainFrame' &&
        Boolean(page) &&
        !sameSite(page, details.url) &&
        !thirdPartyAllowed(ses, page);
      if (!blockThird || !details.responseHeaders) {
        callback({});
        return;
      }
      const headers = { ...details.responseHeaders };
      dropCookieHeaders(headers, 'set-cookie');
      callback({ responseHeaders: headers });
    } catch {
      callback({});
    }
  });

  const granted = (permission: string, url: string, mediaTypes?: string[]) =>
    permissionGranted(ses, permission, url, mediaTypes);

  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details.requestingUrl || wc.getURL();
    const mediaTypes = 'mediaTypes' in details ? details.mediaTypes : undefined;
    callback(granted(permission, url, mediaTypes));
  });

  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    return granted(permission, requestingOrigin || wc?.getURL() || '');
  });

  ses.setDevicePermissionHandler((details) => {
    const key = details.deviceType;
    if (key !== 'hid' && key !== 'serial' && key !== 'usb') return false;
    return choiceAllows(siteChoice(ses, details.origin, key), false);
  });
}

function permissionGranted(ses: Session, permission: string, url: string, mediaTypes?: string[]): boolean {
  if (permission === 'notifications') return notificationAllowed(ses, url);
  if (permission === 'geolocation') return choiceAllows(siteChoice(ses, url, 'location'), false);
  if (permission === 'media') {
    const camera = choiceAllows(siteChoice(ses, url, 'camera'), true);
    const microphone = choiceAllows(siteChoice(ses, url, 'microphone'), true);
    const types = mediaTypes ?? [];
    const video = types.includes('video');
    const audio = types.includes('audio');
    if (video && !camera) return false;
    if (audio && !microphone) return false;
    if (!video && !audio) return camera && microphone;
    return true;
  }
  const mapped = PERMISSION_KEYS[permission];
  if (mapped) return choiceAllows(siteChoice(ses, url, mapped.id), mapped.fallback);
  return ALLOWED_PERMISSIONS.has(permission);
}

const PERMISSION_KEYS: Record<string, { id: string; fallback: boolean }> = {
  'clipboard-read': { id: 'clipboard', fallback: true },
  'clipboard-sanitized-write': { id: 'clipboard', fallback: true },
  midi: { id: 'midi', fallback: false },
  midiSysex: { id: 'midi', fallback: false },
  usb: { id: 'usb', fallback: false },
  serial: { id: 'serial', fallback: false },
  hid: { id: 'hid', fallback: false },
  'window-management': { id: 'window', fallback: false },
  'idle-detection': { id: 'device-use', fallback: false },
  fileSystem: { id: 'file', fallback: false },
  sensors: { id: 'motion', fallback: true },
  'background-sync': { id: 'background-sync', fallback: true },
  'periodic-background-sync': { id: 'background-sync', fallback: true },
  'payment-handler': { id: 'payment', fallback: true },
  'local-fonts': { id: 'fonts', fallback: false },
  'local-network': { id: 'local-network', fallback: false },
  'local-network-access': { id: 'local-network', fallback: false },
  'loopback-network': { id: 'local-network', fallback: false },
  vr: { id: 'vr', fallback: false },
  'hand-tracking': { id: 'ar', fallback: false },
  'web-app-installation': { id: 'web-app', fallback: false },
};

export function attachNavigationGuards(wc: WebContents): void {
  wc.setWindowOpenHandler(({ url }) => {
    if (!popupsAllowed(wc.session, wc.getURL())) return { action: 'deny' };
    if (isPageUrl(url)) return { action: 'allow' };
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (!isPageUrl(url)) event.preventDefault();
  });

  wc.on('will-redirect', (event, url) => {
    if (!isPageUrl(url)) event.preventDefault();
  });
}

export function getSecureWebPreferences(preloadPath: string, ses?: Session) {
  return {
    preload: preloadPath,
    session: ses,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
  };
}

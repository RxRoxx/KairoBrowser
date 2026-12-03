import { app, session, type Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const PRELOAD_ID = 'kairo-origin-hook';
const RPC_HOSTS = new Set([
  'api.mainnet-beta.solana.com',
  'solana-rpc.publicnode.com',
  'rpc.ankr.com',
]);

interface RegistryItem {
  path?: string;
  enabled?: boolean;
}

function originDirectory(): string | null {
  const registry = path.join(app.getPath('userData'), 'extensions', 'registry.json');
  try {
    const store = JSON.parse(fs.readFileSync(registry, 'utf8')) as { items?: RegistryItem[] };
    for (const item of store.items ?? []) {
      if (item.enabled === false || !item.path) continue;
      const manifestPath = path.join(item.path, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { name?: string };
      if (manifest.name === 'ORIGIN') return item.path;
    }
  } catch {
    return null;
  }
  return null;
}

function originExtensionId(ses: Session): string | null {
  const found = ses.extensions.getAllExtensions().find((item) => item.name === 'ORIGIN');
  return found?.id ?? null;
}

function allowedInitiator(ses: Session, initiator: string | undefined): boolean {
  if (!initiator) return false;
  try {
    const url = new URL(initiator);
    if (url.protocol === 'https:' && (url.hostname === 'gmgn.ai' || url.hostname.endsWith('.gmgn.ai'))) return true;
    if (url.protocol === 'chrome-extension:') {
      const id = originExtensionId(ses);
      return Boolean(id) && url.hostname === id;
    }
  } catch {
    return false;
  }
  return false;
}

function headerValue(headers: Record<string, string>, name: string): string {
  const key = Object.keys(headers).find((item) => item.toLowerCase() === name);
  return key ? headers[key] : '';
}

/** ORIGIN's declarativeNetRequest rule. Electron does not apply those rules. */
export function stripOriginRpcHeaders(
  ses: Session,
  details: { url: string; initiatorOrigin?: string },
  headers: Record<string, string>,
): void {
  let host = '';
  try {
    host = new URL(details.url).hostname;
  } catch {
    return;
  }
  if (!RPC_HOSTS.has(host)) return;
  const from =
    allowedInitiator(ses, details.initiatorOrigin) ||
    allowedInitiator(ses, headerValue(headers, 'origin')) ||
    allowedInitiator(ses, headerValue(headers, 'referer'));
  if (!from) return;
  for (const key of Object.keys(headers)) {
    const name = key.toLowerCase();
    if (name === 'origin' || name === 'referer') delete headers[key];
  }
}

const chained = new WeakSet<Session>();

type HeaderListener = (
  details: Electron.OnBeforeSendHeadersListenerDetails,
  callback: (response: Electron.BeforeSendResponse) => void,
) => void;

function patternMatches(pattern: string, url: string): boolean {
  if (pattern === '<all_urls>' || pattern === '*://*/*') return true;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const parts = /^(https?|\*):\/\/(\*\.[^/*]+|[^/*]+)(\/.*)$/.exec(pattern);
  if (!parts) return true;
  const [, scheme, host, pathName] = parts;
  if (scheme !== '*' && parsed.protocol !== `${scheme}:`) return false;
  if (host !== '*') {
    const bare = host.startsWith('*.') ? host.slice(2) : host;
    const named = parsed.hostname === bare || (host.startsWith('*.') && parsed.hostname.endsWith(`.${bare}`));
    if (!named) return false;
  }
  if (pathName === '/*') return true;
  const prefix = pathName.endsWith('*') ? pathName.slice(0, -1) : pathName;
  return parsed.pathname.startsWith(prefix);
}

/**
 * Electron keeps a single webRequest listener. An extension that registers
 * later would otherwise drop the ORIGIN header rule.
 */
export function installHeaderChain(ses: Session): void {
  if (chained.has(ses)) return;
  chained.add(ses);
  const native = ses.webRequest.onBeforeSendHeaders.bind(ses.webRequest);
  const listeners: Array<{ urls: string[]; listener: HeaderListener }> = [];
  native({ urls: ['<all_urls>'] }, (details, callback) => {
    const list = listeners.slice();
    const finish = (headers: Record<string, string>, dirty: boolean) => {
      const before = Object.keys(headers).length;
      stripOriginRpcHeaders(ses, details, headers);
      if (!dirty && Object.keys(headers).length === before) callback({});
      else callback({ requestHeaders: headers });
    };
    const step = (index: number, headers: Record<string, string>, dirty: boolean) => {
      if (index >= list.length) {
        finish(headers, dirty);
        return;
      }
      const item = list[index];
      if (!item.urls.some((pattern) => patternMatches(pattern, details.url))) {
        step(index + 1, headers, dirty);
        return;
      }
      let settled = false;
      try {
        item.listener({ ...details, requestHeaders: headers }, (response) => {
          if (settled) return;
          settled = true;
          if (response?.cancel) {
            callback({ cancel: true });
            return;
          }
          const next = response?.requestHeaders;
          if (next) {
            const flat: Record<string, string> = {};
            for (const [key, value] of Object.entries(next)) flat[key] = Array.isArray(value) ? value.join(', ') : value;
            step(index + 1, flat, true);
          } else step(index + 1, headers, dirty);
        });
      } catch {
        step(index + 1, headers, dirty);
      }
    };
    step(0, { ...details.requestHeaders }, false);
  });
  const request = ses.webRequest as unknown as {
    onBeforeSendHeaders: (filter: Electron.WebRequestFilter | null, listener?: HeaderListener | null) => void;
  };
  request.onBeforeSendHeaders = (filter, listener) => {
    if (!listener) return;
    listeners.push({ urls: filter?.urls?.length ? filter.urls : ['<all_urls>'], listener });
  };
}

const requestsChained = new WeakSet<Session>();
const responsesChained = new WeakSet<Session>();

type LooseDetails = { url: string; responseHeaders?: Record<string, string[]> };
type LooseResponse = { cancel?: boolean; redirectURL?: string; responseHeaders?: Record<string, string[]> };
type LooseListener = (details: LooseDetails, callback: (response: LooseResponse) => void) => void;

function installLooseChain(
  seen: WeakSet<Session>,
  ses: Session,
  bind: (filter: { urls: string[] }, listener: LooseListener) => void,
  assign: (fn: (filter: Electron.WebRequestFilter | null, listener?: LooseListener | null) => void) => void,
  finish: (callback: (response: LooseResponse) => void, headers: Record<string, string[]> | undefined, dirty: boolean) => void,
): void {
  if (seen.has(ses)) return;
  seen.add(ses);
  const listeners: Array<{ urls: string[]; listener: LooseListener }> = [];
  bind({ urls: ['<all_urls>'] }, (details, callback) => {
    const list = listeners.slice();
    const step = (index: number, current: LooseDetails, headers: Record<string, string[]> | undefined, dirty: boolean) => {
      if (index >= list.length) {
        finish(callback, headers, dirty);
        return;
      }
      const item = list[index];
      if (!item.urls.some((pattern) => patternMatches(pattern, current.url))) {
        step(index + 1, current, headers, dirty);
        return;
      }
      let settled = false;
      try {
        item.listener(current, (response) => {
          if (settled) return;
          settled = true;
          if (response?.cancel || response?.redirectURL) {
            callback(response);
            return;
          }
          if (response?.responseHeaders) {
            step(index + 1, { ...current, responseHeaders: response.responseHeaders }, response.responseHeaders, true);
            return;
          }
          step(index + 1, current, headers, dirty);
        });
      } catch {
        step(index + 1, current, headers, dirty);
      }
    };
    step(0, details, details.responseHeaders, false);
  });
  assign((filter, listener) => {
    if (!listener) return;
    listeners.push({ urls: filter?.urls?.length ? filter.urls : ['<all_urls>'], listener });
  });
}

/** Keep every onBeforeRequest listener. The ad blocker must not replace the others. */
export function installRequestChain(ses: Session): void {
  const native = ses.webRequest.onBeforeRequest.bind(ses.webRequest);
  installLooseChain(
    requestsChained,
    ses,
    native as unknown as (filter: { urls: string[] }, listener: LooseListener) => void,
    (fn) => {
      const request = ses.webRequest as unknown as { onBeforeRequest: typeof fn };
      request.onBeforeRequest = fn;
    },
    (callback, _response, _dirty) => callback({} as never),
  );
}

/** Keep every onHeadersReceived listener, including the ad blocker's CSP rules. */
export function installResponseChain(ses: Session): void {
  const native = ses.webRequest.onHeadersReceived.bind(ses.webRequest);
  installLooseChain(
    responsesChained,
    ses,
    native as unknown as (filter: { urls: string[] }, listener: LooseListener) => void,
    (fn) => {
      const request = ses.webRequest as unknown as { onHeadersReceived: typeof fn };
      request.onHeadersReceived = fn;
    },
    (callback, response, dirty) => {
      if (!dirty) callback({} as never);
      else callback({ responseHeaders: response } as never);
    },
  );
}

/** Run ORIGIN's page hook in the GMGN page. Electron drops content_scripts world MAIN. */
export function installOriginHook(): void {
  const dir = originDirectory();
  const hookFile = dir ? path.join(dir, 'content', 'page-hook.js') : '';
  if (!dir || !fs.existsSync(hookFile)) return;
  const hook = fs.readFileSync(hookFile, 'utf8');
  const mark = `function mark(){var root=document.documentElement;if(!root||root.querySelector('script[data-glo-origin-hook]'))return;var node=document.createElement('script');node.type='application/json';node.setAttribute('data-glo-origin-hook','1');root.appendChild(node);}if(document.documentElement)mark();else document.addEventListener('DOMContentLoaded',mark,{once:true});`;
  const file = path.join(app.getPath('userData'), 'origin-hook-preload.js');
  const source = `'use strict';
const { contextBridge } = require('electron');
const host = location.hostname;
if (host !== 'gmgn.ai' && !host.endsWith('.gmgn.ai')) return;
const run = new Function(${JSON.stringify(`${hook}\n${mark}`)});
contextBridge.executeInMainWorld({ func: run });
`;
  fs.writeFileSync(file, source);
  const ses = session.defaultSession;
  try {
    ses.unregisterPreloadScript(PRELOAD_ID);
  } catch {
    // The first launch has nothing to replace.
  }
  ses.registerPreloadScript({
    id: PRELOAD_ID,
    type: 'frame',
    filePath: file,
    matches: ['https://gmgn.ai/*', 'https://*.gmgn.ai/*'],
  });
}

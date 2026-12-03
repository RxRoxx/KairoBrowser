import type { WebContents } from 'electron';

function chromeVersion(): string {
  return process.versions.chrome || '140.0.7339.80';
}

function platformToken(): string {
  if (process.platform === 'darwin') return 'Macintosh; Intel Mac OS X 10_15_7';
  if (process.platform === 'win32') return 'Windows NT 10.0; Win64; x64';
  if (process.arch === 'arm64') return 'X11; Linux aarch64';
  return 'X11; Linux x86_64';
}

function hintPlatform(): { platform: string; platformVersion: string; architecture: string } {
  if (process.platform === 'darwin') return { platform: 'macOS', platformVersion: '14.5.0', architecture: process.arch === 'arm64' ? 'arm' : 'x86' };
  if (process.platform === 'win32') return { platform: 'Windows', platformVersion: '10.0.0', architecture: 'x86' };
  return { platform: 'Linux', platformVersion: '6.8.0', architecture: process.arch === 'arm64' ? 'arm' : 'x86' };
}

/** Plain Chrome. Sites such as Axiom reject a Chrome engine that claims to be Edge. */
export function chromeUserAgent(): string {
  return `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion()} Safari/537.36`;
}

/**
 * Electron's own agent, without the app name. A Chrome agent sends Google
 * sign-in into GlifWebSignIn, and that check rejects this runtime.
 */
export function electronUserAgent(): string {
  const electron = process.versions.electron || '45.5.0';
  return `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion()} Electron/${electron} Safari/537.36`;
}

/**
 * Chrome plus the Edge token. Pinterest's "Continue with Google" button
 * otherwise takes the FedCM path, which this browser cannot show, and the
 * click does nothing. Edge uses the normal login window.
 */
export function edgeUserAgent(): string {
  const chrome = chromeVersion();
  return `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36 Edg/${chrome}`;
}

const armed = new WeakSet<WebContents>();
const scriptReady = new WeakSet<WebContents>();
const hintsReady = new WeakSet<WebContents>();

export function isGoogleSignIn(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'accounts.google.com' || host === 'accounts.youtube.com';
  } catch {
    return false;
  }
}

/** Pinterest is the only site that needs the Edge token. Google sign-in uses Electron's agent. */
export function isPinterest(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase().split('.').includes('pinterest');
  } catch {
    return false;
  }
}

/** Kept for callers that still want a Firefox string. Google sign-in uses electronUserAgent(). */
export function firefoxUserAgent(): string {
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10.15'
      : process.platform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${platform}; rv:161.0) Gecko/20100101 Firefox/161.0`;
}

export function userAgentFor(url: string): string {
  if (isGoogleSignIn(url)) return electronUserAgent();
  if (isPinterest(url)) return edgeUserAgent();
  return chromeUserAgent();
}

/** Client hints that name Google Chrome, matching chromeUserAgent(). */
export function chromeClientHints(): Record<string, string> {
  const meta = chromeMetadata();
  const brands = meta.brands as { brand: string; version: string }[];
  const full = meta.fullVersionList as { brand: string; version: string }[];
  const quote = (items: { brand: string; version: string }[]) =>
    items.map((item) => `"${item.brand}";v="${item.version}"`).join(', ');
  return {
    'Sec-CH-UA': quote(brands),
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': `"${String(meta.platform)}"`,
    'Sec-CH-UA-Full-Version': `"${String(meta.fullVersion)}"`,
    'Sec-CH-UA-Full-Version-List': quote(full),
    'Sec-CH-UA-Platform-Version': `"${String(meta.platformVersion)}"`,
    'Sec-CH-UA-Arch': `"${String(meta.architecture)}"`,
    'Sec-CH-UA-Bitness': '"64"',
    'Sec-CH-UA-Model': '""',
    'Sec-CH-UA-WoW64': '?0',
  };
}

export function isWebStore(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host === 'chromewebstore.google.com' || host === 'chrome.google.com';
  } catch {
    return false;
  }
}

/** Pinterest uses the Edge token. Google sign-in keeps Electron's own agent. */
export function presentFor(wc: WebContents, url: string): void {
  if (wc.isDestroyed()) return;
  const next = userAgentFor(url);
  if (wc.getUserAgent() !== next) wc.setUserAgent(next);
}

/** Client hints for the Chrome Web Store. Google sign-in does not use these. */
function chromeMetadata(): Record<string, unknown> {
  const full = /^\d+\.\d+\.\d+\.\d+$/.test(chromeVersion()) ? chromeVersion() : '140.0.7339.80';
  const major = full.split('.')[0] || '140';
  const hint = hintPlatform();
  return {
    brands: [
      { brand: 'Chromium', version: major },
      { brand: 'Google Chrome', version: major },
      { brand: 'Not.A/Brand', version: '24' },
    ],
    fullVersionList: [
      { brand: 'Chromium', version: full },
      { brand: 'Google Chrome', version: full },
      { brand: 'Not.A/Brand', version: '24.0.0.0' },
    ],
    fullVersion: full,
    platform: hint.platform,
    platformVersion: hint.platformVersion,
    architecture: hint.architecture,
    model: '',
    mobile: false,
    bitness: '64',
    wow64: false,
  };
}

function detachDebugger(wc: WebContents): void {
  if (!wc.debugger.isAttached()) return;
  try {
    wc.debugger.detach();
  } catch {
    // Already detached.
  }
  scriptReady.delete(wc);
  hintsReady.delete(wc);
}

/** Drop a sign-in identity before the next page is created. */
export function releaseIdentity(wc: WebContents): void {
  if (wc.isDestroyed()) return;
  detachDebugger(wc);
}

/** A rejected sign-in stores these and then skips straight to the same page. */
async function clearGoogleRejection(wc: WebContents): Promise<void> {
  const cookies = await wc.session.cookies.get({ domain: 'google.com' }).catch(() => []);
  await Promise.all(
    cookies
      .filter((cookie) => cookie.name === '__Host-GAPS' || cookie.name === 'OTZ')
      .map((cookie) => {
        const host = (cookie.domain || 'accounts.google.com').replace(/^\./, '');
        const url = `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`;
        return wc.session.cookies.remove(url, cookie.name).catch(() => undefined);
      }),
  );
}

export async function presentGoogle(wc: WebContents): Promise<void> {
  if (wc.isDestroyed()) return;
  detachDebugger(wc);
  wc.setUserAgent(electronUserAgent());
  await clearGoogleRejection(wc);
}

/**
 * The Chrome Web Store refuses to install unless it sees Google Chrome's
 * client hints and its private install API. Present those, and route the
 * install through KairoBrowser.
 */
function attachStoreDebugger(wc: WebContents): Promise<void> {
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
  } catch {
    return Promise.resolve();
  }
  if (scriptReady.has(wc) || !wc.debugger.isAttached()) return Promise.resolve();
  scriptReady.add(wc);
  return wc.debugger
    .sendCommand('Page.enable')
    .then(() => {
      if (wc.isDestroyed() || !wc.debugger.isAttached()) return undefined;
      return wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SOURCE });
    })
    .then(() => undefined)
    .catch(() => undefined);
}

async function presentStore(wc: WebContents): Promise<void> {
  await attachStoreDebugger(wc);
  await applyClientHints(wc);
}

/** Apply Chrome's client hints before the store document is created. */
export function ensureWebStore(wc: WebContents, url: string): Promise<void> {
  if (wc.isDestroyed() || !isWebStore(url) || hintsReady.has(wc)) return Promise.resolve();
  hintsReady.add(wc);
  return presentStore(wc);
}

/**
 * The store decides it is not Chrome during the first document.
 * Pause that navigation until the Chrome client hints are in place.
 */
export function claimWebStoreNavigation(wc: WebContents, url: string): boolean {
  if (wc.isDestroyed() || !isWebStore(url) || hintsReady.has(wc)) return false;
  hintsReady.add(wc);
  void presentStore(wc).then(() => {
    if (wc.isDestroyed()) return;
    void wc.loadURL(url, { userAgent: chromeUserAgent() }).catch(() => undefined);
  });
  return true;
}

export function armWebStore(wc: WebContents, url?: string): void {
  if (wc.isDestroyed()) return;
  if (!armed.has(wc)) {
    armed.add(wc);
    wc.on('dom-ready', () => {
      if (wc.isDestroyed()) return;
      void wc.executeJavaScript(PAGE_SOURCE).catch(() => undefined);
    });
  }
  // A debugger on every tab makes some sites refuse the visit. Attach it only
  // for the Chrome Web Store, which needs it for the install hook.
  if (url && isWebStore(url)) void attachStoreDebugger(wc);
}

export function injectWebStore(wc: WebContents): void {
  if (wc.isDestroyed() || !isWebStore(wc.getURL())) return;
  void wc.executeJavaScript(PAGE_SOURCE).catch(() => undefined);
}

export function releaseWebStore(wc: WebContents): void {
  if (
    wc.isDestroyed() ||
    isWebStore(wc.getURL()) ||
    isGoogleSignIn(wc.getURL()) ||
    !wc.debugger.isAttached()
  ) {
    return;
  }
  try {
    wc.debugger.detach();
  } catch {
    // Already detached.
  }
  scriptReady.delete(wc);
  hintsReady.delete(wc);
}

/** One reload when the store document was created before the Chrome hints existed. */
export function finishWebStore(wc: WebContents): void {
  if (wc.isDestroyed() || hintsReady.has(wc) || !isWebStore(wc.getURL())) return;
  hintsReady.add(wc);
  void presentStore(wc).then(() => {
    if (!wc.isDestroyed()) wc.reload();
  });
}

async function applyClientHints(wc: WebContents): Promise<void> {
  if (!wc.debugger.isAttached() || wc.isDestroyed()) return;
  try {
    await wc.debugger.sendCommand('Emulation.setUserAgentOverride', {
      userAgent: chromeUserAgent(),
      platform: hintPlatform().platform,
      userAgentMetadata: chromeMetadata(),
    });
  } catch {
    // The install button does not depend on the client hints.
  }
}

const PAGE_SOURCE = `(() => {
  const host = location.hostname.replace(/^www\\./, '');
  if (host !== 'chromewebstore.google.com' && host !== 'chrome.google.com') return;
  if (document.getElementById('kairo-store-install')) return;

  let seq = 0;
  const pending = new Map();

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'kairo-store-result' || typeof data.id !== 'number') return;
    const waiter = pending.get(data.id);
    if (!waiter) return;
    pending.delete(data.id);
    clearInterval(waiter.timer);
    clearTimeout(waiter.giveUp);
    waiter.resolve(data);
  });

  function callHost(op, extensionId) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const send = () => window.postMessage({ source: 'kairo-store', id, op, extensionId }, '*');
      const timer = setInterval(send, 300);
      const giveUp = setTimeout(() => {
        clearInterval(timer);
        pending.delete(id);
        reject(new Error('Could not add that extension.'));
      }, 20000);
      pending.set(id, { resolve, timer, giveUp });
      send();
    });
  }

  function currentId() {
    const parts = location.pathname.split('/').filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      if (/^[a-p]{32}$/i.test(parts[i])) return parts[i].toLowerCase();
    }
    return '';
  }

  function labelOf(el) {
    return (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
  }

  function eachElement(node, visit) {
    if (!node) return;
    if (node.nodeType === 1) visit(node);
    const extra = node.shadowRoot;
    if (extra) eachElement(extra, visit);
    const kids = node.children;
    if (!kids) return;
    for (let i = 0; i < kids.length; i += 1) eachElement(kids[i], visit);
  }

  function hideBanners(node) {
    if (!node) return false;
    let childHit = false;
    if (node.shadowRoot && hideBanners(node.shadowRoot)) childHit = true;
    const kids = node.children;
    if (kids) {
      for (let i = 0; i < kids.length; i += 1) {
        if (hideBanners(kids[i])) childHit = true;
      }
    }
    if (childHit || node.nodeType !== 1) return childHit;
    if (node === document.body || node === document.documentElement) return false;
    const text = (node.textContent || '').replace(/\\s+/g, ' ').trim();
    const banner = text.toLowerCase();
    if (
      text.length > 0 &&
      text.length < 700 &&
      (banner.indexOf('switch to chrome') !== -1 || banner.indexOf('mude para o chrome') !== -1 || banner.indexOf('mudar para o chrome') !== -1)
    ) {
      node.style.setProperty('display', 'none', 'important');
      return true;
    }
    return false;
  }

  const button = document.createElement('button');
  button.id = 'kairo-store-install';
  button.type = 'button';
  button.textContent = 'Add to KairoBrowser';
  button.style.cssText = [
    'position:fixed',
    'bottom:24px',
    'right:24px',
    'z-index:2147483647',
    'display:none',
    'border:0',
    'border-radius:999px',
    'background:#0b57d0',
    'color:#fff',
    'padding:10px 16px',
    'font:600 14px Arial, sans-serif',
    'cursor:pointer',
    'box-shadow:0 1px 4px rgba(0,0,0,.28)',
  ].join(';');
  let busy = false;
  let shownFor = '';

  function setState(text, op) {
    button.textContent = text;
    button.setAttribute('data-op', op);
    button.disabled = false;
  }

  function refresh(id) {
    callHost('status', id).then((res) => {
      if (currentId() !== id) return;
      const installed = res.status === 'installed' || res.status === 'disabled';
      setState(installed ? 'Remove from KairoBrowser' : 'Add to KairoBrowser', installed ? 'remove' : 'install');
    }).catch(() => undefined);
  }

  function place() {
    const id = currentId();
    if (!id) {
      button.style.display = 'none';
      shownFor = '';
      return;
    }
    if (!button.isConnected) (document.documentElement || document.body).appendChild(button);
    button.style.display = 'block';
    if (shownFor === id) return;
    shownFor = id;
    setState('Add to KairoBrowser', 'install');
    refresh(id);
  }

  function idFromPath(path) {
    const here = currentId();
    if (here) return here;
    for (let i = 0; i < path.length; i += 1) {
      const node = path[i];
      if (!node || node.nodeType !== 1) continue;
      const href = node.href || (node.getAttribute && node.getAttribute('href')) || '';
      const match = String(href).match(/[a-p]{32}/i);
      if (match) return match[0].toLowerCase();
    }
    return '';
  }

  function isInstallText(text) {
    if (!text || text.length > 180) return false;
    return (
      text === 'instalar' ||
      text === 'install' ||
      text === 'instalar chrome' ||
      text === 'install chrome' ||
      text === 'add to chrome' ||
      text === 'adicionar ao chrome' ||
      text === 'usar no chrome' ||
      text.indexOf('mude para o chrome') !== -1 ||
      text.indexOf('mudar para o chrome') !== -1 ||
      text.indexOf('switch to chrome') !== -1
    );
  }

  function press(op, explicitId) {
    const id = explicitId || currentId();
    if (!id || busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = op === 'remove' ? 'Removing…' : 'Adding…';
    callHost(op, id).then((res) => {
      busy = false;
      if (!res.ok) {
        setState(res.error || 'Could not add that extension.', 'install');
        return;
      }
      const installed = op === 'install';
      setState(installed ? 'Remove from KairoBrowser' : 'Add to KairoBrowser', installed ? 'remove' : 'install');
    }).catch((error) => {
      busy = false;
      setState(error && error.message ? error.message : 'Could not add that extension.', 'install');
    });
  }

  button.addEventListener('click', () => press(button.getAttribute('data-op') === 'remove' ? 'remove' : 'install'));

  document.addEventListener('click', (event) => {
    const path = event.composedPath ? event.composedPath() : [event.target];
    let hit = false;
    for (let i = 0; i < path.length && i < 8; i += 1) {
      const node = path[i];
      if (!node || node.nodeType !== 1 || !node.getAttribute) continue;
      let text = '';
      try {
        text = labelOf(node).toLowerCase();
      } catch {
        continue;
      }
      if (isInstallText(text)) {
        hit = true;
        break;
      }
    }
    if (!hit) return;
    const id = idFromPath(path);
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    press('install', id);
  }, true);

  function unlock(el) {
    let node = el;
    for (let i = 0; node && i < 5; i += 1) {
      if (node.nodeType === 1) {
        node.disabled = false;
        node.removeAttribute('disabled');
        node.removeAttribute('aria-disabled');
        if (node.style && node.style.setProperty) node.style.setProperty('pointer-events', 'auto', 'important');
      }
      node = node.parentElement || node.parentNode;
    }
  }

  function isControl(el) {
    const tag = (el.tagName || '').toUpperCase();
    const role = el.getAttribute && el.getAttribute('role');
    return tag === 'BUTTON' || tag === 'A' || role === 'button';
  }

  function claim(el) {
    const label = labelOf(el);
    const text = label.toLowerCase();
    if (!isInstallText(text)) return;
    if (!isControl(el)) return;
    let parent = el.parentElement;
    for (let i = 0; parent && i < 4; i += 1) {
      try {
        if (isControl(parent) && isInstallText(labelOf(parent).toLowerCase())) return;
      } catch {
        // Skip a parent that does not expose its label.
      }
      parent = parent.parentElement;
    }
    unlock(el);
    if ((text === 'instalar' || text === 'install') && el.style) {
      el.style.setProperty('background-color', '#0b57d0', 'important');
      el.style.setProperty('color', '#ffffff', 'important');
      el.style.setProperty('opacity', '1', 'important');
      const kids = el.children || [];
      for (let i = 0; i < kids.length; i += 1) {
        if (kids[i].style) kids[i].style.setProperty('color', '#ffffff', 'important');
      }
    }
    if (el.dataset && el.dataset.kairoBound) return;
    if (el.dataset) el.dataset.kairoBound = '1';
    el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      press('install');
    }, true);
  }

  const rootChrome = window.chrome || (window.chrome = {});
  if (!rootChrome.webstorePrivate) {
    rootChrome.webstorePrivate = {
      getExtensionStatus(id, callback) {
        callHost('status', String(id || currentId())).then((res) => {
          if (typeof callback === 'function') callback(res.status || 'installable');
        }).catch(() => {
          if (typeof callback === 'function') callback('installable');
        });
      },
      beginInstallWithManifest3(details, callback) {
        const id = details && typeof details === 'object' ? details.id : details;
        callHost('install', String(id || currentId())).then((res) => {
          place();
          if (typeof callback === 'function') callback(res.ok ? '' : (res.error || 'Could not add that extension.'));
        }).catch((error) => {
          if (typeof callback === 'function') callback(error && error.message ? error.message : 'Could not add that extension.');
        });
      },
      completeInstall(_id, callback) {
        if (typeof callback === 'function') callback();
      },
      install(id, callback) {
        rootChrome.webstorePrivate.beginInstallWithManifest3({ id }, callback);
      },
      isInIncognitoMode(callback) {
        if (typeof callback === 'function') callback(false);
      },
    };
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      hideBanners(document.documentElement);
      eachElement(document.documentElement, claim);
      place();
    }, 200);
  }

  const pushState = history.pushState;
  history.pushState = function () {
    const result = pushState.apply(this, arguments);
    schedule();
    return result;
  };
  const replaceState = history.replaceState;
  history.replaceState = function () {
    const result = replaceState.apply(this, arguments);
    schedule();
    return result;
  };
  window.addEventListener('popstate', schedule);
  try {
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch {
    // The button and the click handler already cover install.
  }
  schedule();
  window.setInterval(place, 1000);
})();`;

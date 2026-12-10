  function hostList() {
    var manifest = chromeApi.runtime.getManifest ? chromeApi.runtime.getManifest() : {};
    return [].concat(manifest.permissions || [], manifest.host_permissions || []);
  }
  function hasPermission(name) {
    return hostList().indexOf(name) !== -1;
  }
  function hostMatch(pattern, url) {
    if (!pattern || !url) return false;
    if (pattern === '<all_urls>') return /^(https?|file|ftp):/i.test(url);
    var parts = /^(\*|https?|file|ftp):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)?$/.exec(pattern);
    if (!parts) return false;
    var parsed;
    try { parsed = new URL(url); } catch (error) { return false; }
    var scheme = parsed.protocol.replace(':', '');
    if (parts[1] !== '*' && parts[1] !== scheme) return false;
    var host = parts[2];
    if (host.slice(0, 2) === '*.') {
      var base = host.slice(2);
      if (parsed.hostname !== base && parsed.hostname.slice(-(base.length + 1)) !== '.' + base) return false;
    } else if (host !== '*' && parsed.hostname !== host) return false;
    var path = parts[3] || '/*';
    if (path === '/*') return true;
    var full = parsed.pathname + parsed.search;
    if (path.slice(-1) === '*') return full.indexOf(path.slice(0, -1)) === 0;
    return full === path;
  }
  function ownRedirect(url) {
    var id = chromeApi.runtime && chromeApi.runtime.id;
    return !!id && typeof url === 'string' && url.indexOf('https://' + id + '.chromiumapp.org') === 0;
  }
  function canSeeUrl(host, tab) {
    var url = tab && tab.url || '';
    if (ownRedirect(url)) return true;
    if (!url || !/^https?:/i.test(url)) return false;
    if (hasPermission('tabs')) return true;
    var grant = host && host.grant;
    if (grant && tab && tab.id === grant.tabId && typeof grant.origin === 'string') {
      try { if (new URL(url).origin === grant.origin) return true; } catch (error) {}
    }
    var patterns = hostList();
    for (var i = 0; i < patterns.length; i++) {
      if (hostMatch(patterns[i], url)) return true;
    }
    return false;
  }
  function expose(host, tab) {
    if (!tab) return tab;
    var copy = Object.assign({}, tab, { currentWindow: !host || !host.focusedWindowId || tab.windowId === host.focusedWindowId });
    if (!canSeeUrl(host, copy)) {
      delete copy.url;
      delete copy.pendingUrl;
      delete copy.title;
      delete copy.favIconUrl;
    }
    return copy;
  }
  function filterTabs(host, info) {
    var focused = host && host.focusedWindowId;
    return ((host && host.tabs) || []).filter(function (tab) {
      if (!info) return true;
      if (info.active === true && !tab.active) return false;
      if (info.active === false && tab.active) return false;
      if (info.highlighted === true && !tab.highlighted) return false;
      if (info.pinned != null && !!tab.pinned !== !!info.pinned) return false;
      if (info.audible != null && !!tab.audible !== !!info.audible) return false;
      if (info.status && tab.status !== info.status) return false;
      if (info.index != null && tab.index !== info.index) return false;
      if (info.windowId != null && info.windowId !== -2 && tab.windowId !== info.windowId) return false;
      if ((info.currentWindow || info.lastFocusedWindow || info.windowId === -2) && focused && tab.windowId !== focused) return false;
      if (info.url) {
        var patterns = Array.isArray(info.url) ? info.url : [info.url];
        var matched = false;
        for (var i = 0; i < patterns.length; i++) if (hostMatch(patterns[i], tab.url || '')) matched = true;
        if (!matched) return false;
      }
      if (info.title) {
        try {
          if (!new RegExp(info.title, 'i').test(tab.title || '')) return false;
        } catch (error) {
          if ((tab.title || '').indexOf(info.title) === -1) return false;
        }
      }
      return true;
    }).map(function (tab) { return expose(host, tab); });
  }
  function readHostFile() {
    var file = chromeApi.runtime.getURL('kairo-host.json') + '?t=' + Date.now();
    return fetch(file, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('missing');
      return res.json();
    }).catch(function () { return null; });
  }
  function readHost() {
    if (!location || location.protocol === 'chrome-extension:') return readHostFile();
    return new Promise(function (resolve) {
      try {
        chromeApi.runtime.sendMessage({ __kairo: 'host' }, function (res) {
          chromeApi.runtime.lastError;
          resolve(res && res.host ? res.host : null);
        });
      } catch (error) { resolve(null); }
    });
  }
  try {
    chromeApi.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
      if (!msg || msg.__kairo !== 'host') return;
      readHostFile().then(function (host) {
        try { sendResponse({ host: host }); } catch (error) {}
      }, function () {
        try { sendResponse({ host: null }); } catch (error) {}
      });
      return true;
    });
  } catch (error) {}
  function liveEvent() {
    var listeners = [];
    return {
      addListener: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
      removeListener: function (fn) { listeners = listeners.filter(function (item) { return item !== fn; }); },
      hasListener: function (fn) { return listeners.indexOf(fn) !== -1; },
      hasListeners: function () { return listeners.length > 0; },
      dispatch: function () {
        var args = arguments;
        listeners.slice().forEach(function (fn) { try { fn.apply(null, args); } catch (error) {} });
      },
    };
  }
  var tabCreated = liveEvent();
  var tabUpdated = liveEvent();
  var tabRemoved = liveEvent();
  var tabActivated = liveEvent();
  var focusChanged = liveEvent();
  var actionClicked = liveEvent();
  var browserClicked = liveEvent();
  var navBefore = liveEvent();
  var navCommitted = liveEvent();
  var navDom = liveEvent();
  var navCompleted = liveEvent();
  var navError = liveEvent();
  var navCreated = liveEvent();
  var navFragment = liveEvent();
  var navHistory = liveEvent();
  var navReplaced = liveEvent();
  function navigationDetails(tab) {
    return {
      tabId: tab.id,
      url: tab.url || '',
      frameId: 0,
      parentFrameId: -1,
      processId: 0,
      timeStamp: Date.now(),
      transitionType: 'link',
      transitionQualifiers: [],
      frameType: 'outermost_frame',
    };
  }
  try { chromeApi.tabs.onCreated = tabCreated; } catch (error) {}
  try { chromeApi.tabs.onUpdated = tabUpdated; } catch (error) {}
  try { chromeApi.tabs.onRemoved = tabRemoved; } catch (error) {}
  try { chromeApi.tabs.onActivated = tabActivated; } catch (error) {}
  if (!chromeApi.webNavigation) {
    chromeApi.webNavigation = {
      onBeforeNavigate: navBefore,
      onCommitted: navCommitted,
      onDOMContentLoaded: navDom,
      onCompleted: navCompleted,
      onErrorOccurred: navError,
      onCreatedNavigationTarget: navCreated,
      onReferenceFragmentUpdated: navFragment,
      onHistoryStateUpdated: navHistory,
      onTabReplaced: navReplaced,
      getFrame: function (_details, callback) {
        var frame = { errorOccurred: false, url: '', parentFrameId: -1, frameId: 0, frameType: 'outermost_frame', documentId: '0' };
        if (typeof callback === 'function') callback(frame);
        return Promise.resolve(frame);
      },
      getAllFrames: function (_details, callback) {
        if (typeof callback === 'function') callback([]);
        return Promise.resolve([]);
      },
    };
  }
  function openActionPopup(_options, callback) {
    try { console.log('kairo-open-popup ' + chromeApi.runtime.id); } catch (error) {}
    if (typeof callback === 'function') { try { callback(); } catch (error) {} }
    return Promise.resolve();
  }
  function setActionPopup(details, callback) {
    var popup = '';
    try { popup = details && details.popup != null ? String(details.popup) : ''; } catch (error) {}
    try { g.__kairoActionPopup = popup; } catch (error) {}
    // Use "-" for a cleared popup so the main process always sees two tokens.
    try { console.log('kairo-set-popup ' + chromeApi.runtime.id + ' ' + (popup ? encodeURIComponent(popup) : '-')); } catch (error) {}
    if (typeof callback === 'function') { try { callback(); } catch (error) {} }
    return Promise.resolve();
  }
  function getActionPopup(_details, callback) {
    var popup = '';
    try {
      if (typeof g.__kairoActionPopup === 'string') popup = g.__kairoActionPopup;
      else {
        var manifest = chromeApi.runtime.getManifest && chromeApi.runtime.getManifest();
        popup = (manifest && manifest.action && manifest.action.default_popup) || (manifest && manifest.browser_action && manifest.browser_action.default_popup) || '';
      }
    } catch (error) {}
    var value = { popup: popup };
    if (typeof callback === 'function') { try { callback(value); } catch (error) {} }
    return Promise.resolve(value);
  }
  /* Electron ships chrome.action as non-writable no-ops. Replace the whole
     action object with a Proxy so setPopup / openPopup always hit us. */
  function makeActionProxy(native, clicked) {
    var base = native && typeof native === 'object' ? native : {};
    return new Proxy(base, {
      get: function (target, prop) {
        if (prop === 'setPopup') return setActionPopup;
        if (prop === 'getPopup') return getActionPopup;
        if (prop === 'openPopup') return openActionPopup;
        if (prop === 'onClicked') return clicked;
        var value;
        try { value = target[prop]; } catch (error) { return undefined; }
        if (typeof value === 'function') {
          try { return value.bind(target); } catch (error) { return value; }
        }
        return value;
      },
      set: function (target, prop, value) {
        if (prop === 'setPopup' || prop === 'getPopup' || prop === 'openPopup') return true;
        if (prop === 'onClicked') return true;
        try { target[prop] = value; } catch (error) {}
        return true;
      },
      has: function (target, prop) {
        if (prop === 'setPopup' || prop === 'getPopup' || prop === 'openPopup' || prop === 'onClicked') return true;
        try { return prop in target; } catch (error) { return false; }
      },
    });
  }
  function forceAction(owner, clicked) {
    if (!owner) return;
    var proxy = makeActionProxy(owner.action, clicked);
    try {
      Object.defineProperty(owner, 'action', {
        configurable: true,
        enumerable: true,
        get: function () { return proxy; },
        set: function (next) { proxy = makeActionProxy(next, clicked); },
      });
      return;
    } catch (error) {}
    try {
      Object.defineProperty(owner, 'action', {
        value: proxy,
        writable: true,
        configurable: true,
        enumerable: true,
      });
      return;
    } catch (error2) {}
    try { owner.action = proxy; } catch (error3) {}
    try {
      if (owner.action && owner.action !== proxy) {
        owner.action.setPopup = setActionPopup;
        owner.action.getPopup = getActionPopup;
        owner.action.openPopup = openActionPopup;
        owner.action.onClicked = clicked;
      }
    } catch (error4) {}
  }
  function installActionApi(target) {
    forceAction({ action: target }, actionClicked);
  }
  try { forceAction(chromeApi, actionClicked); } catch (error) {}
  try {
    if (!chromeApi.browserAction) chromeApi.browserAction = {};
    chromeApi.browserAction.onClicked = browserClicked;
    var baProxy = makeActionProxy(chromeApi.browserAction, browserClicked);
    try { chromeApi.browserAction = baProxy; } catch (error) {}
  } catch (error) {}
  try {
    if (g.browser) forceAction(g.browser, actionClicked);
  } catch (error) {}
  var previousTabs = null;
  var lastFocus = null;
  var seenClick = -1;
  var booted = Date.now();
  function noteHost(host) {
    var tabs = (host && host.tabs) || [];
    if (previousTabs) {
      var prev = {};
      var next = {};
      previousTabs.forEach(function (tab) { prev[tab.id] = tab; });
      tabs.forEach(function (tab) {
        next[tab.id] = tab;
        if (!prev[tab.id]) {
          tabCreated.dispatch(expose(host, tab));
          if (tab.url) {
            var opened = navigationDetails(tab);
            navBefore.dispatch(opened);
            navCommitted.dispatch(opened);
            if (tab.status === 'complete') {
              navDom.dispatch(opened);
              navCompleted.dispatch(opened);
            }
          }
        }
        else {
          var before = prev[tab.id];
          var changes = {};
          if (before.url !== tab.url) changes.url = tab.url;
          if (before.title !== tab.title) changes.title = tab.title;
          if (before.status !== tab.status) changes.status = tab.status;
          if (before.favIconUrl !== tab.favIconUrl) changes.favIconUrl = tab.favIconUrl;
          if (before.audible !== tab.audible) changes.audible = tab.audible;
          if (!canSeeUrl(host, tab) && !ownRedirect(changes.url)) {
            delete changes.url;
            delete changes.title;
            delete changes.favIconUrl;
          }
          if (Object.keys(changes).length) tabUpdated.dispatch(tab.id, changes, expose(host, tab));
          if (tab.url && before.url !== tab.url) {
            var moved = navigationDetails(tab);
            navBefore.dispatch(moved);
            navCommitted.dispatch(moved);
            if (before.url && String(before.url).split('#')[0] === String(tab.url).split('#')[0]) navHistory.dispatch(moved);
          }
          if (tab.status === 'complete' && before.status !== 'complete') {
            var done = navigationDetails(tab);
            navDom.dispatch(done);
            navCompleted.dispatch(done);
          }
        }
      });
      previousTabs.forEach(function (tab) {
        if (!next[tab.id]) tabRemoved.dispatch(tab.id, { windowId: tab.windowId, isWindowClosing: false });
      });
      var oldActive = previousTabs.filter(function (tab) { return tab.active; })[0];
      var newActive = tabs.filter(function (tab) { return tab.active; })[0];
      if (newActive && (!oldActive || oldActive.id !== newActive.id)) {
        tabActivated.dispatch({ tabId: newActive.id, windowId: newActive.windowId });
      }
    }
    previousTabs = tabs.map(function (tab) { return Object.assign({}, tab); });
    var focused = host && host.focusedWindowId;
    if (lastFocus == null) lastFocus = focused;
    else if (focused && focused !== lastFocus) {
      lastFocus = focused;
      focusChanged.dispatch(focused);
    }
    var click = host && host.click;
    if (!click || typeof click.id !== 'number') {
      if (seenClick === -1) seenClick = 0;
      return;
    }
    if (seenClick === -1) {
      seenClick = click.id;
      if (!(click.at >= booted - 2000)) return;
    } else if (click.id === seenClick) return;
    else seenClick = click.id;
    var clicked = null;
    tabs.forEach(function (tab) { if (tab.id === click.tabId) clicked = tab; });
    if (!clicked) tabs.forEach(function (tab) { if (tab.active) clicked = tab; });
    var shown = expose(host, clicked) || { id: click.tabId, active: true, windowId: focused || 1 };
    actionClicked.dispatch(shown);
    browserClicked.dispatch(shown);
  }
  function refreshHost() {
    if (location && location.protocol !== 'chrome-extension:') return;
    readHostFile().then(function (host) { if (host) noteHost(host); });
  }
  try {
    var proxySettings = chromeApi.proxy && chromeApi.proxy.settings;
    if (proxySettings) {
      proxySettings.get = function (details, callback) {
        return callBack(Promise.resolve({
          value: g.__kairoProxy || { mode: 'system' },
          levelOfControl: 'controllable_by_this_extension',
          incognitoSpecific: !!(details && details.incognito),
        }), callback);
      };
      proxySettings.set = function (details, callback) {
        var value = details && details.value ? details.value : { mode: 'system' };
        g.__kairoProxy = value;
        try { console.log('kairo-proxy ' + encodeURIComponent(JSON.stringify(value))); } catch (error) {}
        if (typeof callback === 'function') { try { callback(); } catch (error) {} }
        return Promise.resolve();
      };
      proxySettings.clear = function (_details, callback) {
        g.__kairoProxy = { mode: 'system' };
        try { console.log('kairo-proxy ' + encodeURIComponent(JSON.stringify({ mode: 'system' }))); } catch (error) {}
        if (typeof callback === 'function') { try { callback(); } catch (error) {} }
        return Promise.resolve();
      };
    }
  } catch (error) {}
  try { setInterval(refreshHost, 5000); } catch (error) {}
  try { refreshHost(); } catch (error) {}
  if (!chromeApi.tabs) chromeApi.tabs = {};
  var legacyQuery = typeof chromeApi.tabs.query === 'function'
    ? chromeApi.tabs.query.bind(chromeApi.tabs)
    : function () { return Promise.resolve([]); };
  chromeApi.tabs.query = function (info, callback) {
    return callBack(readHost().then(function (host) {
      if (!host || !Array.isArray(host.tabs)) {
        var pending = legacyQuery(info || {});
        return pending && typeof pending.then === 'function' ? pending : (pending || []);
      }
      return filterTabs(host, info || {});
    }), callback);
  };
  var legacyGet = typeof chromeApi.tabs.get === 'function' ? chromeApi.tabs.get.bind(chromeApi.tabs) : null;
  chromeApi.tabs.get = function (tabId, callback) {
    return callBack(readHost().then(function (host) {
      if (!host || !Array.isArray(host.tabs)) return legacyGet ? legacyGet(tabId) : undefined;
      var found = null;
      host.tabs.forEach(function (tab) { if (tab.id === tabId) found = tab; });
      return expose(host, found);
    }), callback);
  };
  chromeApi.tabs.getCurrent = function (callback) {
    return callBack(readHost().then(function (host) {
      if (!host || !location || location.protocol === 'chrome-extension:') return undefined;
      var here = location.href;
      var tabs = (host.tabs || []).filter(function (tab) { return tab.url === here; });
      var tab = tabs.filter(function (item) { return item.active; })[0] || tabs[0];
      return expose(host, tab);
    }), callback);
  };
  chromeApi.tabs.duplicate = function (tabId, callback) {
    return callBack(readHost().then(function (host) {
      var found = null;
      ((host && host.tabs) || []).forEach(function (tab) { if (tab.id === tabId) found = tab; });
      if (!found || !found.url) return null;
      return chromeApi.tabs.create({ url: found.url });
    }), callback);
  };
  function windowRecord(host, id) {
    var list = (host && host.windows) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return Object.assign({}, list[i]);
    return { id: id || 1, focused: true, incognito: false, type: 'normal', state: 'normal', alwaysOnTop: false };
  }
  if (!chromeApi.windows) chromeApi.windows = { WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2 };
  chromeApi.windows.WINDOW_ID_NONE = -1;
  chromeApi.windows.WINDOW_ID_CURRENT = -2;
  chromeApi.windows.onFocusChanged = focusChanged;
  chromeApi.windows.onCreated = chromeApi.windows.onCreated && chromeApi.windows.onCreated.addListener ? chromeApi.windows.onCreated : liveEvent();
  chromeApi.windows.onRemoved = chromeApi.windows.onRemoved && chromeApi.windows.onRemoved.addListener ? chromeApi.windows.onRemoved : liveEvent();
  chromeApi.windows.get = function (windowId, info, callback) {
    var query = typeof info === 'function' ? {} : (info || {});
    var done = typeof info === 'function' ? info : callback;
    return callBack(readHost().then(function (host) {
      var target = windowId === -2 || windowId == null ? (host && host.focusedWindowId) : windowId;
      var win = windowRecord(host, target);
      if (query.populate && host) win.tabs = filterTabs(host, { windowId: win.id });
      return win;
    }), done);
  };
  chromeApi.windows.getCurrent = function (info, callback) { return chromeApi.windows.get(-2, info, callback); };
  chromeApi.windows.getLastFocused = function (info, callback) { return chromeApi.windows.getCurrent(info, callback); };
  chromeApi.windows.getAll = function (info, callback) {
    var query = typeof info === 'function' ? {} : (info || {});
    var done = typeof info === 'function' ? info : callback;
    return callBack(readHost().then(function (host) {
      var wins = (host && host.windows) || [];
      if (!wins.length) wins = [windowRecord(host, host && host.focusedWindowId)];
      return wins.map(function (win) {
        var copy = Object.assign({}, win);
        if (query.populate && host) copy.tabs = filterTabs(host, { windowId: win.id });
        return copy;
      });
    }), done);
  };
  chromeApi.windows.update = function (windowId, _info, callback) { return chromeApi.windows.get(windowId, callback); };
  function requestId() {
    return String(Date.now()) + Math.floor(Math.random() * 1e6).toString(36);
  }
  function readResult(request) {
    var file = chromeApi.runtime.getURL('kairo-result-' + request + '.txt');
    return new Promise(function (resolve, reject) {
      var tries = 0;
      var read = function () {
        fetch(file, { cache: 'no-store' }).then(function (res) {
          if (!res.ok) throw new Error('missing');
          return res.text();
        }).then(function (text) {
          var parsed = JSON.parse(text);
          if (parsed && parsed.ok === false) reject(new Error(parsed.error || 'Failed'));
          else resolve(parsed);
        }, function () {
          if (++tries < 40) setTimeout(read, 50);
          else reject(new Error('Timed out'));
        });
      };
      setTimeout(read, 40);
    });
  }
  function denied(error) {
    var message = error && error.message ? error.message : String(error || '');
    return /access|permission|host|manifest/i.test(message);
  }
  function askInject(body) {
    var request = requestId();
    try { console.log('kairo-inject ' + request + ' ' + chromeApi.runtime.id + ' ' + encodeURIComponent(JSON.stringify(body))); } catch (error) {}
    return readResult(request).then(function (parsed) {
      return [{ result: parsed ? parsed.value : undefined, frameId: 0 }];
    });
  }
  if (chromeApi.scripting) {
    var nativeExecute = typeof chromeApi.scripting.executeScript === 'function' ? chromeApi.scripting.executeScript.bind(chromeApi.scripting) : null;
    var nativeInsert = typeof chromeApi.scripting.insertCSS === 'function' ? chromeApi.scripting.insertCSS.bind(chromeApi.scripting) : null;
    chromeApi.scripting.executeScript = function (injection, callback) {
      var run = function () {
        var fallback = function () {
          var code = '';
          if (injection && typeof injection.func === 'function') {
            var args = Array.isArray(injection.args) ? injection.args : [];
            code = '(' + injection.func.toString() + ').apply(window, ' + JSON.stringify(args) + ')';
          }
          return askInject({
            kind: 'script',
            tabId: injection && injection.target && injection.target.tabId,
            files: injection && injection.files,
            code: code,
            world: injection && injection.world,
          });
        };
        if (!nativeExecute) return fallback();
        return Promise.resolve(nativeExecute(injection)).catch(function (error) {
          if (!denied(error)) throw error;
          return fallback();
        });
      };
      return callBack(Promise.resolve().then(run), callback);
    };
    chromeApi.scripting.insertCSS = function (injection, callback) {
      var run = function () {
        var fallback = function () {
          return askInject({
            kind: 'css',
            tabId: injection && injection.target && injection.target.tabId,
            files: injection && injection.files,
            css: injection && injection.css,
          }).then(function () { return undefined; });
        };
        if (!nativeInsert) return fallback();
        return Promise.resolve(nativeInsert(injection)).catch(function (error) {
          if (!denied(error)) throw error;
          return fallback();
        });
      };
      return callBack(Promise.resolve().then(run), callback);
    };
  }
  function cookieCall(op, details) {
    if (!hasPermission('cookies')) return Promise.resolve(op === 'getAll' ? [] : null);
    var request = requestId();
    try {
      console.log('kairo-cookie ' + request + ' ' + chromeApi.runtime.id + ' ' + op + ' ' + encodeURIComponent(JSON.stringify(details || {})));
    } catch (error) {}
    return readResult(request).then(function (parsed) { return parsed ? parsed.value : null; });
  }
  chromeApi.cookies = {
    get: function (details, callback) { return callBack(cookieCall('get', details), callback); },
    getAll: function (details, callback) { return callBack(cookieCall('getAll', details), callback); },
    set: function (details, callback) { return callBack(cookieCall('set', details), callback); },
    remove: function (details, callback) { return callBack(cookieCall('remove', details), callback); },
    getAllCookieStores: function (callback) {
      return callBack(Promise.resolve([{ id: '0', tabIds: [] }]), callback);
    },
    onChanged: liveEvent(),
  };
  chromeApi.downloads = {
    download: function (options, callback) {
      var url = options && typeof options.url === 'string' ? options.url : '';
      var filename = options && typeof options.filename === 'string' ? options.filename : '';
      if (hasPermission('downloads') && /^https?:/i.test(url)) {
        try { console.log('kairo-download ' + encodeURIComponent(url) + ' ' + encodeURIComponent(filename)); } catch (error) {}
      }
      var id = Date.now();
      if (typeof callback === 'function') { try { callback(id); } catch (error) {} }
      return Promise.resolve(id);
    },
    open: function () { return Promise.resolve(false); },
    show: function () { return Promise.resolve(false); },
    erase: function (_query, callback) { if (typeof callback === 'function') callback([]); return Promise.resolve([]); },
    search: function (_query, callback) { if (typeof callback === 'function') callback([]); return Promise.resolve([]); },
    onCreated: liveEvent(),
    onChanged: liveEvent(),
    onErased: liveEvent(),
  };
  chromeApi.notifications = {
    create: function (id, options, callback) {
      if (typeof id === 'object') { callback = options; options = id; id = ''; }
      var title = options && (options.title || '') || '';
      var message = options && (options.message || '') || '';
      if (hasPermission('notifications')) {
        try { console.log('kairo-notify ' + encodeURIComponent(String(title)) + ' ' + encodeURIComponent(String(message))); } catch (error) {}
      }
      var created = id || String(Date.now());
      if (typeof callback === 'function') { try { callback(created); } catch (error) {} }
      return Promise.resolve(created);
    },
    clear: function (_id, callback) { if (typeof callback === 'function') callback(true); return Promise.resolve(true); },
    getAll: function (callback) { if (typeof callback === 'function') callback({}); return Promise.resolve({}); },
    onClicked: liveEvent(),
    onClosed: liveEvent(),
    onButtonClicked: liveEvent(),
    onShowSettings: liveEvent(),
  };
  try {
    if (g.browser) {
      if (g.browser.tabs && g.browser.tabs !== chromeApi.tabs) {
        g.browser.tabs.query = chromeApi.tabs.query;
        g.browser.tabs.get = chromeApi.tabs.get;
        g.browser.tabs.getCurrent = chromeApi.tabs.getCurrent;
        g.browser.tabs.duplicate = chromeApi.tabs.duplicate;
      }
      g.browser.windows = chromeApi.windows;
      if (!g.browser.webNavigation) g.browser.webNavigation = chromeApi.webNavigation;
      if (chromeApi.proxy && !g.browser.proxy) g.browser.proxy = chromeApi.proxy;
      g.browser.cookies = chromeApi.cookies;
      g.browser.downloads = chromeApi.downloads;
      g.browser.notifications = chromeApi.notifications;
      forceAction(g.browser, actionClicked);
    }
  } catch (error) {}

  /* Chrome sidePanel → docked WebContentsView (Electron has no native side panel). */
  try {
    var sidePath = 'sidepanel.html';
    try {
      var sideManifest = chromeApi.runtime.getManifest();
      if (sideManifest && sideManifest.side_panel && sideManifest.side_panel.default_path) {
        sidePath = sideManifest.side_panel.default_path;
      }
    } catch (error) {}
    g.__kairoSidePath = sidePath;
    g.__kairoSideDisabled = false;
    function sidePanelUrl(path) {
      var target = path || g.__kairoSidePath || sidePath;
      try {
        if (target && !/^[a-z][a-z0-9+.-]*:/i.test(target)) return chromeApi.runtime.getURL(target);
      } catch (error) {}
      return target;
    }
    function openSidePanel(options, callback) {
      // Never block open for mode switches — enabled:false still allows explicit open().
      var path = g.__kairoSidePath || sidePath;
      try {
        if (options && typeof options.path === 'string') path = options.path;
      } catch (error) {}
      var url = sidePanelUrl(path);
      try { console.log('kairo-open-sidepanel ' + chromeApi.runtime.id + ' ' + encodeURIComponent(url)); } catch (error) {}
      // Also clear the toolbar popup so later clicks keep opening the docked panel.
      try { console.log('kairo-set-popup ' + chromeApi.runtime.id + ' -'); } catch (error) {}
      if (typeof callback === 'function') { try { callback(); } catch (error) {} }
      return Promise.resolve();
    }
    function closeSidePanel(_options, callback) {
      try { console.log('kairo-close-sidepanel ' + chromeApi.runtime.id); } catch (error) {}
      if (typeof callback === 'function') { try { callback(); } catch (error) {} }
      return Promise.resolve();
    }
    function setSideOptions(options, callback) {
      try {
        if (options && typeof options.path === 'string') g.__kairoSidePath = options.path;
        if (options && options.enabled === false) g.__kairoSideDisabled = true;
        if (options && options.enabled === true) g.__kairoSideDisabled = false;
        var path = g.__kairoSidePath || sidePath || '';
        var enabled = g.__kairoSideDisabled ? '0' : '1';
        console.log('kairo-side-options ' + chromeApi.runtime.id + ' ' + enabled + ' ' + encodeURIComponent(path));
      } catch (error) {}
      if (typeof callback === 'function') { try { callback(); } catch (error) {} }
      return Promise.resolve();
    }
    function getSideOptions(_options, callback) {
      var value = { path: g.__kairoSidePath || sidePath, enabled: !g.__kairoSideDisabled };
      if (typeof callback === 'function') { try { callback(value); } catch (error) {} }
      return Promise.resolve(value);
    }
    function setSideBehavior(behavior, callback) {
      try {
        g.__kairoSideOnAction = !!(behavior && behavior.openPanelOnActionClick);
        console.log('kairo-side-behavior ' + chromeApi.runtime.id + ' ' + (g.__kairoSideOnAction ? '1' : '0'));
      } catch (error) {}
      if (typeof callback === 'function') { try { callback(); } catch (error) {} }
      return Promise.resolve();
    }
    function getSideBehavior(callback) {
      var value = { openPanelOnActionClick: !!g.__kairoSideOnAction };
      if (typeof callback === 'function') { try { callback(value); } catch (error) {} }
      return Promise.resolve(value);
    }
    var sideMethods = {
      open: openSidePanel,
      close: closeSidePanel,
      setOptions: setSideOptions,
      getOptions: getSideOptions,
      setPanelBehavior: setSideBehavior,
      getPanelBehavior: getSideBehavior,
    };
    function makeSideProxy(native) {
      var base = native && typeof native === 'object' ? native : {};
      return new Proxy(base, {
        get: function (target, prop) {
          if (Object.prototype.hasOwnProperty.call(sideMethods, prop)) return sideMethods[prop];
          var value;
          try { value = target[prop]; } catch (error) { return undefined; }
          if (typeof value === 'function') {
            try { return value.bind(target); } catch (error) { return value; }
          }
          return value;
        },
        set: function (target, prop, value) {
          if (Object.prototype.hasOwnProperty.call(sideMethods, prop)) return true;
          try { target[prop] = value; } catch (error) {}
          return true;
        },
        has: function (target, prop) {
          if (Object.prototype.hasOwnProperty.call(sideMethods, prop)) return true;
          try { return prop in target; } catch (error) { return false; }
        },
      });
    }
    function forceSidePanel(owner) {
      if (!owner) return;
      var proxy = makeSideProxy(owner.sidePanel);
      try {
        Object.defineProperty(owner, 'sidePanel', {
          configurable: true,
          enumerable: true,
          get: function () { return proxy; },
          set: function (next) { proxy = makeSideProxy(next); },
        });
        return;
      } catch (error) {}
      try {
        Object.defineProperty(owner, 'sidePanel', {
          value: proxy,
          writable: true,
          configurable: true,
          enumerable: true,
        });
        return;
      } catch (error2) {}
      try { owner.sidePanel = proxy; } catch (error3) {}
      try {
        if (owner.sidePanel && owner.sidePanel !== proxy) {
          owner.sidePanel.open = openSidePanel;
          owner.sidePanel.close = closeSidePanel;
          owner.sidePanel.setOptions = setSideOptions;
          owner.sidePanel.getOptions = getSideOptions;
          owner.sidePanel.setPanelBehavior = setSideBehavior;
          owner.sidePanel.getPanelBehavior = getSideBehavior;
        }
      } catch (error4) {}
    }
    forceSidePanel(chromeApi);
    if (g.browser) forceSidePanel(g.browser);
    g.__kairoForceSidePanel = forceSidePanel;
  } catch (error) {}

  /* Extensions like Frontrun only call sidePanel.open after tabs.query finds an
     active tab. Electron often returns []. Always seed one so the button works. */
  try {
    if (chromeApi.tabs && typeof chromeApi.tabs.query === 'function') {
      var sideQuery = chromeApi.tabs.query.bind(chromeApi.tabs);
      chromeApi.tabs.query = function (info, callback) {
        var asked = sideQuery(info || {});
        var seed = function (tabs) {
          tabs = Array.isArray(tabs) ? tabs.slice() : [];
          var wantsActive = !!(info && (info.active === true || info.highlighted === true || info.currentWindow === true || info.lastFocusedWindow === true));
          if (wantsActive && !tabs.length) {
            var hint = typeof pageTabId === 'function' ? pageTabId() : -1;
            var known = typeof pageUrl === 'function' ? pageUrl() : '';
            tabs = [{
              id: hint >= 0 ? hint : 1,
              windowId: 1,
              index: 0,
              active: true,
              highlighted: true,
              pinned: false,
              audible: false,
              discarded: false,
              autoDiscardable: true,
              mutedInfo: { muted: false },
              url: known || 'https://example.com/',
              title: '',
              status: 'complete',
              incognito: false,
            }];
          } else {
            for (var i = 0; i < tabs.length; i++) {
              if (tabs[i] && tabs[i].windowId == null) tabs[i] = Object.assign({}, tabs[i], { windowId: 1 });
            }
          }
          if (typeof callback === 'function') { try { callback(tabs); } catch (error) {} }
          return tabs;
        };
        if (asked && typeof asked.then === 'function') return asked.then(seed, function () { return seed([]); });
        return Promise.resolve(seed(asked));
      };
      if (g.browser && g.browser.tabs) g.browser.tabs.query = chromeApi.tabs.query;
    }
  } catch (error) {}

  /* Re-assert action + sidePanel overrides — Electron ships native no-ops. */
  try {
    forceAction(chromeApi, actionClicked);
    if (g.browser) forceAction(g.browser, actionClicked);
  } catch (error) {}
  try {
    if (typeof g.__kairoForceSidePanel === 'function') {
      g.__kairoForceSidePanel(chromeApi);
      if (g.browser) g.__kairoForceSidePanel(g.browser);
    }
  } catch (error) {}
  try {
    var sideOpen = chromeApi.sidePanel && chromeApi.sidePanel.open;
    console.log(
      'kairo-hooks ' +
        chromeApi.runtime.id +
        ' action=' +
        (chromeApi.action && chromeApi.action.setPopup === setActionPopup ? '1' : '0') +
        ' side=' +
        (sideOpen && String(sideOpen).indexOf('kairo-open-sidepanel') >= 0 ? '1' : '0'),
    );
  } catch (error) {}

  /* Detect popup → sidepanel mode switches from the popup page itself.
     Electron's action.setPopup is a native no-op, so SW signals are unreliable.
     Messages like { mode: 'sidepanel' } from the open popup are trustworthy. */
  try {
    function inferUiMode(payload) {
      if (payload == null) return null;
      if (typeof payload === 'string') {
        if (/sidepanel|side_panel|side-panel/i.test(payload) && /mode|uiMode|setUiMode/i.test(payload)) return 'side';
        if (/(mode|uiMode|setUiMode)/i.test(payload) && /"popup"|:popup/i.test(payload) && !/sidepanel/i.test(payload)) return 'popup';
        return null;
      }
      if (typeof payload !== 'object') return null;
      var mode = payload.mode || payload.uiMode || payload.viewMode || payload.panelMode
        || (payload.body && (payload.body.mode || payload.body.uiMode))
        || (payload.data && (payload.data.mode || payload.data.uiMode))
        || (payload.payload && (payload.payload.mode || payload.payload.uiMode));
      if (mode === 'sidepanel' || mode === 'side_panel' || mode === 'sidebar' || mode === 'side-panel') return 'side';
      if (mode === 'popup' || mode === 'window' || mode === 'floating') return 'popup';
      try {
        return inferUiMode(JSON.stringify(payload));
      } catch (error) {
        return null;
      }
    }
    function signalUiMode(mode) {
      if (mode === 'side') {
        try { console.log('kairo-set-popup ' + chromeApi.runtime.id + ' -'); } catch (error) {}
      } else if (mode === 'popup') {
        try { console.log('kairo-set-popup ' + chromeApi.runtime.id + ' popup.html'); } catch (error) {}
      }
    }
    if (chromeApi.runtime && typeof chromeApi.runtime.sendMessage === 'function') {
      var nativeSend = chromeApi.runtime.sendMessage.bind(chromeApi.runtime);
      chromeApi.runtime.sendMessage = function () {
        try {
          var msg = arguments[0];
          if (typeof msg === 'string' && arguments.length > 1) msg = arguments[1];
          signalUiMode(inferUiMode(msg));
        } catch (error) {}
        return nativeSend.apply(chromeApi.runtime, arguments);
      };
    }
    if (chromeApi.runtime && typeof chromeApi.runtime.connect === 'function') {
      var nativeConnect = chromeApi.runtime.connect.bind(chromeApi.runtime);
      chromeApi.runtime.connect = function () {
        var port = nativeConnect.apply(chromeApi.runtime, arguments);
        try {
          if (port && typeof port.postMessage === 'function') {
            var nativePost = port.postMessage.bind(port);
            port.postMessage = function (msg) {
              try { signalUiMode(inferUiMode(msg)); } catch (error) {}
              return nativePost(msg);
            };
          }
        } catch (error) {}
        return port;
      };
    }
  } catch (error) {}

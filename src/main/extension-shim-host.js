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
  try {
    if (!chromeApi.action) chromeApi.action = {};
    chromeApi.action.onClicked = actionClicked;
  } catch (error) {}
  try {
    if (!chromeApi.browserAction) chromeApi.browserAction = {};
    chromeApi.browserAction.onClicked = browserClicked;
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
      if (g.browser.action) g.browser.action.onClicked = actionClicked;
      if (g.browser.browserAction) g.browser.browserAction.onClicked = browserClicked;
    }
  } catch (error) {}

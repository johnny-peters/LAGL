(function () {
  window.LAGL = window.LAGL || {};

  var DB_NAME = 'lagl.howto';
  var DB_VERSION = 1;
  var STORE = 'guides';
  var RECORD_KEY = 'HowToLiveBetter';
  var DEFAULT_SRC = 'vendor/HowToLiveBetter.html';
  var UPDATE_URL =
    'https://github.com/eternity4719/HowToLiveBetter/releases/download/epub-latest/HowToLiveBetter.html';
  var SITE_URL = 'https://eternity4719.github.io/HowToLiveBetter/';
  var RELEASE_API =
    'https://api.github.com/repos/eternity4719/HowToLiveBetter/releases/tags/epub-latest';
  var META_KEY = 'lagl.howto.meta';
  var REMOTE_CACHE_KEY = 'lagl.howto.remoteMeta';
  var REMOTE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

  var activeBlobUrl = null;
  var updateCheckPromise = null;
  var lastUpdateStatus = {
    state: 'checking', // 'checking' | 'latest' | 'available' | 'unknown'
    label: '检查中…',
    canUpdate: false,
    localSize: 0,
    remoteSize: 0,
    remoteUpdatedAt: '',
    checkedAt: ''
  };

  function readMeta() {
    try {
      var raw = window.localStorage.getItem(META_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function writeMeta(meta) {
    try {
      window.localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch (_err) {
      // ignore quota
    }
  }

  function readRemoteCache() {
    try {
      var raw = window.localStorage.getItem(REMOTE_CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.fetchedAt) return null;
      if (Date.now() - Number(parsed.fetchedAt) > REMOTE_CACHE_TTL_MS) return null;
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function writeRemoteCache(remote) {
    try {
      window.localStorage.setItem(
        REMOTE_CACHE_KEY,
        JSON.stringify({
          fetchedAt: Date.now(),
          size: remote.size,
          updatedAt: remote.updatedAt,
          name: remote.name || 'HowToLiveBetter.html'
        })
      );
    } catch (_err) {
      // ignore
    }
  }

  function extractFingerprint(html) {
    var text = String(html || '');
    var gen = text.match(/生成于\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})/);
    var commit = text.match(/正文提交\s+([0-9a-f]+)/i);
    return {
      generatedAt: gen ? gen[1] : '',
      commit: commit ? commit[1] : ''
    };
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('当前浏览器不支持 IndexedDB'));
        return;
      }
      var req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('无法打开本地指南库'));
      };
    });
  }

  function idbGet() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readonly');
        var store = tx.objectStore(STORE);
        var req = store.get(RECORD_KEY);
        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function () {
          reject(req.error || new Error('读取本地指南失败'));
        };
      });
    });
  }

  function idbPut(htmlText, meta) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var store = tx.objectStore(STORE);
        var payload = {
          html: htmlText,
          updatedAt: meta.updatedAt,
          source: meta.source,
          size: meta.size,
          generatedAt: meta.generatedAt || '',
          commit: meta.commit || '',
          remoteSize: meta.remoteSize || 0
        };
        var req = store.put(payload, RECORD_KEY);
        req.onsuccess = function () {
          writeMeta({
            updatedAt: meta.updatedAt,
            source: meta.source,
            size: meta.size,
            generatedAt: meta.generatedAt || '',
            commit: meta.commit || '',
            remoteSize: meta.remoteSize || 0
          });
          resolve(payload);
        };
        req.onerror = function () {
          reject(req.error || new Error('保存指南失败'));
        };
      });
    });
  }

  function idbClear() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var store = tx.objectStore(STORE);
        var req = store.delete(RECORD_KEY);
        req.onsuccess = function () {
          try {
            window.localStorage.removeItem(META_KEY);
          } catch (_err) {
            // ignore
          }
          resolve();
        };
        req.onerror = function () {
          reject(req.error || new Error('清除本地指南失败'));
        };
      });
    });
  }

  function revokeBlobUrl() {
    if (activeBlobUrl) {
      try {
        URL.revokeObjectURL(activeBlobUrl);
      } catch (_err) {
        // ignore
      }
      activeBlobUrl = null;
    }
  }

  function formatBytes(size) {
    var n = Number(size) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      var y = d.getFullYear();
      var m = String(d.getMonth() + 1).padStart(2, '0');
      var day = String(d.getDate()).padStart(2, '0');
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      return y + '-' + m + '-' + day + ' ' + hh + ':' + mm;
    } catch (_err) {
      return '';
    }
  }

  function getStatusText() {
    var meta = readMeta();
    var updateHint =
      lastUpdateStatus.state === 'latest'
        ? '已是最新'
        : lastUpdateStatus.state === 'available'
          ? '有新版本可更新'
          : lastUpdateStatus.state === 'checking'
            ? '正在检查更新…'
            : '';
    if (!meta) {
      return updateHint ? '当前使用内置版本 · ' + updateHint : '当前使用内置版本，可随时更新';
    }
    var sourceLabel =
      meta.source === 'remote' ? '在线更新' : meta.source === 'import' ? '本地导入' : '自定义';
    var parts = ['已使用' + sourceLabel + '版'];
    if (meta.updatedAt) parts.push(formatTime(meta.updatedAt));
    if (meta.size) parts.push(formatBytes(meta.size));
    if (updateHint) parts.push(updateHint);
    return parts.join(' · ');
  }

  function getUpdateStatus() {
    return lastUpdateStatus;
  }

  async function getLocalSize() {
    try {
      var cached = await idbGet();
      if (cached) {
        if (cached.size) return Number(cached.size) || 0;
        if (cached.html) return new Blob([cached.html]).size;
      }
    } catch (_err) {
      // fall through
    }
    var meta = readMeta();
    if (meta && meta.size) return Number(meta.size) || 0;

    try {
      var res = await fetch(DEFAULT_SRC, { method: 'HEAD', cache: 'no-cache' });
      if (res.ok) {
        var len = Number(res.headers.get('Content-Length'));
        if (Number.isFinite(len) && len > 0) return len;
      }
    } catch (_err2) {
      // ignore
    }
    return 0;
  }

  async function fetchRemoteReleaseMeta(force) {
    if (!force) {
      var cached = readRemoteCache();
      if (cached && cached.size) {
        return {
          size: Number(cached.size) || 0,
          updatedAt: cached.updatedAt || '',
          name: cached.name || 'HowToLiveBetter.html',
          fromCache: true
        };
      }
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () {
        controller.abort();
      }, 8000);
    }
    try {
      var res = await fetch(RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-cache',
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      var data = await res.json();
      var assets = Array.isArray(data.assets) ? data.assets : [];
      var asset =
        assets.find(function (item) {
          return item && item.name === 'HowToLiveBetter.html';
        }) || assets[0];
      if (!asset || !asset.size) {
        throw new Error('未找到指南发布文件');
      }
      var remote = {
        size: Number(asset.size) || 0,
        updatedAt: asset.updated_at || data.published_at || '',
        name: asset.name || 'HowToLiveBetter.html',
        fromCache: false
      };
      writeRemoteCache(remote);
      return remote;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function buildUpdateStatus(localSize, remote, stateOverride) {
    var remoteSize = remote && remote.size ? Number(remote.size) || 0 : 0;
    var state = stateOverride;
    if (!state) {
      if (!remoteSize || !localSize) {
        state = 'unknown';
      } else if (localSize === remoteSize) {
        state = 'latest';
      } else {
        state = 'available';
      }
    }
    var label =
      state === 'latest' ? '已是最新' : state === 'checking' ? '检查中…' : '可更新';
    lastUpdateStatus = {
      state: state,
      label: label,
      canUpdate: state !== 'latest' && state !== 'checking',
      localSize: localSize || 0,
      remoteSize: remoteSize,
      remoteUpdatedAt: (remote && remote.updatedAt) || '',
      checkedAt: new Date().toISOString()
    };
    return lastUpdateStatus;
  }

  async function checkForUpdates(options) {
    var opts = options || {};
    if (updateCheckPromise && !opts.force) {
      return updateCheckPromise;
    }

    lastUpdateStatus = buildUpdateStatus(lastUpdateStatus.localSize, null, 'checking');

    updateCheckPromise = (async function () {
      var localSize = 0;
      try {
        localSize = await getLocalSize();
      } catch (_err) {
        localSize = 0;
      }

      try {
        var remote = await fetchRemoteReleaseMeta(Boolean(opts.force));
        return buildUpdateStatus(localSize, remote);
      } catch (_err) {
        // 检查失败时仍允许用户手动更新，避免按钮被锁死
        return buildUpdateStatus(localSize, null, 'available');
      }
    })();

    try {
      return await updateCheckPromise;
    } finally {
      updateCheckPromise = null;
    }
  }

  async function resolveReaderSrc() {
    revokeBlobUrl();
    try {
      var cached = await idbGet();
      if (cached && cached.html) {
        var blob = new Blob([cached.html], { type: 'text/html;charset=utf-8' });
        activeBlobUrl = URL.createObjectURL(blob);
        return {
          src: activeBlobUrl,
          source: cached.source || 'custom',
          meta: cached
        };
      }
    } catch (_err) {
      // fall through to bundled copy
    }
    return {
      src: DEFAULT_SRC,
      source: 'bundled',
      meta: null
    };
  }

  function validateHtml(text) {
    var html = String(text || '');
    if (html.length < 10000) {
      throw new Error('文件过小，不像完整的指南 HTML');
    }
    if (!/高性价比人生指南/.test(html) && !/HowToLiveBetter/i.test(html)) {
      throw new Error('未识别到「高性价比人生指南」内容，请确认文件正确');
    }
    return html;
  }

  async function saveHtml(htmlText, source, remoteHint) {
    var html = validateHtml(htmlText);
    var fp = extractFingerprint(html);
    var meta = {
      updatedAt: (remoteHint && remoteHint.updatedAt) || new Date().toISOString(),
      source: source || 'import',
      size: new Blob([html]).size,
      generatedAt: fp.generatedAt,
      commit: fp.commit,
      remoteSize: remoteHint && remoteHint.size ? Number(remoteHint.size) || 0 : undefined
    };
    await idbPut(html, meta);
    if (remoteHint && remoteHint.size) {
      writeRemoteCache({
        size: remoteHint.size,
        updatedAt: remoteHint.updatedAt || meta.updatedAt,
        name: 'HowToLiveBetter.html'
      });
      buildUpdateStatus(meta.size, remoteHint, 'latest');
    } else {
      // 导入后重新比对远程版本
      try {
        await checkForUpdates({ force: true });
      } catch (_err) {
        buildUpdateStatus(meta.size, null, 'available');
      }
    }
    return meta;
  }

  async function importFile(file) {
    if (!file) throw new Error('未选择文件');
    var text = await file.text();
    return saveHtml(text, 'import');
  }

  async function tryRemoteUpdate() {
    var remoteMeta = null;
    try {
      remoteMeta = await fetchRemoteReleaseMeta(true);
    } catch (_err) {
      remoteMeta = null;
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () {
        controller.abort();
      }, 60000);
    }
    try {
      var res = await fetch(UPDATE_URL, {
        cache: 'no-cache',
        redirect: 'follow',
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      var text = await res.text();
      var hint = remoteMeta
        ? { size: remoteMeta.size, updatedAt: remoteMeta.updatedAt }
        : { size: new Blob([text]).size, updatedAt: new Date().toISOString() };
      return await saveHtml(text, 'remote', hint);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function resetToBundled() {
    await idbClear();
    revokeBlobUrl();
    await checkForUpdates({ force: true });
  }

  window.LAGL.howto = {
    DEFAULT_SRC: DEFAULT_SRC,
    UPDATE_URL: UPDATE_URL,
    SITE_URL: SITE_URL,
    RELEASE_API: RELEASE_API,
    readMeta: readMeta,
    getStatusText: getStatusText,
    getUpdateStatus: getUpdateStatus,
    checkForUpdates: checkForUpdates,
    resolveReaderSrc: resolveReaderSrc,
    importFile: importFile,
    tryRemoteUpdate: tryRemoteUpdate,
    resetToBundled: resetToBundled,
    revokeBlobUrl: revokeBlobUrl,
    formatBytes: formatBytes,
    formatTime: formatTime
  };
})();

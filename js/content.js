(function () {
  window.LAGL = window.LAGL || {};

  var textCache = new Map();
  var docCache = new Map();
  var sourceMode = 'loading'; // 'github' | 'local'

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fetchWithTimeout(url, timeoutMs) {
    if (typeof AbortController === 'undefined') {
      return fetch(url, { cache: 'no-cache' });
    }
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, timeoutMs);

    return fetch(url, { signal: controller.signal, cache: 'no-cache' }).finally(function () {
      clearTimeout(timer);
    });
  }

  async function tryFetchText(url, timeoutMs) {
    var res = await fetchWithTimeout(url, timeoutMs);
    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' for ' + url);
    }
    return await res.text();
  }

  async function fetchText(relPath) {
    var cleanPath = String(relPath || '').replace(/^\/+/, '');
    if (textCache.has(cleanPath)) {
      return textCache.get(cleanPath);
    }

    var cfg = window.LAGL.config;
    var text = null;

    if (sourceMode !== 'local') {
      try {
        text = await tryFetchText(cfg.toRemoteUrl(cleanPath), cfg.remoteTimeoutMs);
        if (sourceMode === 'loading') {
          sourceMode = 'github';
        }
      } catch (_remoteErr) {
        if (sourceMode === 'loading') {
          sourceMode = 'local';
        }
      }
    }

    if (text === null) {
      text = await tryFetchText(cfg.toLocalUrl(cleanPath), 5000);
      if (sourceMode === 'loading') {
        sourceMode = 'local';
      }
    }

    textCache.set(cleanPath, text);
    return text;
  }

  function parseScalar(raw) {
    var val = raw.trim();
    if (val === '[]') return [];
    if (val === 'true') return true;
    if (val === 'false') return false;
    if (val === 'null' || val === '~') return null;

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      return val.slice(1, -1);
    }

    if (val.startsWith('[') && val.endsWith(']')) {
      var inner = val.slice(1, -1).trim();
      if (!inner) return [];
      return inner.split(',').map(function (item) {
        return parseScalar(item);
      });
    }

    if (/^-?\d+(\.\d+)?$/.test(val)) {
      return Number(val);
    }

    return val;
  }

  function parseFrontmatter(rawText) {
    var normalized = String(rawText || '').replace(/\r\n/g, '\n');
    if (!normalized.startsWith('---\n')) {
      return { meta: {}, body: normalized };
    }

    var endIndex = normalized.indexOf('\n---\n', 4);
    var endMarkerLen = 5;
    if (endIndex === -1 && normalized.endsWith('\n---')) {
      endIndex = normalized.length - 4;
      endMarkerLen = 4;
    }
    if (endIndex === -1) {
      return { meta: {}, body: normalized };
    }

    var yamlBlock = normalized.slice(4, endIndex);
    var body = normalized.slice(endIndex + endMarkerLen).replace(/^\n+/, '');
    var meta = {};
    var currentListKey = null;

    yamlBlock.split('\n').forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;

      if (currentListKey && trimmed.startsWith('- ')) {
        meta[currentListKey].push(parseScalar(trimmed.slice(2)));
        return;
      }

      var colonIdx = line.indexOf(':');
      if (colonIdx === -1) return;

      var key = line.slice(0, colonIdx).trim();
      var rest = line.slice(colonIdx + 1).trim();
      if (rest === '') {
        meta[key] = [];
        currentListKey = key;
      } else {
        meta[key] = parseScalar(rest);
        currentListKey = null;
      }
    });

    return { meta: meta, body: body };
  }

  function renderMarkdown(markdownText) {
    var rawHtml = '';
    if (window.marked && typeof window.marked.parse === 'function') {
      rawHtml = window.marked.parse(markdownText, { gfm: true, breaks: false });
    } else {
      rawHtml = '<pre>' + escapeHtml(markdownText) + '</pre>';
    }

    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
      return window.DOMPurify.sanitize(rawHtml);
    }
    return rawHtml;
  }

  async function loadManifest() {
    var manifestPath = window.LAGL.config.contentRoot + '/manifest.json';
    var raw = await fetchText(manifestPath);
    return JSON.parse(raw);
  }

  async function loadMarkdown(relPath) {
    var cleanPath = String(relPath || '').replace(/^\/+/, '');
    if (docCache.has(cleanPath)) {
      return docCache.get(cleanPath);
    }
    var raw = await fetchText(cleanPath);
    var parsed = parseFrontmatter(raw);
    var doc = {
      path: cleanPath,
      meta: parsed.meta,
      body: parsed.body,
      html: renderMarkdown(parsed.body)
    };
    docCache.set(cleanPath, doc);
    return doc;
  }

  async function loadRecipes(manifest) {
    var dietPaths = (manifest && manifest.daily && manifest.daily.dietRecipes) || [];
    var docs = await Promise.all(
      dietPaths.map(function (p) {
        return loadMarkdown(p);
      })
    );
    return docs.filter(function (doc) {
      return doc && doc.meta && doc.meta.kind === 'day';
    });
  }

  window.LAGL.content = {
    getSourceMode: function () {
      return sourceMode;
    },
    escapeHtml: escapeHtml,
    loadManifest: loadManifest,
    loadMarkdown: loadMarkdown,
    loadRecipes: loadRecipes,
    parseFrontmatter: parseFrontmatter
  };
})();

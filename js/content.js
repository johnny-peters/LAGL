(function () {
  window.LAGL = window.LAGL || {};

  var textCache = new Map();
  var docCache = new Map();
  var sourceMode = 'loading'; // 'local' | 'github' | 'synced'
  var remoteAvailable = false;
  var syncListeners = [];

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readSessionCache(cleanPath) {
    try {
      return window.sessionStorage.getItem(window.LAGL.config.sessionCachePrefix + cleanPath);
    } catch (_err) {
      return null;
    }
  }

  function writeSessionCache(cleanPath, text) {
    try {
      window.sessionStorage.setItem(window.LAGL.config.sessionCachePrefix + cleanPath, text);
    } catch (_err) {
      // Ignore quota errors
    }
  }

  function fetchWithTimeout(url, timeoutMs, cacheMode) {
    var mode = cacheMode || 'default';
    if (typeof AbortController === 'undefined') {
      return fetch(url, { cache: mode });
    }
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, timeoutMs);

    return fetch(url, { signal: controller.signal, cache: mode }).finally(function () {
      clearTimeout(timer);
    });
  }

  async function tryFetchText(url, timeoutMs, cacheMode) {
    var res = await fetchWithTimeout(url, timeoutMs, cacheMode);
    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' for ' + url);
    }
    return await res.text();
  }

  async function tryFetchLocalWithRetry(url, timeoutMs) {
    try {
      return await tryFetchText(url, timeoutMs, 'default');
    } catch (_firstErr) {
      return await tryFetchText(url, timeoutMs, 'no-cache');
    }
  }

  // SWR: prefer instant local same-origin (or session cache), fallback to GitHub Raw if local fails
  async function fetchText(relPath) {
    var cleanPath = String(relPath || '').replace(/^\/+/, '');
    if (textCache.has(cleanPath)) {
      return textCache.get(cleanPath);
    }

    var cached = readSessionCache(cleanPath);
    if (cached !== null) {
      textCache.set(cleanPath, cached);
      if (sourceMode === 'loading') sourceMode = 'local';
      return cached;
    }

    var cfg = window.LAGL.config;
    var text = null;

    if (remoteAvailable) {
      try {
        text = await tryFetchText(cfg.toRemoteUrl(cleanPath), cfg.remoteTimeoutMs, 'no-cache');
        sourceMode = 'github';
      } catch (_e) {
        // fallback to local below
      }
    }

    if (text === null) {
      try {
        text = await tryFetchLocalWithRetry(cfg.toLocalUrl(cleanPath), cfg.localTimeoutMs);
        if (sourceMode === 'loading') {
          sourceMode = 'local';
        }
      } catch (localErr) {
        try {
          text = await tryFetchText(cfg.toRemoteUrl(cleanPath), cfg.remoteTimeoutMs, 'no-cache');
          remoteAvailable = true;
          sourceMode = 'github';
        } catch (_remoteErr) {
          throw localErr;
        }
      }
    }

    textCache.set(cleanPath, text);
    writeSessionCache(cleanPath, text);
    return text;
  }

  // Background silent sync with GitHub Raw; never blocks initial paint
  async function syncRemoteInBackground(currentManifest) {
    var cfg = window.LAGL.config;
    var manifestPath = cfg.contentRoot + '/manifest.json';
    try {
      var remoteManifestRaw = await tryFetchText(
        cfg.toRemoteUrl(manifestPath),
        cfg.remoteTimeoutMs,
        'no-cache'
      );
      var remoteManifest = JSON.parse(remoteManifestRaw);
      remoteAvailable = true;

      var prevRaw = textCache.get(manifestPath);
      var changed = prevRaw !== remoteManifestRaw;

      // Also refresh cached markdown files silently if manifest reachable
      var pathsToRefresh = [];
      textCache.forEach(function (_val, key) {
        if (key !== manifestPath) pathsToRefresh.push(key);
      });

      var updatedPaths = [];
      await Promise.all(
        pathsToRefresh.map(function (p) {
          return tryFetchText(cfg.toRemoteUrl(p), cfg.remoteTimeoutMs, 'no-cache')
            .then(function (freshText) {
              if (freshText !== textCache.get(p)) {
                textCache.set(p, freshText);
                writeSessionCache(p, freshText);
                docCache.delete(p);
                updatedPaths.push(p);
              }
            })
            .catch(function () {
              // Ignore individual file sync error
            });
        })
      );

      textCache.set(manifestPath, remoteManifestRaw);
      writeSessionCache(manifestPath, remoteManifestRaw);
      sourceMode = 'github';

      syncListeners.forEach(function (fn) {
        try {
          fn({
            sourceMode: sourceMode,
            manifestChanged: changed,
            manifest: remoteManifest,
            updatedPaths: updatedPaths
          });
        } catch (_err) {
          // ignore
        }
      });
    } catch (_err) {
      // Remote repo empty or unreachable; keep instant local mode silently
    }
  }

  function onRemoteSync(fn) {
    if (typeof fn === 'function') {
      syncListeners.push(fn);
    }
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

  function wrapTablesForMobile(html) {
    return String(html || '').replace(/<table([\s\S]*?)<\/table>/gi, function (match) {
      return '<div class="table-scroll">' + match + '</div>';
    });
  }

  function renderMarkdown(markdownText) {
    var rawHtml = '';
    if (window.marked && typeof window.marked.parse === 'function') {
      rawHtml = window.marked.parse(markdownText, { gfm: true, breaks: false });
    } else {
      rawHtml = '<pre>' + escapeHtml(markdownText) + '</pre>';
    }

    var clean =
      window.DOMPurify && typeof window.DOMPurify.sanitize === 'function'
        ? window.DOMPurify.sanitize(rawHtml)
        : rawHtml;

    return wrapTablesForMobile(clean);
  }

  // Extract structured meals (breakfast/lunch/dinner/snack) from recipe markdown body
  function parseRecipeMeals(body) {
    var text = String(body || '').replace(/\r\n/g, '\n');
    var lines = text.split('\n');
    var meals = [];
    var current = null;

    var keyMap = [
      { key: 'breakfast', match: '早餐' },
      { key: 'lunch', match: '午餐' },
      { key: 'dinner', match: '晚餐' },
      { key: 'snack', match: '加餐' }
    ];

    lines.forEach(function (line) {
      var topMatch = line.match(/^- \*\*(.+?)\*\*/);
      if (topMatch) {
        var header = topMatch[1].trim();
        var found = keyMap.find(function (k) {
          return header.indexOf(k.match) !== -1;
        });
        if (found) {
          current = { key: found.key, label: header, items: [] };
          meals.push(current);
          return;
        }
      }

      if (current) {
        var subMatch = line.match(/^\s{2,}-\s+(.+)/);
        if (subMatch) {
          current.items.push(subMatch[1].trim());
        } else if (/^##\s+/.test(line)) {
          current = null;
        }
      }
    });

    return meals;
  }

  async function loadManifest() {
    var manifestPath = window.LAGL.config.contentRoot + '/manifest.json';
    var raw = await fetchText(manifestPath);
    return JSON.parse(raw);
  }

  function stripMealsSection(body) {
    return String(body || '')
      .replace(/\r\n/g, '\n')
      .replace(/##\s*一日三餐安排[\s\S]*?(?=\n##\s+|$)/, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function loadMarkdown(relPath) {
    var cleanPath = String(relPath || '').replace(/^\/+/, '');
    if (docCache.has(cleanPath)) {
      return docCache.get(cleanPath);
    }
    var raw = await fetchText(cleanPath);
    var parsed = parseFrontmatter(raw);
    var isDayRecipe = Boolean(parsed.meta && parsed.meta.kind === 'day');
    var meals = isDayRecipe ? parseRecipeMeals(parsed.body) : [];
    var doc = {
      path: cleanPath,
      meta: parsed.meta,
      body: parsed.body,
      html: renderMarkdown(parsed.body),
      meals: meals,
      notesHtml: meals.length ? renderMarkdown(stripMealsSection(parsed.body)) : ''
    };
    docCache.set(cleanPath, doc);
    return doc;
  }

  async function loadRecipes(manifest) {
    var dietPaths = (manifest && manifest.daily && manifest.daily.dietRecipes) || [];
    var settled = await Promise.allSettled(
      dietPaths.map(function (p) {
        return loadMarkdown(p);
      })
    );
    return settled
      .filter(function (item) {
        return item.status === 'fulfilled' && item.value && item.value.meta && item.value.meta.kind === 'day';
      })
      .map(function (item) {
        return item.value;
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
    parseFrontmatter: parseFrontmatter,
    syncRemoteInBackground: syncRemoteInBackground,
    onRemoteSync: onRemoteSync
  };
})();

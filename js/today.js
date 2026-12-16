(function () {
  window.LAGL = window.LAGL || {};

  var state = {
    manifest: null,
    recipes: [],
    activeModuleId: 'diet',
    dietTab: 'guide', // 'guide' | 'recipes'
    selectedRecipePath: null,
    drawerOpen: false
  };

  function getTodayInfo() {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    var weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return {
      key: y + '-' + m + '-' + d,
      display: y + ' 年 ' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · ' + weekdays[now.getDay()]
    };
  }

  function stableHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pickDailyItem(list, dateKey, salt) {
    if (!Array.isArray(list) || list.length === 0) return null;
    var idx = stableHash(dateKey + '::' + salt) % list.length;
    return list[idx];
  }

  function renderMacroBlock(meta) {
    var carb = Number(meta && meta.carb) || 0;
    var protein = Number(meta && meta.protein) || 0;
    var fat = Number(meta && meta.fat) || 0;
    var kcal = Number(meta && meta.kcal) || 0;
    return (
      '<div class="macro-bar" aria-label="碳水 ' +
      carb +
      '%，蛋白质 ' +
      protein +
      '%，脂肪 ' +
      fat +
      '%">' +
      '<span class="macro-seg-carb" style="width:' +
      carb +
      '%"></span>' +
      '<span class="macro-seg-protein" style="width:' +
      protein +
      '%"></span>' +
      '<span class="macro-seg-fat" style="width:' +
      fat +
      '%"></span>' +
      '</div>' +
      '<div class="macro-legend">' +
      '<span><i class="macro-dot dot-carb"></i>碳水 ' +
      carb +
      '%</span>' +
      '<span><i class="macro-dot dot-protein"></i>蛋白质 ' +
      protein +
      '%</span>' +
      '<span><i class="macro-dot dot-fat"></i>脂肪 ' +
      fat +
      '%</span>' +
      (kcal ? '<span>约 ' + kcal + ' kcal</span>' : '') +
      '</div>'
    );
  }

  function updateSourceBadge() {
    var badge = document.getElementById('source-badge');
    if (!badge) return;
    var mode = window.LAGL.content.getSourceMode();
    badge.setAttribute('data-mode', mode);
    if (mode === 'github') {
      badge.textContent = '内容源：GitHub Raw';
      badge.title = '已从 ' + window.LAGL.config.rawBaseUrl + ' 读取';
    } else if (mode === 'local') {
      badge.textContent = '内容源：本地回退';
      badge.title = '远端未就绪，当前读取同目录 content/';
    } else {
      badge.textContent = '正在加载内容…';
    }
  }

  function updateProfileBadges() {
    var prof = window.LAGL.profile.load();
    var allergens = window.LAGL.profile.parseAllergens(prof.allergensText);
    var totalCount = prof.conditions.length + allergens.length;

    var countBadge = document.getElementById('profile-count-badge');
    if (countBadge) {
      countBadge.textContent = totalCount > 0 ? '已设 ' + totalCount + ' 项' : '未设置';
    }

    var summaryEl = document.getElementById('today-profile-summary');
    if (summaryEl) {
      var esc = window.LAGL.content.escapeHtml;
      if (totalCount === 0) {
        summaryEl.innerHTML =
          '<span class="tag">当前未勾选体检异常项</span>' +
          '<button type="button" class="text-link-btn" data-open-profile="true">设置忌口</button>';
      } else {
        var tags = prof.conditions.map(function (id) {
          return '<span class="tag tag-warn">' + esc(window.LAGL.profile.getConditionLabel(id)) + '</span>';
        });
        allergens.forEach(function (al) {
          tags.push('<span class="tag">过敏：' + esc(al) + '</span>');
        });
        summaryEl.innerHTML = tags.join('');
      }
    }
  }

  function renderTodayStrip() {
    var today = getTodayInfo();
    var dateEl = document.getElementById('today-date');
    if (dateEl) {
      dateEl.textContent = today.display;
    }

    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    var filtered = window.LAGL.profile.filterRecipes(state.recipes, prof);
    var todayRecipe = pickDailyItem(filtered.available, today.key, 'diet');

    // 1. 今日食谱
    var dietCard = document.getElementById('today-diet-card');
    if (dietCard) {
      if (todayRecipe) {
        var exclNote =
          filtered.excluded.length > 0
            ? '已按档案排除 ' + filtered.excluded.length + ' 份忌口食谱'
            : '按日期稳定轮换';
        dietCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日食谱</span>' +
          '<span class="card-meta">' +
          esc(exclNote) +
          '</span>' +
          '</div>' +
          '<h2 class="card-title">' +
          esc(todayRecipe.meta.title || '今日推荐食谱') +
          '</h2>' +
          renderMacroBlock(todayRecipe.meta) +
          '<div class="card-actions">' +
          '<button type="button" class="text-link-btn" data-open-recipe="' +
          esc(todayRecipe.path) +
          '">查看完整三餐 →</button>' +
          '</div>';
      } else {
        dietCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日食谱</span>' +
          '<span class="card-meta">可用 0 / ' +
          state.recipes.length +
          '</span>' +
          '</div>' +
          '<div class="empty-diet-notice">' +
          '当前档案下没有可推荐食谱。系统严格遵守已勾选的忌口与过敏原，不会自动放宽限制。' +
          '</div>' +
          '<div class="card-actions">' +
          '<button type="button" class="text-link-btn" data-nav-module="health">前往健康档案查看 →</button>' +
          '</div>';
      }
    }

    // 2. 今日步数
    var stepsCard = document.getElementById('today-steps-card');
    if (stepsCard) {
      var steps = window.LAGL.profile.calculateSteps(prof);
      stepsCard.innerHTML =
        '<div class="card-head">' +
        '<span class="card-label">今日步数</span>' +
        '<span class="card-meta">生活参考</span>' +
        '</div>' +
        '<h2 class="card-title">' +
        esc(steps.targetText) +
        '</h2>' +
        '<p class="card-body-text">' +
        esc(steps.shortNote) +
        '</p>' +
        '<div class="card-actions">' +
        '<button type="button" class="text-link-btn" data-nav-module="exercise">查看计算过程与运动原则 →</button>' +
        '</div>';
    }

    // 3. 今日学习
    var learningCard = document.getElementById('today-learning-card');
    if (learningCard && state.manifest) {
      var learningItem = pickDailyItem(
        state.manifest.daily && state.manifest.daily.learningItems,
        today.key,
        'learning'
      );
      if (learningItem) {
        learningCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日学习</span>' +
          '<span class="card-meta">每日一条</span>' +
          '</div>' +
          '<h2 class="card-title">' +
          esc(learningItem.title) +
          '</h2>' +
          '<p class="card-body-text">' +
          esc(learningItem.summary) +
          (learningItem.action ? ' 今日小动作：' + esc(learningItem.action) : '') +
          '</p>' +
          '<div class="card-actions">' +
          '<button type="button" class="text-link-btn" data-nav-module="learning">查看书单与学习原则 →</button>' +
          '</div>';
      }
    }

    // 4. 今日财务前瞻
    var financeCard = document.getElementById('today-finance-card');
    if (financeCard && state.manifest) {
      var financeItem = pickDailyItem(
        state.manifest.daily && state.manifest.daily.financeItems,
        today.key,
        'finance'
      );
      if (financeItem) {
        financeCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日财务前瞻</span>' +
          '<span class="card-meta">通用规则</span>' +
          '</div>' +
          '<h2 class="card-title">' +
          esc(financeItem.title) +
          '</h2>' +
          '<p class="card-body-text">' +
          esc(financeItem.summary) +
          '</p>' +
          '<div class="card-actions">' +
          '<button type="button" class="text-link-btn" data-nav-module="finance">查看财务五层底座 →</button>' +
          '</div>';
      }
    }
  }

  function renderSidebar() {
    var nav = document.getElementById('module-nav');
    if (!nav || !state.manifest) return;
    var esc = window.LAGL.content.escapeHtml;

    nav.innerHTML = state.manifest.groups
      .map(function (group) {
        var items = group.modules
          .map(function (modId) {
            var mod = state.manifest.modules[modId];
            if (!mod) return '';
            var active = mod.id === state.activeModuleId;
            return (
              '<li>' +
              '<button type="button" class="nav-btn' +
              (active ? ' is-active' : '') +
              '" data-nav-module="' +
              esc(mod.id) +
              '"' +
              (active ? ' aria-current="page"' : '') +
              '>' +
              '<span>' +
              esc(mod.title) +
              '</span>' +
              '</button>' +
              '</li>'
            );
          })
          .join('');
        return (
          '<section class="nav-group">' +
          '<h2 class="nav-group-title">' +
          esc(group.title) +
          '</h2>' +
          '<ul class="nav-list">' +
          items +
          '</ul>' +
          '</section>'
        );
      })
      .join('');
  }

  function findGroupTitle(groupId) {
    if (!state.manifest) return '';
    for (var i = 0; i < state.manifest.groups.length; i++) {
      if (state.manifest.groups[i].id === groupId) {
        return state.manifest.groups[i].title;
      }
    }
    return '';
  }

  function renderDietPanel() {
    var panel = document.getElementById('module-panel');
    if (!panel) return;

    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    var filtered = window.LAGL.profile.filterRecipes(state.recipes, prof);
    var today = getTodayInfo();
    var todayRecipe = pickDailyItem(filtered.available, today.key, 'diet');

    var tabsHtml =
      '<div class="tabs-row" role="tablist" aria-label="饮食视图切换">' +
      '<button type="button" class="tab-btn' +
      (state.dietTab === 'guide' ? ' is-active' : '') +
      '" data-diet-tab="guide">饮食原则</button>' +
      '<button type="button" class="tab-btn' +
      (state.dietTab === 'recipes' ? ' is-active' : '') +
      '" data-diet-tab="recipes">每日食谱库（可用 ' +
      filtered.available.length +
      ' / ' +
      state.recipes.length +
      '）</button>' +
      '</div>';

    var filterBar =
      '<div class="filter-summary-bar">' +
      '<span>' +
      (filtered.excluded.length > 0
        ? '已按当前健康档案过滤掉 ' +
          filtered.excluded.length +
          ' 份含忌口或过敏原的食谱，下方仅保留当前可用食谱。'
        : '当前未触发食谱忌口，全部 ' + state.recipes.length + ' 份一日食谱均可轮换。') +
      '</span>' +
      '<button type="button" class="text-link-btn" data-open-profile="true">调整体检异常项</button>' +
      '</div>';

    if (state.dietTab === 'guide') {
      panel.innerHTML = tabsHtml + filterBar;
      return;
    }

    if (filtered.available.length === 0) {
      panel.innerHTML =
        tabsHtml +
        filterBar +
        '<div class="empty-diet-notice">' +
        '当前档案下没有可推荐食谱。请前往「健康档案」核对已勾选的异常项与过敏原；如需针对多项合并异常定制餐单，请咨询医生或注册营养师。' +
        ' <button type="button" class="text-link-btn" data-nav-module="health">前往健康档案 →</button>' +
        '</div>';
      return;
    }

    // Ensure selected recipe is still inside available list
    var stillAvailable = filtered.available.some(function (r) {
      return r.path === state.selectedRecipePath;
    });
    if (!stillAvailable) {
      state.selectedRecipePath = (todayRecipe || filtered.available[0]).path;
    }

    var cardsHtml = filtered.available
      .map(function (recipe) {
        var isToday = todayRecipe && recipe.path === todayRecipe.path;
        var isSelected = recipe.path === state.selectedRecipePath;
        var allergens = Array.isArray(recipe.meta.allergens) ? recipe.meta.allergens : [];
        return (
          '<button type="button" class="recipe-card' +
          (isSelected ? ' is-selected' : '') +
          '" data-select-recipe="' +
          esc(recipe.path) +
          '">' +
          '<div class="recipe-card-head">' +
          '<span class="recipe-card-title">' +
          esc(recipe.meta.title || recipe.path) +
          '</span>' +
          (isToday ? '<span class="tag tag-accent">今日</span>' : '') +
          '</div>' +
          '<div class="recipe-meta-line">碳水 ' +
          esc(recipe.meta.carb) +
          '% · 蛋白 ' +
          esc(recipe.meta.protein) +
          '% · 脂肪 ' +
          esc(recipe.meta.fat) +
          '% · 约 ' +
          esc(recipe.meta.kcal) +
          ' kcal</div>' +
          (allergens.length
            ? '<div class="recipe-tags">' +
              allergens
                .map(function (a) {
                  return '<span class="tag">含 ' + esc(a) + '</span>';
                })
                .join('') +
              '</div>'
            : '') +
          '</button>'
        );
      })
      .join('');

    panel.innerHTML = tabsHtml + filterBar + '<div class="recipe-list">' + cardsHtml + '</div>';
  }

  function renderExercisePanel() {
    var panel = document.getElementById('module-panel');
    if (!panel) return;
    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    var steps = window.LAGL.profile.calculateSteps(prof);

    panel.innerHTML =
      '<div class="panel-box">' +
      '<div class="recipe-detail-top">' +
      '<h3>当前每日步数参考：' +
      esc(steps.targetText) +
      '</h3>' +
      '<button type="button" class="text-link-btn" data-open-profile="true">修改健康档案</button>' +
      '</div>' +
      '<p>计算过程：</p>' +
      '<ol class="steps-calc-list">' +
      steps.trace
        .map(function (step) {
          return '<li>' + esc(step) + '</li>';
        })
        .join('') +
      '</ol>' +
      '<p class="storage-note">' +
      esc(steps.caution) +
      '</p>' +
      '</div>';
  }

  function renderHealthPanel(preserveFocus) {
    var panel = document.getElementById('module-panel');
    if (!panel) return;

    var existingBox = panel.querySelector('#inline-profile-form-host');
    if (preserveFocus && existingBox) {
      window.LAGL.profile.syncProfileForm(existingBox);
      return;
    }

    panel.innerHTML =
      '<div class="panel-box">' +
      '<h3>我的本机健康档案</h3>' +
      '<p>饮食模块的每日食谱过滤与运动模块的步数计算共用同一份档案，修改后立刻生效。</p>' +
      '<div id="inline-profile-form-host"></div>' +
      '</div>';

    var host = panel.querySelector('#inline-profile-form-host');
    window.LAGL.profile.renderProfileForm(host, {
      inputId: 'inline-allergens-input',
      showDoneButton: false
    });
  }

  async function renderActiveModule(options) {
    var opts = options || {};
    var mod = state.manifest && state.manifest.modules[state.activeModuleId];
    if (!mod) return;

    var esc = window.LAGL.content.escapeHtml;
    var headerEl = document.getElementById('module-header');
    var panelEl = document.getElementById('module-panel');
    var bodyEl = document.getElementById('article-body');

    renderSidebar();

    if (headerEl) {
      headerEl.innerHTML =
        '<p class="module-breadcrumb">' +
        esc(findGroupTitle(mod.group)) +
        ' / ' +
        esc(mod.title) +
        '</p>' +
        '<h1 class="module-title">' +
        esc(mod.title) +
        '</h1>' +
        '<p class="module-summary">' +
        esc(mod.subtitle || '') +
        '</p>';
    }

    if (mod.id === 'diet') {
      renderDietPanel();
    } else if (mod.id === 'exercise') {
      renderExercisePanel();
    } else if (mod.id === 'health') {
      renderHealthPanel(opts.preserveFocus);
    } else if (panelEl) {
      panelEl.innerHTML = '';
    }

    if (!bodyEl) return;

    try {
      if (mod.id === 'diet' && state.dietTab === 'recipes') {
        var prof = window.LAGL.profile.load();
        var filtered = window.LAGL.profile.filterRecipes(state.recipes, prof);
        if (filtered.available.length === 0) {
          bodyEl.innerHTML = '';
          return;
        }
        var targetRecipe =
          filtered.available.find(function (r) {
            return r.path === state.selectedRecipePath;
          }) || filtered.available[0];
        state.selectedRecipePath = targetRecipe.path;

        var avoidTags = Array.isArray(targetRecipe.meta.avoid) ? targetRecipe.meta.avoid : [];
        var avoidLabels = [];
        avoidTags.forEach(function (tag) {
          var lbl = window.LAGL.profile.getConditionLabel(tag);
          if (avoidLabels.indexOf(lbl) === -1) avoidLabels.push(lbl);
        });

        bodyEl.innerHTML =
          '<div class="recipe-detail-banner">' +
          '<div class="recipe-detail-top">' +
          '<strong>' +
          esc(targetRecipe.meta.title || '每日食谱') +
          '</strong>' +
          (avoidLabels.length
            ? '<span class="muted" style="font-size:0.82rem;">自动排除适用异常项：' +
              esc(avoidLabels.join('、')) +
              '</span>'
            : '<span class="muted" style="font-size:0.82rem;">温和通用食谱</span>') +
          '</div>' +
          renderMacroBlock(targetRecipe.meta) +
          '</div>' +
          targetRecipe.html;
      } else {
        var doc = await window.LAGL.content.loadMarkdown(mod.guide);
        bodyEl.innerHTML = doc.html;
      }
      updateSourceBadge();
    } catch (err) {
      bodyEl.innerHTML =
        '<div class="error-box">无法读取正文文件（' +
        esc(err && err.message ? err.message : '未知错误') +
        '）。请确认通过本地静态服务器打开，或已将 content/ 推送到 GitHub main 分支。</div>';
    }
  }

  function updateHash() {
    var parts = ['module=' + encodeURIComponent(state.activeModuleId)];
    if (state.activeModuleId === 'diet' && state.dietTab === 'recipes' && state.selectedRecipePath) {
      parts.push('recipe=' + encodeURIComponent(state.selectedRecipePath));
    }
    var nextHash = '#' + parts.join('&');
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(null, '', nextHash);
      } catch (_err) {
        window.location.hash = nextHash;
      }
    }
  }

  function readStateFromHash() {
    var raw = String(window.location.hash || '').replace(/^#/, '');
    if (!raw || raw === 'today') return;
    var params = new URLSearchParams(raw);
    var mod = params.get('module');
    var recipe = params.get('recipe');
    if (mod && state.manifest && state.manifest.modules[mod]) {
      state.activeModuleId = mod;
    }
    if (recipe && state.activeModuleId === 'diet') {
      state.dietTab = 'recipes';
      state.selectedRecipePath = recipe;
    }
  }

  function navigateToModule(moduleId, opts) {
    if (!state.manifest || !state.manifest.modules[moduleId]) return;
    var options = opts || {};
    state.activeModuleId = moduleId;
    if (moduleId === 'diet') {
      state.dietTab = options.dietTab || 'guide';
      if (options.recipePath) {
        state.selectedRecipePath = options.recipePath;
      }
    }
    closeMobileSidebar();
    updateHash();
    renderActiveModule();
    if (options.scrollToMain) {
      var main = document.getElementById('main-content');
      if (main) {
        main.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  function openMobileSidebar() {
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    var toggle = document.getElementById('nav-toggle');
    if (sidebar) sidebar.classList.add('is-open');
    if (backdrop) backdrop.hidden = false;
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
  }

  function closeMobileSidebar() {
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    var toggle = document.getElementById('nav-toggle');
    if (sidebar) sidebar.classList.remove('is-open');
    if (backdrop) backdrop.hidden = true;
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  }

  function renderDrawerBody(preserveFocus) {
    var body = document.getElementById('drawer-profile-body');
    if (!body) return;
    if (preserveFocus && body.querySelector('.profile-form')) {
      window.LAGL.profile.syncProfileForm(body);
      return;
    }
    window.LAGL.profile.renderProfileForm(body, {
      inputId: 'drawer-allergens-input',
      showDoneButton: true,
      onClose: closeProfileDrawer
    });
  }

  function openProfileDrawer() {
    var drawer = document.getElementById('profile-drawer');
    var backdrop = document.getElementById('drawer-backdrop');
    state.drawerOpen = true;
    renderDrawerBody(false);
    if (drawer) drawer.hidden = false;
    if (backdrop) backdrop.hidden = false;
  }

  function closeProfileDrawer() {
    var drawer = document.getElementById('profile-drawer');
    var backdrop = document.getElementById('drawer-backdrop');
    state.drawerOpen = false;
    if (drawer) drawer.hidden = true;
    if (backdrop) backdrop.hidden = true;
  }

  function bindGlobalEvents() {
    var navToggle = document.getElementById('nav-toggle');
    var navClose = document.getElementById('nav-close');
    var sidebarBackdrop = document.getElementById('sidebar-backdrop');
    var openProfileBtn = document.getElementById('open-profile-btn');
    var closeProfileBtn = document.getElementById('close-profile-btn');
    var drawerBackdrop = document.getElementById('drawer-backdrop');

    if (navToggle) {
      navToggle.addEventListener('click', function () {
        var sidebar = document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('is-open')) {
          closeMobileSidebar();
        } else {
          openMobileSidebar();
        }
      });
    }
    if (navClose) navClose.addEventListener('click', closeMobileSidebar);
    if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeMobileSidebar);
    if (openProfileBtn) openProfileBtn.addEventListener('click', openProfileDrawer);
    if (closeProfileBtn) closeProfileBtn.addEventListener('click', closeProfileDrawer);
    if (drawerBackdrop) drawerBackdrop.addEventListener('click', closeProfileDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.drawerOpen) closeProfileDrawer();
        closeMobileSidebar();
      }
    });

    document.addEventListener('click', function (e) {
      var target = e.target.closest('[data-nav-module], [data-open-profile], [data-open-recipe], [data-diet-tab], [data-select-recipe]');
      if (!target) return;

      if (target.hasAttribute('data-open-profile')) {
        openProfileDrawer();
        return;
      }

      if (target.hasAttribute('data-open-recipe')) {
        var recipePath = target.getAttribute('data-open-recipe');
        navigateToModule('diet', {
          dietTab: 'recipes',
          recipePath: recipePath,
          scrollToMain: true
        });
        return;
      }

      if (target.hasAttribute('data-nav-module')) {
        var modId = target.getAttribute('data-nav-module');
        var fromToday = Boolean(target.closest('.today-strip'));
        navigateToModule(modId, { scrollToMain: fromToday });
        return;
      }

      if (target.hasAttribute('data-diet-tab')) {
        state.dietTab = target.getAttribute('data-diet-tab');
        updateHash();
        renderActiveModule();
        return;
      }

      if (target.hasAttribute('data-select-recipe')) {
        state.selectedRecipePath = target.getAttribute('data-select-recipe');
        updateHash();
        renderActiveModule();
      }
    });

    window.addEventListener('hashchange', function () {
      readStateFromHash();
      renderActiveModule();
    });

    window.LAGL.profile.subscribe(function () {
      updateProfileBadges();
      renderTodayStrip();
      if (state.drawerOpen) {
        renderDrawerBody(true);
      }
      renderActiveModule({ preserveFocus: true });
    });
  }

  async function init() {
    var repoLink = document.getElementById('repo-link');
    if (repoLink) {
      repoLink.href = window.LAGL.config.repoUrl;
      repoLink.textContent = window.LAGL.config.owner + '/' + window.LAGL.config.repo;
    }

    bindGlobalEvents();
    updateProfileBadges();

    try {
      state.manifest = await window.LAGL.content.loadManifest();
      updateSourceBadge();
      readStateFromHash();
      renderSidebar();

      state.recipes = await window.LAGL.content.loadRecipes(state.manifest);
      renderTodayStrip();
      await renderActiveModule();
      updateSourceBadge();
    } catch (err) {
      var bodyEl = document.getElementById('article-body');
      if (bodyEl) {
        var esc = window.LAGL.content.escapeHtml;
        bodyEl.innerHTML =
          '<div class="error-box">' +
          '<strong>无法加载内容索引（content/manifest.json）。</strong><br />' +
          '如果你是通过双击 index.html（file://）打开的，浏览器会拦截本地读取；请在项目目录运行 <code>python -m http.server 4173</code> 并访问 <code>http://127.0.0.1:4173</code>。<br />' +
          '详细错误：' +
          esc(err && err.message ? err.message : '未知错误') +
          '</div>';
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

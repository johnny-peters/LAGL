(function () {
  window.LAGL = window.LAGL || {};

  var state = {
    manifest: null,
    recipes: [],
    recipesLoaded: false,
    recipeCuisine: 'all',
    activeModuleId: 'diet',
    dietTab: 'guide', // 'guide' | 'recipes'
    selectedRecipePath: null,
    drawerOpen: false,
    mobileView: 'today', // 'today' | 'recipes' | 'recipe-detail' | 'modules' | 'module-detail' | 'profile' | 'howto'
    mobileReturnView: 'today',
    toastTimer: null,
    howtoOpen: false
  };

  function isMobileViewport() {
    return window.matchMedia && window.matchMedia('(max-width: 780px)').matches;
  }

  function getTodayInfo() {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    var weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    var fullWeekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return {
      key: y + '-' + m + '-' + d,
      shortDisplay: now.getMonth() + 1 + '月' + now.getDate() + '日 ' + weekdays[now.getDay()],
      display: y + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + fullWeekdays[now.getDay()],
      hour: now.getHours() + now.getMinutes() / 60
    };
  }

  function getCurrentMealSlot() {
    var hour = getTodayInfo().hour;
    if (hour >= 5 && hour < 10.5) {
      return { key: 'breakfast', badge: '当下推荐 · 早餐' };
    }
    if (hour >= 10.5 && hour < 15.5) {
      return { key: 'lunch', badge: '当下推荐 · 午餐' };
    }
    if (hour >= 15.5 && hour < 22) {
      return { key: 'dinner', badge: '当下推荐 · 晚餐' };
    }
    return { key: 'breakfast', badge: '明日预览 · 早餐' };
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

  // Daily recipe override ("换一份")
  function loadDailyOverride(dateKey) {
    try {
      var raw = window.localStorage.getItem(window.LAGL.config.dailyOverrideKey);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.date === dateKey && typeof parsed.path === 'string') {
        return parsed.path;
      }
      return null;
    } catch (_err) {
      return null;
    }
  }

  function saveDailyOverride(dateKey, path) {
    try {
      window.localStorage.setItem(
        window.LAGL.config.dailyOverrideKey,
        JSON.stringify({ date: dateKey, path: path })
      );
    } catch (_err) {
      // ignore
    }
  }

  function getTodayRecipe(filteredAvailable, dateKey) {
    if (!Array.isArray(filteredAvailable) || filteredAvailable.length === 0) {
      return null;
    }
    var overridePath = loadDailyOverride(dateKey);
    if (overridePath) {
      var matched = filteredAvailable.find(function (r) {
        return r.path === overridePath;
      });
      if (matched) return matched;
    }
    return pickDailyItem(filteredAvailable, dateKey, 'diet');
  }

  function cycleTodayRecipe() {
    var today = getTodayInfo();
    var prof = window.LAGL.profile.load();
    var filtered = window.LAGL.profile.filterRecipes(state.recipes, prof);
    if (filtered.available.length < 2) {
      showToast('当前档案下仅剩 1 份可用食谱');
      return;
    }
    var current = getTodayRecipe(filtered.available, today.key);
    var candidates = filtered.available.filter(function (r) {
      if (current && r.path === current.path) return false;
      return !current || !current.meta.cuisine || r.meta.cuisine !== current.meta.cuisine;
    });
    if (candidates.length === 0) {
      candidates = filtered.available.filter(function (r) {
        return !current || r.path !== current.path;
      });
    }
    var next = candidates[Math.floor(Math.random() * candidates.length)];
    saveDailyOverride(today.key, next.path);
    renderTodayStrip();
    if (state.activeModuleId === 'diet') {
      renderActiveModule();
    }
    showToast('已换成：' + (next.meta.title || '下一份食谱'));
  }

  // Daily check-in (0/3)
  function loadCheckin(dateKey) {
    try {
      var raw = window.localStorage.getItem(window.LAGL.config.checkinKey);
      if (!raw) return { date: dateKey, diet: false, steps: false, learning: false };
      var parsed = JSON.parse(raw);
      if (parsed && parsed.date === dateKey) {
        return {
          date: dateKey,
          diet: Boolean(parsed.diet),
          steps: Boolean(parsed.steps),
          learning: Boolean(parsed.learning)
        };
      }
      return { date: dateKey, diet: false, steps: false, learning: false };
    } catch (_err) {
      return { date: dateKey, diet: false, steps: false, learning: false };
    }
  }

  function toggleCheckin(slot) {
    var today = getTodayInfo();
    var current = loadCheckin(today.key);
    if (slot !== 'diet' && slot !== 'steps' && slot !== 'learning') return;
    current[slot] = !current[slot];
    try {
      window.localStorage.setItem(window.LAGL.config.checkinKey, JSON.stringify(current));
    } catch (_err) {
      // ignore
    }
    renderTodayStrip();
    var count = (current.diet ? 1 : 0) + (current.steps ? 1 : 0) + (current.learning ? 1 : 0);
    if (current[slot]) {
      showToast(count === 3 ? '今日 3 项已全部完成' : '已打卡（今日 ' + count + '/3）');
    }
  }

  // Toast helper
  function showToast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
    }
    state.toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 2200);
  }

  // Copy recipe shopping / meal list
  async function copyRecipeText(recipePath) {
    var recipe = state.recipes.find(function (r) {
      return r.path === recipePath;
    });
    if (!recipe) return;

    var lines = [];
    lines.push('【LAGL 今日食谱】' + (recipe.meta.title || ''));
    lines.push(
      '营养素占比：碳水 ' +
        recipe.meta.carb +
        '% / 蛋白质 ' +
        recipe.meta.protein +
        '% / 脂肪 ' +
        recipe.meta.fat +
        '%（约 ' +
        recipe.meta.kcal +
        ' kcal）'
    );
    lines.push('');

    if (Array.isArray(recipe.meals) && recipe.meals.length) {
      recipe.meals.forEach(function (meal) {
        lines.push(meal.label);
        meal.items.forEach(function (it) {
          lines.push('  - ' + it);
        });
      });
    } else {
      lines.push(recipe.body);
    }

    var text = lines.join('\n');
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast('已复制三餐清单');
        return;
      }
    } catch (_err) {
      // fallback below
    }

    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('已复制三餐清单');
    } catch (_fallbackErr) {
      showToast('复制失败，请手动选中复制');
    }
  }

  function renderPortionAdviceHtml(meta, prof) {
    var portion = window.LAGL.profile.calculateRecipePortion(meta, prof);
    if (!portion) return '';
    var esc = window.LAGL.content.escapeHtml;
    return (
      '<div class="portion-advice-box">' +
      '<div class="portion-advice-top">' +
      '<span>你的参考热量 <strong>约 ' +
      esc(portion.targetKcal) +
      ' kcal</strong>（本食谱 ' +
      esc(portion.ratioText) +
      '）</span>' +
      '</div>' +
      '<div class="portion-grams">' +
      '碳水约 ' +
      esc(portion.carbGrams) +
      'g · 蛋白约 ' +
      esc(portion.proteinGrams) +
      'g · 脂肪约 ' +
      esc(portion.fatGrams) +
      'g' +
      '</div>' +
      '<div class="portion-advice-tip">' +
      esc(portion.advice) +
      '</div>' +
      '</div>'
    );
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
      badge.textContent = '已同步 GitHub';
      badge.title = '已从 ' + window.LAGL.config.rawBaseUrl + ' 同步最新正文';
    } else if (mode === 'local') {
      badge.textContent = '本地极速模式';
      badge.title = '当前直接读取同源 content/，后台静默检查 GitHub 更新';
    } else {
      badge.textContent = '正在加载…';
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

    var tabBadge = document.getElementById('tabbar-profile-dot');
    if (tabBadge) {
      if (totalCount > 0) {
        tabBadge.textContent = String(totalCount);
        tabBadge.hidden = false;
      } else {
        tabBadge.hidden = true;
      }
    }

    var summaryEl = document.getElementById('today-profile-summary');
    if (summaryEl) {
      var esc = window.LAGL.content.escapeHtml;
      var metrics = window.LAGL.profile.calculateBodyMetrics(prof);
      if (totalCount === 0 && !metrics.hasHeightWeight) {
        summaryEl.innerHTML =
          '<span class="tag">未设忌口</span>' +
          '<button type="button" class="text-link-btn" data-open-profile="true">打开完整档案</button>';
      } else {
        var tags = [];
        if (metrics.hasHeightWeight) {
          tags.push('<span class="tag tag-accent">BMI ' + esc(metrics.bmi) + ' · ' + esc(metrics.bmiCategory) + '</span>');
        }
        prof.conditions.forEach(function (id) {
          tags.push('<span class="tag tag-warn">' + esc(window.LAGL.profile.getConditionLabel(id)) + '</span>');
        });
        allergens.forEach(function (al) {
          tags.push('<span class="tag">过敏：' + esc(al) + '</span>');
        });
        summaryEl.innerHTML = tags.join('');
      }
    }
  }

  function renderQuickConditionsBar() {
    var bar = document.getElementById('quick-conditions-bar');
    if (!bar) return;
    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    if (prof.quickBarDone) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    var selectedSet = new Set(prof.conditions);
    var hasAny = window.LAGL.profile.hasAnySetting(prof);
    var quickList = window.LAGL.profile.QUICK_CONDITIONS || [];

    var quickIdSet = new Set(
      quickList.map(function (q) {
        return q.id;
      })
    );

    var extraSelectedHtml = prof.conditions
      .filter(function (id) {
        return !quickIdSet.has(id);
      })
      .map(function (id) {
        return (
          '<button type="button" class="quick-pill is-active" data-quick-condition="' +
          esc(id) +
          '" aria-pressed="true">' +
          esc(window.LAGL.profile.getConditionLabel(id)) +
          ' ×</button>'
        );
      })
      .join('');

    var pillsHtml = quickList
      .map(function (item) {
        var active = selectedSet.has(item.id);
        return (
          '<button type="button" class="quick-pill' +
          (active ? ' is-active' : '') +
          '" data-quick-condition="' +
          esc(item.id) +
          '" aria-pressed="' +
          (active ? 'true' : 'false') +
          '">' +
          (active ? '✓ ' : '') +
          esc(item.shortLabel) +
          '</button>'
        );
      })
      .join('');

    var allergens = window.LAGL.profile.parseAllergens(prof.allergensText);
    var allergenTagsHtml = allergens
      .map(function (a) {
        return '<span class="tag">过敏：' + esc(a) + '</span>';
      })
      .join('');

    var moreAction = isMobileViewport() ? 'data-go-profile-tab="true"' : 'data-open-profile="true"';

    bar.innerHTML =
      '<div class="quick-bar-content">' +
      '<span class="quick-bar-label">' +
      (hasAny ? '已启用忌口：' : '体检有这些异常？点一下自动避坑：') +
      '</span>' +
      '<div class="quick-pill-row">' +
      pillsHtml +
      extraSelectedHtml +
      allergenTagsHtml +
      '<button type="button" class="quick-pill quick-pill-more" ' +
      moreAction +
      '>' +
      (hasAny ? '更多设置…' : '更多异常/过敏原…') +
      '</button>' +
      '</div>' +
      '</div>' +
      '<div class="quick-bar-footer">' +
      '<button type="button" class="quick-done-btn" data-quick-done="true">完成</button>' +
      '</div>';
  }

  function renderTodayStrip() {
    var today = getTodayInfo();
    var dateEl = document.getElementById('today-date');
    if (dateEl) {
      dateEl.textContent = today.display;
    }
    var mobileDateEl = document.getElementById('mobile-topbar-date');
    if (mobileDateEl) {
      mobileDateEl.textContent = today.shortDisplay;
    }

    renderQuickConditionsBar();

    var checkin = loadCheckin(today.key);
    var doneCount = (checkin.diet ? 1 : 0) + (checkin.steps ? 1 : 0) + (checkin.learning ? 1 : 0);
    var checkinPill = document.getElementById('today-checkin-pill');
    if (checkinPill) {
      checkinPill.textContent =
        doneCount === 3 ? '今日打卡 3/3 · 已完成' : '今日打卡 ' + doneCount + '/3';
      checkinPill.classList.toggle('is-done', doneCount === 3);
    }

    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    var filtered = window.LAGL.profile.filterRecipes(state.recipes, prof);
    var todayRecipe = getTodayRecipe(filtered.available, today.key);
    var mealSlot = getCurrentMealSlot();

    // 1. 今日食谱主卡
    var dietCard = document.getElementById('today-diet-card');
    if (dietCard) {
      if (todayRecipe) {
        var exclNote =
          filtered.excluded.length > 0
            ? '已排除 ' + filtered.excluded.length + ' 份忌口'
            : '共 ' + filtered.available.length + ' 份可轮换';

        var activeMeal =
          (todayRecipe.meals || []).find(function (m) {
            return m.key === mealSlot.key;
          }) || (todayRecipe.meals && todayRecipe.meals[0]);

        var mealPreviewHtml = activeMeal
          ? '<div class="meal-preview-box">' +
            '<div class="meal-preview-head">' +
            '<span class="meal-preview-badge">' +
            esc(mealSlot.badge) +
            '</span>' +
            '<span class="card-meta">' +
            esc(activeMeal.label) +
            '</span>' +
            '</div>' +
            '<p class="meal-preview-items">' +
            esc(activeMeal.items.slice(0, 3).join(' · ')) +
            '</p>' +
            '</div>'
          : '';

        dietCard.innerHTML =
          '<div class="card-head">' +
          '<div class="card-head-left">' +
          '<span class="card-label">今日食谱</span>' +
          '<span class="card-meta">' +
          (todayRecipe.meta.cuisine ? esc(todayRecipe.meta.cuisine) + ' · ' : '') +
          esc(exclNote) +
          '</span>' +
          '</div>' +
          '<button type="button" class="checkin-btn' +
          (checkin.diet ? ' is-checked' : '') +
          '" data-checkin="diet" aria-pressed="' +
          (checkin.diet ? 'true' : 'false') +
          '">' +
          (checkin.diet ? '✓ 已按食谱吃' : '打卡三餐') +
          '</button>' +
          '</div>' +
          '<h2 class="card-title">' +
          esc(todayRecipe.meta.title || '今日推荐食谱') +
          '</h2>' +
          renderMacroBlock(todayRecipe.meta) +
          renderPortionAdviceHtml(todayRecipe.meta, prof) +
          mealPreviewHtml +
          '<div class="card-actions">' +
          '<div class="card-action-group">' +
          '<button type="button" class="action-chip action-chip-primary" data-open-recipe="' +
          esc(todayRecipe.path) +
          '">查看完整三餐</button>' +
          (filtered.available.length >= 2
            ? '<button type="button" class="action-chip" data-cycle-recipe="true">换一份</button>'
            : '') +
          '</div>' +
          '<button type="button" class="text-link-btn" data-copy-recipe="' +
          esc(todayRecipe.path) +
          '">复制清单</button>' +
          '</div>';
      } else if (!state.recipesLoaded) {
        dietCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日食谱</span>' +
          '<span class="card-meta">加载中…</span>' +
          '</div>' +
          '<p class="muted" id="today-diet-body">正在读取每日食谱…</p>';
      } else if (state.recipes.length === 0) {
        dietCard.innerHTML =
          '<div class="card-head">' +
          '<span class="card-label">今日食谱</span>' +
          '<span class="card-meta">网络较慢</span>' +
          '</div>' +
          '<div class="empty-diet-notice">' +
          '食谱文件暂时加载超时，其他模块仍可正常阅读。请稍后刷新页面重试。' +
          '</div>';
      } else {
        var profileAction = isMobileViewport() ? 'data-go-profile-tab="true"' : 'data-nav-module="health"';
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
          '<button type="button" class="action-chip" ' +
          profileAction +
          '>前往健康档案查看 →</button>' +
          '</div>';
      }
    }

    // 2. 今日步数次主卡
    var stepsCard = document.getElementById('today-steps-card');
    if (stepsCard) {
      var steps = window.LAGL.profile.calculateSteps(prof);
      var numText = steps.targetText.replace(/\s*步$/, '');
      stepsCard.innerHTML =
        '<div class="card-head">' +
        '<div class="card-head-left">' +
        '<span class="card-label">今日步数</span>' +
        '<span class="card-meta">生活参考</span>' +
        '</div>' +
        '<button type="button" class="checkin-btn' +
        (checkin.steps ? ' is-checked' : '') +
        '" data-checkin="steps" aria-pressed="' +
        (checkin.steps ? 'true' : 'false') +
        '">' +
        (checkin.steps ? '✓ 已达标' : '打卡步数') +
        '</button>' +
        '</div>' +
        '<div class="metric-number-row">' +
        '<span class="metric-number">' +
        esc(numText) +
        '</span>' +
        '<span class="metric-unit">步</span>' +
        '</div>' +
        '<p class="card-body-text">' +
        esc(steps.shortNote) +
        '</p>' +
        '<details class="steps-inline-details">' +
        '<summary>查看步数推导过程</summary>' +
        '<ol class="steps-calc-list">' +
        steps.trace
          .map(function (t) {
            return '<li>' + esc(t) + '</li>';
          })
          .join('') +
        '</ol>' +
        '</details>' +
        '<div class="card-actions">' +
        '<button type="button" class="text-link-btn" data-nav-module="exercise">进入运动原则 →</button>' +
        '</div>';
    }

    // 3. 今日学习轻折叠条
    var learningCard = document.getElementById('today-learning-card');
    if (learningCard && state.manifest) {
      var learningItem = pickDailyItem(
        state.manifest.daily && state.manifest.daily.learningItems,
        today.key,
        'learning'
      );
      if (learningItem) {
        learningCard.innerHTML =
          '<details class="compact-details">' +
          '<summary>' +
          '<div class="compact-summary-top">' +
          '<span class="card-label">今日学习</span>' +
          '<span class="compact-chevron" aria-hidden="true">▾</span>' +
          '</div>' +
          '<div class="compact-title-row">' +
          '<span class="compact-title">' +
          esc(learningItem.title) +
          '</span>' +
          '</div>' +
          '</summary>' +
          '<div class="compact-body">' +
          '<p class="card-body-text">' +
          esc(learningItem.summary) +
          (learningItem.action ? ' 今日小动作：' + esc(learningItem.action) : '') +
          '</p>' +
          '<div class="card-actions">' +
          '<button type="button" class="checkin-btn' +
          (checkin.learning ? ' is-checked' : '') +
          '" data-checkin="learning" aria-pressed="' +
          (checkin.learning ? 'true' : 'false') +
          '">' +
          (checkin.learning ? '✓ 已完成今日学习' : '打卡今日学习') +
          '</button>' +
          '<button type="button" class="text-link-btn" data-nav-module="learning">查看书单 →</button>' +
          '</div>' +
          '</div>' +
          '</details>';
      }
    }

    // 4. 今日财务前瞻轻折叠条
    var financeCard = document.getElementById('today-finance-card');
    if (financeCard && state.manifest) {
      var financeItem = pickDailyItem(
        state.manifest.daily && state.manifest.daily.financeItems,
        today.key,
        'finance'
      );
      if (financeItem) {
        financeCard.innerHTML =
          '<details class="compact-details">' +
          '<summary>' +
          '<div class="compact-summary-top">' +
          '<span class="card-label">今日财务前瞻</span>' +
          '<span class="compact-chevron" aria-hidden="true">▾</span>' +
          '</div>' +
          '<div class="compact-title-row">' +
          '<span class="compact-title">' +
          esc(financeItem.title) +
          '</span>' +
          '</div>' +
          '</summary>' +
          '<div class="compact-body">' +
          '<p class="card-body-text">' +
          esc(financeItem.summary) +
          '</p>' +
          '<div class="card-actions">' +
          '<button type="button" class="text-link-btn" data-nav-module="finance">查看财务五层底座 →</button>' +
          '</div>' +
          '</div>' +
          '</details>';
      }
    }
  }

  function getHowtoUpdateButtonState() {
    if (!window.LAGL.howto || typeof window.LAGL.howto.getUpdateStatus !== 'function') {
      return { label: '可更新', canUpdate: true, state: 'available' };
    }
    return window.LAGL.howto.getUpdateStatus();
  }

  function buildHowtoUpdateButtonHtml(extraClass) {
    var esc = window.LAGL.content.escapeHtml;
    var info = getHowtoUpdateButtonState();
    var disabled = !info.canUpdate;
    return (
      '<button type="button" class="action-chip' +
      (extraClass ? ' ' + extraClass : '') +
      (disabled ? ' is-disabled' : '') +
      '" data-howto-update="true"' +
      (disabled ? ' disabled aria-disabled="true"' : '') +
      '>' +
      esc(info.label || '可更新') +
      '</button>'
    );
  }

  function buildHowtoCardHtml(variant) {
    var esc = window.LAGL.content.escapeHtml;
    var status = window.LAGL.howto ? window.LAGL.howto.getStatusText() : '当前使用内置版本，可随时更新';
    var isSidebar = variant === 'sidebar';
    return (
      '<section class="howto-card' +
      (isSidebar ? ' howto-card-sidebar' : '') +
      '" aria-label="高性价比人生指南">' +
      '<div class="howto-card-head">' +
      '<span class="howto-card-kicker">内置扩展</span>' +
      '<h2 class="howto-card-title">高性价比人生指南</h2>' +
      '</div>' +
      '<p class="howto-card-desc">' +
      '用最少的钱、时间和精力换回寿命、金钱和人身自由。785 条建议，覆盖健康、急救、理财、防骗与法律红线。' +
      '</p>' +
      '<div class="howto-card-actions">' +
      '<button type="button" class="action-chip action-chip-primary" data-howto-open="true">打开阅读</button>' +
      buildHowtoUpdateButtonHtml() +
      '</div>' +
      '<p class="howto-card-status" data-howto-status="true">' +
      esc(status) +
      '</p>' +
      '</section>'
    );
  }

  function applyHowtoUpdateButtonState(btn, info) {
    if (!btn || !info) return;
    btn.textContent = info.label || '可更新';
    var disabled = !info.canUpdate;
    btn.disabled = disabled;
    btn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    btn.classList.toggle('is-disabled', disabled);
  }

  function refreshHowtoStatusLabels() {
    if (!window.LAGL.howto) return;
    var status = window.LAGL.howto.getStatusText();
    var info = getHowtoUpdateButtonState();
    document.querySelectorAll('[data-howto-status]').forEach(function (el) {
      el.textContent = status;
    });
    var readerStatus = document.getElementById('howto-reader-status');
    if (readerStatus) readerStatus.textContent = status;
    document.querySelectorAll('[data-howto-update]').forEach(function (btn) {
      applyHowtoUpdateButtonState(btn, info);
    });
    var readerUpdateBtn = document.getElementById('howto-update-btn');
    if (readerUpdateBtn) applyHowtoUpdateButtonState(readerUpdateBtn, info);
  }

  async function refreshHowtoUpdateState(options) {
    if (!window.LAGL.howto || typeof window.LAGL.howto.checkForUpdates !== 'function') {
      refreshHowtoStatusLabels();
      return null;
    }
    refreshHowtoStatusLabels();
    try {
      var info = await window.LAGL.howto.checkForUpdates(options || {});
      refreshHowtoStatusLabels();
      return info;
    } catch (_err) {
      refreshHowtoStatusLabels();
      return null;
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

    var sidebarHowto = document.getElementById('sidebar-howto');
    if (sidebarHowto) {
      sidebarHowto.innerHTML = buildHowtoCardHtml('sidebar');
    }
  }

  function renderMobileModulesDirectory() {
    var host = document.getElementById('mobile-modules-view');
    if (!host || !state.manifest) return;
    var esc = window.LAGL.content.escapeHtml;

    host.innerHTML =
      state.manifest.groups
        .map(function (group) {
          var cards = group.modules
            .map(function (modId) {
              var mod = state.manifest.modules[modId];
              if (!mod) return '';
              return (
                '<button type="button" class="mobile-module-card" data-mobile-open-module="' +
                esc(mod.id) +
                '">' +
                '<span class="mobile-module-name">' +
                esc(mod.title) +
                '</span>' +
                '<span class="mobile-module-sub">' +
                esc(mod.subtitle || '') +
                '</span>' +
                '</button>'
              );
            })
            .join('');

          return (
            '<section class="mobile-group-section">' +
            '<h2 class="mobile-group-title">' +
            esc(group.title) +
            '</h2>' +
            '<div class="mobile-module-grid">' +
            cards +
            '</div>' +
            '</section>'
          );
        })
        .join('') +
      buildHowtoCardHtml('mobile');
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
    var todayRecipe = getTodayRecipe(filtered.available, today.key);
    var mobile = isMobileViewport();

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

    var adjustAttr = mobile ? 'data-go-profile-tab="true"' : 'data-open-profile="true"';
    var filterBar =
      '<div class="filter-summary-bar">' +
      '<span>' +
      (filtered.excluded.length > 0
        ? '已按当前健康档案过滤掉 ' +
          filtered.excluded.length +
          ' 份含忌口或过敏原的食谱，下方仅保留当前可用食谱。'
        : '当前未触发食谱忌口，全部 ' + state.recipes.length + ' 份一日食谱均可轮换。') +
      '</span>' +
      '<button type="button" class="text-link-btn" ' +
      adjustAttr +
      '>调整体检异常项</button>' +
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
        ' <button type="button" class="text-link-btn" ' +
        adjustAttr +
        '>前往健康档案 →</button>' +
        '</div>';
      return;
    }

    var cuisineCounts = {};
    var cuisineOrder = [];
    filtered.available.forEach(function (r) {
      var c = r.meta.cuisine || '其他';
      if (!cuisineCounts[c]) {
        cuisineCounts[c] = 0;
        cuisineOrder.push(c);
      }
      cuisineCounts[c] += 1;
    });
    if (state.recipeCuisine !== 'all' && !cuisineCounts[state.recipeCuisine]) {
      state.recipeCuisine = 'all';
    }
    var visibleRecipes =
      state.recipeCuisine === 'all'
        ? filtered.available
        : filtered.available.filter(function (r) {
            return (r.meta.cuisine || '其他') === state.recipeCuisine;
          });

    var cuisineChip = function (value, label, count) {
      var active = state.recipeCuisine === value;
      return (
        '<button type="button" class="quick-pill' +
        (active ? ' is-active' : '') +
        '" data-recipe-cuisine="' +
        esc(value) +
        '" aria-pressed="' +
        (active ? 'true' : 'false') +
        '">' +
        esc(label) +
        ' ' +
        count +
        '</button>'
      );
    };
    var cuisineBar =
      cuisineOrder.length > 1
        ? '<div class="cuisine-filter-row" role="group" aria-label="按风味筛选">' +
          cuisineChip('all', '全部', filtered.available.length) +
          cuisineOrder
            .map(function (c) {
              return cuisineChip(c, c, cuisineCounts[c]);
            })
            .join('') +
          '</div>'
        : '';

    var stillVisible = visibleRecipes.some(function (r) {
      return r.path === state.selectedRecipePath;
    });
    if (!stillVisible) {
      var todayVisible =
        todayRecipe &&
        visibleRecipes.some(function (r) {
          return r.path === todayRecipe.path;
        });
      state.selectedRecipePath = (todayVisible ? todayRecipe : visibleRecipes[0]).path;
    }

    var cardsHtml = visibleRecipes
      .map(function (recipe) {
        var isToday = todayRecipe && recipe.path === todayRecipe.path;
        var isSelected = !mobile && recipe.path === state.selectedRecipePath;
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
          (recipe.meta.cuisine
            ? '<div class="recipe-cuisine">' + esc(recipe.meta.cuisine) + '</div>'
            : '') +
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
          (mobile ? '<div class="recipe-card-foot"><span>查看一日三餐</span><span>→</span></div>' : '') +
          '</button>'
        );
      })
      .join('');

    panel.innerHTML =
      tabsHtml + filterBar + cuisineBar + '<div class="recipe-list">' + cardsHtml + '</div>';
  }

  function renderExercisePanel() {
    var panel = document.getElementById('module-panel');
    if (!panel) return;
    var esc = window.LAGL.content.escapeHtml;
    var prof = window.LAGL.profile.load();
    var steps = window.LAGL.profile.calculateSteps(prof);
    var editAttr = isMobileViewport() ? 'data-go-profile-tab="true"' : 'data-open-profile="true"';

    panel.innerHTML =
      '<div class="panel-box">' +
      '<div class="recipe-detail-top">' +
      '<h3>当前每日步数参考：' +
      esc(steps.targetText) +
      '</h3>' +
      '<button type="button" class="text-link-btn" ' +
      editAttr +
      '>修改健康档案</button>' +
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

  function renderRecipeDetailHtml(targetRecipe) {
    var esc = window.LAGL.content.escapeHtml;
    var avoidTags = Array.isArray(targetRecipe.meta.avoid) ? targetRecipe.meta.avoid : [];
    var avoidLabels = [];
    avoidTags.forEach(function (tag) {
      var lbl = window.LAGL.profile.getConditionLabel(tag);
      if (avoidLabels.indexOf(lbl) === -1) avoidLabels.push(lbl);
    });

    var slot = getCurrentMealSlot();
    var mealsGridHtml = '';
    if (Array.isArray(targetRecipe.meals) && targetRecipe.meals.length) {
      mealsGridHtml =
        '<div class="meal-cards-grid">' +
        targetRecipe.meals
          .map(function (meal) {
            var isCurrent = meal.key === slot.key;
            return (
              '<div class="meal-slot-card' +
              (isCurrent ? ' is-current' : '') +
              '">' +
              '<div class="meal-slot-head">' +
              '<span class="meal-slot-title">' +
              esc(meal.label) +
              '</span>' +
              (isCurrent ? '<span class="tag tag-accent">当下餐次</span>' : '') +
              '</div>' +
              '<ul class="meal-slot-list">' +
              meal.items
                .map(function (it) {
                  return '<li>' + esc(it) + '</li>';
                })
                .join('') +
              '</ul>' +
              '</div>'
            );
          })
          .join('') +
        '</div>';
    }

    return (
      '<div class="recipe-detail-banner">' +
      '<div class="recipe-detail-top">' +
      '<strong>' +
      esc(targetRecipe.meta.title || '每日食谱') +
      '</strong>' +
      '<button type="button" class="action-chip desktop-copy-btn" data-copy-recipe="' +
      esc(targetRecipe.path) +
      '">复制三餐清单</button>' +
      '</div>' +
      renderMacroBlock(targetRecipe.meta) +
      renderPortionAdviceHtml(targetRecipe.meta, window.LAGL.profile.load()) +
      '<div class="muted" style="font-size:0.8rem;">' +
      (avoidLabels.length
        ? '自动排除适用异常项：' + esc(avoidLabels.join('、'))
        : '温和通用食谱') +
      '</div>' +
      '</div>' +
      mealsGridHtml +
      (targetRecipe.notesHtml || targetRecipe.html)
    );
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
          if (isMobileViewport() && state.mobileView === 'recipe-detail') {
            state.mobileView = 'recipes';
            syncMobileChrome();
          }
          return;
        }
        var targetRecipe =
          filtered.available.find(function (r) {
            return r.path === state.selectedRecipePath;
          }) || filtered.available[0];
        state.selectedRecipePath = targetRecipe.path;
        bodyEl.innerHTML = renderRecipeDetailHtml(targetRecipe);
        syncMobileChrome();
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

  function setHowtoUpdateSheetOpen(open) {
    var sheet = document.getElementById('howto-update-sheet');
    if (!sheet) return;
    sheet.hidden = !open;
  }

  async function openHowtoReader() {
    if (!window.LAGL.howto) {
      showToast('指南模块未加载');
      return;
    }
    var reader = document.getElementById('howto-reader');
    var frame = document.getElementById('howto-frame');
    if (!reader || !frame) return;

    var resolved = await window.LAGL.howto.resolveReaderSrc();
    frame.src = resolved.src;
    refreshHowtoStatusLabels();
    reader.hidden = false;
    state.howtoOpen = true;
    state.mobileReturnView = state.mobileView === 'howto' ? 'modules' : state.mobileView || 'modules';
    if (isMobileViewport()) {
      state.mobileView = 'howto';
      syncMobileChrome();
      syncHistory(true);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function closeHowtoReader() {
    var reader = document.getElementById('howto-reader');
    var frame = document.getElementById('howto-frame');
    if (frame) frame.src = 'about:blank';
    if (reader) reader.hidden = true;
    state.howtoOpen = false;
    setHowtoUpdateSheetOpen(false);
    if (window.LAGL.howto) window.LAGL.howto.revokeBlobUrl();
    if (isMobileViewport() && state.mobileView === 'howto') {
      state.mobileView = state.mobileReturnView || 'modules';
      syncMobileChrome();
      syncHistory(false);
    }
  }

  function syncMobileChrome() {
    document.body.setAttribute('data-mobile-view', state.mobileView);

    var activeTab = 'today';
    if (state.mobileView === 'recipes' || state.mobileView === 'recipe-detail') {
      activeTab = 'recipes';
    } else if (
      state.mobileView === 'modules' ||
      state.mobileView === 'module-detail' ||
      state.mobileView === 'howto'
    ) {
      activeTab = 'modules';
    } else if (state.mobileView === 'profile') {
      activeTab = 'profile';
    }

    document.querySelectorAll('.tabbar-item[data-mobile-tab]').forEach(function (btn) {
      var isAct = btn.getAttribute('data-mobile-tab') === activeTab;
      btn.classList.toggle('is-active', isAct);
      if (isAct) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    var subbar = document.getElementById('mobile-subbar');
    var backLabel = document.getElementById('mobile-back-label');
    var subTitle = document.getElementById('mobile-subbar-title');
    var subExtra = document.getElementById('mobile-subbar-extra');

    if (!subbar) return;

    var esc = window.LAGL.content.escapeHtml;
    var returnLabelMap = {
      today: '返回今日',
      recipes: '返回食谱',
      modules: '返回模块',
      profile: '返回档案'
    };

    if (state.mobileView === 'recipe-detail') {
      var recipe = state.recipes.find(function (r) {
        return r.path === state.selectedRecipePath;
      });
      subbar.hidden = false;
      if (backLabel) backLabel.textContent = returnLabelMap[state.mobileReturnView] || '返回';
      if (subTitle) subTitle.textContent = (recipe && recipe.meta.title) || '每日食谱';
      if (subExtra) {
        subExtra.innerHTML = recipe
          ? '<button type="button" class="text-link-btn" data-copy-recipe="' +
            esc(recipe.path) +
            '">复制清单</button>'
          : '';
      }
    } else if (state.mobileView === 'module-detail') {
      var mod = state.manifest && state.manifest.modules[state.activeModuleId];
      subbar.hidden = false;
      if (backLabel) backLabel.textContent = returnLabelMap[state.mobileReturnView] || '返回';
      if (subTitle) subTitle.textContent = (mod && mod.title) || '生活指南';
      if (subExtra) subExtra.innerHTML = '';
    } else if (state.mobileView === 'howto') {
      // howto reader has its own top bar
      subbar.hidden = true;
    } else {
      subbar.hidden = true;
    }
  }

  function buildHash() {
    var parts = ['module=' + encodeURIComponent(state.activeModuleId)];
    if (state.activeModuleId === 'diet' && state.dietTab === 'recipes' && state.selectedRecipePath) {
      parts.push('recipe=' + encodeURIComponent(state.selectedRecipePath));
    }
    if (state.mobileView && state.mobileView !== 'today') {
      parts.push('view=' + encodeURIComponent(state.mobileView));
    }
    return '#' + parts.join('&');
  }

  function syncHistory(pushEntry) {
    var nextHash = buildHash();
    var snapshot = {
      activeModuleId: state.activeModuleId,
      dietTab: state.dietTab,
      selectedRecipePath: state.selectedRecipePath,
      mobileView: state.mobileView,
      mobileReturnView: state.mobileReturnView
    };
    try {
      if (pushEntry) {
        window.history.pushState(snapshot, '', nextHash);
      } else {
        window.history.replaceState(snapshot, '', nextHash);
      }
    } catch (_err) {
      window.location.hash = nextHash;
    }
  }

  function readStateFromHash() {
    var raw = String(window.location.hash || '').replace(/^#/, '');
    if (!raw || raw === 'today') {
      state.mobileView = 'today';
      return;
    }
    var params = new URLSearchParams(raw);
    var mod = params.get('module');
    var recipe = params.get('recipe');
    var view = params.get('view');

    if (mod && state.manifest && state.manifest.modules[mod]) {
      state.activeModuleId = mod;
    }
    if (recipe && state.activeModuleId === 'diet') {
      state.dietTab = 'recipes';
      state.selectedRecipePath = recipe;
    }
    if (
      view === 'today' ||
      view === 'recipes' ||
      view === 'recipe-detail' ||
      view === 'modules' ||
      view === 'module-detail' ||
      view === 'profile' ||
      view === 'howto'
    ) {
      state.mobileView = view;
    }
  }

  function switchMobileTab(tab) {
    if (state.howtoOpen && tab !== 'howto') {
      closeHowtoReader();
    }
    state.mobileReturnView = tab;
    if (tab === 'today') {
      state.mobileView = 'today';
      syncMobileChrome();
      syncHistory(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (tab === 'recipes') {
      state.activeModuleId = 'diet';
      state.dietTab = 'recipes';
      state.mobileView = 'recipes';
      syncMobileChrome();
      syncHistory(false);
      renderActiveModule();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (tab === 'modules') {
      state.mobileView = 'modules';
      syncMobileChrome();
      syncHistory(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (tab === 'profile') {
      state.activeModuleId = 'health';
      state.mobileView = 'profile';
      syncMobileChrome();
      syncHistory(false);
      renderActiveModule();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function openMobileRecipeDetail(recipePath, returnTo) {
    state.activeModuleId = 'diet';
    state.dietTab = 'recipes';
    state.selectedRecipePath = recipePath;
    state.mobileReturnView = returnTo || 'recipes';
    state.mobileView = 'recipe-detail';
    syncMobileChrome();
    syncHistory(true);
    renderActiveModule();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function openMobileModuleDetail(moduleId, returnTo) {
    if (!state.manifest || !state.manifest.modules[moduleId]) return;
    if (moduleId === 'health') {
      switchMobileTab('profile');
      return;
    }
    state.activeModuleId = moduleId;
    if (moduleId === 'diet') {
      state.dietTab = 'guide';
    }
    state.mobileReturnView = returnTo || 'modules';
    state.mobileView = 'module-detail';
    syncMobileChrome();
    syncHistory(true);
    renderActiveModule();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleMobileBack() {
    var target = state.mobileReturnView || 'today';
    switchMobileTab(target);
  }

  function navigateToModule(moduleId, opts) {
    if (!state.manifest || !state.manifest.modules[moduleId]) return;
    var options = opts || {};

    if (isMobileViewport()) {
      if (moduleId === 'diet' && options.dietTab === 'recipes' && options.recipePath) {
        openMobileRecipeDetail(options.recipePath, options.returnTo || state.mobileView);
        return;
      }
      openMobileModuleDetail(moduleId, options.returnTo || state.mobileView);
      return;
    }

    state.activeModuleId = moduleId;
    if (moduleId === 'diet') {
      state.dietTab = options.dietTab || 'guide';
      if (options.recipePath) {
        state.selectedRecipePath = options.recipePath;
      }
    }
    syncHistory(false);
    renderActiveModule();
    if (options.scrollToMain) {
      var main = document.getElementById('main-content');
      if (main) {
        main.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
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
    if (isMobileViewport()) {
      switchMobileTab('profile');
      return;
    }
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
    var openProfileBtn = document.getElementById('open-profile-btn');
    var closeProfileBtn = document.getElementById('close-profile-btn');
    var drawerBackdrop = document.getElementById('drawer-backdrop');
    var mobileBackBtn = document.getElementById('mobile-back-btn');
    var brandLink = document.getElementById('brand-link');
    var howtoCloseBtn = document.getElementById('howto-close-btn');
    var howtoUpdateBtn = document.getElementById('howto-update-btn');
    var howtoUpdateCloseBtn = document.getElementById('howto-update-close-btn');
    var howtoRemoteBtn = document.getElementById('howto-remote-update-btn');
    var howtoImportBtn = document.getElementById('howto-import-btn');
    var howtoResetBtn = document.getElementById('howto-reset-btn');
    var howtoFileInput = document.getElementById('howto-file-input');
    var howtoUpdateSheet = document.getElementById('howto-update-sheet');
    var howtoDownloadLink = document.getElementById('howto-download-link');

    if (openProfileBtn) openProfileBtn.addEventListener('click', openProfileDrawer);
    if (closeProfileBtn) closeProfileBtn.addEventListener('click', closeProfileDrawer);
    if (drawerBackdrop) drawerBackdrop.addEventListener('click', closeProfileDrawer);
    if (mobileBackBtn) mobileBackBtn.addEventListener('click', handleMobileBack);
    if (brandLink) {
      brandLink.addEventListener('click', function (e) {
        if (isMobileViewport()) {
          e.preventDefault();
          if (state.howtoOpen) closeHowtoReader();
          switchMobileTab('today');
        }
      });
    }

    if (howtoCloseBtn) howtoCloseBtn.addEventListener('click', closeHowtoReader);
    if (howtoUpdateBtn) {
      howtoUpdateBtn.addEventListener('click', function () {
        if (howtoUpdateBtn.disabled) return;
        var updateInfo = getHowtoUpdateButtonState();
        if (!updateInfo.canUpdate) {
          showToast('当前已是最新版本');
          return;
        }
        setHowtoUpdateSheetOpen(true);
      });
    }
    if (howtoUpdateCloseBtn) {
      howtoUpdateCloseBtn.addEventListener('click', function () {
        setHowtoUpdateSheetOpen(false);
      });
    }
    if (howtoUpdateSheet) {
      howtoUpdateSheet.addEventListener('click', function (e) {
        if (e.target === howtoUpdateSheet) setHowtoUpdateSheetOpen(false);
      });
    }
    if (howtoDownloadLink && window.LAGL.howto) {
      howtoDownloadLink.href = window.LAGL.howto.UPDATE_URL;
    }
    if (howtoImportBtn && howtoFileInput) {
      howtoImportBtn.addEventListener('click', function () {
        howtoFileInput.click();
      });
    }
    if (howtoFileInput) {
      howtoFileInput.addEventListener('change', async function () {
        var file = howtoFileInput.files && howtoFileInput.files[0];
        howtoFileInput.value = '';
        if (!file || !window.LAGL.howto) return;
        try {
          showToast('正在导入指南…');
          await window.LAGL.howto.importFile(file);
          await refreshHowtoUpdateState({ force: true });
          setHowtoUpdateSheetOpen(false);
          showToast('已导入指南文件');
          if (state.howtoOpen) {
            await openHowtoReader();
          }
        } catch (err) {
          showToast((err && err.message) || '导入失败');
        }
      });
    }
    if (howtoRemoteBtn) {
      howtoRemoteBtn.addEventListener('click', async function () {
        if (!window.LAGL.howto) return;
        howtoRemoteBtn.disabled = true;
        howtoRemoteBtn.textContent = '更新中…';
        try {
          await window.LAGL.howto.tryRemoteUpdate();
          await refreshHowtoUpdateState({ force: true });
          setHowtoUpdateSheetOpen(false);
          showToast('已更新到最新版');
          if (state.howtoOpen) {
            await openHowtoReader();
          }
        } catch (_err) {
          showToast('在线更新受限，请下载后点「导入本地 HTML」');
        } finally {
          howtoRemoteBtn.disabled = false;
          howtoRemoteBtn.textContent = '尝试在线更新';
        }
      });
    }
    if (howtoResetBtn) {
      howtoResetBtn.addEventListener('click', async function () {
        if (!window.LAGL.howto) return;
        try {
          await window.LAGL.howto.resetToBundled();
          await refreshHowtoUpdateState({ force: true });
          setHowtoUpdateSheetOpen(false);
          showToast('已恢复内置版本');
          if (state.howtoOpen) {
            await openHowtoReader();
          }
        } catch (err) {
          showToast((err && err.message) || '恢复失败');
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!document.getElementById('howto-update-sheet').hidden) {
          setHowtoUpdateSheetOpen(false);
          return;
        }
        if (state.howtoOpen) {
          closeHowtoReader();
          return;
        }
        if (state.drawerOpen) {
          closeProfileDrawer();
        }
      }
    });

    document.addEventListener('click', function (e) {
      var target = e.target.closest(
        '[data-nav-module], [data-open-profile], [data-go-profile-tab], [data-open-recipe], [data-diet-tab], [data-select-recipe], [data-quick-condition], [data-quick-done], [data-cycle-recipe], [data-copy-recipe], [data-checkin], [data-mobile-tab], [data-mobile-open-module], [data-howto-open], [data-howto-update], [data-recipe-cuisine]'
      );
      if (!target) return;

      if (target.hasAttribute('data-recipe-cuisine')) {
        state.recipeCuisine = target.getAttribute('data-recipe-cuisine') || 'all';
        renderActiveModule();
        return;
      }

      if (target.hasAttribute('data-howto-open')) {
        openHowtoReader();
        return;
      }

      if (target.hasAttribute('data-howto-update')) {
        if (target.disabled || target.getAttribute('aria-disabled') === 'true') {
          return;
        }
        var updateInfo = getHowtoUpdateButtonState();
        if (!updateInfo.canUpdate) {
          showToast('当前已是最新版本');
          return;
        }
        setHowtoUpdateSheetOpen(true);
        return;
      }

      if (target.hasAttribute('data-mobile-tab')) {
        if (state.howtoOpen) closeHowtoReader();
        switchMobileTab(target.getAttribute('data-mobile-tab'));
        return;
      }

      if (target.hasAttribute('data-mobile-open-module')) {
        openMobileModuleDetail(target.getAttribute('data-mobile-open-module'), 'modules');
        return;
      }

      if (target.hasAttribute('data-go-profile-tab')) {
        switchMobileTab('profile');
        return;
      }

      if (target.hasAttribute('data-open-profile')) {
        openProfileDrawer();
        return;
      }

      if (target.hasAttribute('data-quick-condition')) {
        var cid = target.getAttribute('data-quick-condition');
        window.LAGL.profile.toggleCondition(cid);
        return;
      }

      if (target.hasAttribute('data-quick-done')) {
        window.LAGL.profile.markQuickBarDone();
        showToast('已完成忌口设置，后续可在健康档案中随时调整');
        return;
      }

      if (target.hasAttribute('data-cycle-recipe')) {
        cycleTodayRecipe();
        return;
      }

      if (target.hasAttribute('data-copy-recipe')) {
        copyRecipeText(target.getAttribute('data-copy-recipe'));
        return;
      }

      if (target.hasAttribute('data-checkin')) {
        toggleCheckin(target.getAttribute('data-checkin'));
        return;
      }

      if (target.hasAttribute('data-open-recipe')) {
        var recipePath = target.getAttribute('data-open-recipe');
        navigateToModule('diet', {
          dietTab: 'recipes',
          recipePath: recipePath,
          scrollToMain: true,
          returnTo: 'today'
        });
        return;
      }

      if (target.hasAttribute('data-nav-module')) {
        var modId = target.getAttribute('data-nav-module');
        var fromToday = Boolean(target.closest('.today-strip'));
        navigateToModule(modId, {
          scrollToMain: fromToday,
          returnTo: fromToday ? 'today' : 'modules'
        });
        return;
      }

      if (target.hasAttribute('data-diet-tab')) {
        state.dietTab = target.getAttribute('data-diet-tab');
        if (isMobileViewport()) {
          state.mobileView = state.dietTab === 'recipes' ? 'recipes' : 'module-detail';
          syncMobileChrome();
        }
        syncHistory(false);
        renderActiveModule();
        return;
      }

      if (target.hasAttribute('data-select-recipe')) {
        var chosenPath = target.getAttribute('data-select-recipe');
        if (isMobileViewport()) {
          openMobileRecipeDetail(chosenPath, 'recipes');
          return;
        }
        state.selectedRecipePath = chosenPath;
        syncHistory(false);
        renderActiveModule();
      }
    });

    window.addEventListener('popstate', function (e) {
      if (e.state && e.state.mobileView) {
        state.activeModuleId = e.state.activeModuleId || state.activeModuleId;
        state.dietTab = e.state.dietTab || state.dietTab;
        state.selectedRecipePath = e.state.selectedRecipePath || state.selectedRecipePath;
        state.mobileView = e.state.mobileView;
        state.mobileReturnView = e.state.mobileReturnView || 'today';
      } else {
        readStateFromHash();
      }
      syncMobileChrome();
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

    window.LAGL.content.onRemoteSync(async function (info) {
      updateSourceBadge();
      if (info && (info.manifestChanged || (info.updatedPaths && info.updatedPaths.length > 0))) {
        state.manifest = info.manifest || state.manifest;
        state.recipes = await window.LAGL.content.loadRecipes(state.manifest);
        renderSidebar();
        renderMobileModulesDirectory();
        renderTodayStrip();
        await renderActiveModule({ preserveFocus: true });
      }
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
      renderMobileModulesDirectory();
      syncMobileChrome();
      // Paint non-recipe Today cards immediately so slow networks never stall the page
      renderTodayStrip();

      state.recipes = await window.LAGL.content.loadRecipes(state.manifest);
      state.recipesLoaded = true;
      renderTodayStrip();
      await renderActiveModule();
      updateSourceBadge();
      refreshHowtoUpdateState();

      if (state.mobileView === 'howto') {
        await openHowtoReader();
      }

      // Background non-blocking sync with GitHub Raw
      window.LAGL.content.syncRemoteInBackground(state.manifest);
    } catch (err) {
      var esc = window.LAGL.content.escapeHtml;
      var errMsg = esc(err && err.message ? err.message : '未知错误');
      var dietBody = document.getElementById('today-diet-body');
      if (dietBody) {
        dietBody.innerHTML =
          '<p class="muted">内容加载超时或网络受阻（' +
          errMsg +
          '）。请刷新页面重试。</p>';
      }
      var bodyEl = document.getElementById('article-body');
      if (bodyEl) {
        bodyEl.innerHTML =
          '<div class="error-box">' +
          '<strong>无法加载内容索引（content/manifest.json）。</strong><br />' +
          '请检查当前域名路由是否包含通配符（例如 <code>/*</code>）或刷新重试；如果是本地双击 <code>index.html</code>，请使用本地 HTTP 服务访问。<br />' +
          '详细错误：' +
          errMsg +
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

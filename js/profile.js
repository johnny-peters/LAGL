(function () {
  window.LAGL = window.LAGL || {};

  var CONDITIONS = [
    {
      id: 'high-blood-sugar',
      aliases: [],
      label: '血糖偏高',
      hint: '排除精制碳水偏高食谱'
    },
    {
      id: 'hypertension',
      aliases: [],
      label: '高血压',
      hint: '低盐原则，步数保持 6000–8000'
    },
    {
      id: 'dyslipidemia',
      aliases: [],
      label: '血脂异常',
      hint: '排除脂肪占比偏高食谱'
    },
    {
      id: 'high-uric-acid',
      aliases: ['gout'],
      label: '高尿酸或痛风',
      hint: '排除海鲜、浓汤等高嘌呤食谱'
    },
    {
      id: 'fatty-liver',
      aliases: [],
      label: '脂肪肝',
      hint: '控糖控油，循序减重'
    },
    {
      id: 'liver-function',
      aliases: [],
      label: '肝功能异常',
      hint: '忌酒、少油，定期复查'
    },
    {
      id: 'kidney-function',
      aliases: [],
      label: '肾功能异常',
      hint: '排除高蛋白食谱，控盐遵医嘱'
    },
    {
      id: 'gerd',
      aliases: [],
      label: '胃食管不适',
      hint: '排除偏酸与易胀气食谱'
    },
    {
      id: 'anemia',
      aliases: [],
      label: '贫血',
      hint: '均衡铁与蛋白摄入，排查病因'
    },
    {
      id: 'hypothyroidism',
      aliases: [],
      label: '甲状腺功能减退',
      hint: '排除生冷或过量十字花科搭配'
    },
    {
      id: 'low-bone-mass',
      aliases: [],
      label: '骨量减少',
      hint: '步数保持 6000–8000，低冲击为主'
    },
    {
      id: 'overweight',
      aliases: [],
      label: '超重',
      hint: '排除偏高碳水食谱，可提升步数'
    }
  ];

  var conditionById = {};
  var aliasToCanonical = {};
  CONDITIONS.forEach(function (item) {
    conditionById[item.id] = item;
    aliasToCanonical[item.id] = item.id;
    item.aliases.forEach(function (al) {
      aliasToCanonical[al] = item.id;
    });
  });

  var listeners = [];

  function normalizeTag(tag) {
    var key = String(tag || '').trim().toLowerCase();
    return aliasToCanonical[key] || key;
  }

  function getConditionLabel(tag) {
    var canonical = normalizeTag(tag);
    if (conditionById[canonical]) {
      return conditionById[canonical].label;
    }
    return String(tag || '');
  }

  function parseAllergens(text) {
    return String(text || '')
      .split(/[,，、;；\s]+/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  function sanitizeProfile(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var seen = {};
    var conditions = Array.isArray(src.conditions)
      ? src.conditions
          .map(normalizeTag)
          .filter(function (id) {
            if (!conditionById[id] || seen[id]) return false;
            seen[id] = true;
            return true;
          })
      : [];
    var allergensText = typeof src.allergensText === 'string' ? src.allergensText : '';
    return {
      conditions: conditions,
      allergensText: allergensText
    };
  }

  function load() {
    var key = window.LAGL.config.storageKey;
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) {
        return { conditions: [], allergensText: '' };
      }
      return sanitizeProfile(JSON.parse(raw));
    } catch (_err) {
      return { conditions: [], allergensText: '' };
    }
  }

  function save(nextProfile) {
    var clean = sanitizeProfile(nextProfile);
    var key = window.LAGL.config.storageKey;
    try {
      window.localStorage.setItem(key, JSON.stringify(clean));
    } catch (_err) {
      // Ignore storage quota or private mode write failure
    }
    listeners.forEach(function (fn) {
      try {
        fn(clean);
      } catch (_cbErr) {
        // Keep other listeners running
      }
    });
    return clean;
  }

  function subscribe(fn) {
    if (typeof fn === 'function') {
      listeners.push(fn);
    }
  }

  function checkRecipeConflict(meta, profile) {
    var reasons = [];
    var prof = sanitizeProfile(profile);
    var selectedSet = new Set(prof.conditions);

    var avoidList = Array.isArray(meta && meta.avoid) ? meta.avoid : [];
    var matchedConditions = new Set();
    avoidList.forEach(function (tag) {
      var canonical = normalizeTag(tag);
      if (selectedSet.has(canonical) && !matchedConditions.has(canonical)) {
        matchedConditions.add(canonical);
        reasons.push('忌口项：' + getConditionLabel(canonical));
      }
    });

    var userAllergens = parseAllergens(prof.allergensText);
    var recipeAllergens = Array.isArray(meta && meta.allergens) ? meta.allergens : [];
    if (userAllergens.length && recipeAllergens.length) {
      var matchedAllergens = new Set();
      recipeAllergens.forEach(function (ra) {
        var raLower = String(ra || '').trim().toLowerCase();
        if (!raLower) return;
        userAllergens.forEach(function (ua) {
          var uaLower = ua.toLowerCase();
          if (raLower === uaLower || raLower.indexOf(uaLower) !== -1 || uaLower.indexOf(raLower) !== -1) {
            if (!matchedAllergens.has(ra)) {
              matchedAllergens.add(ra);
              reasons.push('过敏原：' + ra);
            }
          }
        });
      });
    }

    return {
      excluded: reasons.length > 0,
      reasons: reasons
    };
  }

  function filterRecipes(recipes, profile) {
    var available = [];
    var excluded = [];
    (recipes || []).forEach(function (recipe) {
      var check = checkRecipeConflict(recipe.meta, profile);
      if (check.excluded) {
        excluded.push({ recipe: recipe, reasons: check.reasons });
      } else {
        available.push(recipe);
      }
    });
    return { available: available, excluded: excluded };
  }

  function calculateSteps(profile) {
    var prof = sanitizeProfile(profile);
    var set = new Set(prof.conditions);
    var hasOverweight = set.has('overweight');
    var hasLowBone = set.has('low-bone-mass');
    var hasHypertension = set.has('hypertension');

    var trace = ['默认基准：每日 8000 步（一般成年人日常活动参考）'];

    if (hasLowBone || hasHypertension) {
      var triggers = [];
      if (hasLowBone) triggers.push('骨量减少');
      if (hasHypertension) triggers.push('高血压');
      trace.push('当前档案已勾选「' + triggers.join('、') + '」，采用保守步数区间 6000–8000 步');
      if (hasOverweight) {
        trace.push('同时勾选了「超重」，但安全优先于加量，维持 6000–8000 步');
      }
      trace.push('运动形式以平稳步行为主，具体强度与心率范围以医嘱为准');
      return {
        targetText: '6000–8000 步',
        shortNote: '已按「' + triggers.join('、') + '」保持温和区间，以平稳步行和医嘱为准。',
        trace: trace,
        caution: '此数值为一般性生活参考，具体运动强度请以医生建议为准。'
      };
    }

    if (hasOverweight) {
      trace.push('当前档案勾选了「超重」，且未勾选「骨量减少」或「高血压」');
      trace.push('在无关节疼痛前提下，步数参考循序提高至 10000 步（建议分 2–3 次完成）');
      return {
        targetText: '10000 步',
        shortNote: '勾选超重且无骨量减少、高血压，目标提高至 10000 步（循序分段完成）。',
        trace: trace,
        caution: '此数值为一般性生活参考，如出现关节不适请先降量并咨询医生。'
      };
    }

    trace.push('未触发步数调整条件，保持默认 8000 步参考');
    return {
      targetText: '8000 步',
      shortNote: '基准步数参考，建议拆成通勤步行与餐后散步完成。',
      trace: trace,
      caution: '此数值为一般性生活参考，具体活动量可按个人体能循序调整。'
    };
  }

  function renderProfileForm(container, options) {
    if (!container) return;
    var opts = options || {};
    var esc = window.LAGL.content.escapeHtml;
    var prof = load();
    var selected = new Set(prof.conditions);

    var itemsHtml = CONDITIONS.map(function (item) {
      var checked = selected.has(item.id);
      return (
        '<label class="condition-item' +
        (checked ? ' is-checked' : '') +
        '">' +
        '<input type="checkbox" name="condition" value="' +
        esc(item.id) +
        '"' +
        (checked ? ' checked' : '') +
        ' />' +
        '<span>' +
        '<span class="condition-label">' +
        esc(item.label) +
        '</span>' +
        '<span class="condition-hint">' +
        esc(item.hint) +
        '</span>' +
        '</span>' +
        '</label>'
      );
    }).join('');

    container.innerHTML =
      '<div class="profile-form">' +
      '<p class="profile-section-title">体检异常项（可多选，勾选即生效）</p>' +
      '<div class="condition-grid">' +
      itemsHtml +
      '</div>' +
      '<div>' +
      '<label class="field-label" for="' +
      esc(opts.inputId || 'allergens-input') +
      '">过敏原（自由填写）</label>' +
      '<input type="text" class="text-input" id="' +
      esc(opts.inputId || 'allergens-input') +
      '" placeholder="例如：花生、鱼类、乳制品、鸡蛋、大豆、麸质" value="' +
      esc(prof.allergensText) +
      '" />' +
      '<p class="field-help">多个过敏原可用逗号、顿号或空格分隔，将与食谱中的 allergens 字段匹配。</p>' +
      '</div>' +
      '<div class="profile-actions">' +
      '<button type="button" class="btn-ghost" data-action="clear-profile">清空全部设置</button>' +
      (opts.showDoneButton
        ? '<button type="button" class="btn-primary" data-action="close-drawer">完成</button>'
        : '<span class="muted" style="font-size:0.82rem;">已自动保存在本机浏览器</span>') +
      '</div>' +
      '<p class="storage-note">隐私说明：健康档案仅保存在当前浏览器的 localStorage（键名 lagl.profile），不上传服务器。</p>' +
      '</div>';

    var checkboxes = container.querySelectorAll('input[type="checkbox"][name="condition"]');
    var allergenInput = container.querySelector('#' + (opts.inputId || 'allergens-input'));
    var clearBtn = container.querySelector('[data-action="clear-profile"]');
    var closeBtn = container.querySelector('[data-action="close-drawer"]');

    function collectAndSave() {
      var nextConditions = [];
      checkboxes.forEach(function (cb) {
        var labelEl = cb.closest('.condition-item');
        if (labelEl) {
          labelEl.classList.toggle('is-checked', cb.checked);
        }
        if (cb.checked) {
          nextConditions.push(cb.value);
        }
      });
      save({
        conditions: nextConditions,
        allergensText: allergenInput ? allergenInput.value : ''
      });
    }

    checkboxes.forEach(function (cb) {
      cb.addEventListener('change', collectAndSave);
    });

    if (allergenInput) {
      allergenInput.addEventListener('input', collectAndSave);
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        checkboxes.forEach(function (cb) {
          cb.checked = false;
          var labelEl = cb.closest('.condition-item');
          if (labelEl) labelEl.classList.remove('is-checked');
        });
        if (allergenInput) {
          allergenInput.value = '';
        }
        save({ conditions: [], allergensText: '' });
      });
    }

    if (closeBtn && typeof opts.onClose === 'function') {
      closeBtn.addEventListener('click', opts.onClose);
    }
  }

  function syncProfileForm(container) {
    if (!container) return;
    var prof = load();
    var selected = new Set(prof.conditions);
    var checkboxes = container.querySelectorAll('input[type="checkbox"][name="condition"]');
    checkboxes.forEach(function (cb) {
      var isChecked = selected.has(cb.value);
      cb.checked = isChecked;
      var labelEl = cb.closest('.condition-item');
      if (labelEl) {
        labelEl.classList.toggle('is-checked', isChecked);
      }
    });
    var allergenInput = container.querySelector('input[type="text"].text-input');
    if (allergenInput && document.activeElement !== allergenInput) {
      allergenInput.value = prof.allergensText;
    }
  }

  var QUICK_CONDITIONS = [
    { id: 'high-uric-acid', shortLabel: '高尿酸' },
    { id: 'high-blood-sugar', shortLabel: '血糖偏高' },
    { id: 'fatty-liver', shortLabel: '脂肪肝' },
    { id: 'overweight', shortLabel: '超重' },
    { id: 'hypertension', shortLabel: '高血压' }
  ];

  function toggleCondition(id) {
    var canonical = normalizeTag(id);
    if (!conditionById[canonical]) return load();
    var prof = load();
    var idx = prof.conditions.indexOf(canonical);
    var next = prof.conditions.slice();
    if (idx === -1) {
      next.push(canonical);
    } else {
      next.splice(idx, 1);
    }
    return save({
      conditions: next,
      allergensText: prof.allergensText
    });
  }

  function hasAnySetting(profile) {
    var prof = sanitizeProfile(profile || load());
    return prof.conditions.length > 0 || parseAllergens(prof.allergensText).length > 0;
  }

  window.LAGL.profile = {
    CONDITIONS: CONDITIONS,
    QUICK_CONDITIONS: QUICK_CONDITIONS,
    load: load,
    save: save,
    toggleCondition: toggleCondition,
    hasAnySetting: hasAnySetting,
    subscribe: subscribe,
    parseAllergens: parseAllergens,
    getConditionLabel: getConditionLabel,
    checkRecipeConflict: checkRecipeConflict,
    filterRecipes: filterRecipes,
    calculateSteps: calculateSteps,
    renderProfileForm: renderProfileForm,
    syncProfileForm: syncProfileForm
  };
})();

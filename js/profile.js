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

  var QUICK_CONDITIONS = [
    { id: 'high-uric-acid', shortLabel: '高尿酸' },
    { id: 'high-blood-sugar', shortLabel: '血糖偏高' },
    { id: 'fatty-liver', shortLabel: '脂肪肝' },
    { id: 'overweight', shortLabel: '超重' },
    { id: 'hypertension', shortLabel: '高血压' }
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

  function sanitizeNumberField(val, min, max) {
    if (val === '' || val === null || val === undefined) return '';
    var num = Number(val);
    if (!Number.isFinite(num)) return '';
    if (num < min || num > max) return '';
    return Math.round(num * 10) / 10;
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
    var sex = src.sex === 'male' || src.sex === 'female' ? src.sex : '';
    var age = sanitizeNumberField(src.age, 12, 110);
    var heightCm = sanitizeNumberField(src.heightCm, 100, 230);
    var weightKg = sanitizeNumberField(src.weightKg, 25, 250);
    var quickBarDone = Boolean(src.quickBarDone);

    return {
      conditions: conditions,
      allergensText: allergensText,
      sex: sex,
      age: age,
      heightCm: heightCm,
      weightKg: weightKg,
      quickBarDone: quickBarDone
    };
  }

  function load() {
    var key = window.LAGL.config.storageKey;
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) {
        return sanitizeProfile({});
      }
      return sanitizeProfile(JSON.parse(raw));
    } catch (_err) {
      return sanitizeProfile({});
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
      allergensText: prof.allergensText,
      sex: prof.sex,
      age: prof.age,
      heightCm: prof.heightCm,
      weightKg: prof.weightKg,
      quickBarDone: prof.quickBarDone
    });
  }

  function markQuickBarDone() {
    var prof = load();
    return save({
      conditions: prof.conditions,
      allergensText: prof.allergensText,
      sex: prof.sex,
      age: prof.age,
      heightCm: prof.heightCm,
      weightKg: prof.weightKg,
      quickBarDone: true
    });
  }

  function hasAnySetting(profile) {
    var prof = sanitizeProfile(profile || load());
    return prof.conditions.length > 0 || parseAllergens(prof.allergensText).length > 0;
  }

  // Calculate BMI (China standard) & daily reference energy (Mifflin-St Jeor * 1.375)
  function calculateBodyMetrics(profile) {
    var prof = sanitizeProfile(profile || load());
    var hasHeightWeight = prof.heightCm !== '' && prof.weightKg !== '';
    var bmi = null;
    var bmiCategory = '';
    var bmiLevel = 'unknown'; // 'underweight' | 'normal' | 'overweight' | 'obese'

    if (hasHeightWeight) {
      var hM = prof.heightCm / 100;
      bmi = Math.round((prof.weightKg / (hM * hM)) * 10) / 10;
      if (bmi < 18.5) {
        bmiCategory = '偏瘦';
        bmiLevel = 'underweight';
      } else if (bmi < 24.0) {
        bmiCategory = '正常';
        bmiLevel = 'normal';
      } else if (bmi < 28.0) {
        bmiCategory = '超重';
        bmiLevel = 'overweight';
      } else {
        bmiCategory = '肥胖';
        bmiLevel = 'obese';
      }
    }

    var hasFullEnergy = prof.sex !== '' && prof.age !== '' && hasHeightWeight;
    var bmr = null;
    var tdee = null;
    var targetKcal = null;
    var kcalNote = '';

    if (hasFullEnergy) {
      var sexOffset = prof.sex === 'male' ? 5 : -161;
      bmr = Math.round(10 * prof.weightKg + 6.25 * prof.heightCm - 5 * prof.age + sexOffset);
      tdee = Math.round(bmr * 1.375);

      var isOverweightFlag =
        prof.conditions.indexOf('overweight') !== -1 || bmiLevel === 'overweight' || bmiLevel === 'obese';
      var minSafe = prof.sex === 'male' ? 1500 : 1200;

      if (isOverweightFlag) {
        targetKcal = Math.max(Math.round((tdee * 0.88) / 10) * 10, Math.round(bmr * 1.05), minSafe);
        kcalNote = '已按轻体力维持热量温和下调约 12%（不低于安全下限）';
      } else if (bmiLevel === 'underweight') {
        targetKcal = Math.round((tdee * 1.1) / 10) * 10;
        kcalNote = 'BMI 偏瘦，在日常维持热量基础上温和上调约 10%';
      } else {
        targetKcal = Math.round(tdee / 10) * 10;
        kcalNote = '按轻体力日常活动（Mifflin-St Jeor × 1.375）估算的维持热量';
      }
    }

    return {
      hasHeightWeight: hasHeightWeight,
      hasFullEnergy: hasFullEnergy,
      bmi: bmi,
      bmiCategory: bmiCategory,
      bmiLevel: bmiLevel,
      bmr: bmr,
      tdee: tdee,
      targetKcal: targetKcal,
      kcalNote: kcalNote
    };
  }

  function calculateRecipePortion(recipeMeta, profile) {
    var metrics = calculateBodyMetrics(profile);
    var recipeKcal = Number(recipeMeta && recipeMeta.kcal) || 0;
    if (!metrics.hasFullEnergy || !recipeKcal) {
      return null;
    }

    var ratio = Math.round((metrics.targetKcal / recipeKcal) * 100) / 100;
    var ratioText = ratio.toFixed(2).replace(/0$/, '') + '×';
    var advice = '基本按本食谱份量安排即可';
    if (ratio < 0.92) {
      var reducePct = Math.round((1 - ratio) * 100);
      advice = '建议主食与烹调油酌减约 ' + reducePct + '%，蔬菜保持充足';
    } else if (ratio > 1.08) {
      var addPct = Math.round((ratio - 1) * 100);
      advice = '建议主食与优质蛋白适当加量约 ' + addPct + '%';
    }

    var carbPct = Number(recipeMeta.carb) || 0;
    var proteinPct = Number(recipeMeta.protein) || 0;
    var fatPct = Number(recipeMeta.fat) || 0;

    return {
      targetKcal: metrics.targetKcal,
      ratio: ratio,
      ratioText: ratioText,
      advice: advice,
      carbGrams: Math.round((metrics.targetKcal * (carbPct / 100)) / 4),
      proteinGrams: Math.round((metrics.targetKcal * (proteinPct / 100)) / 4),
      fatGrams: Math.round((metrics.targetKcal * (fatPct / 100)) / 9)
    };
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
    var metrics = calculateBodyMetrics(prof);
    var set = new Set(prof.conditions);
    var hasOverweight = set.has('overweight');
    var hasLowBone = set.has('low-bone-mass');
    var hasHypertension = set.has('hypertension');
    var isSenior = prof.age !== '' && prof.age >= 60;
    var isObeseBmi = metrics.bmiLevel === 'obese';
    var isOverweightBmi = metrics.bmiLevel === 'overweight';

    var trace = ['默认基准：每日 8000 步（一般成年人日常活动参考）'];
    if (metrics.hasHeightWeight) {
      trace.push('当前体征 BMI 为 ' + metrics.bmi + '（' + metrics.bmiCategory + '）');
    }
    if (prof.age !== '') {
      trace.push('当前填写年龄：' + prof.age + ' 岁');
    }

    if (hasLowBone || hasHypertension) {
      var triggers = [];
      if (hasLowBone) triggers.push('骨量减少');
      if (hasHypertension) triggers.push('高血压');
      trace.push('当前档案已勾选「' + triggers.join('、') + '」，采用保守步数区间 6000–8000 步');
      if (hasOverweight || isOverweightBmi || isObeseBmi) {
        trace.push('虽然体重偏高，但安全优先于加量，维持 6000–8000 步');
      }
      trace.push('运动形式以平稳步行为主，具体强度与心率范围以医嘱为准');
      return {
        targetText: '6000–8000 步',
        shortNote: '已按「' + triggers.join('、') + '」保持温和区间，以平稳步行和医嘱为准。',
        trace: trace,
        caution: '此数值为一般性生活参考，具体运动强度请以医生建议为准。'
      };
    }

    if (isSenior) {
      trace.push('60 岁及以上在每日 6000–8000 步已接近健康收益平台，避免盲目追求万步加重关节与跌倒风险');
      trace.push('建议以平稳快走、太极或低冲击活动为主，结合医嘱调整');
      return {
        targetText: '6000–8000 步',
        shortNote: '结合 60 岁及以上年龄分层，推荐保持 6000–8000 步的平稳节奏。',
        trace: trace,
        caution: '此数值为一般性生活参考，具体活动量请结合体能与医生建议。'
      };
    }

    if (isObeseBmi) {
      trace.push('BMI ≥ 28.0 阶段优先保护膝踝关节，先以 6000–8000 步平稳步行建立连续习惯');
      trace.push('可搭配游泳、椭圆机或室内单车等低冲击有氧，体重下降后再循序加量');
      return {
        targetText: '6000–8000 步',
        shortNote: 'BMI ' + metrics.bmi + ' 优先保护膝踝，先稳在 6000–8000 步并搭配低冲击有氧。',
        trace: trace,
        caution: '此数值为一般性生活参考，如出现关节不适请先降量并咨询医生。'
      };
    }

    if (hasOverweight || isOverweightBmi) {
      var reasonText =
        hasOverweight && isOverweightBmi
          ? '勾选「超重」且 BMI ' + metrics.bmi + ' 处于超重区间'
          : hasOverweight
            ? '档案勾选了「超重」'
            : 'BMI ' + metrics.bmi + ' 处于超重区间（24.0–27.9）';
      trace.push(reasonText + '，且未触发高血压、骨量减少或高龄限制');
      trace.push('在无关节疼痛前提下，步数参考循序提高至 10000 步（建议分 2–3 次完成）');
      return {
        targetText: '10000 步',
        shortNote: reasonText + '，无高血压/骨量减少，目标循序提高至 10000 步。',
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

  function renderMetricsSummaryHtml(prof) {
    var esc = window.LAGL.content.escapeHtml;
    var m = calculateBodyMetrics(prof);
    if (!m.hasHeightWeight && prof.age === '' && prof.sex === '') {
      return '<p class="body-metrics-empty">选填以下 4 项基础体征后，将自动计算 BMI、每日参考热量与食谱份量系数。</p>';
    }
    var parts = [];
    if (m.hasHeightWeight) {
      parts.push('<span><strong>BMI ' + esc(m.bmi) + '</strong>（' + esc(m.bmiCategory) + '）</span>');
    }
    if (m.hasFullEnergy) {
      parts.push('<span>参考每日热量 <strong>约 ' + esc(m.targetKcal) + ' kcal</strong></span>');
    } else {
      parts.push('<span class="muted">补齐性别、年龄、身高、体重后解锁每日热量与食谱份量系数</span>');
    }
    return (
      '<div class="body-metrics-summary">' +
      '<div class="body-metrics-pills">' +
      parts.join('') +
      '</div>' +
      (m.kcalNote ? '<p class="body-metrics-note">' + esc(m.kcalNote) + '</p>' : '') +
      '</div>'
    );
  }

  function renderProfileForm(container, options) {
    if (!container) return;
    var opts = options || {};
    var esc = window.LAGL.content.escapeHtml;
    var prof = load();
    var selected = new Set(prof.conditions);
    var prefix = opts.inputId ? opts.inputId + '-' : 'prof-';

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
      '<p class="profile-section-title">基础体征（选填，用于估算热量、食谱份量与年龄步数）</p>' +
      '<div class="body-fields-grid">' +
      '<div class="body-field">' +
      '<label class="field-label-sm" for="' + esc(prefix + 'sex') + '">性别</label>' +
      '<select class="text-input" id="' + esc(prefix + 'sex') + '" name="sex">' +
      '<option value=""' + (prof.sex === '' ? ' selected' : '') + '>未填</option>' +
      '<option value="male"' + (prof.sex === 'male' ? ' selected' : '') + '>男</option>' +
      '<option value="female"' + (prof.sex === 'female' ? ' selected' : '') + '>女</option>' +
      '</select>' +
      '</div>' +
      '<div class="body-field">' +
      '<label class="field-label-sm" for="' + esc(prefix + 'age') + '">年龄（岁）</label>' +
      '<input type="number" inputmode="numeric" min="12" max="110" class="text-input" id="' +
      esc(prefix + 'age') +
      '" name="age" placeholder="如 32" value="' +
      esc(prof.age) +
      '" />' +
      '</div>' +
      '<div class="body-field">' +
      '<label class="field-label-sm" for="' + esc(prefix + 'height') + '">身高（cm）</label>' +
      '<input type="number" inputmode="decimal" min="100" max="230" step="0.5" class="text-input" id="' +
      esc(prefix + 'height') +
      '" name="heightCm" placeholder="如 172" value="' +
      esc(prof.heightCm) +
      '" />' +
      '</div>' +
      '<div class="body-field">' +
      '<label class="field-label-sm" for="' + esc(prefix + 'weight') + '">体重（kg）</label>' +
      '<input type="number" inputmode="decimal" min="25" max="250" step="0.5" class="text-input" id="' +
      esc(prefix + 'weight') +
      '" name="weightKg" placeholder="如 68" value="' +
      esc(prof.weightKg) +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="body-metrics-host">' +
      renderMetricsSummaryHtml(prof) +
      '</div>' +
      '<p class="profile-section-title" style="margin-top:16px;">体检异常项（可多选，勾选即生效）</p>' +
      '<div class="condition-grid">' +
      itemsHtml +
      '</div>' +
      '<div>' +
      '<label class="field-label" for="' +
      esc(opts.inputId || 'allergens-input') +
      '">过敏原（自由填写）</label>' +
      '<input type="text" class="text-input" id="' +
      esc(opts.inputId || 'allergens-input') +
      '" name="allergensText" placeholder="例如：花生、鱼类、乳制品、鸡蛋、大豆、麸质" value="' +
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
    var allergenInput = container.querySelector('input[name="allergensText"]');
    var sexSelect = container.querySelector('select[name="sex"]');
    var ageInput = container.querySelector('input[name="age"]');
    var heightInput = container.querySelector('input[name="heightCm"]');
    var weightInput = container.querySelector('input[name="weightKg"]');
    var metricsHost = container.querySelector('.body-metrics-host');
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
      var current = load();
      var saved = save({
        conditions: nextConditions,
        allergensText: allergenInput ? allergenInput.value : '',
        sex: sexSelect ? sexSelect.value : '',
        age: ageInput ? ageInput.value : '',
        heightCm: heightInput ? heightInput.value : '',
        weightKg: weightInput ? weightInput.value : '',
        quickBarDone: current.quickBarDone
      });
      if (metricsHost) {
        metricsHost.innerHTML = renderMetricsSummaryHtml(saved);
      }
    }

    checkboxes.forEach(function (cb) {
      cb.addEventListener('change', collectAndSave);
    });

    if (allergenInput) allergenInput.addEventListener('input', collectAndSave);
    if (sexSelect) sexSelect.addEventListener('change', collectAndSave);
    if (ageInput) ageInput.addEventListener('input', collectAndSave);
    if (heightInput) heightInput.addEventListener('input', collectAndSave);
    if (weightInput) weightInput.addEventListener('input', collectAndSave);

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        checkboxes.forEach(function (cb) {
          cb.checked = false;
          var labelEl = cb.closest('.condition-item');
          if (labelEl) labelEl.classList.remove('is-checked');
        });
        if (allergenInput) allergenInput.value = '';
        if (sexSelect) sexSelect.value = '';
        if (ageInput) ageInput.value = '';
        if (heightInput) heightInput.value = '';
        if (weightInput) weightInput.value = '';
        var cleared = save({
          conditions: [],
          allergensText: '',
          sex: '',
          age: '',
          heightCm: '',
          weightKg: '',
          quickBarDone: false
        });
        if (metricsHost) {
          metricsHost.innerHTML = renderMetricsSummaryHtml(cleared);
        }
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

    var fieldMap = {
      allergensText: prof.allergensText,
      sex: prof.sex,
      age: prof.age === '' ? '' : String(prof.age),
      heightCm: prof.heightCm === '' ? '' : String(prof.heightCm),
      weightKg: prof.weightKg === '' ? '' : String(prof.weightKg)
    };
    Object.keys(fieldMap).forEach(function (name) {
      var el = container.querySelector('[name="' + name + '"]');
      if (el && document.activeElement !== el) {
        el.value = fieldMap[name];
      }
    });

    var metricsHost = container.querySelector('.body-metrics-host');
    if (metricsHost) {
      metricsHost.innerHTML = renderMetricsSummaryHtml(prof);
    }
  }

  window.LAGL.profile = {
    CONDITIONS: CONDITIONS,
    QUICK_CONDITIONS: QUICK_CONDITIONS,
    load: load,
    save: save,
    toggleCondition: toggleCondition,
    markQuickBarDone: markQuickBarDone,
    hasAnySetting: hasAnySetting,
    calculateBodyMetrics: calculateBodyMetrics,
    calculateRecipePortion: calculateRecipePortion,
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

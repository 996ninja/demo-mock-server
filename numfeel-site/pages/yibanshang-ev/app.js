/**
 * 一番赏期望值计算器 · 页面交互层
 * 负责表格编辑、参数同步、指标渲染、Chart.js 图表与蒙特卡洛模拟。
 * 纯计算逻辑在 logic.js。
 */
(function () {
  'use strict';

  const L = window.YibanshangEv;
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hasChart = typeof window.Chart === 'function';

  const intFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
  const dec1Fmt = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dec2Fmt = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const els = {};
  const state = {
    prizes: [],
    config: {
      price: L.DEFAULT_PRICE,
      remaining: L.DEFAULT_REMAINING,
      grandPresent: true,
      lastValue: L.DEFAULT_LAST_VALUE
    },
    buyoutView: 'zoom',
    charts: { ev: null, buyout: null, sim: null },
    simResult: null,
    simSignature: '',
    simSeed: 0,
    toastTimer: null,
    lastSummary: null
  };

  const PRESETS = {
    default: { remaining: null, grandPresent: true, price: 200, lastValue: 16000 },
    500: { remaining: 500, grandPresent: true },
    270: { remaining: 270, grandPresent: true },
    200: { remaining: 200, grandPresent: true },
    'no-grand': { remaining: 500, grandPresent: false }
  };

  /**
   * 安全上报低频埋点，不传用户输入文本。
   * @param {string} event 事件名
   * @param {Object} [props] 数字/布尔/短字符串属性
   * @returns {void}
   */
  function track(event, props) {
    try {
      if (window.NFTrack && typeof window.NFTrack.track === 'function') {
        window.NFTrack.track(event, props || {});
      }
    } catch (error) {
      // 忽略埋点异常
    }
  }

  function $(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    const ids = [
      'heroRef', 'heroReal', 'heroThreshold', 'heroLeak',
      'poolSummary', 'prizeRows', 'addRowBtn', 'lastValueInput',
      'priceInput', 'remainingInput', 'remainingTotal', 'grandPresent',
      'resetBtn', 'presets', 'paramWarning', 'currentState',
      'evChart', 'evFallback', 'evRatioTag', 'evNote',
      'probTag', 'probCableCount', 'probMouseCount', 'probGrandCount',
      'probCable', 'probMouse', 'probGrand', 'probCableBar', 'probMouseBar', 'probGrandBar',
      'thresholdTag', 'thresholdFormula', 'thresholdValue', 'thresholdDetail',
      'thresholdCalc', 'thresholdState',
      'leakValue', 'leakDetail', 'leakCopy',
      'buyoutChart', 'buyoutFallback', 'buyoutCurrentRemaining', 'buyoutCapStatus',
      'buyoutCurrentProfit', 'buyoutCurrentProfitNote', 'buyoutBreakeven', 'buyoutBreakevenNote',
      'simulateBtn', 'simChart', 'simPlaceholder', 'simFallback', 'simNote', 'simStats',
      'simMean', 'simStd', 'simVar', 'simRange', 'simProfitRate', 'simSeedNote',
      'conclusionLine', 'conclusionSupport', 'copyBtn', 'toast'
    ];
    ids.forEach((id) => { els[id] = $(id); });
    els.viewButtons = Array.from(document.querySelectorAll('.toggle-btn[data-view]'));
    els.presetButtons = Array.from(document.querySelectorAll('.preset-btn[data-preset]'));
  }

  /* ── 格式化 ─────────────────────────────────────────── */

  function fmtNum(value) {
    return intFmt.format(Math.round(Number(value) || 0));
  }

  function fmtMoney(value, decimals) {
    const n = Number(value) || 0;
    const digits = decimals === undefined ? 0 : decimals;
    const body = digits === 0 ? intFmt.format(Math.abs(n)) : dec2Fmt.format(Math.abs(n));
    return (n < 0 ? '-¥' : '¥') + body;
  }

  function fmtSignedMoney(value) {
    const n = Number(value) || 0;
    if (n > 0) return '+¥' + intFmt.format(Math.round(n));
    if (n < 0) return '-¥' + intFmt.format(Math.round(Math.abs(n)));
    return '¥0';
  }

  function fmtAxisMoney(value) {
    const n = Number(value) || 0;
    const abs = Math.abs(n);
    if (abs >= 10000) {
      const wan = n / 10000;
      const text = Math.abs(wan) >= 100 ? wan.toFixed(0) : wan.toFixed(1).replace(/\.0$/, '');
      return (wan < 0 ? '-' : '') + text + '万';
    }
    return (n < 0 ? '-' : '') + intFmt.format(abs);
  }

  function fmtPct(prob, digits) {
    const pct = (Number(prob) || 0) * 100;
    const d = digits === undefined ? 1 : digits;
    return pct.toFixed(d) + '%';
  }

  function fmtHeroMoney(value) {
    return '¥' + dec1Fmt.format(Math.max(0, Number(value) || 0));
  }

  function fmtThreshold(value) {
    if (!Number.isFinite(value)) return '无上限';
    if (value <= 0) return '0 张';
    return String(Math.round(value));
  }

  function escapeText(text) {
    return String(text == null ? '' : text);
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('is-show'), 2400);
  }

  function setWarning(message) {
    if (!els.paramWarning) return;
    if (message) {
      els.paramWarning.textContent = message;
      els.paramWarning.hidden = false;
    } else {
      els.paramWarning.textContent = '';
      els.paramWarning.hidden = true;
    }
  }

  function clearPresetActive() {
    els.presetButtons.forEach((btn) => btn.classList.remove('is-active'));
  }

  function setPresetActive(name) {
    els.presetButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === name);
    });
  }

  /* ── 奖池表格 ───────────────────────────────────────── */

  function makeCell(className, label, inputEl) {
    const wrap = document.createElement('label');
    wrap.className = 'cell ' + className;
    const span = document.createElement('span');
    span.className = 'cell-label';
    span.textContent = label;
    wrap.appendChild(span);
    wrap.appendChild(inputEl);
    return wrap;
  }

  function makeInput(row, index, field, type, attrs) {
    const input = document.createElement('input');
    input.type = type || 'text';
    input.dataset.field = field;
    input.dataset.index = String(index);
    input.value = row[field] == null ? '' : String(row[field]);
    if (attrs) {
      Object.keys(attrs).forEach((key) => input.setAttribute(key, attrs[key]));
    }
    input.setAttribute('aria-label', (row.level || '奖级') + ' ' + field);
    input.addEventListener('input', () => handlePrizeInput(index, field, input));
    input.addEventListener('change', () => normalizePrizeInput(index, field, input));
    return input;
  }

  function renderPrizeTable() {
    if (!els.prizeRows) return;
    const frag = document.createDocumentFragment();
    state.prizes.forEach((row, index) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'prize-row';
      rowEl.dataset.index = String(index);

      rowEl.appendChild(makeCell('cell-level', '奖级', makeInput(row, index, 'level', 'text', {
        maxlength: '24',
        placeholder: '奖级',
        autocomplete: 'off'
      })));
      rowEl.appendChild(makeCell('cell-name', '奖品', makeInput(row, index, 'name', 'text', {
        maxlength: '60',
        placeholder: '奖品名称',
        autocomplete: 'off'
      })));
      rowEl.appendChild(makeCell('cell-count', '数量', makeInput(row, index, 'count', 'number', {
        min: '0',
        step: '1',
        inputmode: 'numeric'
      })));
      rowEl.appendChild(makeCell('cell-ref', '参考价 ¥', makeInput(row, index, 'refPrice', 'number', {
        min: '0',
        step: '1',
        inputmode: 'numeric'
      })));
      rowEl.appendChild(makeCell('cell-real', '真实估值 ¥', makeInput(row, index, 'realValue', 'number', {
        min: '0',
        step: '1',
        inputmode: 'numeric'
      })));

      const removeCell = document.createElement('div');
      removeCell.className = 'cell cell-remove';
      const removeLabel = document.createElement('span');
      removeLabel.className = 'cell-label';
      removeLabel.textContent = '操作';
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'row-remove';
      removeBtn.dataset.action = 'remove';
      removeBtn.dataset.index = String(index);
      removeBtn.setAttribute('aria-label', '删除 ' + (row.level || '奖级') + ' 行');
      removeBtn.innerHTML = '<span class="remove-mark">×</span>';
      removeBtn.addEventListener('click', () => handleRemoveRow(index));
      removeCell.appendChild(removeLabel);
      removeCell.appendChild(removeBtn);

      rowEl.appendChild(removeCell);
      frag.appendChild(rowEl);
    });
    els.prizeRows.replaceChildren(frag);
  }

  function parseInputNumber(value, integer) {
    if (value === '' || value === null || value === undefined) return 0;
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return integer ? Math.floor(n) : n;
  }

  function handlePrizeInput(index, field, input) {
    const row = state.prizes[index];
    if (!row) return;
    if (field === 'level' || field === 'name') {
      row[field] = input.value;
    } else {
      row[field] = parseInputNumber(input.value, field === 'count');
    }
    clearPresetActive();
    recalculate();
  }

  function normalizePrizeInput(index, field, input) {
    const row = state.prizes[index];
    if (!row) return;
    if (field === 'level') {
      const value = input.value.trim() || '新';
      row.level = value;
      input.value = value;
    } else if (field === 'name') {
      const value = input.value.trim() || '未命名奖品';
      row.name = value;
      input.value = value;
    } else if (field === 'count') {
      const value = Math.max(0, Math.floor(parseInputNumber(input.value, true)));
      row.count = value;
      input.value = String(value);
    } else {
      const value = Math.max(0, parseInputNumber(input.value, false));
      row[field] = value;
      input.value = String(value);
    }
    clearPresetActive();
    recalculate();
  }

  function handleRemoveRow(index) {
    if (state.prizes.length <= 1) {
      showToast('至少保留一个奖级');
      return;
    }
    state.prizes.splice(index, 1);
    clearPresetActive();
    renderPrizeTable();
    recalculate();
    track('pool_remove', { rows: state.prizes.length });
  }

  function nextLevelLetter() {
    const used = new Set(state.prizes.map((row) => String(row.level || '').trim().toUpperCase()));
    for (let i = 0; i < 26; i++) {
      const letter = String.fromCharCode(65 + i);
      if (!used.has(letter) && !used.has(letter + ' 赏')) return letter;
    }
    return '新';
  }

  function handleAddRow() {
    state.prizes.push({
      level: nextLevelLetter(),
      name: '新奖品',
      count: 1,
      refPrice: 0,
      realValue: 0
    });
    clearPresetActive();
    renderPrizeTable();
    recalculate();
    track('pool_add', { rows: state.prizes.length });
    const inputs = els.prizeRows ? els.prizeRows.querySelectorAll('input[data-field="name"]') : [];
    const last = inputs[inputs.length - 1];
    if (last) {
      last.focus();
      last.select();
    }
  }

  /* ── 参数与预设 ─────────────────────────────────────── */

  function syncParamInputs() {
    if (els.priceInput) els.priceInput.value = String(state.config.price);
    if (els.remainingInput) els.remainingInput.value = String(state.config.remaining);
    if (els.grandPresent) els.grandPresent.checked = !!state.config.grandPresent;
    if (els.lastValueInput) els.lastValueInput.value = String(state.config.lastValue);
  }

  function readPriceInput() {
    state.config.price = parseInputNumber(els.priceInput.value, false);
  }

  function readRemainingInput() {
    state.config.remaining = parseInputNumber(els.remainingInput.value, true);
  }

  function readLastValueInput() {
    state.config.lastValue = parseInputNumber(els.lastValueInput.value, false);
  }

  function applyPreset(name) {
    const preset = PRESETS[name];
    if (!preset) return;
    const total = L.totalCards(state.prizes);
    if (preset.price !== undefined) state.config.price = preset.price;
    if (preset.lastValue !== undefined) state.config.lastValue = preset.lastValue;
    state.config.grandPresent = preset.grandPresent;
    if (preset.remaining === null) {
      state.config.remaining = total > 0 ? total : L.DEFAULT_REMAINING;
    } else {
      state.config.remaining = total > 0 ? Math.min(total, preset.remaining) : preset.remaining;
    }
    syncParamInputs();
    setPresetActive(name);
    recalculate();
    track('preset', { preset: name, remaining: Number(state.config.remaining) || 0 });
  }

  function resetAll() {
    state.prizes = L.cloneDefaultPrizes();
    state.config = {
      price: L.DEFAULT_PRICE,
      remaining: L.DEFAULT_REMAINING,
      grandPresent: true,
      lastValue: L.DEFAULT_LAST_VALUE
    };
    state.buyoutView = 'zoom';
    syncParamInputs();
    renderPrizeTable();
    setPresetActive('default');
    els.viewButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.view === 'zoom'));
    clearSimulation();
    recalculate();
    showToast('已恢复默认案例');
  }

  /* ── 图表配置 ───────────────────────────────────────── */

  const evValueLabels = {
    id: 'evValueLabels',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      const dataset = chart.data.datasets[0];
      const meta = chart.getDatasetMeta(0);
      if (!dataset || !meta || !meta.data) return;
      ctx.save();
      ctx.font = '600 11px "SFMono-Regular", "Menlo", "Consolas", monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      meta.data.forEach((bar, index) => {
        const value = Number(dataset.data[index]) || 0;
        ctx.fillStyle = index === 0 ? '#90caf9' : '#f0b429';
        ctx.fillText('¥' + value.toFixed(1), bar.x + 7, bar.y);
      });
      ctx.restore();
    }
  };

  const buyoutMarkers = {
    id: 'buyoutMarkers',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      const area = chart.chartArea;
      const xScale = chart.scales.x;
      const yScale = chart.scales.y;
      if (!ctx || !area || !xScale || !yScale) return;
      ctx.save();
      const cap = L.DEFAULT_BUYOUT_CAP;
      const capPx = xScale.getPixelForValue(cap);
      if (Number.isFinite(capPx) && capPx < area.right) {
        const start = Math.max(area.left, capPx);
        ctx.fillStyle = 'rgba(224, 107, 94, 0.055)';
        ctx.fillRect(start, area.top, area.right - start, area.bottom - area.top);
        if (capPx >= area.left) {
          ctx.strokeStyle = 'rgba(224, 107, 94, 0.78)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(capPx, area.top);
          ctx.lineTo(capPx, area.bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#e06b5e';
          ctx.font = '600 10px "SFMono-Regular", "Menlo", "Consolas", monospace';
          ctx.textBaseline = 'top';
          ctx.textAlign = capPx > area.right - 82 ? 'right' : 'left';
          ctx.fillText('上限 200', capPx + (capPx > area.right - 82 ? -5 : 5), area.top + 3);
        }
      }
      const raw = chart.$thresholdRaw;
      if (Number.isFinite(raw) && raw > 0) {
        const tx = xScale.getPixelForValue(raw);
        if (tx >= area.left && tx <= area.right) {
          ctx.strokeStyle = 'rgba(144, 202, 249, 0.8)';
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(tx, area.top);
          ctx.lineTo(tx, area.bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#90caf9';
          ctx.font = '600 10px "SFMono-Regular", "Menlo", "Consolas", monospace';
          ctx.textBaseline = 'top';
          ctx.textAlign = tx > area.right - 80 ? 'right' : 'left';
          ctx.fillText('阈值 ' + Math.round(raw), tx + (tx > area.right - 80 ? -5 : 5), area.top + 17);
        }
      }
      ctx.restore();
    }
  };

  function initCharts() {
    if (!hasChart) {
      if (els.evChart && els.evChart.parentElement) els.evChart.parentElement.hidden = true;
      if (els.buyoutChart && els.buyoutChart.parentElement) els.buyoutChart.parentElement.hidden = true;
      if (els.simChart && els.simChart.parentElement) els.simChart.parentElement.hidden = true;
      if (els.evFallback) els.evFallback.hidden = false;
      if (els.buyoutFallback) els.buyoutFallback.hidden = false;
      if (els.simFallback) {
        els.simFallback.hidden = false;
        els.simFallback.textContent = 'Chart.js 未能从 CDN 加载，仍可点击按钮查看模拟统计数据。';
      }
      return;
    }

    if (els.evChart) {
      state.charts.ev = new window.Chart(els.evChart.getContext('2d'), {
        type: 'bar',
        data: {
          labels: ['按参考价', '按真实估值'],
          datasets: [{
            label: '单抽期望（元）',
            data: [0, 0],
            backgroundColor: ['rgba(144, 202, 249, 0.72)', 'rgba(240, 180, 41, 0.86)'],
            borderColor: ['#90caf9', '#f0b429'],
            borderWidth: 1,
            borderRadius: 4,
            barPercentage: 0.56,
            categoryPercentage: 0.72
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: reduceMotion ? false : { duration: 420, easing: 'easeOutQuart' },
          layout: { padding: { right: 54, left: 2, top: 2, bottom: 2 } },
          scales: {
            x: {
              beginAtZero: true,
              max: 260,
              ticks: {
                color: 'rgba(240, 235, 223, 0.55)',
                font: { size: 10, family: '"SFMono-Regular", Menlo, Consolas, monospace' },
                callback: (value) => '¥' + fmtNum(value)
              },
              grid: { color: 'rgba(240, 235, 223, 0.07)' },
              border: { display: false }
            },
            y: {
              ticks: {
                color: '#f0ebdf',
                font: { size: 12 }
              },
              grid: { display: false },
              border: { display: false }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#1a1814',
              borderColor: 'rgba(240, 235, 223, 0.18)',
              borderWidth: 1,
              titleColor: '#f0ebdf',
              bodyColor: '#f0ebdf',
              padding: 10,
              callbacks: {
                label: (ctx) => '单抽期望：' + fmtMoney(ctx.parsed.x, 2)
              }
            }
          }
        },
        plugins: [evValueLabels]
      });
    }

    if (els.buyoutChart) {
      state.charts.buyout = new window.Chart(els.buyoutChart.getContext('2d'), {
        type: 'line',
        data: {
          datasets: [
            {
              label: '不含 Last 赏',
              data: [],
              borderColor: 'rgba(184, 177, 163, 0.58)',
              borderDash: [5, 5],
              borderWidth: 1.5,
              pointRadius: 0,
              pointHoverRadius: 3,
              tension: 0
            },
            {
              label: '包尾利润（含 Last 赏）',
              data: [],
              borderColor: '#f0b429',
              backgroundColor: 'rgba(240, 180, 41, 0.12)',
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 3,
              tension: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          parsing: false,
          animation: reduceMotion ? false : { duration: 360, easing: 'easeOutQuart' },
          interaction: { mode: 'nearest', intersect: false },
          scales: {
            x: {
              type: 'linear',
              min: 0,
              max: 500,
              title: {
                display: true,
                text: '剩余张数',
                color: 'rgba(240, 235, 223, 0.48)',
                font: { size: 10 }
              },
              ticks: {
                color: 'rgba(240, 235, 223, 0.55)',
                font: { size: 10, family: '"SFMono-Regular", Menlo, Consolas, monospace' },
                maxTicksLimit: 7,
                callback: (value) => fmtNum(value)
              },
              grid: { color: 'rgba(240, 235, 223, 0.06)' },
              border: { display: false }
            },
            y: {
              title: {
                display: true,
                text: '包尾利润（元）',
                color: 'rgba(240, 235, 223, 0.48)',
                font: { size: 10 }
              },
              ticks: {
                color: 'rgba(240, 235, 223, 0.55)',
                font: { size: 10, family: '"SFMono-Regular", Menlo, Consolas, monospace' },
                callback: (value) => fmtAxisMoney(value)
              },
              grid: { color: 'rgba(240, 235, 223, 0.06)' },
              border: { display: false }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#1a1814',
              borderColor: 'rgba(240, 235, 223, 0.18)',
              borderWidth: 1,
              titleColor: '#f0ebdf',
              bodyColor: '#f0ebdf',
              padding: 10,
              callbacks: {
                title: (items) => '剩余 ' + fmtNum(items[0].parsed.x) + ' 张',
                label: (ctx) => ctx.dataset.label + '：' + fmtSignedMoney(ctx.parsed.y)
              }
            }
          }
        },
        plugins: [buyoutMarkers]
      });
    }
  }

  function updateEvChart(exp) {
    if (!state.charts.ev) return;
    const chart = state.charts.ev;
    chart.data.datasets[0].data = [exp.ref, exp.real];
    const maxVal = Math.max(exp.ref, exp.real, 1);
    chart.options.scales.x.max = Math.ceil((maxVal * 1.24) / 10) * 10;
    chart.update();
  }

  function updateBuyoutChart(total, thresholdRaw, grandPresent, price, lastValue) {
    if (!state.charts.buyout) return;
    const chart = state.charts.buyout;
    const extra = [200, Math.floor(thresholdRaw), Math.ceil(thresholdRaw), 356, total].filter((n) => Number.isFinite(n));
    const curveWith = L.buildBuyoutCurve(state.prizes, {
      maxRemaining: total,
      price: price,
      lastValue: lastValue,
      includeGrand: grandPresent,
      points: 220,
      extraPoints: extra
    });
    const curveWithout = L.buildBuyoutCurve(state.prizes, {
      maxRemaining: total,
      price: price,
      lastValue: 0,
      includeGrand: grandPresent,
      points: 220,
      extraPoints: extra
    });
    chart.data.datasets[0].data = curveWithout.map((p) => ({ x: p.remaining, y: p.profit }));
    chart.data.datasets[1].data = curveWith.map((p) => ({ x: p.remaining, y: p.profit }));
    const zoomMax = Math.min(500, Math.max(1, total));
    chart.options.scales.x.max = state.buyoutView === 'full' ? Math.max(1, total) : zoomMax;
    chart.$thresholdRaw = grandPresent && Number.isFinite(thresholdRaw) && thresholdRaw > 0 ? thresholdRaw : null;
    chart.update();
  }

  function updateSimChart(result) {
    if (!hasChart || !els.simChart) return;
    if (!state.charts.sim) {
      state.charts.sim = new window.Chart(els.simChart.getContext('2d'), {
        type: 'bar',
        data: {
          labels: [],
          datasets: [{
            label: '出现轮数',
            data: [],
            backgroundColor: 'rgba(240, 180, 41, 0.7)',
            borderColor: '#f0b429',
            borderWidth: 1,
            borderRadius: 3,
            categoryPercentage: 0.92,
            barPercentage: 0.88
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: reduceMotion ? false : { duration: 420, easing: 'easeOutQuart' },
          scales: {
            x: {
              title: {
                display: true,
                text: '每轮净收益（1000 抽真实估值 − 票款）',
                color: 'rgba(240, 235, 223, 0.48)',
                font: { size: 10 }
              },
              ticks: {
                color: 'rgba(240, 235, 223, 0.55)',
                font: { size: 9, family: '"SFMono-Regular", Menlo, Consolas, monospace' },
                maxRotation: 0,
                autoSkip: true,
                maxTicksLimit: 8
              },
              grid: { display: false },
              border: { display: false }
            },
            y: {
              beginAtZero: true,
              title: {
                display: true,
                text: '模拟轮数',
                color: 'rgba(240, 235, 223, 0.48)',
                font: { size: 10 }
              },
              ticks: {
                color: 'rgba(240, 235, 223, 0.55)',
                font: { size: 10, family: '"SFMono-Regular", Menlo, Consolas, monospace' },
                precision: 0
              },
              grid: { color: 'rgba(240, 235, 223, 0.06)' },
              border: { display: false }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#1a1814',
              borderColor: 'rgba(240, 235, 223, 0.18)',
              borderWidth: 1,
              titleColor: '#f0ebdf',
              bodyColor: '#f0ebdf',
              padding: 10,
              callbacks: {
                title: (items) => {
                  const current = state.simResult;
                  const bin = current && current.bins[items[0].dataIndex];
                  if (!bin) return '';
                  return fmtMoney(bin.low) + ' ~ ' + fmtMoney(bin.high);
                },
                label: (ctx) => '出现 ' + fmtNum(ctx.parsed.y) + ' 轮'
              }
            }
          }
        }
      });
    }
    const chart = state.charts.sim;
    chart.data.labels = result.bins.map((bin) => fmtAxisMoney(bin.center));
    chart.data.datasets[0].data = result.bins.map((bin) => bin.count);
    chart.data.datasets[0].backgroundColor = result.bins.map((bin) => (
      bin.center >= 0 ? 'rgba(129, 199, 132, 0.72)' : 'rgba(240, 180, 41, 0.68)'
    ));
    chart.update();
  }

  /* ── 核心计算与渲染 ─────────────────────────────────── */

  function buildSignature() {
    const rows = state.prizes.map((row) => [row.level, row.name, row.count, row.refPrice, row.realValue, row.role || '']).join('|');
    return rows + '#' + state.config.price + '#' + state.config.lastValue;
  }

  function clearSimulation() {
    state.simResult = null;
    state.simSignature = '';
    if (els.simChart && els.simChart.parentElement) {
      els.simChart.parentElement.hidden = !hasChart;
    }
    if (els.simPlaceholder) els.simPlaceholder.hidden = !hasChart;
    if (els.simStats) els.simStats.hidden = true;
    if (els.simFallback) {
      if (!hasChart) {
        els.simFallback.hidden = false;
        els.simFallback.textContent = 'Chart.js 未能从 CDN 加载，仍可点击按钮查看模拟统计数据。';
      } else {
        els.simFallback.hidden = true;
        els.simFallback.textContent = '';
      }
    }
    if (state.charts.sim) {
      state.charts.sim.data.labels = [];
      state.charts.sim.data.datasets[0].data = [];
      state.charts.sim.update();
    }
    if (els.simNote) els.simNote.textContent = '真实估值口径，未计入最后一张才有的 Last 赏（1000 抽远未到箱底）。';
  }

  function recalculate() {
    const prizes = state.prizes;
    const total = L.totalCards(prizes);
    const exp = L.calcExpectations(prizes);
    const prob = L.calcDrawProbabilities(prizes);
    const price = Number(state.config.price);
    const lastValue = Number(state.config.lastValue);
    const grandPresent = !!state.config.grandPresent;
    const hasGrandRow = prizes.some((row) => L.getRowRole(row) === 'grand' && Number(row.count) > 0);
    const grandAvailable = grandPresent && hasGrandRow;

    // 警告与输入收敛
    const warnings = [];
    if (grandPresent && !hasGrandRow) warnings.push('奖池中没有 A 赏行，请添加大奖或关闭「A 赏还在箱内」。');
    if (total <= 0) warnings.push('奖池至少需要 1 张奖券。');
    if (!Number.isFinite(price) || price <= 0) warnings.push('票价必须大于 0。');
    if (!Number.isFinite(lastValue) || lastValue < 0) warnings.push('Last 赏估值不能为负。');
    if (state.prizes.some((row) => Number(row.count) < 0 || Number(row.refPrice) < 0 || Number(row.realValue) < 0)) {
      warnings.push('数量、参考价与真实估值不能为负，计算中按 0 处理。');
    }
    const rawRemaining = Number(state.config.remaining);
    if (Number.isFinite(rawRemaining) && rawRemaining < 1) {
      warnings.push('剩余张数至少为 1，计算按 1 张处理。');
    }
    if (Number.isFinite(rawRemaining) && total > 0 && rawRemaining > total) {
      warnings.push('剩余张数超过当前总张数，计算按 ' + fmtNum(total) + ' 张处理。');
    }
    const effectiveRemaining = total > 0
      ? Math.min(total, Math.max(1, Math.floor(Number.isFinite(rawRemaining) ? rawRemaining : total)))
      : 0;
    setWarning(warnings.join(' '));

    if (els.poolSummary) els.poolSummary.textContent = fmtNum(total) + ' 张';
    if (els.remainingTotal) els.remainingTotal.textContent = '/ ' + fmtNum(total);
    if (els.remainingInput) els.remainingInput.max = String(Math.max(1, total));

    // 顶部快照
    const thresholdRaw = L.calcThreshold(prizes, price);
    const thresholdUsable = grandAvailable && total > 0 && price > 0 && Number.isFinite(thresholdRaw) && thresholdRaw > 0;
    const thresholdCards = thresholdUsable ? Math.max(0, Math.floor(thresholdRaw)) : 0;
    const leak = thresholdUsable ? L.calcLeakProbability(total, thresholdCards) : null;

    if (els.heroRef) els.heroRef.textContent = total > 0 ? fmtHeroMoney(exp.ref) : '—';
    if (els.heroReal) els.heroReal.textContent = total > 0 ? fmtHeroMoney(exp.real) : '—';
    if (els.heroThreshold) {
      els.heroThreshold.textContent = !grandAvailable
        ? '—'
        : (thresholdUsable ? (Number.isFinite(thresholdRaw) ? '≈ ' + fmtThreshold(thresholdRaw) + ' 张' : '无上限') : '—');
    }
    if (els.heroLeak) {
      els.heroLeak.textContent = !grandAvailable
        ? '0%'
        : (leak !== null ? fmtPct(leak, 1) : '—');
    }

    // 期望对比
    if (els.evRatioTag) {
      els.evRatioTag.textContent = exp.real > 0 ? '参考价 ×' + exp.ratio.toFixed(1) : '—';
    }
    if (els.evNote) {
      els.evNote.textContent = exp.real > 0
        ? '按参考价单抽期望 ' + fmtMoney(exp.ref, 2) + '，是真实估值 ' + fmtMoney(exp.real, 2) + ' 的 ' + exp.ratio.toFixed(1) + ' 倍。参考价只是商家标价，真实估值才是转手能拿到的钱；Last 赏只在最后一张发，不在这份单抽期望里。'
        : '当前奖池没有有效估值。';
    }
    if (hasChart) {
      updateEvChart(exp);
      if (els.evChart) els.evChart.setAttribute('aria-label', '单抽期望对比条形图：按参考价约 ' + exp.ref.toFixed(1) + ' 元，按真实估值约 ' + exp.real.toFixed(1) + ' 元。');
    } else if (els.evFallback) {
      els.evFallback.textContent = 'Chart.js 未能从 CDN 加载。原始数据：按参考价单抽期望 ' + fmtMoney(exp.ref, 2) + '；按真实估值 ' + fmtMoney(exp.real, 2) + '。';
    }

    // 概率
    if (els.probTag) els.probTag.textContent = fmtNum(total) + ' 张';
    if (els.probCableCount) els.probCableCount.textContent = '线材档 · ' + fmtNum(prob.counts.cable) + ' 张';
    if (els.probMouseCount) els.probMouseCount.textContent = '鼠标以上 · ' + fmtNum(prob.counts.mousePlus) + ' 张';
    if (els.probGrandCount) els.probGrandCount.textContent = 'A 赏 · ' + fmtNum(prob.counts.grand) + ' 张';
    if (els.probCable) els.probCable.textContent = fmtPct(prob.cable, 2);
    if (els.probMouse) els.probMouse.textContent = fmtPct(prob.mousePlus, 3);
    if (els.probGrand) els.probGrand.textContent = fmtPct(prob.grand, 3);
    if (els.probCableBar) els.probCableBar.style.width = (prob.cable * 100).toFixed(3) + '%';
    if (els.probMouseBar) els.probMouseBar.style.width = (prob.mousePlus * 100).toFixed(3) + '%';
    if (els.probGrandBar) els.probGrandBar.style.width = (prob.grand * 100).toFixed(3) + '%';

    // 划算阈值与等漏概率
    const premium = L.getPremiumStats(prizes, true);
    const vc = L.getBaselineValue(prizes);
    if (els.thresholdFormula) {
      els.thresholdFormula.innerHTML = 'R = (V − k·v<sub>c</sub>) / (c − v<sub>c</sub>)';
    }
    if (!grandAvailable) {
      if (els.thresholdTag) els.thresholdTag.textContent = 'A 已不在';
      if (els.thresholdValue) els.thresholdValue.textContent = '不适用';
      if (els.thresholdDetail) els.thresholdDetail.textContent = 'A 赏已离箱';
      if (els.thresholdCalc) els.thresholdCalc.textContent = 'A 赏已不在，单抽期望不满足划算前提';
      if (els.thresholdState) {
        els.thresholdState.textContent = 'A 赏已不在箱内，当前设定下不存在“划算阈值”这个时点。';
        els.thresholdState.className = 'threshold-state is-bad';
      }
      if (els.leakValue) els.leakValue.textContent = '0%';
      if (els.leakDetail) els.leakDetail.textContent = 'A 已不在 → 0';
      if (els.leakCopy) els.leakCopy.textContent = '已知 A 赏已被抽走，等漏概率为 0；后续剩余张数再少也等不到它。';
    } else if (total <= 0 || price <= 0 || premium.count <= 0) {
      if (els.thresholdTag) els.thresholdTag.textContent = 'A 还在前提';
      if (els.thresholdValue) els.thresholdValue.textContent = '—';
      if (els.thresholdDetail) els.thresholdDetail.textContent = '当前参数无法计算';
      if (els.thresholdCalc) els.thresholdCalc.textContent = '请检查奖池张数、票价与大赏分类';
      if (els.thresholdState) {
        els.thresholdState.textContent = '当前奖池或票价无效，无法计算划算阈值。';
        els.thresholdState.className = 'threshold-state is-bad';
      }
      if (els.leakValue) els.leakValue.textContent = '—';
      if (els.leakDetail) els.leakDetail.textContent = '—';
      if (els.leakCopy) els.leakCopy.textContent = '当前参数无法计算等漏概率。';
    } else if (!Number.isFinite(thresholdRaw)) {
      if (els.thresholdTag) els.thresholdTag.textContent = 'A 还在前提';
      if (els.thresholdValue) els.thresholdValue.textContent = '始终划算';
      if (els.thresholdDetail) els.thresholdDetail.textContent = '票价 ≤ 最低档估值 ¥' + fmtNum(vc);
      if (els.thresholdCalc) els.thresholdCalc.textContent = 'c = ' + fmtNum(price) + ' ≤ vc = ' + fmtNum(vc) + '，分母不为正';
      if (els.thresholdState) {
        els.thresholdState.textContent = '当前票价不高于最低档底价，任意剩余张数下期望都不低于票价。';
        els.thresholdState.className = 'threshold-state is-good';
      }
      if (els.leakValue) els.leakValue.textContent = fmtPct(L.calcLeakProbability(total, total), 1);
      if (els.leakDetail) els.leakDetail.textContent = fmtNum(total) + ' / ' + fmtNum(total);
      if (els.leakCopy) els.leakCopy.textContent = '门槛覆盖整箱，A 赏在整箱未动时必然还在。';
    } else if (thresholdRaw <= 0) {
      if (els.thresholdTag) els.thresholdTag.textContent = 'A 还在前提';
      if (els.thresholdValue) els.thresholdValue.textContent = '0 张';
      if (els.thresholdDetail) els.thresholdDetail.textContent = '大奖估值不足以拉高期望';
      if (els.thresholdCalc) els.thresholdCalc.textContent = '(' + fmtNum(premium.value) + ' − ' + premium.count + '×' + fmtNum(vc) + ') / (' + fmtNum(price) + ' − ' + fmtNum(vc) + ') ≤ 0';
      if (els.thresholdState) {
        els.thresholdState.textContent = '即使只剩最后 1 张，模型下单抽期望也低于票价。';
        els.thresholdState.className = 'threshold-state is-bad';
      }
      if (els.leakValue) els.leakValue.textContent = '0%';
      if (els.leakDetail) els.leakDetail.textContent = '0 / ' + fmtNum(total);
      if (els.leakCopy) els.leakCopy.textContent = '没有可等待的划算窗口，等漏概率为 0。';
    } else {
      const cards = Math.max(0, Math.floor(thresholdRaw));
      const leakProb = L.calcLeakProbability(total, cards);
      if (els.thresholdTag) els.thresholdTag.textContent = 'A 还在前提';
      if (els.thresholdValue) els.thresholdValue.textContent = '≈ ' + fmtThreshold(thresholdRaw) + ' 张';
      if (els.thresholdDetail) {
        els.thresholdDetail.textContent = '精确 ' + thresholdRaw.toFixed(1) + ' 张 · 整数门槛 ≤ ' + cards + ' 张';
      }
      if (els.thresholdCalc) {
        els.thresholdCalc.textContent = '(' + fmtNum(premium.value) + ' − ' + premium.count + '×' + fmtNum(vc) + ') / (' + fmtNum(price) + ' − ' + fmtNum(vc) + ') = ' + thresholdRaw.toFixed(2);
      }
      const reached = effectiveRemaining <= cards;
      if (els.thresholdState) {
        if (reached) {
          els.thresholdState.textContent = '当前剩余 ' + fmtNum(effectiveRemaining) + ' 张：已到阈值以内，模型下单抽期望 ≥ ' + fmtMoney(price) + '（前提是 A 还在）。';
          els.thresholdState.className = 'threshold-state is-good';
        } else {
          const need = Math.max(1, Math.ceil(effectiveRemaining - thresholdRaw));
          els.thresholdState.textContent = '当前剩余 ' + fmtNum(effectiveRemaining) + ' 张：还需再抽掉约 ' + fmtNum(need) + ' 张，单抽期望才回到票价以上。';
          els.thresholdState.className = 'threshold-state';
        }
      }
      if (els.leakValue) els.leakValue.textContent = fmtPct(leakProb, 1);
      if (els.leakDetail) els.leakDetail.textContent = cards + ' / ' + fmtNum(total);
      if (els.leakCopy) {
        els.leakCopy.textContent = '从整箱随机消耗到只剩 ' + cards + ' 张时，A 赏仍留在箱内的概率只有约 ' + fmtPct(leakProb, 1) + '。划算窗口出现时，大奖大多数时候早已被抽走。';
      }
    }

    // 当前状态标签
    if (els.currentState) {
      if (total <= 0) {
        els.currentState.textContent = '奖池为空';
      } else if (!grandAvailable) {
        els.currentState.textContent = 'A 已不在 · 剩 ' + fmtNum(effectiveRemaining) + ' 张';
      } else if (thresholdUsable && effectiveRemaining <= thresholdCards) {
        els.currentState.textContent = '已进入划算区 · 剩 ' + fmtNum(effectiveRemaining) + ' 张';
      } else {
        els.currentState.textContent = '高于划算线 · 剩 ' + fmtNum(effectiveRemaining) + ' 张';
      }
    }

    // 包尾摘要
    const cap = L.DEFAULT_BUYOUT_CAP;
    const buyoutProfit = total > 0
      ? L.calcBuyoutProfit(prizes, effectiveRemaining, {
        price: price,
        lastValue: lastValue,
        includeGrand: grandAvailable
      })
      : null;
    const breakeven = L.calcBuyoutBreakeven(prizes, {
      price: price,
      lastValue: lastValue,
      includeGrand: grandAvailable
    });
    if (els.buyoutCurrentRemaining) els.buyoutCurrentRemaining.textContent = fmtNum(effectiveRemaining) + ' 张';
    if (els.buyoutCapStatus) {
      els.buyoutCapStatus.textContent = effectiveRemaining <= cap
        ? '在单次上限 ' + cap + ' 张以内，可一次包尾'
        : '超过单次上限 ' + cap + ' 张，无法一次包尾';
    }
    if (els.buyoutCurrentProfit) {
      if (buyoutProfit === null) {
        els.buyoutCurrentProfit.textContent = '—';
        els.buyoutCurrentProfit.className = 'num';
      } else if (buyoutProfit > 0) {
        els.buyoutCurrentProfit.textContent = fmtSignedMoney(buyoutProfit);
        els.buyoutCurrentProfit.className = 'num is-pos';
      } else if (buyoutProfit < 0) {
        els.buyoutCurrentProfit.textContent = fmtSignedMoney(buyoutProfit);
        els.buyoutCurrentProfit.className = 'num is-neg';
      } else {
        els.buyoutCurrentProfit.textContent = '¥0';
        els.buyoutCurrentProfit.className = 'num';
      }
    }
    if (els.buyoutCurrentProfitNote) {
      if (buyoutProfit === null) {
        els.buyoutCurrentProfitNote.textContent = '剩余张数少于当前模型的大奖张数，无法容纳全部大奖';
      } else if (!grandAvailable) {
        els.buyoutCurrentProfitNote.textContent = '按 A 赏已不在的模型估算（仅鼠标档大奖）';
      } else {
        els.buyoutCurrentProfitNote.textContent = '按 A 赏仍在的模型估算 · 含 Last 赏一次';
      }
    }
    if (els.buyoutBreakeven) {
      els.buyoutBreakeven.textContent = Number.isFinite(breakeven) ? '≈ ' + fmtNum(Math.round(breakeven)) + ' 张' : '无上限';
    }
    if (els.buyoutBreakevenNote) {
      els.buyoutBreakevenNote.textContent = !grandAvailable
        ? 'A 已不在时，平衡点降到约 ' + (Number.isFinite(breakeven) ? fmtNum(Math.round(breakeven)) : '—') + ' 张'
        : '低于此张数，包尾理论上开始赚钱';
    }

    if (hasChart) {
      updateBuyoutChart(total, thresholdRaw, grandAvailable, price, lastValue);
      if (els.buyoutChart) {
        els.buyoutChart.setAttribute(
          'aria-label',
          '包尾利润折线图：当前剩余 ' + effectiveRemaining + ' 张利润 ' + (buyoutProfit === null ? '无法估算' : fmtSignedMoney(buyoutProfit)) +
          '；200 张以上超出单次包尾上限；' + (Number.isFinite(breakeven) ? '约 ' + Math.round(breakeven) + ' 张处利润归零。' : '')
        );
      }
    } else if (els.buyoutFallback) {
      els.buyoutFallback.textContent = 'Chart.js 未能从 CDN 加载。原始数据：当前剩余 ' + effectiveRemaining + ' 张包尾利润 ' +
        (buyoutProfit === null ? '无法估算' : fmtSignedMoney(buyoutProfit)) +
        '；盈亏平衡约 ' + (Number.isFinite(breakeven) ? fmtNum(Math.round(breakeven)) : '—') + ' 张。';
    }

    // 结论
    const safeLeakText = leak !== null ? fmtPct(leak, 1) : '—';
    if (els.conclusionLine) {
      els.conclusionLine.textContent = grandAvailable
        ? '划算的时点存在，但大概率遇不到。'
        : '大奖已经离场，剩下的只是负期望。';
    }
    if (els.conclusionSupport) {
      if (grandAvailable && thresholdUsable) {
        els.conclusionSupport.textContent = '在 A 赏仍在的前提下，剩余张数要降到约 ' + fmtThreshold(thresholdRaw) +
          ' 张以下，单抽期望才回到 ' + fmtMoney(price) + ' 以上；而箱子自然消耗到 ' + thresholdCards +
          ' 张时，A 赏仍留在箱内的概率只有 ' + safeLeakText + '。再加上单次包尾上限 200 张，这个窗口既窄又难抓。';
      } else if (grandAvailable) {
        els.conclusionSupport.textContent = '按当前参数，奖池没有形成正的划算窗口；单抽期望始终低于票价，或票价不高于最低档底价。';
      } else {
        els.conclusionSupport.textContent = 'A 赏已不在箱内，单抽期望的划算前提不成立；即使剩余张数很少，也只剩鼠标档与线材在支撑回报。';
      }
    }

    state.lastSummary = {
      total,
      exp,
      prob,
      price,
      lastValue,
      grandPresent: grandAvailable,
      thresholdRaw,
      thresholdUsable,
      thresholdCards,
      leak: leak !== null ? leak : (grandAvailable ? null : 0),
      effectiveRemaining,
      buyoutProfit,
      breakeven
    };

    // 参数变化后，旧的模拟结果失效
    const sig = buildSignature();
    if (state.simResult && sig !== state.simSignature) {
      clearSimulation();
    }
  }

  /* ── 蒙特卡洛模拟 ───────────────────────────────────── */

  function formatSimStats(result) {
    if (els.simMean) els.simMean.textContent = fmtSignedMoney(result.mean);
    if (els.simStd) els.simStd.textContent = fmtMoney(result.std);
    if (els.simVar) els.simVar.textContent = fmtNum(result.variance) + ' 元²';
    if (els.simRange) els.simRange.textContent = fmtSignedMoney(result.min) + ' ~ ' + fmtSignedMoney(result.max);
    if (els.simProfitRate) els.simProfitRate.textContent = fmtPct(result.profitRate, 1);
    if (els.simSeedNote) els.simSeedNote.textContent = result.trials + ' 轮 × ' + fmtNum(result.draws) + ' 张 · 种子 ' + state.simSeed;
  }

  function runSimulation() {
    if (!L) return;
    const total = L.totalCards(state.prizes);
    if (total <= 0) {
      showToast('当前奖池没有有效奖券');
      return;
    }
    const price = Number(state.config.price);
    if (!Number.isFinite(price) || price <= 0) {
      showToast('票价必须大于 0');
      return;
    }
    const btn = els.simulateBtn;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '模拟中…';
    }
    if (els.simPlaceholder) els.simPlaceholder.hidden = true;

    const seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 20261227;
    state.simSeed = seed;
    const signature = buildSignature();
    const prizesSnapshot = state.prizes.map((row) => ({ ...row }));
    const lastValue = Number(state.config.lastValue) || 0;

    setTimeout(() => {
      const result = L.simulateDraws(prizesSnapshot, {
        draws: 1000,
        trials: 2000,
        price: price,
        lastValue: lastValue,
        seed: seed,
        bins: 24
      });
      if (buildSignature() !== signature) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '模拟抽 1000 次';
        }
        clearSimulation();
        return;
      }
      state.simResult = result;
      state.simSignature = signature;
      if (els.simStats) els.simStats.hidden = false;
      formatSimStats(result);
      if (els.simNote) {
        els.simNote.textContent = '真实估值口径。每轮抽 ' + fmtNum(result.draws) + ' 张、票款 ' + fmtMoney(result.cost) +
          '；长期理论平均净收益 ' + fmtSignedMoney(result.theoreticalMean) + '。' +
          (result.draws === total ? '本轮已抽空整箱，计入 Last 赏一次。' : '未抽到箱底，不含 Last 赏。');
      }
      if (hasChart) {
        updateSimChart(result);
        if (els.simChart) {
          els.simChart.setAttribute(
            'aria-label',
            '蒙特卡洛模拟直方图：每轮抽 ' + result.draws + ' 张、共 ' + result.trials + ' 轮，平均净收益 ' + fmtSignedMoney(result.mean) +
            '，标准差 ' + fmtMoney(result.std) + '，盈利概率 ' + fmtPct(result.profitRate, 1) + '。'
          );
        }
      } else {
        if (els.simChart && els.simChart.parentElement) els.simChart.parentElement.hidden = true;
        if (els.simFallback) {
          els.simFallback.hidden = false;
          els.simFallback.textContent = 'Chart.js 未能从 CDN 加载。模拟摘要：平均净收益 ' + fmtSignedMoney(result.mean) +
            '，标准差 ' + fmtMoney(result.std) + '，方差 ' + fmtNum(result.variance) + ' 元²，范围 ' +
            fmtSignedMoney(result.min) + ' ~ ' + fmtSignedMoney(result.max) + '，盈利概率 ' + fmtPct(result.profitRate, 1) + '。';
        }
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = '再模拟一次';
      }
      track('simulate', {
        draws: result.draws,
        trials: result.trials,
        mean: Math.round(result.mean),
        profit_rate: Number(result.profitRate.toFixed(4))
      });
    }, 30);
  }

  /* ── 汇总复制 ───────────────────────────────────────── */

  function buildSummaryText() {
    const s = state.lastSummary;
    if (!s) return '';
    const lines = [
      '一番赏期望值计算器 · 当前结果',
      '奖池：' + fmtNum(s.total) + ' 张，票价 ' + fmtMoney(s.price) + ' / 张，Last 赏估值 ' + fmtMoney(s.lastValue),
      '按参考价单抽期望：' + fmtMoney(s.exp.ref, 2),
      '按真实估值单抽期望：' + fmtMoney(s.exp.real, 2),
      '抽中数据线 / 鼠标以上 / A 赏：' + fmtPct(s.prob.cable, 2) + ' / ' + fmtPct(s.prob.mousePlus, 3) + ' / ' + fmtPct(s.prob.grand, 3),
      '划算阈值（A 还在）：' + (s.thresholdUsable ? '约 ' + fmtThreshold(s.thresholdRaw) + ' 张（精确 ' + s.thresholdRaw.toFixed(2) + ' 张）' : '不适用'),
      '等漏概率：' + (s.leak === null ? '—' : fmtPct(s.leak, 1)),
      '包尾盈亏平衡：' + (Number.isFinite(s.breakeven) ? '约 ' + fmtNum(Math.round(s.breakeven)) + ' 张' : '无上限'),
      '当前剩余：' + fmtNum(s.effectiveRemaining) + ' 张，包尾利润：' + (s.buyoutProfit === null ? '无法估算' : fmtSignedMoney(s.buyoutProfit)),
      '结论：' + (s.grandPresent ? '划算的时点存在，但大概率遇不到。' : '大奖已经离场，剩下的只是负期望。')
    ];
    return lines.join('\n');
  }

  async function copySummary() {
    const text = buildSummaryText();
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        legacyCopy(text);
      }
      showToast('已复制当前结果摘要');
      track('copy_summary', { grand_present: !!state.config.grandPresent });
    } catch (error) {
      showToast('复制失败，请手动选择文本');
    }
  }

  function legacyCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('copy failed');
  }

  /* ── 事件绑定与启动 ─────────────────────────────────── */

  function bindEvents() {
    if (els.addRowBtn) els.addRowBtn.addEventListener('click', handleAddRow);
    if (els.resetBtn) els.resetBtn.addEventListener('click', resetAll);

    if (els.priceInput) {
      els.priceInput.addEventListener('input', () => {
        readPriceInput();
        clearPresetActive();
        recalculate();
      });
      els.priceInput.addEventListener('change', () => {
        if (!Number.isFinite(Number(els.priceInput.value)) || Number(els.priceInput.value) <= 0) {
          state.config.price = Math.max(1, Math.round(Number(els.priceInput.value) || 1));
          els.priceInput.value = String(state.config.price);
        }
        clearPresetActive();
        recalculate();
      });
    }
    if (els.remainingInput) {
      els.remainingInput.addEventListener('input', () => {
        readRemainingInput();
        clearPresetActive();
        recalculate();
      });
      els.remainingInput.addEventListener('change', () => {
        const total = L.totalCards(state.prizes);
        const max = Math.max(1, total);
        const value = Math.min(max, Math.max(1, Math.floor(Number(els.remainingInput.value) || 1)));
        state.config.remaining = value;
        els.remainingInput.value = String(value);
        clearPresetActive();
        recalculate();
      });
    }
    if (els.grandPresent) {
      els.grandPresent.addEventListener('change', () => {
        state.config.grandPresent = els.grandPresent.checked;
        clearPresetActive();
        recalculate();
      });
    }
    if (els.lastValueInput) {
      els.lastValueInput.addEventListener('input', () => {
        readLastValueInput();
        clearPresetActive();
        recalculate();
      });
      els.lastValueInput.addEventListener('change', () => {
        if (!Number.isFinite(Number(els.lastValueInput.value)) || Number(els.lastValueInput.value) < 0) {
          state.config.lastValue = Math.max(0, Number(els.lastValueInput.value) || 0);
          els.lastValueInput.value = String(state.config.lastValue);
        }
        clearPresetActive();
        recalculate();
      });
    }

    els.presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    els.viewButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view === 'full' ? 'full' : 'zoom';
        state.buyoutView = view;
        els.viewButtons.forEach((other) => other.classList.toggle('is-active', other === btn));
        if (state.lastSummary && hasChart) {
          const raw = state.lastSummary.grandPresent && state.lastSummary.thresholdRaw ? state.lastSummary.thresholdRaw : null;
          updateBuyoutChart(
            state.lastSummary.total,
            raw,
            state.lastSummary.grandPresent,
            state.lastSummary.price,
            state.lastSummary.lastValue
          );
        }
        track('buyout_view', { view: view });
      });
    });

    if (els.simulateBtn) els.simulateBtn.addEventListener('click', runSimulation);
    if (els.copyBtn) els.copyBtn.addEventListener('click', copySummary);
  }

  function init() {
    cacheElements();
    if (!L) {
      if (els.paramWarning) {
        els.paramWarning.hidden = false;
        els.paramWarning.textContent = '计算模块 logic.js 未加载，请确认页面目录文件完整。';
      }
      return;
    }
    state.prizes = L.cloneDefaultPrizes();
    renderPrizeTable();
    syncParamInputs();
    initCharts();
    bindEvents();
    setPresetActive('default');
    recalculate();
    track('session_start', {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

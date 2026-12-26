/**
 * 「OpenAI 的那个女儿」页面交互层
 * 负责 DOM 绑定、Worker 通信、流式渲染、图表与各处交互；
 * 纯推理逻辑在 engine.js，Worker 在 worker.js。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const engine = window.Eim1DaughterEngine;
  const MODEL_LABEL = '638,976 参数 · 384 字词表 · 128 字上下文';
  const EMPTY_HINT = '点「生成续写」，看她写下第一句。';

  const state = {
    worker: null,
    ready: false,
    loading: false,
    generating: false,
    loadAttempted: false,
    userTouched: false,
    jobSeq: 0,
    activeJob: null,
    startTime: 0,
    toastTimer: null
  };

  const els = {};

  /**
   * 安全上报低频埋点：不传用户输入文本，缺少 SDK 或上报失败不抛错。
   * @param {string} event 事件名
   * @param {object} [props] 仅含数字、布尔或短字符串的属性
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

  function cacheElements() {
    const ids = [
      'readProgress', 'playForm', 'prompt', 'promptHint', 'promptCount', 'prefix',
      'temperature', 'tempOut', 'length', 'lengthOut', 'generateBtn', 'generateLabel',
      'stopBtn', 'modelStatus', 'statusText', 'errorBox', 'errorTitle', 'errorText',
      'retryBtn', 'vocabBtn', 'vocabDialog', 'vocabClose', 'vocabGrid', 'paper',
      'paperPrompt', 'paperOutput', 'paperEmpty', 'caret', 'manuscriptStats', 'copyBtn',
      'toast', 'ringGrid', 'poemGrid', 'poemLegend', 'topicChart', 'chartFallback'
    ];
    ids.forEach((id) => { els[id] = $(id); });
    els.chips = Array.from(document.querySelectorAll('.chip[data-prompt]'));
    els.poemBtns = Array.from(document.querySelectorAll('.poem-btn[data-poem-mode]'));
  }

  /* ── 状态与提示 ─────────────────────────────────────── */

  function setStatus(text, kind) {
    if (!els.statusText) return;
    els.statusText.textContent = text;
    els.modelStatus.className = 'model-status is-' + kind;
    els.modelStatus.setAttribute('aria-busy', kind === 'loading' || kind === 'generating' ? 'true' : 'false');
  }

  function showError(title, message) {
    els.errorTitle.textContent = title;
    els.errorText.textContent = message;
    els.errorBox.hidden = false;
  }

  function clearError() {
    els.errorBox.hidden = true;
  }

  function showToast(text) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('is-show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('is-show'), 2400);
  }

  function setCaret(visible) {
    if (els.caret) els.caret.hidden = !visible;
  }

  function setInputDisabled(disabled) {
    [els.prompt, els.prefix, els.temperature, els.length, els.vocabBtn].forEach((el) => {
      if (el) el.disabled = disabled;
    });
    els.chips.forEach((chip) => { chip.disabled = disabled; });
  }

  /* ── 提示语与开头预览 ───────────────────────────────── */

  function updateSliderOutputs() {
    els.tempOut.textContent = Number(els.temperature.value).toFixed(2);
    els.lengthOut.textContent = els.length.value;
  }

  function previewInput() {
    if (engine) return engine.buildInput(els.prompt.value, els.prefix.checked);
    const text = els.prompt.value || '';
    return ((els.prefix.checked && !text.startsWith('~') ? '~' : '') + text) || '~';
  }

  function refreshPromptUI() {
    const text = els.prompt.value;
    const chars = Array.from(text).length;
    els.promptCount.textContent = chars + ' / 256';

    if (engine) {
      const unknown = engine.unknownChars(text);
      if (unknown.length > 0) {
        const preview = unknown.slice(0, 8).join(' ');
        els.promptHint.textContent = '词表外 ' + unknown.length + ' 字将编码为 ＊：' + preview + (unknown.length > 8 ? ' …' : '');
        els.promptHint.classList.add('is-warn');
      } else if (text.length === 0) {
        els.promptHint.textContent = '留空会以 ~ 直接起笔。';
        els.promptHint.classList.remove('is-warn');
      } else {
        els.promptHint.textContent = '全部在 384 字词表中。';
        els.promptHint.classList.remove('is-warn');
      }
    } else {
      els.promptHint.textContent = '输入开头后即可尝试生成。';
    }

    els.chips.forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.prompt === text);
    });
  }

  function restoreEmptyHint() {
    if (els.paperOutput.textContent.length > 0) {
      els.paperEmpty.hidden = true;
      return;
    }
    els.paperEmpty.textContent = EMPTY_HINT;
    els.paperEmpty.hidden = false;
  }

  function resetResult() {
    if (state.generating) return;
    els.paperOutput.textContent = '';
    els.paperEmpty.textContent = EMPTY_HINT;
    els.paperEmpty.hidden = false;
    els.paperPrompt.textContent = previewInput();
    setCaret(false);
    els.manuscriptStats.textContent = '等待生成';
    els.manuscriptStats.classList.remove('is-done');
    els.copyBtn.disabled = true;
  }

  /* ── Worker 生命周期 ────────────────────────────────── */

  function teardownWorker() {
    if (!state.worker) return;
    state.worker.onmessage = null;
    state.worker.onerror = null;
    state.worker.onmessageerror = null;
    try { state.worker.terminate(); } catch (error) { /* ignore */ }
    state.worker = null;
  }

  function loadWorker() {
    teardownWorker();
    clearError();
    state.ready = false;
    state.loading = true;
    state.generating = false;
    state.activeJob = null;
    setInputDisabled(false);
    setCaret(false);
    setStatus('正在加载权重（2.44 MiB）…', 'loading');
    els.generateBtn.disabled = true;
    els.generateLabel.textContent = '模型加载中…';
    els.stopBtn.hidden = true;
    els.stopBtn.disabled = false;

    const firstLoad = !state.loadAttempted;
    state.loadAttempted = true;

    if (typeof Worker === 'undefined') {
      failModel('当前浏览器不支持 Web Worker，无法在本地加载女儿模型。请换用较新的 Chrome、Firefox、Safari 或 Edge。');
      return;
    }

    let worker;
    try {
      worker = new Worker('worker.js');
    } catch (error) {
      failModel('无法创建本地推理线程：' + ((error && error.message) || '未知错误') + '。请通过静态服务器（http://localhost）打开本页，而不是直接打开本地文件。');
      return;
    }
    state.worker = worker;
    worker.onmessage = (event) => handleWorkerMessage(event.data || {});
    worker.onerror = (event) => {
      const detail = event && event.message ? event.message : 'worker.js 或 engine.js 加载、执行失败';
      failModel('本地推理线程启动失败：' + detail + '。请确认通过静态服务器访问，且 weights.bin、worker.js、engine.js 与页面位于同一目录。');
    };
    worker.onmessageerror = () => failModel('本地推理线程返回了无法解析的消息。');
    worker.postMessage({ type: 'init' });
    state.firstLoadAutoRun = firstLoad;
  }

  function failModel(message) {
    state.ready = false;
    state.loading = false;
    state.generating = false;
    state.activeJob = null;
    teardownWorker();
    setInputDisabled(false);
    setCaret(false);
    els.stopBtn.hidden = true;
    els.stopBtn.disabled = false;
    els.generateBtn.disabled = true;
    els.generateLabel.textContent = '模型不可用';
    setStatus('模型不可用', 'error');
    showError('加载失败', message);
  }

  function handleWorkerMessage(msg) {
    if (msg.type === 'ready') {
      state.loading = false;
      state.ready = true;
      clearError();
      setStatus('模型就绪 · 本地推理，不联网', 'ready');
      els.generateBtn.disabled = false;
      els.generateLabel.textContent = '生成续写';
      track('model_ready', { params: Number(msg.params) || 0 });
      if (state.firstLoadAutoRun && !state.userTouched) {
        state.firstLoadAutoRun = false;
        setTimeout(() => {
          if (state.ready && !state.generating && !state.userTouched) generate();
        }, 160);
      }
      return;
    }

    if (msg.type === 'error') {
      if (msg.stage === 'load') {
        const detail = msg.message || '未知错误';
        failModel('权重文件 weights.bin 加载失败（' + detail + '）。请确认通过本地静态服务器访问本页，且 weights.bin 与 index.html 位于同一目录后重试。');
      } else {
        handleGenerateError(msg.id, msg.message || '未知错误');
      }
      return;
    }

    if (!state.activeJob) return;
    if (msg.id !== state.activeJob.id) return;

    if (msg.type === 'token') {
      els.paperOutput.textContent += msg.token;
      els.paperEmpty.hidden = true;
      els.paper.scrollTop = els.paper.scrollHeight;
      const elapsed = ((performance.now() - state.startTime) / 1000).toFixed(1);
      els.manuscriptStats.textContent = msg.index + ' / ' + msg.total + ' 字 · seed ' + state.activeJob.seed + ' · ' + elapsed + ' 秒';
      return;
    }

    if (msg.type === 'done') {
      const job = state.activeJob;
      state.generating = false;
      state.activeJob = null;
      setInputDisabled(false);
      setCaret(false);
      els.stopBtn.hidden = true;
      els.stopBtn.disabled = false;
      els.paperOutput.textContent = msg.text || '';
      els.paperEmpty.hidden = true;
      els.copyBtn.disabled = !(msg.text && msg.text.length);
      els.generateBtn.disabled = !state.ready;
      els.generateLabel.textContent = '生成续写';
      els.manuscriptStats.classList.add('is-done');
      els.manuscriptStats.textContent = '完成 · ' + msg.generated + ' 字 · seed ' + msg.seed + ' · ' + ((msg.elapsed || 0) / 1000).toFixed(2) + ' 秒';
      setStatus('续写完成 · 本地推理，未发送任何数据', 'done');
      track('generate_done', { chars: Number(msg.generated) || 0, temp: Number(job.temperature.toFixed(2)) });
      return;
    }

    if (msg.type === 'stopped') {
      const job = state.activeJob;
      state.generating = false;
      state.activeJob = null;
      setInputDisabled(false);
      setCaret(false);
      els.stopBtn.hidden = true;
      els.stopBtn.disabled = false;
      els.copyBtn.disabled = !(msg.text && msg.text.length);
      els.generateBtn.disabled = !state.ready;
      els.generateLabel.textContent = '生成续写';
      restoreEmptyHint();
      els.manuscriptStats.classList.remove('is-done');
      els.manuscriptStats.textContent = '已停下 · ' + msg.generated + ' 字 · seed ' + msg.seed;
      setStatus('已停下，保留已写的 ' + msg.generated + ' 字', 'done');
      track('generate_stop', { chars: Number(msg.generated) || 0, target: Number(job.length) });
    }
  }

  function handleGenerateError(id, message) {
    if (state.activeJob && id !== state.activeJob.id) return;
    state.generating = false;
    state.activeJob = null;
    setInputDisabled(false);
    setCaret(false);
    els.stopBtn.hidden = true;
    els.stopBtn.disabled = false;
    els.generateBtn.disabled = !state.ready;
    els.generateLabel.textContent = '生成续写';
    restoreEmptyHint();
    els.copyBtn.disabled = els.paperOutput.textContent.length === 0;
    setStatus('生成失败', 'error');
    showError('生成失败', message + '。可以调整参数后再试，或重新加载模型。');
  }

  /* ── 生成流程 ───────────────────────────────────────── */

  function randomSeed() {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      return window.crypto.getRandomValues(new Uint32Array(1))[0];
    }
    return Math.floor(Math.random() * 4294967296) >>> 0;
  }

  function generate() {
    if (!state.ready || state.generating || !state.worker) return;
    clearError();

    const prompt = els.prompt.value;
    const prefix = els.prefix.checked;
    const temperature = Number(els.temperature.value);
    const length = Number(els.length.value);
    const seed = randomSeed();
    const id = ++state.jobSeq;

    state.generating = true;
    state.startTime = performance.now();
    state.activeJob = { id, prompt, prefix, temperature, length, seed };

    els.paperPrompt.textContent = previewInput();
    els.paperOutput.textContent = '';
    els.paperEmpty.hidden = true;
    els.paper.scrollTop = 0;
    setCaret(true);
    els.copyBtn.disabled = true;
    els.manuscriptStats.classList.remove('is-done');
    els.manuscriptStats.textContent = '0 / ' + length + ' 字 · seed ' + seed + ' · 0.0 秒';

    setInputDisabled(true);
    els.generateBtn.disabled = true;
    els.generateLabel.textContent = '生成中…';
    els.stopBtn.hidden = false;
    els.stopBtn.disabled = false;
    setStatus('正在逐字续写… 0 / ' + length, 'generating');

    state.worker.postMessage({ type: 'generate', id, prompt, prefix, temperature, length, seed });

    const unknownCount = engine ? engine.unknownChars(prompt).length : 0;
    track('generate', {
      temperature,
      length,
      prefix,
      unknown: unknownCount
    });
  }

  function stopGeneration() {
    if (!state.generating || !state.activeJob || !state.worker) return;
    els.stopBtn.disabled = true;
    setStatus('正在停下…', 'generating');
    state.worker.postMessage({ type: 'stop', id: state.activeJob.id });
    track('generate_stop_request', { target: Number(state.activeJob.length) });
  }

  /* ── 复制 ───────────────────────────────────────────── */

  async function copyResult() {
    const output = els.paperOutput.textContent;
    if (!output) return;
    const text = els.paperPrompt.textContent + output;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        legacyCopy(text);
      }
      showToast('已复制续写全文');
    } catch (error) {
      showToast('复制失败，请手动选择文本复制');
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

  /* ── 词表弹层 ───────────────────────────────────────── */

  function populateVocab() {
    if (!engine || !els.vocabGrid) return;
    const frag = document.createDocumentFragment();
    for (const char of engine.MODEL_META.page) {
      const button = document.createElement('button');
      button.type = 'button';
      let label = char;
      let special = false;
      let aria = char;
      if (char === '~') { label = '~'; special = true; aria = '新诗标记 ~'; }
      else if (char === '＊') { label = '＊'; special = true; aria = '词表外字符编码 ＊'; }
      else if (char === '\n') { label = '↵'; special = true; aria = '换行'; }
      else if (char === ' ') { label = '␣'; special = true; aria = '空格'; }
      button.textContent = label;
      button.setAttribute('aria-label', aria);
      if (special) button.classList.add('is-special');
      button.addEventListener('click', () => insertChar(char));
      frag.appendChild(button);
    }
    els.vocabGrid.replaceChildren(frag);
  }

  function openVocab() {
    if (!engine) {
      showToast('词表不可用');
      return;
    }
    if (typeof els.vocabDialog.showModal === 'function') {
      if (!els.vocabDialog.open) els.vocabDialog.showModal();
    } else {
      els.vocabDialog.setAttribute('open', '');
    }
    track('vocab_open', {});
  }

  function closeVocab() {
    if (typeof els.vocabDialog.close === 'function') {
      els.vocabDialog.close();
    } else {
      els.vocabDialog.removeAttribute('open');
    }
  }

  function insertChar(char) {
    if (state.generating) return;
    const prompt = els.prompt;
    const start = typeof prompt.selectionStart === 'number' ? prompt.selectionStart : prompt.value.length;
    const end = typeof prompt.selectionEnd === 'number' ? prompt.selectionEnd : prompt.value.length;
    if (prompt.value.length - (end - start) + char.length > 256) {
      showToast('开头最多 256 个字符');
      return;
    }
    prompt.setRangeText(char, start, end, 'end');
    prompt.focus();
    closeVocab();
    state.userTouched = true;
    refreshPromptUI();
    resetResult();
  }

  /* ── 图表、点阵、方阵诗 ─────────────────────────────── */

  function initCharts() {
    const canvas = els.topicChart;
    const fallback = els.chartFallback;
    const rawText = '原始数据：训练语料（1,689 段）时间与记忆 25%、自然与季节 18%、歌与声音 15%、爱情与情感 10%；模型自对话（1,048,576 段）时间与记忆 29%、歌与声音 13%、爱与感情 11%、自然与季节 11%。';
    if (!canvas) return;

    if (typeof window.Chart === 'undefined') {
      canvas.parentElement.hidden = true;
      if (fallback) {
        fallback.hidden = false;
        fallback.textContent = 'Chart.js 未能从 CDN 加载。' + rawText;
      }
      return;
    }

    const valueLabels = {
      id: 'eimValueLabels',
      afterDatasetsDraw(chart) {
        const ctx = chart.ctx;
        ctx.save();
        ctx.font = '600 11px "SFMono-Regular", "IBM Plex Mono", Menlo, Consolas, monospace';
        ctx.textBaseline = 'middle';
        chart.data.datasets.forEach((dataset, di) => {
          const meta = chart.getDatasetMeta(di);
          const color = di === 0 ? '#90caf9' : '#ffd700';
          meta.data.forEach((bar, i) => {
            const value = dataset.data[i];
            const area = chart.chartArea;
            const outside = bar.x < area.right - 30;
            ctx.fillStyle = outside ? color : '#18120f';
            ctx.textAlign = outside ? 'left' : 'right';
            ctx.fillText(value + '%', bar.x + (outside ? 6 : -6), bar.y);
          });
        });
        ctx.restore();
      }
    };

    new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: ['时间与记忆', '自然与季节', '歌与声音', '爱情与情感'],
        datasets: [
          {
            label: '训练语料（1,689 段）',
            data: [25, 18, 15, 10],
            backgroundColor: 'rgba(144, 202, 249, 0.68)',
            borderColor: '#90caf9',
            borderWidth: 1,
            borderRadius: 4,
            barPercentage: 0.72,
            categoryPercentage: 0.66
          },
          {
            label: '模型自对话（1,048,576 段）',
            data: [29, 11, 13, 11],
            backgroundColor: 'rgba(255, 215, 0, 0.78)',
            borderColor: '#ffd700',
            borderWidth: 1,
            borderRadius: 4,
            barPercentage: 0.72,
            categoryPercentage: 0.66
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: reduceMotion ? false : { duration: 700, easing: 'easeOutQuart' },
        layout: { padding: { right: 12, top: 0, bottom: 0, left: 0 } },
        scales: {
          x: {
            beginAtZero: true,
            max: 32,
            ticks: {
              color: 'rgba(241, 233, 220, 0.55)',
              font: { size: 10, family: '"SFMono-Regular", Menlo, monospace' },
              stepSize: 8,
              callback: (value) => value + '%'
            },
            grid: { color: 'rgba(241, 233, 220, 0.08)' },
            border: { display: false }
          },
          y: {
            ticks: {
              color: '#f1e9dc',
              font: { size: 12, family: '"Songti SC", "Noto Serif SC", SimSun, serif' }
            },
            grid: { display: false },
            border: { display: false }
          }
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'start',
            labels: {
              color: 'rgba(241, 233, 220, 0.78)',
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              padding: 14,
              font: { size: 11 }
            }
          },
          tooltip: {
            backgroundColor: '#1a1310',
            borderColor: 'rgba(241, 233, 220, 0.2)',
            borderWidth: 1,
            titleColor: '#f1e9dc',
            bodyColor: '#f1e9dc',
            padding: 10,
            callbacks: {
              label: (ctx) => ctx.dataset.label + '：' + ctx.parsed.x + '%'
            }
          }
        }
      },
      plugins: [valueLabels]
    });
  }

  function initRings() {
    const grid = els.ringGrid;
    if (!grid) return;
    const frag = document.createDocumentFragment();
    let litOrder = 0;
    for (let i = 0; i < 136; i++) {
      // (i * 71 % 136) 是 0..135 的一个排列，前 71 个余数正好对应 71 个亮点，
      // 视觉上呈分散分布；此处仅作 71/136 的数量示意，不映射真实配对。
      const lit = ((i * 71) % 136) < 71;
      const dot = document.createElement('span');
      dot.className = 'ring-dot' + (lit ? ' is-lit' : '');
      if (lit) {
        dot.style.setProperty('--i', String(litOrder));
        litOrder++;
      }
      dot.setAttribute('aria-hidden', 'true');
      frag.appendChild(dot);
    }
    grid.appendChild(frag);

    if ('IntersectionObserver' in window && !reduceMotion) {
      const observer = new IntersectionObserver((entries, obs) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          grid.classList.add('in-view');
          obs.disconnect();
        }
      }, { threshold: 0.25 });
      observer.observe(grid);
    } else {
      grid.classList.add('in-view');
    }
  }

  function initPoem() {
    const grid = els.poemGrid;
    if (!grid) return;
    const initials = ['C', 'O', 'M', 'E', 'H', 'O', 'M', 'E'];
    const frag = document.createDocumentFragment();
    for (let row = 0; row < 8; row++) {
      const initial = document.createElement('span');
      initial.className = 'poem-initial';
      initial.textContent = initials[row];
      initial.setAttribute('aria-hidden', 'true');
      frag.appendChild(initial);
      for (let col = 0; col < 8; col++) {
        const cell = document.createElement('span');
        cell.className = 'poem-cell';
        if (row === col) cell.classList.add('diag-main');
        if (row + col === 7) cell.classList.add('diag-anti');
        cell.setAttribute('aria-hidden', 'true');
        frag.appendChild(cell);
      }
    }
    grid.appendChild(frag);

    const diagonalLegend = '朱红格：主对角线读出一句 · 金色格：反对角线读出另一句';
    const initialLegend = '每行左侧字母：英文译文首字母竖排 C O M E H O M E（回家）';
    els.poemBtns.forEach((button) => {
      button.addEventListener('click', () => {
        const mode = button.dataset.poemMode;
        grid.classList.toggle('mode-diagonals', mode === 'diagonals');
        grid.classList.toggle('mode-initials', mode === 'initials');
        els.poemBtns.forEach((other) => {
          const active = other === button;
          other.classList.toggle('is-active', active);
          other.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        els.poemLegend.textContent = mode === 'diagonals' ? diagonalLegend : initialLegend;
        track('poem_mode', { mode });
      });
    });
  }

  /* ── 入场动效与阅读进度 ─────────────────────────────── */

  function initReveal() {
    const items = Array.from(document.querySelectorAll('.reveal'));
    if (!items.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    document.body.classList.add('motion-ok');
    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => observer.observe(el));
  }

  function initProgress() {
    const bar = els.readProgress;
    if (!bar) return;
    let ticking = false;
    const update = () => {
      ticking = false;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  /* ── 事件绑定与启动 ─────────────────────────────────── */

  function bindPlayground() {
    els.playForm.addEventListener('submit', (event) => {
      event.preventDefault();
      generate();
    });

    els.stopBtn.addEventListener('click', stopGeneration);

    els.retryBtn.addEventListener('click', () => {
      clearError();
      loadWorker();
    });

    els.prompt.addEventListener('input', () => {
      if (state.generating) return;
      state.userTouched = true;
      refreshPromptUI();
      resetResult();
    });

    els.prefix.addEventListener('change', () => {
      if (state.generating) return;
      state.userTouched = true;
      refreshPromptUI();
      resetResult();
    });

    els.chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        if (state.generating) return;
        state.userTouched = true;
        els.prompt.value = chip.dataset.prompt || '';
        refreshPromptUI();
        resetResult();
        els.prompt.focus();
      });
    });

    els.temperature.addEventListener('input', updateSliderOutputs);
    els.length.addEventListener('input', updateSliderOutputs);

    els.prompt.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !els.generateBtn.disabled && !state.generating) {
        event.preventDefault();
        generate();
      }
    });

    els.copyBtn.addEventListener('click', copyResult);

    els.vocabBtn.addEventListener('click', openVocab);
    els.vocabClose.addEventListener('click', closeVocab);
    els.vocabDialog.addEventListener('click', (event) => {
      if (event.target === els.vocabDialog) closeVocab();
    });

    window.addEventListener('pagehide', teardownWorker);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) loadWorker();
    });
  }

  function init() {
    cacheElements();
    initProgress();
    initReveal();
    initPoem();
    initRings();
    initCharts();
    bindPlayground();
    populateVocab();

    els.prompt.value = (els.prompt.value || '').slice(0, 256);
    updateSliderOutputs();
    refreshPromptUI();
    resetResult();

    if (!engine) {
      failModel('推理引擎 engine.js 未加载。请确认页面目录文件完整，并通过静态服务器打开本页。');
      return;
    }

    setStatus('正在加载权重（2.44 MiB）…', 'loading');
    loadWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

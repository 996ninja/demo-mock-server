/* ─────────────────────────────────────────────────────────────
   知乎「有钱了娶景甜还是刘亦菲」数据报告 · DOM 与交互
   依赖 data.js（window.ZHIHU_MARRY_DATA）与 engine.js（window.ZhihuMarryEngine）
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const data = window.ZHIHU_MARRY_DATA;
  const E = window.ZhihuMarryEngine;
  const state = {
    metric: 'count',
    topSize: 50,
    answerCategory: 'all',
    answerQuery: '',
    answerPage: 1,
    answerPageSize: 6,
    stanceChart: null,
    themeChart: null,
    stanceRows: [],
    searchTimer: null,
    lastSearchTracked: ''
  };

  /**
   * 按 id 取元素。
   * @param {string} id 元素 id。
   * @returns {HTMLElement|null} DOM 元素。
   */
  function $(id) {
    return document.getElementById(id);
  }

  /**
   * 设置元素的 textContent。
   * @param {string} id 元素 id。
   * @param {string} text 文本内容。
   * @returns {void}
   */
  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }

  /**
   * 转义插入 HTML 的文本，避免用户昵称或摘要破坏结构。
   * @param {*} value 任意值。
   * @returns {string} 转义后的字符串。
   */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 把大数缩成中文口语里的“万”，用于坐标轴刻度。
   * @param {number} value 数字。
   * @returns {string} 刻度文本。
   */
  function compactNumber(value) {
    const num = Number(value) || 0;
    if (num >= 10000) return (num / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
    return E.formatNumber(num);
  }

  /**
   * 把两个数字拼成“甲 : 乙”的对照文本。
   * @param {number} left 左边的数字。
   * @param {number} right 右边的数字。
   * @returns {string} 带千分位的对照文本。
   */
  function formatPair(left, right) {
    return E.formatNumber(left) + ' : ' + E.formatNumber(right);
  }

  /**
   * 发送可选埋点；SDK 未加载或失败时静默忽略。
   * @param {string} event 事件名。
   * @param {object} [props] 事件属性。
   * @returns {void}
   */
  function track(event, props) {
    if (window.NFTrack && typeof window.NFTrack.track === 'function') {
      try {
        window.NFTrack.track(event, props || {});
      } catch (err) {
        // 埋点失败不影响页面
      }
    }
  }

  /**
   * 弹出一条短暂提示。
   * @param {string} message 提示文案。
   * @returns {void}
   */
  let toastTimer = null;
  function showToast(message) {
    const toast = $('zmToast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-show');
    }, 2300);
  }

  /**
   * 加载 Chart.js：优先使用 header.js 暴露的 loadChartJS，失败时自行注入 CDN。
   * @returns {Promise<object>} Chart 构造函数。
   */
  function ensureCharts() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (typeof window.loadChartJS === 'function') {
      return window.loadChartJS().then(function () { return window.Chart; });
    }
    return new Promise(function (resolve, reject) {
      const existing = document.querySelector('script[data-zm-chartjs]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(window.Chart); });
        existing.addEventListener('error', function () { reject(new Error('Chart.js load error')); });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
      script.dataset.zmChartjs = '1';
      script.onload = function () { resolve(window.Chart); };
      script.onerror = function () { reject(new Error('Chart.js load error')); };
      document.head.appendChild(script);
    });
  }

  /**
   * 用数据填充静态文案和四个 KPI 卡片。
   * @returns {void}
   */
  function hydrateStaticData() {
    const meta = data.meta;
    const reject = E.getCategory(data, 'reject');
    const explicit = E.computeExplicitStats(data);
    const sens = E.computeSensitivity(data);
    const top10 = E.computeTopSlice(data, 10);
    const top10Reject = top10.rows.find(function (row) { return row.id === 'reject'; });
    const top10Others = top10.rows
      .filter(function (row) { return row.id !== 'reject' && row.count > 0; })
      .map(function (row) { return row.label + ' ' + row.count + ' 条'; })
      .join('、');

    setText('metaScraped', '抓取于 ' + meta.scrapedLabel);
    setText('metaCollected', E.formatNumber(meta.accessibleAnswers) + ' 条可读回答');
    setText('metaVotes', E.formatNumber(meta.totalVotes) + ' 次赞同');

    setText('heroRejectShare', E.formatPercent(reject.count, meta.accessibleAnswers));
    const heroBar = $('heroRejectBar');
    if (heroBar) heroBar.style.width = E.percentValue(reject.count, meta.accessibleAnswers).toFixed(1) + '%';
    setText('heroExplicitCount', E.formatNumber(explicit.totalCount));
    setText('heroExplicitSplit', explicit.byCount.liuyifei.value + ' : ' + explicit.byCount.jingtian.value);
    setText(
      'heroFoot',
      '明确二选一里，刘亦菲 ' + E.formatPercent(explicit.byCount.liuyifei.value, explicit.totalCount)
        + '，景甜 ' + E.formatPercent(explicit.byCount.jingtian.value, explicit.totalCount)
        + '；人数只差 ' + Math.abs(explicit.marginCount) + ' 条。'
    );

    setText('kpiRejectValue', E.formatPercent(reject.count, meta.accessibleAnswers));
    setText(
      'kpiRejectSub',
      E.formatNumber(reject.count) + ' 条 · 拿走 ' + E.formatPercent(reject.votes, meta.totalVotes) + ' 的赞'
    );
    setText(
      'kpiCountGap',
      explicit.byCount.liuyifei.share.toFixed(1) + '% / ' + explicit.byCount.jingtian.share.toFixed(1) + '%'
    );
    setText(
      'kpiCountSub',
      '刘亦菲 ' + E.formatNumber(explicit.byCount.liuyifei.value) + ' 条 vs 景甜 '
        + E.formatNumber(explicit.byCount.jingtian.value) + ' 条，只差 ' + Math.abs(explicit.marginCount) + ' 条'
    );
    setText('kpiReverseValue', E.formatNumber(sens.excluding.jingtian) + ' : ' + E.formatNumber(sens.excluding.liuyifei));
    setText(
      'kpiReverseSub',
      '表面是刘亦菲 ' + E.formatNumber(explicit.byVotes.liuyifei.value) + ' : ' + E.formatNumber(explicit.byVotes.jingtian.value)
        + ' 领先，但其中 ' + E.formatNumber(sens.top.votes) + ' 个赞来自同一条回答'
    );
    setText('kpiTopReject', top10Reject.count + ' / ' + top10.total);
    setText('kpiTopSub', '其余：' + top10Others + '；没有未明确的回答');

    // 正面对决
    setText(
      'duelTitle',
      formatPair(explicit.byCount.liuyifei.value, explicit.byCount.jingtian.value) + '，和 '
        + formatPair(explicit.byVotes.liuyifei.value, explicit.byVotes.jingtian.value)
    );
    setText('duelTag', '仅统计明确二选一的 ' + E.formatNumber(explicit.totalCount) + ' 条');
    setText('duelCountHeadline', '只差 ' + Math.abs(explicit.marginCount) + ' 条，几乎五五开');
    setText('duelCountLiu', E.formatNumber(explicit.byCount.liuyifei.value));
    setText('duelCountLiuShare', explicit.byCount.liuyifei.share.toFixed(1) + '%');
    setText('duelCountJing', E.formatNumber(explicit.byCount.jingtian.value));
    setText('duelCountJingShare', explicit.byCount.jingtian.share.toFixed(1) + '%');
    const countLiu = $('countSplitLiu');
    const countJing = $('countSplitJing');
    if (countLiu) countLiu.style.width = explicit.byCount.liuyifei.share.toFixed(2) + '%';
    if (countJing) countJing.style.width = explicit.byCount.jingtian.share.toFixed(2) + '%';
    const gapPoints = Math.abs(explicit.byCount.liuyifei.share - explicit.byCount.jingtian.share);
    setText(
      'duelCountNote',
      '刘亦菲多 ' + Math.abs(explicit.marginCount) + ' 条，折合 ' + gapPoints.toFixed(1)
        + ' 个百分点。按回答条数看，两人的支持度非常接近；' + Math.abs(explicit.marginCount) + ' 条差距不足以说明谁更受欢迎。'
    );

    setText('duelVoteHeadline', sens.topShareOfExplicit.toFixed(1) + '% 的赞来自同一条回答');
    setText('duelVoteLiu', E.formatNumber(explicit.byVotes.liuyifei.value));
    setText('duelVoteLiuShare', explicit.byVotes.liuyifei.share.toFixed(1) + '%');
    setText('duelVoteJing', E.formatNumber(explicit.byVotes.jingtian.value));
    setText('duelVoteJingShare', explicit.byVotes.jingtian.share.toFixed(1) + '%');
    const voteLiu = $('voteSplitLiu');
    const voteJing = $('voteSplitJing');
    if (voteLiu) voteLiu.style.width = explicit.byVotes.liuyifei.share.toFixed(2) + '%';
    if (voteJing) voteJing.style.width = explicit.byVotes.jingtian.share.toFixed(2) + '%';
    setText(
      'duelVoteNote',
      '刘亦菲表面拿走明确选边 ' + explicit.byVotes.liuyifei.share.toFixed(1) + '% 的赞（'
        + E.formatNumber(explicit.byVotes.liuyifei.value) + ' : ' + E.formatNumber(explicit.byVotes.jingtian.value)
        + '），但其中 ' + E.formatNumber(sens.top.votes) + ' 个赞来自同一条回答；剔除后景甜以 '
        + E.formatNumber(sens.excluding.jingtian) + ' : ' + E.formatNumber(sens.excluding.liuyifei) + ' 反超（'
        + sens.excluding.jingtianShare.toFixed(1) + '% : ' + sens.excluding.liuyifeiShare.toFixed(1)
        + '%）。按赞数不能读成“高赞整体更偏向刘亦菲”。'
    );

    // 单条爆款敏感性
    setText('outlierTitle', '赞数表面领先，几乎全靠同一条回答');
    setText(
      'outlierDesc',
      '刘亦菲在明确选边里拿到 ' + E.formatNumber(explicit.byVotes.liuyifei.value) + ' 个赞，其中 '
        + E.formatNumber(sens.top.votes) + ' 个来自“' + sens.top.author + '”这一条回答（占 '
        + sens.topShareOfOwnSide.toFixed(1) + '%）。把它剔除，剩下 ' + E.formatNumber(sens.excluding.total)
        + ' 个赞里景甜 ' + E.formatNumber(sens.excluding.jingtian) + ' : 刘亦菲 '
        + E.formatNumber(sens.excluding.liuyifei) + '，景甜占 ' + sens.excluding.jingtianShare.toFixed(1)
        + '%。前 100 高赞里明确选边的，景甜 ' + sens.top100.jingtian + ' 条、刘亦菲 '
        + sens.top100.liuyifei + ' 条。'
    );
    const outlierStats = $('outlierStats');
    if (outlierStats) {
      outlierStats.innerHTML =
        '<div class="zm-outlier-stat"><span>单条最高赞</span><strong>' + E.formatNumber(sens.top.votes)
        + ' 赞</strong><small>' + esc(sens.top.author) + ' · 明确选刘亦菲</small></div>'
        + '<div class="zm-outlier-stat"><span>剔除它后的赞数</span><strong>' + E.formatNumber(sens.excluding.jingtian)
        + ' : ' + E.formatNumber(sens.excluding.liuyifei) + '</strong><small>景甜 : 刘亦菲 · 占比 '
        + sens.excluding.jingtianShare.toFixed(1) + '% : ' + sens.excluding.liuyifeiShare.toFixed(1) + '%</small></div>'
        + '<div class="zm-outlier-stat"><span>前 100 高赞明确选边</span><strong>' + sens.top100.jingtian
        + ' : ' + sens.top100.liuyifei + '</strong><small>景甜 : 刘亦菲 · 前 50 为 ' + sens.top50.jingtian
        + ' : ' + sens.top50.liuyifei + '</small></div>';
    }

    // 方法口径
    setText('themeTag', E.formatNumber(reject.count) + ' 条“不选两位”回答中的关键词');
    setText('themeBaseTag', '占比基数为 ' + E.formatNumber(reject.count) + ' 条');
    setText('answersTag', data.answers.length + ' 条精选摘录');
    setText('methodHeadingDisplayed', E.formatNumber(meta.displayedAnswerCount));
    setText('methodHeadingAccessible', E.formatNumber(meta.accessibleAnswers));
    setText('methodTime', meta.scrapedLabel);
    setText('methodDisplayed', E.formatNumber(meta.displayedAnswerCount));
    setText('methodAccessible', E.formatNumber(meta.accessibleAnswers) + ' 条');
    setText('methodNormal', E.formatNumber(meta.normalAnswers) + ' 条');
    setText('methodCollapsed', E.formatNumber(meta.collapsedAnswers) + ' 条');
    setText('methodUnavailable', E.formatNumber(meta.unavailableAnswers));
    setText('methodMemes', meta.memeAnswers);
    const unclear = E.getCategory(data, 'unclear');
    setText(
      'methodUnclear',
      E.formatNumber(unclear.count) + '（' + E.formatPercent(unclear.count, meta.accessibleAnswers) + '）'
    );

    // 结论段
    setText(
      'closingText',
      E.formatNumber(meta.accessibleAnswers) + ' 条可读回答里，' + E.formatNumber(reject.count) + ' 条（' + E.formatPercent(reject.count, meta.accessibleAnswers)
        + '）没有在景甜和刘亦菲之间选边。明确二选一的 ' + E.formatNumber(explicit.totalCount) + ' 条里，刘亦菲 '
        + E.formatNumber(explicit.byCount.liuyifei.value) + ' 条、景甜 ' + E.formatNumber(explicit.byCount.jingtian.value)
        + ' 条，只差 ' + Math.abs(explicit.marginCount) + ' 条；表面赞数是刘亦菲 ' + E.formatNumber(explicit.byVotes.liuyifei.value)
        + ' : ' + E.formatNumber(explicit.byVotes.jingtian.value) + '，但其中 ' + E.formatNumber(sens.top.votes)
        + ' 个赞来自同一条回答，剔除后景甜以 ' + E.formatNumber(sens.excluding.jingtian) + ' : '
        + E.formatNumber(sens.excluding.liuyifei) + ' 反超。人数几乎五五开，按赞数也不能说明高赞整体更偏向谁。'
        + '比起“选谁”，更多回答写的是：有钱了，为什么还只在她们两个里选。'
    );
  }

  /**
   * 更新五类立场分布的文字列表与图表。
   * @param {'count'|'votes'} metric 统计口径。
   * @returns {void}
   */
  function renderStance(metric) {
    state.metric = metric === 'votes' ? 'votes' : 'count';
    const rows = E.computeStanceRows(data, state.metric);
    state.stanceRows = rows;
    const isVotes = state.metric === 'votes';

    const btnCount = $('btnMetricCount');
    const btnVotes = $('btnMetricVotes');
    if (btnCount) {
      btnCount.classList.toggle('is-active', !isVotes);
      btnCount.setAttribute('aria-pressed', String(!isVotes));
    }
    if (btnVotes) {
      btnVotes.classList.toggle('is-active', isVotes);
      btnVotes.setAttribute('aria-pressed', String(isVotes));
    }

    setText('chartTitle', isVotes ? '按赞数' : '按回答数');
    setText(
      'chartTag',
      isVotes
        ? '赞数合计 = ' + E.formatNumber(data.meta.totalVotes)
        : 'N = ' + E.formatNumber(data.meta.accessibleAnswers)
    );
    setText(
      'chartHint',
      isVotes ? '条形长度 = 该类回答的赞数占全部赞数的比例。' : '条形长度 = 该类回答数量占全部可读回答的比例。'
    );
    setText('stanceInsight', E.buildStanceInsight(data, state.metric));

    const holder = $('stanceRows');
    if (holder) {
      holder.innerHTML = rows.map(function (row) {
        const valueText = isVotes
          ? E.formatNumber(row.value) + ' 赞'
          : E.formatNumber(row.value) + ' 条';
        return '<div class="zm-stance-row">'
          + '<div class="zm-stance-top">'
          + '<span class="zm-row-name"><span class="zm-dot" style="background:' + row.color + '"></span><strong>' + esc(row.fullLabel) + '</strong></span>'
          + '<span class="zm-stance-nums"><b>' + valueText + '</b><em>' + row.share.toFixed(1) + '%</em></span>'
          + '</div>'
          + '<div class="zm-mini-bar"><span style="width:' + row.share.toFixed(2) + '%;background:' + row.color + '"></span></div>'
          + '<p>' + esc(row.desc) + '</p>'
          + '</div>';
      }).join('');
    }

    ensureCharts().then(function (ChartLib) {
      const canvas = $('stanceChart');
      if (!canvas) return;
      const unit = isVotes ? '赞' : '条';
      const labels = rows.map(function (row) { return row.label; });
      const values = rows.map(function (row) { return row.value; });
      const colors = rows.map(function (row) { return row.color; });
      if (state.stanceChart) {
        const chart = state.stanceChart;
        chart.data.labels = labels;
        chart.data.datasets[0].data = values;
        chart.data.datasets[0].backgroundColor = colors;
        chart.data.datasets[0].label = isVotes ? '赞数' : '回答数';
        chart.options.plugins.tooltip.callbacks.label = function (ctx) {
          const row = state.stanceRows[ctx.dataIndex] || { share: 0 };
          return ' ' + E.formatNumber(ctx.parsed.x) + ' ' + unit + '（' + row.share.toFixed(1) + '%）';
        };
        chart.update();
        return;
      }
      state.stanceChart = new ChartLib(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [{
            label: isVotes ? '赞数' : '回答数',
            data: values,
            backgroundColor: colors,
            borderRadius: 8,
            borderSkipped: false,
            barPercentage: 0.72,
            categoryPercentage: 0.82
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 450 },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(18, 13, 10, 0.96)',
              borderColor: 'rgba(255, 215, 0, 0.32)',
              borderWidth: 1,
              titleColor: '#f2e4cf',
              bodyColor: '#f2e4cf',
              padding: 10,
              callbacks: {
                label: function (ctx) {
                  const row = state.stanceRows[ctx.dataIndex] || { share: 0 };
                  return ' ' + E.formatNumber(ctx.parsed.x) + ' ' + unit + '（' + row.share.toFixed(1) + '%）';
                }
              }
            }
          },
          scales: {
            x: {
              beginAtZero: true,
              grid: { color: 'rgba(242, 228, 207, 0.075)' },
              border: { display: false },
              ticks: { color: 'rgba(242, 228, 207, 0.58)', callback: function (value) { return compactNumber(value); } }
            },
            y: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: '#f2e4cf', font: { size: 12, weight: '600' } }
            }
          }
        }
      });
    }).catch(function () {
      renderStanceFallback(rows, isVotes);
    });
  }

  /**
   * Chart.js 加载失败时用纯 DOM 横向条兜底。
   * @param {Array<object>} rows computeStanceRows 的结果。
   * @param {boolean} isVotes 是否为赞数口径。
   * @returns {void}
   */
  function renderStanceFallback(rows, isVotes) {
    const canvas = $('stanceChart');
    const fallback = $('chartFallback');
    if (canvas) canvas.hidden = true;
    if (!fallback) return;
    fallback.hidden = false;
    fallback.innerHTML = rows.map(function (row) {
      const label = isVotes ? E.formatNumber(row.value) + ' 赞' : E.formatNumber(row.value) + ' 条';
      return '<div class="zm-fallback-row">'
        + '<div class="zm-fallback-top"><strong>' + esc(row.label) + '</strong><span>' + label + ' · ' + row.share.toFixed(1) + '%</span></div>'
        + '<div class="zm-mini-bar"><span style="width:' + row.share.toFixed(2) + '%;background:' + row.color + '"></span></div>'
        + '</div>';
    }).join('');
  }

  /**
   * 渲染高赞切片面板。
   * @param {number} total 切片大小（10 / 20 / 50 / 100）。
   * @returns {void}
   */
  function renderSlice(total) {
    const slice = E.computeTopSlice(data, total);
    if (!slice) return;
    state.topSize = total;
    document.querySelectorAll('#sliceTabs .zm-slice-tab').forEach(function (btn) {
      const active = Number(btn.dataset.slice) === total;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const reject = slice.rows.find(function (row) { return row.id === 'reject'; });
    setText('sliceHeadline', slice.label + '里，' + reject.count + ' 条没有选她们');
    const restText = slice.rows.filter(function (row) { return row.id !== 'reject' && row.count > 0; })
      .map(function (row) { return row.label + ' ' + row.count + ' 条'; }).join('、');
    setText('sliceDesc', '占 ' + reject.share.toFixed(1) + '%。其余：' + (restText || '无') + '。');

    const bars = $('sliceBars');
    if (bars) {
      bars.innerHTML = slice.rows.map(function (row) {
        return '<div class="zm-slice-row">'
          + '<div class="zm-slice-row-top"><span><i class="zm-dot" style="display:inline-block;background:' + row.color + '"></i>' + esc(row.label) + '</span><strong>' + row.count + ' 条</strong></div>'
          + '<div class="zm-mini-bar"><span style="width:' + row.share.toFixed(2) + '%;background:' + row.color + '"></span></div>'
          + '</div>';
      }).join('');
    }
  }

  /**
   * 渲染高赞切片切换按钮并默认选中前 50。
   * @returns {void}
   */
  function initSlices() {
    const tabs = $('sliceTabs');
    if (!tabs) return;
    tabs.innerHTML = data.topSlices.map(function (slice) {
      return '<button class="zm-slice-tab" type="button" data-slice="' + slice.total + '" aria-pressed="false">' + esc(slice.label) + '</button>';
    }).join('');
    tabs.addEventListener('click', function (event) {
      const btn = event.target.closest('.zm-slice-tab');
      if (!btn) return;
      const total = Number(btn.dataset.slice);
      renderSlice(total);
      track('slice_switch', { size: total });
    });
    renderSlice(50);
  }

  /**
   * 渲染“不选两位”的理由列表与图表。
   * @returns {void}
   */
  function renderThemes() {
    const rows = E.computeThemeRows(data);
    const colorMap = {
      age: '#ffd700',
      other: '#90caf9',
      value: '#ffb74d',
      partner: '#81c784',
      mutual: '#ce93d8',
      question: '#8b93a7'
    };
    const list = $('themeList');
    if (list) {
      list.innerHTML = rows.map(function (row, index) {
        const color = colorMap[row.id] || '#90caf9';
        return '<div class="zm-theme-item">'
          + '<div class="zm-theme-rank" style="color:' + color + '">' + String(index + 1).padStart(2, '0') + '</div>'
          + '<div class="zm-theme-body">'
          + '<div class="zm-theme-top"><strong>' + esc(row.label) + '</strong><span><b>' + E.formatNumber(row.count) + '</b> 条 · ' + row.share.toFixed(1) + '%</span></div>'
          + '<div class="zm-mini-bar"><span style="width:' + row.share.toFixed(2) + '%;background:' + color + '"></span></div>'
          + '<p>' + esc(row.desc) + '</p>'
          + '</div></div>';
      }).join('');
    }

    ensureCharts().then(function (ChartLib) {
      const canvas = $('themeChart');
      if (!canvas) return;
      const labels = rows.map(function (row) { return row.label; });
      const values = rows.map(function (row) { return row.count; });
      const colors = rows.map(function (row) { return colorMap[row.id] || '#90caf9'; });
      state.themeChart = new ChartLib(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [{
            label: '命中回答数',
            data: values,
            backgroundColor: colors,
            borderRadius: 8,
            borderSkipped: false,
            barPercentage: 0.7,
            categoryPercentage: 0.82
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 450 },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(18, 13, 10, 0.96)',
              borderColor: 'rgba(255, 215, 0, 0.32)',
              borderWidth: 1,
              titleColor: '#f2e4cf',
              bodyColor: '#f2e4cf',
              padding: 10,
              callbacks: {
                label: function (ctx) {
                  const row = rows[ctx.dataIndex] || { share: 0 };
                  return ' ' + E.formatNumber(ctx.parsed.x) + ' 条（占拒绝类 ' + row.share.toFixed(1) + '%）';
                }
              }
            }
          },
          scales: {
            x: {
              beginAtZero: true,
              grid: { color: 'rgba(242, 228, 207, 0.075)' },
              border: { display: false },
              ticks: { color: 'rgba(242, 228, 207, 0.58)', callback: function (value) { return compactNumber(value); } }
            },
            y: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: '#f2e4cf', font: { size: 11, weight: '600' } }
            }
          }
        }
      });
    }).catch(function () {
      const canvas = $('themeChart');
      const fallback = $('themeFallback');
      if (canvas) canvas.hidden = true;
      if (!fallback) return;
      fallback.hidden = false;
      fallback.innerHTML = rows.map(function (row) {
        return '<div class="zm-fallback-row">'
          + '<div class="zm-fallback-top"><strong>' + esc(row.label) + '</strong><span>' + E.formatNumber(row.count) + ' 条 · ' + row.share.toFixed(1) + '%</span></div>'
          + '<div class="zm-mini-bar"><span style="width:' + row.share.toFixed(2) + '%;background:' + (colorMap[row.id] || '#90caf9') + '"></span></div>'
          + '</div>';
      }).join('');
    });
  }

  /**
   * 生成立场徽标 HTML。
   * @param {string} categoryId 类别 id。
   * @returns {string} 徽标 HTML。
   */
  function badgeHtml(categoryId) {
    const cat = E.getCategory(data, categoryId);
    const label = cat ? cat.label : categoryId;
    return '<span class="zm-badge zm-badge-' + esc(categoryId) + '">' + esc(label) + '</span>';
  }

  /**
   * 渲染精选的引用卡片。
   * @returns {void}
   */
  function renderFeaturedQuotes() {
    const holder = $('featuredQuotes');
    if (!holder) return;
    const featured = data.answers.filter(function (item) { return item.featured; });
    holder.innerHTML = featured.map(function (item) {
      return '<article class="zm-quote-card">'
        + '<div class="zm-quote-top">' + badgeHtml(item.category)
        + '<span class="zm-quote-votes"><i class="ti ti-thumbs-up"></i>' + E.formatNumber(item.votes) + '</span></div>'
        + '<blockquote>“' + esc(item.excerpt) + '”</blockquote>'
        + (item.note ? '<p class="zm-quote-note">' + esc(item.note) + '</p>' : '')
        + '<footer><span>' + esc(item.author) + ' · ' + esc(item.date) + '</span>'
        + '<a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">原回答<i class="ti ti-external-link"></i></a></footer>'
        + '</article>';
    }).join('');
  }

  /**
   * 渲染回答浏览器的分类标签。
   * @returns {void}
   */
  function renderAnswerTabs() {
    const holder = $('answerTabs');
    if (!holder) return;
    const counts = { all: data.answers.length };
    data.answers.forEach(function (item) { counts[item.category] = (counts[item.category] || 0) + 1; });
    const tabs = [{ id: 'all', label: '全部' }].concat(data.categories.map(function (cat) {
      return { id: cat.id, label: cat.label };
    }));
    holder.innerHTML = tabs.map(function (tab) {
      const active = state.answerCategory === tab.id;
      return '<button class="zm-filter-tab' + (active ? ' is-active' : '') + '" type="button" data-cat="' + esc(tab.id) + '" aria-pressed="' + active + '">'
        + esc(tab.label) + '<span>' + (counts[tab.id] || 0) + '</span></button>';
    }).join('');
  }

  /**
   * 只更新标签的选中样式与 aria-pressed，保留键盘焦点。
   * @returns {void}
   */
  function updateAnswerTabState() {
    const tabs = document.querySelectorAll('#answerTabs .zm-filter-tab');
    tabs.forEach(function (btn) {
      const active = btn.dataset.cat === state.answerCategory;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  /**
   * 根据当前筛选、搜索和页码渲染精选回答列表。
   * @returns {void}
   */
  function renderAnswerList() {
    const filtered = E.filterAnswers(data.answers, { category: state.answerCategory, query: state.answerQuery });
    const page = E.paginate(filtered, state.answerPage, state.answerPageSize);
    state.answerPage = page.page;
    const holder = $('answerList');
    if (holder) {
      if (!page.items.length) {
        holder.innerHTML = '<div class="zm-empty"><i class="ti ti-search-off"></i><p>没有匹配的精选回答。换一个关键词或立场试试。</p></div>';
      } else {
        holder.innerHTML = page.items.map(function (item) {
          return '<article class="zm-answer-item">'
            + '<div class="zm-answer-meta">' + badgeHtml(item.category)
            + '<span class="zm-answer-author">' + esc(item.author) + '</span>'
            + '<span class="zm-answer-date">' + esc(item.date) + '</span>'
            + '<span class="zm-answer-votes"><i class="ti ti-thumbs-up"></i>' + E.formatNumber(item.votes) + '</span></div>'
            + '<p class="zm-answer-excerpt">' + esc(item.excerpt) + '</p>'
            + (item.note ? '<p class="zm-answer-note"><i class="ti ti-info-circle"></i>' + esc(item.note) + '</p>' : '')
            + '<a class="zm-answer-link" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">看原回答<i class="ti ti-arrow-up-right"></i></a>'
            + '</article>';
        }).join('');
      }
    }
    setText('answerPageInfo', page.total
      ? '显示 ' + page.start + '–' + page.end + ' / 共 ' + page.total + ' 条 · 第 ' + page.page + ' / ' + page.totalPages + ' 页'
      : '共 0 条');
    const prev = $('btnPrevAnswer');
    const next = $('btnNextAnswer');
    if (prev) {
      prev.disabled = !page.hasPrev;
      prev.setAttribute('aria-disabled', String(!page.hasPrev));
    }
    if (next) {
      next.disabled = !page.hasNext;
      next.setAttribute('aria-disabled', String(!page.hasNext));
    }
  }

  /**
   * 绑定回答浏览器的分类、搜索与翻页事件。
   * @returns {void}
   */
  function initAnswerExplorer() {
    renderAnswerTabs();
    renderAnswerList();
    const tabs = $('answerTabs');
    if (tabs) {
      tabs.addEventListener('click', function (event) {
        const btn = event.target.closest('.zm-filter-tab');
        if (!btn) return;
        state.answerCategory = btn.dataset.cat || 'all';
        state.answerPage = 1;
        updateAnswerTabState();
        renderAnswerList();
        track('filter_answers', { category: state.answerCategory });
      });
    }
    const search = $('answerSearch');
    if (search) {
      search.addEventListener('input', function () {
        window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(function () {
          state.answerQuery = search.value || '';
          state.answerPage = 1;
          renderAnswerList();
          const term = state.answerQuery.trim();
          if (term && term !== state.lastSearchTracked) {
            state.lastSearchTracked = term;
            track('search_answers', { has_query: true, category: state.answerCategory });
          }
        }, 120);
      });
    }
    const prev = $('btnPrevAnswer');
    const next = $('btnNextAnswer');
    if (prev) {
      prev.addEventListener('click', function () {
        if (prev.disabled) return;
        state.answerPage -= 1;
        renderAnswerList();
      });
    }
    if (next) {
      next.addEventListener('click', function () {
        if (next.disabled) return;
        state.answerPage += 1;
        renderAnswerList();
      });
    }
  }

  /**
   * 复制结论到剪贴板；execCommand 作为旧环境兜底。
   * @returns {Promise<void>}
   */
  async function copyConclusion() {
    const text = E.buildSummaryText(data);
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (err) {
      copied = false;
    }
    if (!copied) {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      area.select();
      try {
        copied = document.execCommand('copy');
      } catch (err) {
        copied = false;
      }
      document.body.removeChild(area);
    }
    showToast(copied ? '结论已复制，可以直接贴到知乎回答里' : '复制被浏览器拦住了，请手动选择结论文本');
    if (copied) track('copy_conclusion', { metric: state.metric });
  }

  /**
   * 初始化页面：填充数据、渲染交互、绑定事件。
   * @returns {void}
   */
  function init() {
    if (!data || !E) {
      console.error('报告数据或 engine 未加载');
      return;
    }
    const errors = E.validateData(data);
    if (errors.length) console.error('报告数据校验未通过：', errors);

    hydrateStaticData();
    renderStance('count');
    initSlices();
    renderThemes();
    renderFeaturedQuotes();
    initAnswerExplorer();

    const btnCount = $('btnMetricCount');
    const btnVotes = $('btnMetricVotes');
    if (btnCount) {
      btnCount.addEventListener('click', function () {
        renderStance('count');
        track('metric_switch', { metric: 'count' });
      });
    }
    if (btnVotes) {
      btnVotes.addEventListener('click', function () {
        renderStance('votes');
        track('metric_switch', { metric: 'votes' });
      });
    }
    const copyBtn = $('copyConclusionBtn');
    const copyBtn2 = $('copyConclusionBtn2');
    if (copyBtn) copyBtn.addEventListener('click', copyConclusion);
    if (copyBtn2) copyBtn2.addEventListener('click', copyConclusion);
  }

  document.addEventListener('DOMContentLoaded', init);
})();

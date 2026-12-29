(function() {
  // 排行榜数据统一请求生产后端（生产 CORS 已放开，本地预览也可直连）
  var API_BASE = 'https://numfeel-api.996.ninja';
  var DEMOS_URL = '../../data/demos.json';
  var PREFIX = '../../'; // 榜单页在 pages/leaderboard/ 下，回到站点根
  var REQUEST_TIMEOUT_MS = 8000;
  var L = window.LeaderboardLogic;

  var RANGE_HINTS = {
    last24Hours: '最近 24 小时内最活跃的实验，谁正在被疯传一目了然。',
    last7Days: '最近一周涨势最猛的实验，新上线的 demo 最容易在这里冒头。',
    last30Days: '最近 30 天的综合人气，兼顾热度与稳定性。',
    allTime: '从开站至今的累计浏览量，是经过时间检验的常青实验。'
  };

  var state = {
    data: null,        // 后端返回的 {last24Hours, last7Days, last30Days, allTime, updatedAt}
    demoIndex: {},     // path -> demo 元信息
    demoReady: false,
    range: 'last24Hours',
    fromCache: false,
    cacheSavedAt: 0,
    loading: false,
    error: null
  };

  // ── 行为埋点（NFTrack，见 components/track.js）──
  // 事件：session_start / range_switch / leaderboard_load / session_end
  function nfTrack(name, props, opts) {
    try { if (window.NFTrack) window.NFTrack.track(name, props, opts); } catch (e) {}
  }
  (function () {
    try { if (window.NFTrack) window.NFTrack.trackOnce('session_start', {}); } catch (e) {}
    window.addEventListener('pagehide', function () {
      nfTrack('session_end', { reason: 'leave' }, { force: true });
    });
  })();

  document.addEventListener('DOMContentLoaded', boot);

  function boot() {
    bindTabs();
    bindRetry();

    var cached = readCache();
    var demosPromise = loadDemos();
    var networkPromise = requestLeaderboard();
    state.loading = true;

    demosPromise.then(function(demosJson) {
      state.demoIndex = L.buildDemoIndex(demosJson);
      state.demoReady = true;
      if (cached && !state.data) {
        state.data = cached.data;
        state.fromCache = true;
        state.cacheSavedAt = cached.savedAt;
      }
      render();
    }).catch(function() {
      state.demoReady = true;
      if (!state.data) {
        state.error = state.error || { kind: 'demos' };
        render();
      }
    });

    networkPromise.then(handleNetworkSuccess, handleNetworkFailure);
  }

  function loadDemos() {
    return fetch(DEMOS_URL).then(function(r) {
      if (!r.ok) throw new Error('demos http error');
      return r.json();
    });
  }

  /**
   * 带 8 秒 AbortController 超时的 /leaderboard 请求。
   * @returns {Promise<Object>} 后端 data
   */
  function requestLeaderboard() {
    return new Promise(function(resolve, reject) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var settled = false;
      var timer = window.setTimeout(function() {
        if (settled) return;
        settled = true;
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        reject({ kind: 'timeout' });
      }, REQUEST_TIMEOUT_MS);

      var options = { cache: 'no-store' };
      if (controller) options.signal = controller.signal;

      fetch(API_BASE + '/leaderboard', options)
        .then(function(r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function(body) {
          if (settled) return;
          if (!body || body.status !== 200 || !body.data) {
            throw new Error('bad response');
          }
          if (!L.isValidLeaderboardData(body.data)) {
            throw new Error('bad data shape');
          }
          settled = true;
          window.clearTimeout(timer);
          resolve(body.data);
        })
        .catch(function(err) {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          var kind = err && err.name === 'AbortError' ? 'timeout' : 'network';
          reject({ kind: kind, cause: err });
        });
    });
  }

  function handleNetworkSuccess(data) {
    state.loading = false;
    if (!L.isUsableLeaderboardData(data)) {
      handleNetworkFailure({ kind: 'empty' });
      return;
    }
    state.error = null;
    state.data = data;
    state.fromCache = false;
    state.cacheSavedAt = 0;
    saveCache(data);
    if (state.demoReady) render();
    nfTrack('leaderboard_load', { ok: 1 });
  }

  function handleNetworkFailure(err) {
    state.loading = false;
    state.error = err || { kind: 'network' };
    if (state.demoReady) render();
    else if (!state.data) render();
    nfTrack('leaderboard_load', { ok: 0 });
  }

  function retry() {
    if (state.loading) return;
    state.loading = true;
    state.error = null;
    if (!state.data) {
      render();
    } else {
      updateTimestamp();
      updateNotice();
    }
    requestLeaderboard().then(handleNetworkSuccess, handleNetworkFailure);
  }

  function readCache() {
    try {
      return L.parseCache(window.localStorage.getItem(L.LEADERBOARD_CACHE_KEY));
    } catch (e) {
      return null;
    }
  }

  function saveCache(data) {
    try {
      window.localStorage.setItem(
        L.LEADERBOARD_CACHE_KEY,
        L.serializeCache(data, Date.now())
      );
    } catch (e) {
      // localStorage 不可用时静默降级，本次会话仍能正常展示
    }
  }

  function bindTabs() {
    var tabs = document.getElementById('rangeTabs');
    if (!tabs) return;
    tabs.addEventListener('click', function(e) {
      var btn = e.target.closest ? e.target.closest('.range-tab') : null;
      if (!btn) return;
      var range = btn.getAttribute('data-range');
      if (!range || range === state.range) return;
      state.range = range;
      nfTrack('range_switch', { range: range });
      Array.prototype.forEach.call(tabs.querySelectorAll('.range-tab'), function(t) {
        t.classList.toggle('active', t === btn);
      });
      render();
    });
  }

  function bindRetry() {
    document.addEventListener('click', function(e) {
      var btn = e.target.closest ? e.target.closest('[data-retry]') : null;
      if (!btn) return;
      e.preventDefault();
      retry();
    });
  }

  function loadingHtml() {
    return '<div class="board-loading">' +
      '<i class="ti ti-loader-2"></i> 正在加载排行榜…</div>';
  }

  function errorHtml(message) {
    return '<div class="board-error" role="alert">' +
      '<i class="ti ti-cloud-off"></i>' +
      '<strong>排行榜暂时加载失败</strong>' +
      '<p>' + escapeHtml(message) + '</p>' +
      '<button type="button" class="board-retry-btn" data-retry>重试</button>' +
      '</div>';
  }

  function render() {
    var hint = document.getElementById('rangeHint');
    if (hint) hint.textContent = RANGE_HINTS[state.range] || '';

    var board = document.getElementById('board');
    if (!board) return;

    if (!state.data) {
      if (state.error) {
        board.innerHTML = errorHtml(L.describeLoadError(state.error.kind, REQUEST_TIMEOUT_MS));
      } else {
        board.innerHTML = loadingHtml();
      }
      updateTimestamp();
      updateNotice();
      return;
    }

    var entries = state.data[state.range] || [];
    var list = L.enrichLeaderboard(entries, state.demoIndex);

    if (list.length === 0) {
      board.innerHTML = '<div class="board-empty">' +
        '<i class="ti ti-mood-empty"></i> 暂时还没有足够的数据，过一会儿再来看看。</div>';
      updateTimestamp();
      updateNotice();
      return;
    }

    board.innerHTML = list.map(renderRow).join('');
    updateTimestamp();
    updateNotice();
  }

  function renderRow(item) {
    var medal = item.rank <= 3 ? ' rank-top rank-' + item.rank : '';
    return '\
      <a class="board-row" href="' + PREFIX + item.href + '">\
        <span class="board-rank' + medal + '">' + item.rank + '</span>\
        <span class="board-icon"><i class="ti ' + escapeAttr(item.icon) + '"></i></span>\
        <span class="board-body">\
          <span class="board-title">' + escapeHtml(item.title) + '</span>\
          <span class="board-cat">' + escapeHtml(item.catName) + '</span>\
        </span>\
        <span class="board-views">' + L.formatViews(item.views) + '\
          <small>次访问</small>\
        </span>\
        <i class="ti ti-chevron-right board-arrow"></i>\
      </a>';
  }

  function updateTimestamp() {
    var el = document.getElementById('boardUpdated');
    if (!el) return;
    if (!state.data) {
      el.textContent = '';
      return;
    }
    var ts = L.dataTime(state.data, state.cacheSavedAt);
    if (!ts) {
      el.textContent = state.fromCache ? '当前显示本地缓存数据' : '';
      return;
    }
    var suffix = state.fromCache
      ? (state.error ? '（缓存数据 · 刷新失败）' : '（缓存数据）')
      : '（约每 10 分钟刷新一次）';
    el.textContent = '数据时间：' + formatTime(new Date(ts)) + suffix;
  }

  function updateNotice() {
    var notice = document.getElementById('boardNotice');
    if (!notice) return;
    if (!state.data) {
      notice.hidden = true;
      notice.innerHTML = '';
      return;
    }
    if (state.error) {
      notice.className = 'board-notice is-error';
      notice.innerHTML = '<i class="ti ti-alert-triangle"></i>' +
        '<span>刷新失败：' + escapeHtml(L.describeLoadError(state.error.kind, REQUEST_TIMEOUT_MS)) +
        ' 当前显示本地缓存数据。</span>' +
        '<button type="button" class="board-retry-btn is-inline" data-retry>重试</button>';
      notice.hidden = false;
      return;
    }
    if (state.fromCache && state.loading) {
      notice.className = 'board-notice is-info';
      notice.innerHTML = '<i class="ti ti-loader-2"></i>' +
        '<span>已先显示本地缓存，正在后台刷新最新榜单…</span>';
      notice.hidden = false;
      return;
    }
    notice.hidden = true;
    notice.innerHTML = '';
  }

  function formatTime(d) {
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function escapeAttr(s) {
    return String(s == null ? '' : s).replace(/[^a-zA-Z0-9_-]/g, '');
  }
})();

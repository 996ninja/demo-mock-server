/**
 * next-demo.js — 详情页结论区的「下一步玩什么」强推荐组件。
 *
 * 仅通过页面显式引入（当前只给 3 个高流量样板页使用），不自动跑在全站页面上，
 * 避免未经确认就批量铺开。组件读取：
 *   - data/demos.json（标题 / 分类 / 链接）
 *   - 真实排行榜（优先 /leaderboard，失败回落 data/leaderboard-snapshot.json）
 * 渲染 2-3 张带封面图与一句话钩子的推荐卡；不显示任何虚构的已玩人数或播放数。
 */
(function(global) {
  'use strict';

  var API_LEADERBOARD = 'https://numfeel-api.996.ninja/leaderboard';
  var LIVE_TIMEOUT_MS = 1800;

  function computePrefix(pathname) {
    var idx = String(pathname || '').indexOf('/pages/');
    if (idx === -1) {
      return '';
    }
    var after = String(pathname).slice(idx + '/pages/'.length);
    var depth = after.split('/').length;
    return depth >= 2 ? '../../' : '../';
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function(ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function fetchJson(url, timeoutMs) {
    return new Promise(function(resolve, reject) {
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = null;
      if (controller && timeoutMs) {
        timer = setTimeout(function() { controller.abort(); }, timeoutMs);
      }
      fetch(url, controller ? { signal: controller.signal } : undefined)
        .then(function(resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          return resp.json();
        })
        .then(function(json) {
          if (timer) clearTimeout(timer);
          resolve(json);
        })
        .catch(function(err) {
          if (timer) clearTimeout(timer);
          reject(err);
        });
    });
  }

  function findMountPoint() {
    var marker = document.querySelector('[data-nf-next-demo]');
    if (marker) {
      return marker;
    }
    var container = document.querySelector('.site-content > .container') ||
      document.querySelector('.site-content') ||
      document.querySelector('.container') ||
      document.body;
    if (!container) {
      return null;
    }
    // 兜底：放在正文结论之后 / SEO 问答摘要之前 / 容器末尾
    var conclusion = container.querySelector('.conclusion, .conclusion-box, #conclusion, [id$="-conclusion"]');
    if (conclusion && conclusion.parentNode) {
      var after = document.createElement('div');
      after.setAttribute('data-nf-next-demo', 'auto');
      conclusion.parentNode.insertBefore(after, conclusion.nextSibling);
      return after;
    }
    var geo = container.querySelector('.geo-qa');
    if (geo && geo.parentNode) {
      var beforeGeo = document.createElement('div');
      beforeGeo.setAttribute('data-nf-next-demo', 'auto');
      geo.parentNode.insertBefore(beforeGeo, geo);
      return beforeGeo;
    }
    var end = document.createElement('div');
    end.setAttribute('data-nf-next-demo', 'auto');
    container.appendChild(end);
    return end;
  }

  function track(name, props) {
    try {
      if (global.NFTrack && typeof global.NFTrack.track === 'function') {
        global.NFTrack.track(name, props);
      }
    } catch (e) {
      // 埋点绝不能影响推荐位渲染
    }
  }

  function render(container, picks, slug) {
    if (!container || !picks || !picks.length) {
      return null;
    }
    var section = document.createElement('section');
    section.className = 'nf-next-demo';
    section.id = 'nf-next-demo';
    section.setAttribute('aria-labelledby', 'nfNextDemoTitle');
    section.setAttribute('data-next-demo-slug', slug);
    section.setAttribute('data-next-demo-picks', picks.map(function(p) { return p.slug; }).join(','));

    var cardsHtml = picks.map(function(p, index) {
      return '\
        <a class="nf-next-card" href="' + esc(p.href) + '" data-next-demo-target="' + esc(p.slug) + '" data-next-demo-pos="' + (index + 1) + '">\
          <span class="nf-next-card-media">\
            <img src="' + esc(p.cover) + '" alt="' + esc(p.title) + ' 封面" loading="lazy" decoding="async">\
            <i class="ti ' + esc(p.icon) + ' nf-next-card-fallback-icon" aria-hidden="true"></i>\
            <span class="nf-next-card-tag">' + esc(p.categoryName) + '</span>\
          </span>\
          <span class="nf-next-card-body">\
            <span class="nf-next-card-title">' + esc(p.title) + '</span>\
            <span class="nf-next-card-hook">' + esc(p.hook) + '</span>\
            <span class="nf-next-card-cta">去玩这个 <i class="ti ti-arrow-right" aria-hidden="true"></i></span>\
          </span>\
        </a>';
    }).join('');

    section.innerHTML = '\
      <div class="nf-next-demo-head">\
        <span class="nf-next-demo-kicker"><i class="ti ti-cards" aria-hidden="true"></i>下一步</span>\
        <h2 id="nfNextDemoTitle">这页玩明白了？再试这几个</h2>\
        <p class="nf-next-demo-sub">按主题相关度 × 本站真实访问热度挑选</p>\
      </div>\
      <div class="nf-next-demo-grid">' + cardsHtml + '</div>';

    container.appendChild(section);

    section.querySelectorAll('.nf-next-card img').forEach(function(img) {
      img.addEventListener('error', function() {
        var media = img.closest ? img.closest('.nf-next-card-media') : null;
        if (media) {
          media.classList.add('is-fallback');
        }
      });
    });

    section.querySelectorAll('.nf-next-card').forEach(function(card) {
      card.addEventListener('click', function() {
        track('next_demo_click', {
          demo: slug,
          target: card.getAttribute('data-next-demo-target') || '',
          pos: Number(card.getAttribute('data-next-demo-pos')) || 1
        });
      });
    });

    // 进视野才记曝光（低频事件，可镜像到 umami 做后续转化分析）
    var viewed = false;
    function markView() {
      if (viewed) return;
      viewed = true;
      track('next_demo_view', { demo: slug, count: picks.length });
    }
    if (typeof IntersectionObserver !== 'undefined') {
      var obs = new IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          if (entry.isIntersecting) {
            markView();
            obs.disconnect();
          }
        });
      }, { threshold: 0.35 });
      obs.observe(section);
    } else {
      markView();
    }

    try {
      document.dispatchEvent(new CustomEvent('nf:next-demo-ready', {
        detail: { slug: slug, picks: picks.map(function(p) { return p.slug; }) }
      }));
    } catch (e) {
      // ignore
    }
    return section;
  }

  function init() {
    var L = global.NFNextDemoLogic;
    if (!L) {
      return;
    }
    var slug = L.deriveSlug(global.location.pathname);
    if (!slug) {
      return;
    }
    if (document.getElementById('nf-next-demo')) {
      return;
    }
    var prefix = computePrefix(global.location.pathname);
    Promise.all([
      fetchJson(prefix + 'data/demos.json'),
      fetchJson(prefix + 'data/leaderboard-snapshot.json').catch(function() { return null; })
    ]).then(function(results) {
      var data = results[0];
      var snapshot = results[1];
      if (!data) {
        return null;
      }
      // 优先用线上真实榜，失败/超时立即回落到仓库内快照
      return fetchJson(API_LEADERBOARD, LIVE_TIMEOUT_MS)
        .then(function(live) {
          var payload = live && live.status === 200 && live.data ? live : snapshot;
          return { data: data, payload: payload };
        })
        .catch(function() {
          return { data: data, payload: snapshot };
        });
    }).then(function(ctx) {
      if (!ctx) {
        return;
      }
      var heat = L.buildHeatMap(ctx.payload);
      var picks = L.selectNextDemos({ slug: slug, data: ctx.data, heat: heat, max: 3 });
      if (picks.length < 2) {
        return;
      }
      var mount = findMountPoint();
      render(mount, picks, slug);
    }).catch(function() {
      // 静默失败：推荐位缺失不影响 demo 主流程
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  // 暴露少量函数便于测试/排查
  global.NFNextDemo = {
    computePrefix: computePrefix,
    findMountPoint: findMountPoint,
    render: render
  };
})(typeof window !== 'undefined' ? window : this);

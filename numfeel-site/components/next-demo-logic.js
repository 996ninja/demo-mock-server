/**
 * next-demo-logic.js — 详情页结论区「下一个 demo」推荐的纯逻辑（无 DOM）。
 *
 * 推荐规则：主题相关度（人工维护的同主题近邻 + 同分类兜底）× 真实访问热度
 * （data/leaderboard-snapshot.json / /leaderboard 的排名积分）。
 * 输出不包含任何虚构的已玩人数、播放数或百分比；热度只参与排序。
 *
 * 浏览器中挂到 window.NFNextDemoLogic；Node 中通过 module.exports 导出，
 * 供 components/next-demo-logic.test.js 直接测试。
 */
(function(root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.NFNextDemoLogic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';

  var COVER_BASE = 'https://img.996.ninja/numfeel-covers/';

  /**
   * 每个样板页的主题近邻（按主题相关度从高到低排列）。
   * 只放真实存在于 data/demos.json 的 slug；相关度分数由数组顺序推导。
   * 未配置的页面会自动回落到「同分类 + 热度」通用规则，方便后续批量 rollout。
   */
  var TOPIC_RELATED = Object.freeze({
    'wealth-button-paradox': Object.freeze([
      'doubling-box',
      'kelly-criterion',
      'gamblers-fallacy',
      'martingale-simulator',
      'gambler-ruin',
      'ten-bets',
      'musk-wealth-burner',
      'be-the-house'
    ]),
    'dithering': Object.freeze([
      'seam-carving',
      'fractal-compression',
      'image-retro-lab',
      'jpeg2000',
      'canvas-vs-html'
    ]),
    'browser-fingerprint': Object.freeze([
      'invisible-watermark',
      'keystroke-fingerprint',
      'phishing-domain',
      'clipboard-spy',
      'copy-protection',
      'screenshot-guard',
      'exif-leak',
      'social-engineering',
      'tracking-heatmap'
    ])
  });

  /**
   * 样板页推荐位使用的一句话钩子（人工撰写，非数据）。
   * 后续新增页面可继续在这里补；没有钩子时回落到 demos.json 的 desc 首句。
   */
  var HOOKS = Object.freeze({
    'doubling-box': '50% 翻倍、50% 归零，这一下到底放不放？',
    'kelly-criterion': '胜率 51% 该押多少？凯利公式给出长期最优解。',
    'gamblers-fallacy': '公平游戏为何越赌越穷？5000 人模拟摆在你面前。',
    'martingale-simulator': '倍投真能稳赚？看资金对决里它多快爆仓。',
    'gambler-ruin': '本金有限、赌局公平，为什么还是久赌必输？',
    'ten-bets': '只有一次中 10 倍，十次押注怎么押才不亏？',
    'musk-wealth-burner': '把 1.3 万亿放进百家乐赌桌，多久会破产？',
    'be-the-house': '换你当庄家：抽水、限红和资金池怎么吃客？',
    'seam-carving': '不缩放、不裁剪，沿着最不重要的缝把图变窄。',
    'fractal-compression': '一张图能不能写成一道公式？用分形迭代逼出来。',
    'image-retro-lab': '把照片调成旧屏幕、旧打印机的颗粒质感。',
    'jpeg2000': '把图像切成小波，看清 JPEG 2000 怎么压缩。',
    'canvas-vs-html': '画同样一张图，Canvas 和 DOM 谁更快？',
    'invisible-watermark': '截图里的隐形水印，换个压缩还能不能活？',
    'keystroke-fingerprint': '不看内容只看打字节奏，就能认出你？',
    'phishing-domain': '只看域名，你能识破几个高仿钓鱼站？',
    'clipboard-spy': '网页能不能偷看你的剪贴板？现场试一下。',
    'copy-protection': '复制、右键、水印全上，真能拦住复制吗？',
    'screenshot-guard': '截屏能不能被网页发现？试试各种拦截招数。',
    'exif-leak': '一张照片里，藏着多少你自己都不知道的信息？',
    'social-engineering': '不黑系统只骗人，看社会工程怎么绕过防线。',
    'tracking-heatmap': '鼠标停在哪里、看哪里，热力图全记下了。'
  });

  /**
   * 从 demos.json 的 href 推导 slug（与 home-logic 同规则）。
   *
   * @param {string} href 例如 pages/foo.html 或 pages/bar/
   * @returns {string}
   */
  function slugFromHref(href) {
    if (typeof href !== 'string') {
      return '';
    }
    var value = href.trim();
    var hashAt = value.indexOf('#');
    if (hashAt !== -1) value = value.slice(0, hashAt);
    var queryAt = value.indexOf('?');
    if (queryAt !== -1) value = value.slice(0, queryAt);
    value = value.replace(/^\/+/, '');
    if (value.indexOf('pages/') === 0) value = value.slice(6);
    value = value.replace(/\/+$/, '');
    if (/\.html$/i.test(value)) value = value.slice(0, -5);
    return value.toLowerCase();
  }

  /**
   * 从页面路径推导 demo slug（与 home-logic / scripts 的 derive_slug 同规则）。
   * 支持单文件 `/pages/foo.html`、目录 `/pages/foo/`（含 index.html）、
   * 规范 clean URL `/pages/foo`，以及多级路径 `/pages/a/b` → `a/b`。
   * 解析不出来或不满足字符/长度限制时返回 null。
   *
   * @param {string} pathname location.pathname
   * @returns {string|null} demo slug，或 null
   */
  function deriveSlug(pathname) {
    if (typeof pathname !== 'string') {
      return null;
    }
    var idx = pathname.indexOf('/pages/');
    if (idx === -1) {
      return null;
    }
    var rest = pathname.slice(idx + '/pages/'.length);
    var hashAt = rest.indexOf('#');
    if (hashAt !== -1) rest = rest.slice(0, hashAt);
    var queryAt = rest.indexOf('?');
    if (queryAt !== -1) rest = rest.slice(0, queryAt);
    rest = rest.replace(/\/+$/, '');
    if (!rest) {
      return null;
    }
    var parts = rest.split('/');
    var last = parts[parts.length - 1];
    if (/\.html$/i.test(last)) {
      last = last.slice(0, -5);
      if (!last) {
        return null;
      }
      if (last.toLowerCase() === 'index' && parts.length > 1) {
        parts.pop();
      } else {
        parts[parts.length - 1] = last;
      }
    } else if (last.toLowerCase() === 'index' && parts.length > 1) {
      parts.pop();
    }
    if (!parts.length) {
      return null;
    }
    var segments = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i].toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(seg)) {
        return null;
      }
      segments.push(seg);
    }
    var slug = segments.join('/');
    if (slug === 'index' || slug.length > 64) {
      return null;
    }
    return slug;
  }

  /**
   * 拼接封面 URL：https://img.996.ninja/numfeel-covers/<slug>.webp
   *
   * @param {string} slug demo slug
   * @returns {string}
   */
  function coverUrl(slug) {
    var key = String(slug == null ? '' : slug).trim().toLowerCase().replace(/\//g, '-');
    return COVER_BASE + key + '.webp';
  }

  /**
   * 把 data/demos.json 的按分类结构扁平化为数组。
   * 不修改传入数据。
   *
   * @param {Object} data demos.json 解析结果
   * @returns {Array<Object>}
   */
  function flattenDemos(data) {
    var result = [];
    if (!data || !Array.isArray(data.categories)) {
      return result;
    }
    data.categories.forEach(function(category, categoryIndex) {
      var demos = Array.isArray(category.demos) ? category.demos : [];
      demos.forEach(function(demo, demoIndex) {
        if (!demo || !demo.href) {
          return;
        }
        var slug = slugFromHref(demo.href);
        if (!slug) {
          return;
        }
        result.push({
          slug: slug,
          href: demo.href,
          title: demo.title || slug,
          desc: demo.desc || '',
          icon: demo.icon || 'ti-sparkles',
          categoryId: category.id || '',
          categoryName: category.name || category.id || '',
          categoryIndex: categoryIndex,
          demoIndex: demoIndex
        });
      });
    });
    return result;
  }

  /**
   * 把 /leaderboard 接口数据转成 slug → 热度积分。
   * 只使用真实排名（Top 20 × 时间口径权重），不生成虚构数字：
   *   allTime ×4、last30Days ×3、last7Days ×2、last24Hours ×1。
   * 接口返回 `{status:200,data:{...}}` 或直接 `{...}` 都兼容。
   *
   * @param {Object} payload /leaderboard 响应或 data/leaderboard-snapshot.json
   * @returns {Object<string, number>}
   */
  function buildHeatMap(payload) {
    var data = payload && payload.data ? payload.data : payload;
    var map = {};
    if (!data || typeof data !== 'object') {
      return map;
    }
    var weights = { allTime: 4, last30Days: 3, last7Days: 2, last24Hours: 1 };
    Object.keys(weights).forEach(function(period) {
      var rows = Array.isArray(data[period]) ? data[period] : [];
      rows.forEach(function(row, index) {
        if (!row || typeof row.path !== 'string') {
          return;
        }
        var slug = slugFromHref(row.path);
        if (!slug) {
          return;
        }
        var rankPoints = Math.max(0, 21 - (index + 1));
        map[slug] = (map[slug] || 0) + rankPoints * weights[period];
      });
    });
    return map;
  }

  /**
   * 从 desc 生成兜底钩子：取首句，过长则截断到 42 字。
   *
   * @param {string} desc demo 描述
   * @returns {string}
   */
  function hookFromDesc(desc) {
    var text = String(desc == null ? '' : desc).replace(/\s+/g, ' ').trim();
    if (!text) {
      return '点开就能上手玩。';
    }
    var first = text.split(/[。！？!?]/)[0].trim();
    if (!first) {
      first = text;
    }
    if (first.length > 44) {
      return first.slice(0, 44).replace(/[，、；：,;:]+$/, '') + '…';
    }
    return first;
  }

  /**
   * 选择当前 demo 之后推荐的 2-3 个 demo。
   *
   * 打分：score = 主题相关度 × 0.68 + 归一化热度 × 0.32。
   * - 有 TOPIC_RELATED 配置时，按数组顺序给 100, 94, 88… 相关度；
   * - 未配置时回落到同分类（70 分），不足 max 时再用其他分类（30 分）补齐；
   * - 热度来自真实排行榜快照，最高热度归一化到 100；缺失热度按 0 计。
   *
   * @param {Object} options
   * @param {string} options.slug 当前 demo slug
   * @param {Object} options.data demos.json 数据
   * @param {Object} [options.heat] buildHeatMap 结果
   * @param {Object} [options.hooks] 钩子表，默认 HOOKS
   * @param {number} [options.max=3] 最多返回几个（默认 3，范围 2-3）
   * @param {Object} [options.related] 主题近邻表，默认 TOPIC_RELATED
   * @returns {Array<Object>} 推荐列表（0-3 个）
   */
  function selectNextDemos(options) {
    var opts = options || {};
    var slug = String(opts.slug || '').toLowerCase();
    var max = typeof opts.max === 'number' ? opts.max : 3;
    max = Math.max(0, Math.min(3, Math.floor(max)));
    if (!slug || max === 0) {
      return [];
    }

    var all = flattenDemos(opts.data);
    if (!all.length) {
      return [];
    }
    var current = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].slug === slug) {
        current = all[i];
        break;
      }
    }
    var currentCategory = current ? current.categoryId : '';
    var bySlug = {};
    all.forEach(function(demo) {
      bySlug[demo.slug] = demo;
    });

    var related = opts.related || TOPIC_RELATED;
    var curated = Array.isArray(related[slug]) ? related[slug] : [];
    var hooks = opts.hooks || HOOKS;
    var heat = opts.heat || {};
    var relevance = {};
    var order = {};

    if (curated.length) {
      curated.forEach(function(itemSlug, index) {
        var key = String(itemSlug || '').toLowerCase();
        if (!bySlug[key] || key === slug) {
          return;
        }
        if (!(key in relevance)) {
          relevance[key] = Math.max(40, 100 - index * 6);
          order[key] = index;
        }
      });
    }

    // 同分类补齐：已配置近邻足够时不混入同分类其它页面（否则高热度但偏题的页面会挤掉近邻）；
    // 未配置近邻的页面则用同分类作为通用相关度。
    var curatedCount = Object.keys(relevance).length;
    if (curatedCount < max) {
      var sameFill = curatedCount ? 40 : 70;
      all.forEach(function(demo) {
        if (demo.slug === slug) {
          return;
        }
        if (!(demo.slug in relevance) && currentCategory && demo.categoryId === currentCategory) {
          relevance[demo.slug] = sameFill;
          order[demo.slug] = 1000 + demo.categoryIndex * 1000 + demo.demoIndex;
        }
      });
    }
    // 仍不足时，用其他分类按热度/原始顺序补齐
    if (Object.keys(relevance).length < max) {
      all.forEach(function(demo) {
        if (demo.slug === slug || demo.slug in relevance) {
          return;
        }
        relevance[demo.slug] = 30;
        order[demo.slug] = 5000 + demo.categoryIndex * 1000 + demo.demoIndex;
      });
    }

    var candidateSlugs = Object.keys(relevance);
    if (!candidateSlugs.length) {
      return [];
    }
    var maxHeat = 0;
    candidateSlugs.forEach(function(key) {
      var value = Number(heat[key]) || 0;
      if (value > maxHeat) {
        maxHeat = value;
      }
    });
    var maxHeatSafe = maxHeat > 0 ? maxHeat : 1;

    var scored = candidateSlugs.map(function(key) {
      var relevanceScore = relevance[key];
      var heatNorm = maxHeat > 0 ? (Number(heat[key]) || 0) / maxHeatSafe * 100 : 0;
      var score = relevanceScore * 0.68 + heatNorm * 0.32;
      return { slug: key, score: score, relevance: relevanceScore, order: order[key] || 0 };
    });
    scored.sort(function(a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.relevance !== a.relevance) return b.relevance - a.relevance;
      return a.order - b.order;
    });

    return scored.slice(0, max).map(function(item) {
      var demo = bySlug[item.slug];
      return {
        slug: demo.slug,
        href: '/' + String(demo.href).replace(/^\/+/, ''),
        title: demo.title,
        desc: demo.desc,
        icon: demo.icon,
        categoryId: demo.categoryId,
        categoryName: demo.categoryName,
        hook: hooks[demo.slug] || hookFromDesc(demo.desc),
        cover: coverUrl(demo.slug)
      };
    });
  }

  return {
    COVER_BASE: COVER_BASE,
    TOPIC_RELATED: TOPIC_RELATED,
    HOOKS: HOOKS,
    deriveSlug: deriveSlug,
    slugFromHref: slugFromHref,
    coverUrl: coverUrl,
    flattenDemos: flattenDemos,
    buildHeatMap: buildHeatMap,
    hookFromDesc: hookFromDesc,
    selectNextDemos: selectNextDemos
  };
});

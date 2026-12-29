/**
 * home-logic.js — 首页「抽卡探索」纯逻辑（无 DOM，可在浏览器与 Node 中运行）。
 *
 * 浏览器中挂到 window.NFHomeLogic；Node 中通过 module.exports 导出，供
 * components/home-logic.test.js 直接测试。
 */
(function(root) {
  'use strict';

  /**
   * SSR 名单：来自工单给定的 Umami 历史流量前列。
   * 只作为卡面稀有度与抽卡权重，不展示任何虚构的热度/已玩人数。
   */
  var SSR_SLUGS = Object.freeze([
    'wealth-button-paradox',
    'invisible-watermark',
    'dithering',
    'browser-fingerprint',
    'phishing-domain',
    'anchoring-effect',
    'seam-carving',
    'copy-protection',
    'uuid-collision-lab'
  ]);

  /**
   * SR 名单：demos.json 目前没有 featured 字段，这里按「各分类代表作」人工维护。
   * 若后续数据里出现 featured:true / isFeatured:true，也会自动归入 SR（见 rarityForDemo）。
   */
  var SR_SLUGS = Object.freeze([
    // 概率与统计
    'monty-hall-simulator',
    'simpsons-paradox',
    // 赌博与风险
    'kelly-criterion',
    'gamblers-fallacy',
    // 投资与理财
    'compound-interest-calculator',
    'financial-freedom-calculator',
    // 博弈论
    'prisoners-dilemma',
    'braess-paradox',
    // 数学可视化
    'mandelbrot',
    'collatz',
    // 心理与决策
    'stroop-effect',
    'loss-aversion',
    // 趣味工具
    'spend-100-million',
    'tombstone-generator',
    // 技术演示
    'qr-logo',
    'rpc-chain',
    'compression-limit'
  ]);

  /**
   * 首页「历史总榜精选」五张卡（按历史总榜顺序的静态兜底）。
   * 首屏立即使用这五张渲染；后台 /leaderboard 成功后再用真实总榜前 5 覆盖。
   */
  var FEATURED_SLUGS = Object.freeze([
    'wealth-button-paradox',
    'invisible-watermark',
    'dithering',
    'browser-fingerprint',
    'phishing-domain'
  ]);

  /**
   * 全量专属封面（251 个 demo 全部有封面，存 R2 img.996.ninja，不进仓库）。
   * COVER_SLUGS 为有封面的 slug 清单；src 由 COVER_BASE + slug（/ 换 -）拼出。
   * cardPosition 用于 4:5 卡面上部主视觉裁切，catalogPosition 用于目录 16:10 横图裁切，
   * 个别封面在 COVER_POSITIONS 里单独调过，其余用默认值。
   */
  var COVER_BASE = 'https://img.996.ninja/numfeel-covers/';
  var COVER_SLUGS = Object.freeze([
    'right-hand-maze', 'monty-hall-simulator', 'switch-answer-probability', 'coin-flip-probability',
    'poisson-distribution', 'simpsons-paradox', 'counter-intuitive-probability', 'counter-intuitive-probability-2',
    'drug-relapse-dice', 'chicken-leg-problem', 'probability-fraction', 'quantum-random-visualizer',
    'quantum-lottery', 'multiple-choice-cracker', 'game-probability', 'weapon-damage-compare',
    'ehp-affix', 'crit-rate-vs-damage', 'glass-cannon', 'survivor-bias',
    'base-rate-neglect', 'luck-existence', 'coupon-collector', 'benfords-law',
    'queue-theory', 'takeout-peak', 'wisdom-of-crowds', 'parrondo-paradox',
    'matthew-effect', 'law-of-large-numbers', 'lindy-effect', 'bayes-guess',
    'worldcup-simulator', 'rating-inflation', 'sample-inference', 'zipf-law',
    'optimal-stopping', 'penneys-game', 'bin-packing', 'debunked-myths',
    'regression-to-mean', 'random-number-illusion', 'lottery-randomness', 'randomized-response',
    'yibanshang-ev', 'wealth-button-paradox', 'ten-bets', 'musk-wealth-burner',
    'be-the-house', 'gamblers-fallacy', 'gambler-ruin', 'gambler-ruin-positive',
    'why-gamblers-lose', 'gambling-relapse', 'kelly-criterion', 'martingale-simulator',
    'doubling-box', 'lottery-winner-bankruptcy', 'debt-payoff-bill', 'subscription-ownership',
    'compound-interest-calculator', 'compound-power', 'fund-dca-simulator', 'trading-strategy-simulator',
    'stock-trading-difficulty', 'financial-risk-simulator', 'financial-freedom-calculator', 'save-million-calculator',
    'salary-vs-growth', 'winners-curse', 'subscription-audit', 'full-reduction',
    'retirement-gap', 'mortgage-30-years', 'primitive-accumulation', 'frequent-trading-death',
    'ubisoft-decline', 'gomoku-fog', 'game-currencies', 'prisoners-dilemma',
    'tian-ji-horse-racing', 'game-theory-life', 'braess-paradox', 'boba-clustering',
    'nim-game', 'black-white-stones', 'newcomb-paradox', 'cosmic-reaper',
    'winning-strategy', 'lanchester-law', 'tesseract', 'euler-formula',
    'exponential-growth', 'data-size-visualizer', 'pi-birthday', 'pi-contains',
    'ab-equation-overkill', 'poincare-recurrence', 'earth-rope-puzzle', 'collatz',
    'game-of-life', 'mandelbrot', 'newton-fractal', 'penrose-tiling',
    'fourier-transform', 'quaternary-system', 'conjunction-fallacy', 'tattoo-signal',
    'predict-100ms', 'loss-aversion', '200w-vs-2yi', 'education-signaling',
    'placebo-buttons', 'doomsday-button', 'ship-of-theseus', 'attention-challenge',
    'memory-challenge', 'true-self-test', 'reinforcement-schedules', 'anchoring-effect',
    'stroop-effect', 'devil-deal', 'barnum-blind-test', 'time-perception',
    'choice-overload', 'veil-of-ignorance', 'framing-effect', 'sorites-paradox',
    'iq-matrix-test', 'one-kb-letter', 'iowa-gambling-task', 'spend-100-million',
    'tombstone-generator', 'christmas-hat', 'face-score', 'word-cloud',
    'commute-cost', 'inception-maze', 'infinite-monkey', 'dialup-download',
    'brutalism-lab', 'zhihu-marry-choice', 'eim1-daughter', 'shence-96mb',
    'qr-logo', 'borderline-traffic-lab', 'uuid-collision-lab', 'jni-boundary-lab',
    'amdahls-law', 'notification-lab', 'ocr-evasion-lab', 'rpc-chain',
    'java-agent-lab', 'crud-race', 'k8s-controllers', 'compression-limit',
    'zhihu-analyzer', 'html-in-canvas', 'game-size-lab', 'opus5-prompt-leak',
    'fast-inverse-sqrt', 'dsstore-lab', 'miller-rabin', 'ecb-penguin',
    'visual-cryptography', 'quantum-random', 'pi-as-random-source', 'brain-compute',
    'password-pwned-check', 'mock-data', 'sync-async-demo', 'chinese-names',
    'jquery-20-years', 'scaling-law', 'tech-hype-cycle', 'ipv8-lab',
    'ai-tools-value', 'invisible-watermark', 'document-steganography', 'image-retro-lab',
    'dithering', 'browser-fingerprint', 'phishing-domain', 'social-engineering',
    'qr-hijack', 'avatar-risk-lab', 'qr-file-transfer/sender', 'file-encrypt',
    'clipboard-spy', 'exif-leak', 'captcha-lab', 'cascade-failure',
    'password-strength', 'hash-crack-race', 'deepfake-challenge', 'goose-vs-duck',
    'tracking-heatmap', 'seckill-lab', 'dark-pattern-atlas', 'p2p-spy',
    'html-vs-markdown', 'copy-protection', 'screenshot-guard', 'bloom-filter',
    'differential-privacy-lab', 'cipher-crack', 'merkle-tree', 'homomorphic-encryption',
    'millionaire-problem', 'sri-checker', 'filter-bubble', 'genetic-hello',
    'markdown-selfcontained', 'pseudo-element-magic', 'websocket-transport', 'idle-heartbeat',
    'pwa-capability-lab', 'http-binary-vs-text', 'rest-vs-graphql', 'multipart-form-data',
    'cors-lab', 'offline-storage-lab', 'sqlite-lab', 'sqlite-vs-grep',
    'filesystem-is-database', 'reed-solomon', 'gps-time', 'dns-resolve',
    'canvas-vs-html', 'color-standard-17', 'bug-dependency', 'game-size-analysis',
    'dna-storage', 'crop-residue-lab', 'jbig2-swap-lab', 'seam-carving',
    'fractal-compression', 'jpeg2000', 'luhn-lab', 'arnold-cat',
    'cipher-ambiguity', 'diffie-hellman', 'keystroke-fingerprint', 'java-memory',
    'yaml-minefield', 'sql-turing-lab', 'sqlite-rag-lab', 'zhihu-dynamic-avatar',
    'hyperloglog-lab', 'therac25-race', 'qr-max'
  ]);
  var COVER_SLUG_SET = {};
  COVER_SLUGS.forEach(function(slug) { COVER_SLUG_SET[slug] = true; });
  var COVER_POSITIONS = Object.freeze({
    'invisible-watermark': Object.freeze({ cardPosition: '50% 14%' }),
    'dithering': Object.freeze({ catalogPosition: '50% 32%' }),
    'right-hand-maze': Object.freeze({ cardPosition: '50% 14%' }),
    'monty-hall-simulator': Object.freeze({ catalogPosition: '50% 32%' }),
    'switch-answer-probability': Object.freeze({ catalogPosition: '50% 34%' })
  });

  /** 抽卡权重：SSR/SR 略高于 R，但不至于让 R 绝迹。 */
  var RARITY_WEIGHTS = Object.freeze({ SSR: 3, SR: 2, R: 1 });

  var RARITY_RANK = Object.freeze({ R: 1, SR: 2, SSR: 3 });

  /**
   * 从 demo href 推导 slug（与 header.js / promo.js 的 slug 规则一致）。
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
   * 数据里是否把该 demo 标成精选（兼容常见的几种字段写法）。
   * @param {Object} demo demos.json 里的单个条目
   * @returns {boolean}
   */
  function isFeaturedDemo(demo) {
    if (!demo || typeof demo !== 'object') {
      return false;
    }
    var flag = demo.featured;
    return flag === true || flag === 1 || flag === 'true' || flag === 'featured' ||
      demo.isFeatured === true;
  }

  /**
   * 计算单个 demo 的稀有度：SSR 名单 > 数据精选 / SR 名单 > R。
   * @param {Object} demo demo 条目
   * @param {string} [slug] 已推导的 slug（可选）
   * @returns {'SSR'|'SR'|'R'}
   */
  function rarityForDemo(demo, slug) {
    var key = typeof slug === 'string' ? slug : slugFromHref(demo && demo.href);
    if (SSR_SLUGS.indexOf(key) !== -1) {
      return 'SSR';
    }
    if (isFeaturedDemo(demo) || SR_SLUGS.indexOf(key) !== -1) {
      return 'SR';
    }
    return 'R';
  }

  /**
   * 把按分类组织的 demos.json 扁平化为带稀有度与分类信息的卡片数组。
   * 不修改传入的数据。
   * @param {Object} data demos.json 解析结果
   * @returns {Array<Object>}
   */
  function flattenDemos(data) {
    var result = [];
    if (!data || !Array.isArray(data.categories)) {
      return result;
    }
    var orderIndex = 0;
    data.categories.forEach(function(category, categoryIndex) {
      var demos = Array.isArray(category.demos) ? category.demos : [];
      demos.forEach(function(demo) {
        if (!demo || !demo.href) {
          return;
        }
        var slug = slugFromHref(demo.href);
        var item = {
          slug: slug,
          href: demo.href,
          title: demo.title || '',
          desc: demo.desc || '',
          icon: demo.icon || 'ti-sparkles',
          categoryId: category.id,
          categoryName: category.name || category.id,
          categoryIcon: category.icon || 'ti-apps',
          categoryIndex: categoryIndex,
          rarity: rarityForDemo(demo, slug),
          orderIndex: orderIndex,
          searchText: [
            demo.title || '',
            demo.desc || '',
            category.name || '',
            slug
          ].join(' ').toLowerCase()
        };
        // 为可选的「最新」排序保留原始日期字段（当前 demos.json 没有该字段）。
        var rawDate = demo.date || demo.addedAt || demo.createdAt || demo.publishedAt;
        if (rawDate) {
          item.date = rawDate;
          var parsed = Date.parse(rawDate);
          item.timestamp = isNaN(parsed) ? null : parsed;
        }
        result.push(item);
        orderIndex += 1;
      });
    });
    return result;
  }

  /**
   * 统计卡片总数与主题数（分类为空时也按分类条数算主题）。
   * @param {Array<Object>} demos 扁平化后的 demo
   * @param {Array<Object>} categories demos.json 的分类
   * @returns {{total:number, categoryCount:number}}
   */
  function countStats(demos, categories) {
    var total = Array.isArray(demos) ? demos.length : 0;
    var catCount = Array.isArray(categories) ? categories.length : 0;
    return { total: total, categoryCount: catCount };
  }

  /**
   * 32 位 FNV-1a 字符串哈希（用于日期种子与可选洗牌）。
   * @param {string} input 输入字符串
   * @returns {number} 非负整数
   */
  function hashString(input) {
    var str = String(input == null ? '' : input);
    var hash = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      // 32 位 FNV 乘法用 Math.imul，避免浮点数精度丢失
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash >>> 0;
  }

  /**
   * 站点「同一天」的日期 key（按 Asia/Shanghai 计算，保证同一天所有访客一致）。
   * @param {Date|string} [date] 日期对象或已有 key
   * @returns {string} YYYY-MM-DD
   */
  function dateKey(date) {
    if (typeof date === 'string' && date) {
      return date;
    }
    var d = date instanceof Date ? date : new Date();
    try {
      // en-CA 输出 YYYY-MM-DD；固定站点时区，避免跨时区访客看到不同推荐。
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
    } catch (e) {
      var y = d.getFullYear();
      var m = String(d.getMonth() + 1).padStart(2, '0');
      var day = String(d.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + day;
    }
  }

  /**
   * 按排序模式返回新数组（不修改原数组）。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {'default'|'hot'|'latest'|'random'} [mode] 排序模式
   * @param {Function} [rng] 随机函数（random 模式与测试使用）
   * @returns {Array<Object>}
   */
  function sortDemos(demos, mode, rng) {
    var list = Array.isArray(demos) ? demos.slice() : [];
    var random = typeof rng === 'function' ? rng : Math.random;

    if (mode === 'hot') {
      return list.sort(function(a, b) {
        var rankDiff = (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        if (rankDiff !== 0) return rankDiff;
        var orderA = rarityOrder(a);
        var orderB = rarityOrder(b);
        if (orderA !== orderB) return orderA - orderB;
        return a.orderIndex - b.orderIndex;
      });
    }

    if (mode === 'latest') {
      return list.sort(function(a, b) {
        var ta = typeof a.timestamp === 'number' ? a.timestamp : -Infinity;
        var tb = typeof b.timestamp === 'number' ? b.timestamp : -Infinity;
        if (tb !== ta) return tb - ta;
        return a.orderIndex - b.orderIndex;
      });
    }

    if (mode === 'random') {
      // Fisher-Yates，保证每种排列等概率；可传入固定 rng 复现。
      for (var i = list.length - 1; i > 0; i--) {
        var j = Math.floor(random() * (i + 1));
        var tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
      return list;
    }

    return list.sort(function(a, b) {
      return a.orderIndex - b.orderIndex;
    });
  }

  /**
   * 稀有度名单序：SSR 按 SSR_SLUGS 顺序，SR 按 SR_SLUGS 顺序，其余按原始顺序。
   * @param {Object} demo 扁平化 demo
   * @returns {number}
   */
  function rarityOrder(demo) {
    if (demo.rarity === 'SSR') {
      var si = SSR_SLUGS.indexOf(demo.slug);
      return si === -1 ? 999 + demo.orderIndex : si;
    }
    if (demo.rarity === 'SR') {
      var sri = SR_SLUGS.indexOf(demo.slug);
      return sri === -1 ? 999 + demo.orderIndex : sri;
    }
    return demo.orderIndex;
  }

  /**
   * 数据里是否有可用的发布日期字段（用于决定是否展示「最新」排序）。
   * @param {Array<Object>} demos 扁平化 demo
   * @returns {boolean}
   */
  function hasDateData(demos) {
    return Array.isArray(demos) && demos.some(function(d) {
      return typeof d.timestamp === 'number';
    });
  }

  /**
   * 查询某个 demo 是否有专属封面。
   * @param {string} slug demo slug
   * @returns {{src:string, cardPosition:string, catalogPosition:string}|null}
   */
  function getDemoCover(slug) {
    var key = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
    if (!key || !Object.prototype.hasOwnProperty.call(COVER_SLUG_SET, key)) {
      return null;
    }
    var pos = COVER_POSITIONS[key] || {};
    return {
      src: COVER_BASE + key.replace(/\//g, '-') + '.webp',
      cardPosition: pos.cardPosition || '50% 12%',
      catalogPosition: pos.catalogPosition || '50% 30%'
    };
  }

  /**
   * 按给定 slug 顺序取出存在的精选 demo；缺省使用静态兜底五张。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {Array<string>} [slugs] 精选 slug 顺序
   * @returns {Array<Object>}
   */
  function getFeaturedDemos(demos, slugs) {
    if (!Array.isArray(demos) || demos.length === 0) {
      return [];
    }
    var wanted = Array.isArray(slugs) && slugs.length ? slugs : FEATURED_SLUGS;
    var bySlug = {};
    demos.forEach(function(demo) {
      if (demo && demo.slug) bySlug[demo.slug] = demo;
    });
    var result = [];
    var seen = {};
    wanted.forEach(function(slug) {
      if (slug && !seen[slug] && bySlug[slug]) {
        seen[slug] = true;
        result.push(bySlug[slug]);
      }
    });
    return result;
  }

  /**
   * 从精选池按日期确定性选取中央卡（同一天所有访客一致）。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {Date|string} [date] 日期（默认当前站点日期）
   * @param {Array<string>} [slugs] 精选 slug 顺序
   * @returns {Object|null}
   */
  function pickFeaturedCenter(demos, date, slugs) {
    var pool = getFeaturedDemos(demos, slugs);
    if (pool.length === 0) {
      return null;
    }
    var key = dateKey(date);
    var index = hashString('numfeel-featured:' + key) % pool.length;
    return pool[index];
  }

  /**
   * 精选卡组的循环相邻卡：左右各返回最多 2 张（由近到远），首尾相接。
   * 不含当前卡，且左右两侧互不重复；卡池不足时自动少给。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {string} currentSlug 当前中央卡 slug
   * @param {Array<string>} [slugs] 精选 slug 顺序
   * @returns {{left:Array<Object>, right:Array<Object>}}
   */
  function getFeaturedNeighbors(demos, currentSlug, slugs) {
    var pool = getFeaturedDemos(demos, slugs);
    var result = { left: [], right: [] };
    if (pool.length < 2) {
      return result;
    }
    var idx = -1;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i].slug === currentSlug) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      return result;
    }
    var seen = {};
    seen[currentSlug] = true;
    var count = pool.length;
    for (var step = 1; step <= 2; step++) {
      var left = pool[((idx - step) % count + count) % count];
      if (left && !seen[left.slug]) {
        result.left.push(left);
        seen[left.slug] = true;
      }
      var right = pool[(idx + step) % count];
      if (right && !seen[right.slug]) {
        result.right.push(right);
        seen[right.slug] = true;
      }
    }
    return result;
  }

  /**
   * 今日推荐：以日期为种子，从 SSR/SR 精选池里确定性选取（池空时回落全部）。
   * 同一天、同一份数据下所有人结果一致。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {Date|string} [date] 日期（默认当前站点日期）
   * @returns {Object|null}
   */
  function pickDailyRecommendation(demos, date) {
    if (!Array.isArray(demos) || demos.length === 0) {
      return null;
    }
    var ordered = sortDemos(demos, 'hot');
    var curated = ordered.filter(function(d) {
      return d.rarity === 'SSR' || d.rarity === 'SR';
    });
    var pool = curated.length ? curated : ordered;
    var key = dateKey(date);
    var index = hashString('numfeel-daily:' + key) % pool.length;
    return pool[index];
  }

  /**
   * 当前卡的相邻推荐（扇形两侧各 count 张）：在「稀有度+名单序」的卡序里取前后邻卡。
   * 结果不含当前卡且互不重复；卡池不足时自动少给。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {string} currentSlug 当前中央卡 slug
   * @param {number} [count=2] 每侧数量
   * @returns {{left:Array<Object>, right:Array<Object>}}
   */
  function getNeighborRecommendations(demos, currentSlug, count) {
    var perSide = typeof count === 'number' && count > 0 ? Math.floor(count) : 2;
    var ordered = sortDemos(demos, 'hot');
    var n = ordered.length;
    var result = { left: [], right: [] };
    if (n === 0) {
      return result;
    }
    var idx = -1;
    for (var i = 0; i < n; i++) {
      if (ordered[i].slug === currentSlug) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      return result;
    }
    var seen = {};
    seen[currentSlug] = true;
    for (var step = 1; step <= perSide; step++) {
      var left = ordered[(idx - step + n * step) % n];
      if (left && !seen[left.slug]) {
        result.left.push(left);
        seen[left.slug] = true;
      }
      var right = ordered[(idx + step) % n];
      if (right && !seen[right.slug]) {
        result.right.push(right);
        seen[right.slug] = true;
      }
    }
    return result;
  }

  /**
   * 为「随机洗牌」生成一次性的稳定排序表（slug → 排名）。
   * 只要不重新调用，后续过滤/搜索都不会改变已洗好的相对顺序。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {Function} [rng] 随机函数（返回 [0,1)）
   * @returns {Object<string, number>} slug 到排名的映射
   */
  function createShuffleRanks(demos, rng) {
    var shuffled = sortDemos(demos, 'random', rng);
    var ranks = {};
    shuffled.forEach(function(demo, index) {
      if (demo && demo.slug) {
        ranks[demo.slug] = index;
      }
    });
    return ranks;
  }

  /**
   * 按预先洗好的排名表排序（不修改原数组）；未在排名表中的卡回落到原顺序。
   * @param {Array<Object>} demos 待排序的 demo（通常是搜索/分类过滤后的子集）
   * @param {Object<string, number>} ranks createShuffleRanks 生成或维护的排名表
   * @returns {Array<Object>}
   */
  function sortDemosByRanks(demos, ranks) {
    var list = Array.isArray(demos) ? demos.slice() : [];
    var map = ranks && typeof ranks === 'object' ? ranks : {};
    return list.sort(function(a, b) {
      var aHas = Object.prototype.hasOwnProperty.call(map, a.slug);
      var bHas = Object.prototype.hasOwnProperty.call(map, b.slug);
      var ra = aHas ? map[a.slug] : Number.MAX_SAFE_INTEGER;
      var rb = bHas ? map[b.slug] : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return (a.orderIndex || 0) - (b.orderIndex || 0);
    });
  }

  /**
   * 根据最近 120ms 的指针样本估算横向速度（像素/毫秒）。
   * 松手时应把松手时刻也作为样本追加进去，停顿后再松手会因超过时间窗口而得到 0，
   * 避免继续沿用停顿前的过期速度误判轻扫。
   * @param {Array<{x:number, t:number}>} samples 按时间升序的指针样本
   * @returns {number}
   */
  function computeSwipeVelocityX(samples) {
    if (!Array.isArray(samples) || samples.length < 2) {
      return 0;
    }
    var last = samples[samples.length - 1];
    if (!last || !isFinite(last.x) || !isFinite(last.t)) {
      return 0;
    }
    var first = last;
    for (var i = samples.length - 2; i >= 0; i--) {
      var sample = samples[i];
      if (!sample || !isFinite(sample.x) || !isFinite(sample.t)) {
        continue;
      }
      if (sample.t <= last.t && last.t - sample.t <= 120) {
        first = sample;
      } else {
        break;
      }
    }
    var dt = last.t - first.t;
    if (dt <= 0) {
      return 0;
    }
    return (last.x - first.x) / dt;
  }

  /**
   * 判断一次横向拖拽是否应该切换卡片。
   * 约定：dx > 0（向右滑）返回 'prev'，dx < 0（向左滑）返回 'next'。
   * 既支持「拖过距离阈值」，也支持「短距离快速轻扫」。
   * @param {{dx:number, dy?:number, vx?:number, cardWidth?:number}} gesture 手势数据（dx 像素、vx 像素/毫秒）
   * @param {{minDistance?:number, distanceRatio?:number, minVelocity?:number, minFlickDistance?:number, verticalDominance?:number}} [options]
   * @returns {'prev'|'next'|null}
   */
  function resolveSwipeDirection(gesture, options) {
    if (!gesture || typeof gesture !== 'object') {
      return null;
    }
    var dx = Number(gesture.dx);
    var dy = Number(gesture.dy) || 0;
    var vx = Number(gesture.vx) || 0;
    var cardWidth = Number(gesture.cardWidth) > 0 ? Number(gesture.cardWidth) : 300;
    if (!isFinite(dx) || !isFinite(dy) || !isFinite(vx)) {
      return null;
    }
    var absX = Math.abs(dx);
    var absY = Math.abs(dy);
    if (absX < 1) {
      return null;
    }
    var opts = options || {};
    var verticalDominance = typeof opts.verticalDominance === 'number' && opts.verticalDominance > 0
      ? opts.verticalDominance
      : 0.9;
    if (absY > absX * verticalDominance) {
      return null;
    }
    var distanceRatio = typeof opts.distanceRatio === 'number' && opts.distanceRatio > 0
      ? opts.distanceRatio
      : 0.16;
    var minDistance = typeof opts.minDistance === 'number' && opts.minDistance >= 0
      ? opts.minDistance
      : Math.max(36, cardWidth * distanceRatio);
    var minVelocity = typeof opts.minVelocity === 'number' && opts.minVelocity >= 0
      ? opts.minVelocity
      : 0.45;
    var minFlickDistance = typeof opts.minFlickDistance === 'number' && opts.minFlickDistance >= 0
      ? opts.minFlickDistance
      : 16;
    var movedEnough = absX >= minDistance;
    var flicked = Math.abs(vx) >= minVelocity && absX >= minFlickDistance && vx * dx > 0;
    if (!movedEnough && !flicked) {
      return null;
    }
    return dx > 0 ? 'prev' : 'next';
  }

  /**
   * 拖拽位移阻尼：对应方向有相邻卡时 1:1 跟手；已经到边缘时施加橡皮筋阻尼。
   * @param {number} dx 手指/鼠标的横向位移（像素）
   * @param {boolean} hasPrev 左侧是否有相邻卡（dx > 0 时可用）
   * @param {boolean} hasNext 右侧是否有相邻卡（dx < 0 时可用）
   * @param {number} [cardWidth=300] 卡片宽度（用于决定阻尼上限）
   * @returns {number}
   */
  function clampDragOffset(dx, hasPrev, hasNext, cardWidth) {
    var value = Number(dx);
    if (!isFinite(value) || value === 0) {
      return 0;
    }
    var canMove = value > 0 ? !!hasPrev : !!hasNext;
    if (canMove) {
      return value;
    }
    var width = Number(cardWidth) > 0 ? Number(cardWidth) : 300;
    var limit = width * 0.34;
    var distance = Math.abs(value);
    var resisted = limit * (1 - Math.exp(-distance / limit));
    return value > 0 ? resisted : -resisted;
  }

  /**
   * 按稀有度权重抽一张卡；可排除上一张（避免连续抽到同一张）。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {Function} [rng] 随机函数（返回 [0,1)）
   * @param {string|null} [excludeSlug] 不希望抽到的 slug（通常是当前中央卡）
   * @returns {Object|null}
   */
  function weightedPick(demos, rng, excludeSlug) {
    if (!Array.isArray(demos) || demos.length === 0) {
      return null;
    }
    var random = typeof rng === 'function' ? rng : Math.random;
    var pool = demos.filter(function(d) {
      return d.slug !== excludeSlug;
    });
    if (pool.length === 0) {
      pool = demos.slice();
    }
    var totalWeight = 0;
    var weights = pool.map(function(d) {
      var w = RARITY_WEIGHTS[d.rarity] || 1;
      totalWeight += w;
      return w;
    });
    var target = random() * totalWeight;
    if (!(target >= 0) || target >= totalWeight) {
      target = 0;
    }
    var acc = 0;
    for (var i = 0; i < pool.length; i++) {
      acc += weights[i];
      if (target < acc) {
        return pool[i];
      }
    }
    return pool[pool.length - 1];
  }

  /**
   * 搜索 + 分类过滤（可组合）。关键词按空白拆词，全部命中才保留。
   * @param {Array<Object>} demos 扁平化 demo
   * @param {{categoryId?:string, query?:string}} [options] 过滤条件
   * @returns {Array<Object>}
   */
  function filterDemos(demos, options) {
    var opts = options || {};
    var categoryId = opts.categoryId || 'all';
    var query = String(opts.query || '').trim().toLowerCase();
    var terms = query ? query.split(/\s+/).filter(Boolean) : [];
    if (!Array.isArray(demos)) {
      return [];
    }
    return demos.filter(function(demo) {
      if (categoryId !== 'all' && demo.categoryId !== categoryId) {
        return false;
      }
      if (terms.length === 0) {
        return true;
      }
      return terms.every(function(term) {
        return demo.searchText.indexOf(term) !== -1;
      });
    });
  }

  /**
   * 按 demos.json 的分类顺序把卡片分组（保持组内已排序顺序）。
   * @param {Array<Object>} demos 已筛选/排序的 demo
   * @param {Array<Object>} categories demos.json 分类
   * @returns {Array<Object>} [{id,name,icon,demos}]
   */
  function groupDemosByCategory(demos, categories) {
    var buckets = {};
    (Array.isArray(demos) ? demos : []).forEach(function(demo) {
      if (!buckets[demo.categoryId]) buckets[demo.categoryId] = [];
      buckets[demo.categoryId].push(demo);
    });
    var groups = [];
    (Array.isArray(categories) ? categories : []).forEach(function(cat) {
      var list = buckets[cat.id] || [];
      if (list.length > 0) {
        groups.push({
          id: cat.id,
          name: cat.name,
          icon: cat.icon,
          demos: list
        });
      }
    });
    return groups;
  }

  /**
   * 解析 localStorage 里的已玩记录，容错字符串数组、对象数组与异常 JSON。
   * @param {string|null} raw 原始字符串
   * @returns {Array<{slug:string, at:number}>} 按时间倒序
   */
  function parsePlayed(raw) {
    if (!raw) {
      return [];
    }
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(parsed)) {
      return [];
    }
    var bySlug = {};
    parsed.forEach(function(entry) {
      var slug = '';
      var at = 0;
      if (typeof entry === 'string') {
        slug = entry;
      } else if (entry && typeof entry === 'object' && typeof entry.slug === 'string') {
        slug = entry.slug;
        at = typeof entry.at === 'number' && isFinite(entry.at) ? entry.at : 0;
      }
      slug = slug.trim().toLowerCase();
      if (!slug) {
        return;
      }
      if (!bySlug[slug] || at > bySlug[slug].at) {
        bySlug[slug] = { slug: slug, at: at };
      }
    });
    return Object.keys(bySlug).map(function(key) {
      return bySlug[key];
    }).sort(function(a, b) {
      return b.at - a.at;
    });
  }

  /**
   * 记录一次已玩：把 slug 移到最前并更新时间戳。
   * @param {Array<{slug:string, at:number}>} list 现有记录
   * @param {string} slug demo slug
   * @param {number} [at] 时间戳
   * @returns {Array<{slug:string, at:number}>} 新数组
   */
  function markPlayed(list, slug, at) {
    var key = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
    var existing = Array.isArray(list) ? list : [];
    if (!key) {
      return existing.slice();
    }
    var stamp = typeof at === 'number' && isFinite(at) ? at : Date.now();
    var next = existing.filter(function(item) {
      return item && item.slug !== key;
    }).map(function(item) {
      return { slug: item.slug, at: item.at };
    });
    next.unshift({ slug: key, at: stamp });
    return next;
  }

  /**
   * 最近玩过的卡（按时间倒序截取）。
   * @param {Array<{slug:string, at:number}>} list 已玩记录
   * @param {number} [limit=5] 数量上限
   * @returns {Array<{slug:string, at:number}>}
   */
  function recentPlayed(list, limit) {
    var max = typeof limit === 'number' && limit >= 0 ? Math.floor(limit) : 5;
    return (Array.isArray(list) ? list : []).slice().sort(function(a, b) {
      return (b.at || 0) - (a.at || 0);
    }).slice(0, max);
  }

  /**
   * 把文本按关键词切成高亮片段（不生成 HTML，避免注入）。
   * @param {string} text 原文
   * @param {string} query 关键词
   * @returns {Array<{text:string, match:boolean}>}
   */
  function splitHighlight(text, query) {
    var source = String(text == null ? '' : text);
    var q = String(query == null ? '' : query).trim();
    if (!q) {
      return [{ text: source, match: false }];
    }
    var terms = q.split(/\s+/).filter(Boolean).map(function(term) {
      return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    if (terms.length === 0) {
      return [{ text: source, match: false }];
    }
    var re = new RegExp('(' + terms.join('|') + ')', 'gi');
    var parts = [];
    var lastIndex = 0;
    var match;
    while ((match = re.exec(source)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ text: source.slice(lastIndex, match.index), match: false });
      }
      parts.push({ text: match[0], match: true });
      lastIndex = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex += 1;
    }
    if (lastIndex < source.length) {
      parts.push({ text: source.slice(lastIndex), match: false });
    }
    return parts.length ? parts : [{ text: source, match: false }];
  }

  var api = {
    SSR_SLUGS: SSR_SLUGS,
    SR_SLUGS: SR_SLUGS,
    FEATURED_SLUGS: FEATURED_SLUGS,
    COVER_BASE: COVER_BASE,
    COVER_SLUGS: COVER_SLUGS,
    RARITY_WEIGHTS: RARITY_WEIGHTS,
    RARITY_RANK: RARITY_RANK,
    slugFromHref: slugFromHref,
    isFeaturedDemo: isFeaturedDemo,
    rarityForDemo: rarityForDemo,
    flattenDemos: flattenDemos,
    countStats: countStats,
    hashString: hashString,
    dateKey: dateKey,
    sortDemos: sortDemos,
    createShuffleRanks: createShuffleRanks,
    sortDemosByRanks: sortDemosByRanks,
    computeSwipeVelocityX: computeSwipeVelocityX,
    resolveSwipeDirection: resolveSwipeDirection,
    clampDragOffset: clampDragOffset,
    hasDateData: hasDateData,
    getDemoCover: getDemoCover,
    getFeaturedDemos: getFeaturedDemos,
    pickFeaturedCenter: pickFeaturedCenter,
    getFeaturedNeighbors: getFeaturedNeighbors,
    pickDailyRecommendation: pickDailyRecommendation,
    getNeighborRecommendations: getNeighborRecommendations,
    weightedPick: weightedPick,
    filterDemos: filterDemos,
    groupDemosByCategory: groupDemosByCategory,
    parsePlayed: parsePlayed,
    markPlayed: markPlayed,
    recentPlayed: recentPlayed,
    splitHighlight: splitHighlight
  };

  root.NFHomeLogic = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

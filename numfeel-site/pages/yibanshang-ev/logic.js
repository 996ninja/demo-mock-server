/**
 * 一番赏期望值计算器 · 纯逻辑层
 *
 * 不操作 DOM、不发起网络请求；浏览器通过 window.YibanshangEv 使用，
 * Node 测试通过 require 加载。
 *
 * 口径说明：
 * - Last 赏为「最后一张赠」，不计入常规奖券张数与单抽期望，只在包尾时计入一次。
 * - 单抽期望按常规奖池（A–J）计算；参考价是商家标价，真实估值是可变现价值。
 * - 划算阈值沿用题设模型：假设「鼠标以上」大奖（A–H）都还在，
 *   其余剩余券按最低档数据线（J 赏真实估值）作底价，不含 Last 赏。
 */
(function (root) {
  'use strict';

  /** 默认票价（元/张） */
  const DEFAULT_PRICE = 200;

  /** 默认剩余张数（整箱 9999 张） */
  const DEFAULT_REMAINING = 9999;

  /** 默认 Last 赏真实估值 */
  const DEFAULT_LAST_VALUE = 16000;

  /** 默认 Last 赏参考价 */
  const DEFAULT_LAST_REF_PRICE = 20499;

  /** 收整箱单次上限（张） */
  const DEFAULT_BUYOUT_CAP = 200;

  /** 模拟抽奖默认剩余张数（对应 B 站截图里的 9983 / 9999 张） */
  const DEFAULT_SIM_REMAINING = 9983;

  /** 默认 Last 赏奖品（最后一张额外赠送，不占常规奖券） */
  const DEFAULT_LAST_PRIZE = Object.freeze({
    level: 'Last',
    name: '预售 iPhone',
    refPrice: DEFAULT_LAST_REF_PRICE,
    realValue: DEFAULT_LAST_VALUE,
    role: 'last'
  });

  /** 默认奖池：A–J 共 9999 张常规奖券（Last 赏为额外赠品，不计入） */
  const DEFAULT_PRIZES = [
    { level: 'A', name: 'Mac Studio', count: 1, refPrice: 49999, realValue: 45000, role: 'grand' },
    { level: 'B', name: '罗技鼠标', count: 1, refPrice: 1499, realValue: 1100, role: 'mouse' },
    { level: 'C-H', name: 'GPW4 鼠标', count: 6, refPrice: 899, realValue: 650, role: 'mouse' },
    { level: 'I', name: 'Type-C 线', count: 300, refPrice: 400, realValue: 40, role: 'cable' },
    { level: 'J', name: 'Type-C 线', count: 9691, refPrice: 200, realValue: 15, role: 'cable' }
  ];

  /** 默认案例参数 */
  const DEFAULT_CONFIG = Object.freeze({
    price: DEFAULT_PRICE,
    remaining: DEFAULT_REMAINING,
    grandPresent: true,
    lastValue: DEFAULT_LAST_VALUE,
    lastRefPrice: DEFAULT_LAST_REF_PRICE,
    buyoutCap: DEFAULT_BUYOUT_CAP
  });

  /**
   * 复制默认奖池，避免调用方修改内置常量。
   * @returns {Array<object>} 默认奖池行的副本
   */
  function cloneDefaultPrizes() {
    return DEFAULT_PRIZES.map((row) => ({ ...row }));
  }

  /**
   * 安全转数字，非有限值回退。
   * @param {*} value 原始值
   * @param {number} [fallback=0] 回退值
   * @returns {number} 有限数字
   */
  function toFinite(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  /**
   * 非负数值。
   * @param {*} value 原始值
   * @returns {number} 非负有限数字
   */
  function nonNegative(value) {
    return Math.max(0, toFinite(value, 0));
  }

  /**
   * 单行张数（非负整数）。
   * @param {object} row 奖品行
   * @returns {number} 张数
   */
  function rowCount(row) {
    if (!row) return 0;
    return Math.floor(nonNegative(row.count));
  }

  /**
   * 识别奖品行类别：grand（A 赏）、mouse（鼠标档）、cable（数据线）。
   * 显式 role 优先；用户新增行按奖级/名称文本推断。
   * @param {object} row 奖品行
   * @returns {'grand'|'mouse'|'cable'} 类别
   */
  function getRowRole(row) {
    if (!row) return 'cable';
    if (row.role === 'grand' || row.role === 'mouse' || row.role === 'cable') {
      return row.role;
    }
    const level = String(row.level == null ? '' : row.level).trim();
    const text = level + ' ' + String(row.name == null ? '' : row.name);
    if (/线|cable|type[-\s]?c/i.test(text)) return 'cable';
    if (/^a(?:\s*赏)?$/i.test(level) || /^a\b/i.test(level) || /mac\s*studio/i.test(text)) return 'grand';
    return 'mouse';
  }

  /**
   * 奖池总张数（常规奖券，不含 Last 赏）。
   * @param {Array<object>} prizes 奖池
   * @returns {number} 总张数
   */
  function totalCards(prizes) {
    if (!Array.isArray(prizes)) return 0;
    return prizes.reduce((sum, row) => sum + rowCount(row), 0);
  }

  /**
   * 奖池总估值。
   * @param {Array<object>} prizes 奖池
   * @param {'refPrice'|'realValue'} [field='realValue'] 取值字段
   * @returns {number} 总估值
   */
  function totalValue(prizes, field) {
    if (!Array.isArray(prizes)) return 0;
    const key = field === 'refPrice' ? 'refPrice' : 'realValue';
    return prizes.reduce((sum, row) => sum + rowCount(row) * nonNegative(row && row[key]), 0);
  }

  /**
   * 单抽期望（按参考价与真实估值）。
   * @param {Array<object>} prizes 奖池
   * @returns {{total:number,totalRef:number,totalReal:number,ref:number,real:number,ratio:number}} 期望结果
   */
  function calcExpectations(prizes) {
    const total = totalCards(prizes);
    const totalRef = totalValue(prizes, 'refPrice');
    const totalReal = totalValue(prizes, 'realValue');
    const ref = total > 0 ? totalRef / total : 0;
    const real = total > 0 ? totalReal / total : 0;
    const ratio = real > 0 ? ref / real : 0;
    return { total, totalRef, totalReal, ref, real, ratio };
  }

  /**
   * 整箱单抽概率：数据线、鼠标以上、A 赏。
   * @param {Array<object>} prizes 奖池
   * @returns {{total:number,counts:{cable:number,mousePlus:number,grand:number},cable:number,mousePlus:number,grand:number}} 概率结果
   */
  function calcDrawProbabilities(prizes) {
    const total = totalCards(prizes);
    const counts = { cable: 0, mousePlus: 0, grand: 0 };
    if (Array.isArray(prizes)) {
      prizes.forEach((row) => {
        const count = rowCount(row);
        if (count === 0) return;
        const role = getRowRole(row);
        if (role === 'cable') {
          counts.cable += count;
        } else {
          counts.mousePlus += count;
          if (role === 'grand') counts.grand += count;
        }
      });
    }
    return {
      total,
      counts,
      cable: total > 0 ? counts.cable / total : 0,
      mousePlus: total > 0 ? counts.mousePlus / total : 0,
      grand: total > 0 ? counts.grand / total : 0
    };
  }

  /**
   * 汇总「鼠标以上」大奖（A 赏 + 鼠标档）的数量与真实估值。
   * @param {Array<object>} prizes 奖池
   * @param {boolean} [includeGrand=true] 是否计入 A 赏
   * @returns {{count:number,value:number}} 大奖汇总
   */
  function getPremiumStats(prizes, includeGrand) {
    const withGrand = includeGrand !== false;
    const stats = { count: 0, value: 0 };
    if (!Array.isArray(prizes)) return stats;
    prizes.forEach((row) => {
      const count = rowCount(row);
      if (count === 0) return;
      const role = getRowRole(row);
      if (role === 'cable') return;
      if (role === 'grand' && !withGrand) return;
      stats.count += count;
      stats.value += count * nonNegative(row && row.realValue);
    });
    return stats;
  }

  /**
   * 最低档底价 vc：优先取有库存数据线中的最低真实估值（默认 J 赏 ¥15）；
   * 若没有数据线行，再退回全部有库存奖品的最低真实估值。
   * @param {Array<object>} prizes 奖池
   * @returns {number} 底价
   */
  function getBaselineValue(prizes) {
    if (!Array.isArray(prizes)) return 0;
    let minCable = Infinity;
    let minAll = Infinity;
    prizes.forEach((row) => {
      if (rowCount(row) === 0) return;
      const value = nonNegative(row && row.realValue);
      if (value < minAll) minAll = value;
      if (getRowRole(row) === 'cable' && value < minCable) minCable = value;
    });
    if (Number.isFinite(minCable)) return minCable;
    return Number.isFinite(minAll) ? minAll : 0;
  }

  /**
   * 划算阈值原始值：单抽期望 ≥ 票价的临界剩余张数。
   * 通用公式 R = (V - k·vc) / (c - vc)，其中 V/k 为鼠标以上大奖总真实估值/张数，
   * vc 为最低档底价，c 为票价。题设前提下要求 A 赏仍在箱内（由调用方判断）。
   * @param {Array<object>} prizes 奖池
   * @param {number} price 票价
   * @returns {number} 临界剩余张数（未取整；无解返回 0，始终划算返回 Infinity）
   */
  function calcThreshold(prizes, price) {
    const c = toFinite(price, 0);
    if (c <= 0) return 0;
    const premium = getPremiumStats(prizes, true);
    const vc = getBaselineValue(prizes);
    const extra = premium.value - premium.count * vc;
    const denom = c - vc;
    if (premium.count <= 0) return 0;
    if (denom <= 0) return Infinity;
    if (extra <= 0) return 0;
    return extra / denom;
  }

  /**
   * 等漏概率：从整箱随机消耗到只剩 threshold 张时，至少一张 A 赏仍留在箱内的概率。
   * 箱内共有 K 张 A 赏时，全被抽走的概率为 C(N−R, K) / C(N, K)，
   * 因此 P(至少一张 A 仍在) = 1 − C(N−R, K) / C(N, K)；
   * 当 K=1 时退化为 C(N−1, R−1) / C(N, R) = R / N。
   * @param {number} total 整箱总张数 N
   * @param {number} threshold 剩余张数 R
   * @param {number} [grandCount=1] 箱内 A 赏张数 K
   * @returns {number} 概率（0–1）
   */
  function calcLeakProbability(total, threshold, grandCount) {
    const n = Math.floor(toFinite(total, 0));
    if (n <= 0) return 0;
    const k = grandCount === undefined ? 1 : Math.floor(toFinite(grandCount, 0));
    if (k <= 0) return 0;
    const r = Math.min(n, Math.max(0, toFinite(threshold, 0)));
    if (r <= 0) return 0;
    if (r >= n) return 1;
    const drawn = n - r;
    if (drawn < k) return 1;
    let noneInRemaining = 1;
    for (let i = 0; i < k; i++) {
      noneInRemaining *= (n - r - i) / (n - i);
    }
    const leak = 1 - noneInRemaining;
    return Math.min(1, Math.max(0, leak));
  }

  /**
   * 包尾利润：把当前剩余 R 张全部买下时的理论净收益。
   * 假设剩余券里鼠标以上大奖都还在，其余 R-k 张按最低档底价 vc 估值；
   * Last 赏仅在买下最后一张时发放一次。R 小于大奖张数时返回 null（模型不成立）。
   * @param {Array<object>} prizes 奖池
   * @param {number} remaining 剩余张数 R
   * @param {object} [options] 参数
   * @param {number} [options.price=200] 票价 c
   * @param {number} [options.lastValue=0] Last 赏真实估值
   * @param {boolean} [options.includeGrand=true] 是否假设 A 赏仍在
   * @returns {number|null} 包尾利润（元）
   */
  function calcBuyoutProfit(prizes, remaining, options) {
    const opt = options || {};
    const price = nonNegative(opt.price === undefined ? DEFAULT_PRICE : opt.price);
    const lastValue = nonNegative(opt.lastValue === undefined ? 0 : opt.lastValue);
    const includeGrand = opt.includeGrand !== false;
    const r = Math.floor(toFinite(remaining, 0));
    if (r <= 0) return 0;
    const premium = getPremiumStats(prizes, includeGrand);
    if (r < premium.count) return null;
    const vc = getBaselineValue(prizes);
    const lastBonus = r > 0 ? lastValue : 0;
    return premium.value + (r - premium.count) * vc + lastBonus - r * price;
  }

  /**
   * 包尾盈亏平衡剩余张数（利润为 0 时的 R）。
   * @param {Array<object>} prizes 奖池
   * @param {object} [options] 参数
   * @param {number} [options.price=200] 票价
   * @param {number} [options.lastValue=0] Last 赏真实估值
   * @param {boolean} [options.includeGrand=true] 是否假设 A 赏仍在
   * @returns {number} 盈亏平衡张数（无解返回 Infinity 或 0）
   */
  function calcBuyoutBreakeven(prizes, options) {
    const opt = options || {};
    const price = nonNegative(opt.price === undefined ? DEFAULT_PRICE : opt.price);
    const lastValue = nonNegative(opt.lastValue === undefined ? 0 : opt.lastValue);
    const includeGrand = opt.includeGrand !== false;
    const premium = getPremiumStats(prizes, includeGrand);
    const vc = getBaselineValue(prizes);
    const denom = price - vc;
    const numerator = premium.value - premium.count * vc + lastValue;
    if (denom <= 0) return numerator > 0 ? Infinity : 0;
    if (numerator <= 0) return 0;
    return numerator / denom;
  }

  /**
   * 生成包尾利润曲线采样点。
   * @param {Array<object>} prizes 奖池
   * @param {object} [options] 参数
   * @param {number} [options.maxRemaining] 最大剩余张数，默认整箱总张数
   * @param {number} [options.points=240] 采样点数量
   * @param {number} [options.price=200] 票价
   * @param {number} [options.lastValue=0] Last 赏估值
   * @param {boolean} [options.includeGrand=true] 是否假设 A 赏仍在
   * @returns {Array<{remaining:number,profit:number}>} 曲线点
   */
  function buildBuyoutCurve(prizes, options) {
    const opt = options || {};
    const total = totalCards(prizes);
    const max = Math.max(0, Math.floor(toFinite(opt.maxRemaining, total)));
    const premium = getPremiumStats(prizes, opt.includeGrand !== false);
    const start = Math.max(1, premium.count);
    if (max < start) return [];
    const pointCount = Math.max(2, Math.floor(toFinite(opt.points, 240)));
    const values = new Set();
    if (max === start) {
      values.add(start);
    } else {
      for (let i = 0; i <= pointCount; i++) {
        const r = Math.round(start + ((max - start) * i) / pointCount);
        values.add(r);
      }
    }
    if (Array.isArray(opt.extraPoints)) {
      opt.extraPoints.forEach((point) => {
        const r = Math.round(toFinite(point, 0));
        if (r >= start && r <= max) values.add(r);
      });
    }
    return Array.from(values)
      .sort((a, b) => a - b)
      .map((remaining) => ({
        remaining,
        profit: calcBuyoutProfit(prizes, remaining, {
          price: opt.price,
          lastValue: opt.lastValue,
          includeGrand: opt.includeGrand
        })
      }))
      .filter((point) => point.profit !== null);
  }

  /**
   * mulberry32 确定性伪随机数生成器。
   * @param {number} seed 种子
   * @returns {Function} 返回 [0,1) 随机数的函数
   */
  function createRng(seed) {
    let state = (Number(seed) >>> 0) || 1;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 蒙特卡洛模拟：每轮从整箱不放回抽 draws 张，重复 trials 轮，统计真实估值净收益分布。
   * @param {Array<object>} prizes 奖池
   * @param {object} [options] 参数
   * @param {number} [options.draws=1000] 每轮抽几张
   * @param {number} [options.trials=2000] 模拟轮数
   * @param {number} [options.price=200] 票价
   * @param {number} [options.lastValue=0] 整箱抽空时计入的 Last 赏估值
   * @param {number} [options.seed=20261227] 随机种子
   * @param {number} [options.bins=24] 直方图分箱数
   * @returns {object} 模拟统计结果
   */
  function simulateDraws(prizes, options) {
    const opt = options || {};
    const total = totalCards(prizes);
    const price = nonNegative(opt.price === undefined ? DEFAULT_PRICE : opt.price);
    const lastValue = nonNegative(opt.lastValue === undefined ? 0 : opt.lastValue);
    const requestedDraws = Math.max(1, Math.floor(toFinite(opt.draws, 1000)));
    const draws = total > 0 ? Math.min(requestedDraws, total) : 0;
    const trials = Math.max(1, Math.floor(toFinite(opt.trials, 2000)));
    const binCount = Math.max(1, Math.floor(toFinite(opt.bins, 24)));
    const rng = createRng(opt.seed === undefined ? 20261227 : opt.seed);
    const cost = draws * price;

    const pool = [];
    if (Array.isArray(prizes)) {
      prizes.forEach((row) => {
        const count = rowCount(row);
        if (count > 0) pool.push({ count, value: nonNegative(row && row.realValue) });
      });
    }

    if (draws === 0 || pool.length === 0) {
      return {
        draws: 0,
        trials,
        price,
        cost: 0,
        mean: 0,
        variance: 0,
        std: 0,
        min: 0,
        max: 0,
        bins: [],
        binWidth: 0,
        profitRate: 0,
        theoreticalMean: 0
      };
    }

    const nets = new Array(trials);
    for (let t = 0; t < trials; t++) {
      const counts = pool.map((item) => item.count);
      let remaining = total;
      let sum = 0;
      for (let d = 0; d < draws; d++) {
        let pick = rng() * remaining;
        let chosen = 0;
        for (let i = 0; i < counts.length; i++) {
          pick -= counts[i];
          if (pick < 0) {
            chosen = i;
            break;
          }
          if (i === counts.length - 1) chosen = i;
        }
        counts[chosen] -= 1;
        remaining -= 1;
        sum += pool[chosen].value;
      }
      if (draws === total && total > 0) sum += lastValue;
      nets[t] = sum - cost;
    }

    const mean = nets.reduce((sum, value) => sum + value, 0) / trials;
    const variance = nets.reduce((sum, value) => sum + (value - mean) * (value - mean), 0) / trials;
    const std = Math.sqrt(variance);
    let min = Infinity;
    let max = -Infinity;
    let profitCount = 0;
    nets.forEach((value) => {
      if (value < min) min = value;
      if (value > max) max = value;
      if (value > 0) profitCount += 1;
    });

    const span = max - min;
    const binWidth = span > 0 ? span / binCount : 1;
    const bins = [];
    for (let i = 0; i < binCount; i++) {
      const low = span > 0 ? min + i * binWidth : min;
      const high = span > 0 ? min + (i + 1) * binWidth : max;
      bins.push({
        low,
        high,
        center: (low + high) / 2,
        count: 0
      });
    }
    nets.forEach((value) => {
      const idx = span > 0
        ? Math.min(binCount - 1, Math.max(0, Math.floor((value - min) / binWidth)))
        : 0;
      bins[idx].count += 1;
    });

    const expectedPerCard = total > 0 ? totalValue(prizes, 'realValue') / total : 0;
    const theoreticalMean = expectedPerCard * draws - cost + (draws === total ? lastValue : 0);

    return {
      draws,
      trials,
      price,
      cost,
      mean,
      variance,
      std,
      min,
      max,
      bins,
      binWidth,
      profitRate: profitCount / trials,
      theoreticalMean
    };
  }

  /**
   * 按剩余张数与奖池构成初始化一个模拟抽奖箱。
   * 不足整箱时从最低真实估值档开始扣减（默认 9999 → 9983 先从 J 赏扣 16 张），
   * 保证 A 赏与鼠标档完整保留。不会修改传入的 prizes。
   * @param {Array<object>} prizes 奖池
   * @param {number} [remaining] 初始剩余张数，缺省为整箱总张数
   * @param {object} [options] 参数
   * @param {object} [options.lastPrize] 自定义 Last 赏奖品
   * @returns {object} 抽奖箱状态（rows / remaining / initialRemaining / lastAwarded / lastPrize）
   */
  function createBox(prizes, remaining, options) {
    const opt = options || {};
    const total = totalCards(prizes);
    const requested = remaining === undefined || remaining === null
      ? total
      : Math.floor(toFinite(remaining, total));
    const target = Math.min(total, Math.max(0, requested));
    const rows = [];
    if (Array.isArray(prizes)) {
      prizes.forEach((row, index) => {
        const count = rowCount(row);
        if (count <= 0) return;
        rows.push({
          rowIndex: index,
          level: String(row.level == null ? '' : row.level),
          name: String(row.name == null ? '' : row.name),
          role: getRowRole(row),
          count,
          initialCount: count,
          refPrice: nonNegative(row.refPrice),
          realValue: nonNegative(row.realValue)
        });
      });
    }
    let toRemove = total - target;
    if (toRemove > 0) {
      const order = rows.slice().sort((a, b) => {
        if (a.realValue !== b.realValue) return a.realValue - b.realValue;
        return b.rowIndex - a.rowIndex;
      });
      order.forEach((row) => {
        if (toRemove <= 0) return;
        const take = Math.min(row.count, toRemove);
        row.count -= take;
        toRemove -= take;
      });
    }
    const keptRows = rows.filter((row) => row.count > 0);
    keptRows.forEach((row) => { row.initialCount = row.count; });
    const lastPrize = opt.lastPrize ? { ...opt.lastPrize } : { ...DEFAULT_LAST_PRIZE };
    return {
      rows: keptRows,
      remaining: target,
      initialRemaining: target,
      lastAwarded: false,
      lastPrize
    };
  }

  /**
   * 从整箱按各奖级原始张数不放回随机抽取 target 张，作为「剩余 target 张」的箱子构成
   * （超几何抽样）：等价于把整箱随机抽走 total − target 张后剩下的构成。
   * 每次调用结果可能不同，大奖可能已被抽走；不会修改传入的 prizes。
   * @param {Array<object>} prizes 整箱奖池
   * @param {number} [remaining] 目标剩余张数，缺省为整箱总数
   * @param {object} [options] 参数
   * @param {object} [options.lastPrize] 自定义 Last 赏奖品
   * @param {Function} [options.rng] 随机数函数，返回 [0,1)，默认 Math.random
   * @returns {object} 抽奖箱状态（rows / remaining / initialRemaining / lastAwarded / lastPrize）
   */
  function createProportionalBox(prizes, remaining, options) {
    const opt = options || {};
    const rng = typeof opt.rng === 'function' ? opt.rng : Math.random;
    const total = totalCards(prizes);
    const requested = remaining === undefined || remaining === null
      ? total
      : Math.floor(toFinite(remaining, total));
    const target = Math.max(0, Math.min(total, requested));
    const entries = [];
    if (Array.isArray(prizes)) {
      prizes.forEach((row, index) => {
        const count = rowCount(row);
        if (count <= 0) return;
        entries.push({
          rowIndex: index,
          level: String(row.level == null ? '' : row.level),
          name: String(row.name == null ? '' : row.name),
          role: getRowRole(row),
          fullCount: count,
          refPrice: nonNegative(row.refPrice),
          realValue: nonNegative(row.realValue),
          allocated: 0
        });
      });
    }
    const sumFull = entries.reduce((sum, entry) => sum + entry.fullCount, 0);
    if (sumFull > 0 && target > 0) {
      if (target === sumFull) {
        entries.forEach((entry) => { entry.allocated = entry.fullCount; });
      } else {
        const counts = entries.map((entry) => entry.fullCount);
        let poolSize = sumFull;
        for (let draw = 0; draw < target && poolSize > 0; draw++) {
          const roll = rng();
          const safeRoll = Number.isFinite(roll) ? Math.min(0.999999999999, Math.max(0, roll)) : 0;
          let pick = Math.floor(safeRoll * poolSize);
          let chosen = -1;
          for (let i = 0; i < counts.length; i++) {
            if (counts[i] <= 0) continue;
            if (pick < counts[i]) {
              chosen = i;
              break;
            }
            pick -= counts[i];
          }
          if (chosen < 0) {
            for (let i = counts.length - 1; i >= 0; i--) {
              if (counts[i] > 0) {
                chosen = i;
                break;
              }
            }
          }
          if (chosen < 0) break;
          counts[chosen] -= 1;
          entries[chosen].allocated += 1;
          poolSize -= 1;
        }
      }
    }
    const rows = entries
      .filter((entry) => entry.allocated > 0)
      .map((entry) => ({
        rowIndex: entry.rowIndex,
        level: entry.level,
        name: entry.name,
        role: entry.role,
        count: entry.allocated,
        initialCount: entry.allocated,
        refPrice: entry.refPrice,
        realValue: entry.realValue
      }));
    const actualRemaining = rows.reduce((sum, row) => sum + row.count, 0);
    const lastPrize = opt.lastPrize ? { ...opt.lastPrize } : { ...DEFAULT_LAST_PRIZE };
    return {
      rows,
      remaining: actualRemaining,
      initialRemaining: actualRemaining,
      lastAwarded: false,
      lastPrize
    };
  }

  /**
   * 汇总一个模拟箱建箱时的初始构成（按各行 initialCount，缺省回退当前 count），
   * 用于展示「整箱理论百分比」与判断 A 赏是否在初始构成中。
   * @param {object} box 抽奖箱状态
   * @returns {{total:number,counts:{cable:number,mousePlus:number,grand:number},cable:number,mousePlus:number,grand:number}} 构成与概率
   */
  function calcBoxComposition(box) {
    const rows = box && Array.isArray(box.rows) ? box.rows : [];
    let total = 0;
    const counts = { cable: 0, mousePlus: 0, grand: 0 };
    rows.forEach((row) => {
      if (!row) return;
      const rawCount = row.initialCount === undefined ? row.count : row.initialCount;
      const count = Math.max(0, Math.floor(toFinite(rawCount, 0)));
      if (count <= 0) return;
      total += count;
      const role = row.role || getRowRole(row);
      if (role === 'cable') {
        counts.cable += count;
      } else {
        counts.mousePlus += count;
        if (role === 'grand') counts.grand += count;
      }
    });
    return {
      total,
      counts,
      cable: total > 0 ? counts.cable / total : 0,
      mousePlus: total > 0 ? counts.mousePlus / total : 0,
      grand: total > 0 ? counts.grand / total : 0
    };
  }

  /**
   * 校验「抽 N 发」输入：必须是正整数且不超过当前剩余张数。
   * 空值、0、负数、小数、非数字、超剩余均返回明确错误信息。
   * @param {*} raw 用户输入原始值
   * @param {number} remaining 当前剩余张数
   * @returns {{ok:boolean,count:number,message:string}} 校验结果
   */
  function validateDrawCount(raw, remaining) {
    const limit = Math.max(0, Math.floor(toFinite(remaining, 0)));
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return { ok: false, count: 0, message: '请输入要抽的张数（正整数）' };
    }
    const text = String(raw).trim();
    if (!/^\d+$/.test(text)) {
      return { ok: false, count: 0, message: '抽数必须是正整数，不能是负数或小数' };
    }
    const count = Number(text);
    if (!Number.isSafeInteger(count)) {
      return { ok: false, count: 0, message: '抽数过大，请输入不超过 ' + limit + ' 的正整数' };
    }
    if (count <= 0) {
      return { ok: false, count: 0, message: '抽数必须大于 0' };
    }
    if (limit <= 0) {
      return { ok: false, count: 0, message: '箱子已经空了，请先重开一箱或设置剩余张数' };
    }
    if (count > limit) {
      return { ok: false, count: 0, message: '当前只剩 ' + limit + ' 张，最多抽 ' + limit + ' 发' };
    }
    return { ok: true, count: count, message: '' };
  }

  /**
   * 校验「设置剩余张数」输入：必须为 1..max 的整数。
   * @param {*} raw 用户输入原始值
   * @param {number} [max=9999] 允许的最大张数
   * @returns {{ok:boolean,value:number,message:string}} 校验结果
   */
  function validateRemainingCount(raw, max) {
    const limit = Math.max(1, Math.floor(toFinite(max === undefined ? DEFAULT_REMAINING : max, DEFAULT_REMAINING)));
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return { ok: false, value: 0, message: '请输入剩余张数（1–' + limit + ' 的整数）' };
    }
    const text = String(raw).trim();
    if (!/^\d+$/.test(text)) {
      return { ok: false, value: 0, message: '剩余张数必须是 1–' + limit + ' 的整数' };
    }
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < 1 || value > limit) {
      return { ok: false, value: 0, message: '剩余张数必须在 1–' + limit + ' 之间' };
    }
    return { ok: true, value: value, message: '' };
  }

  /**
   * 从箱中不放回抽 count 张；若抽到箱底最后一张，自动追加一次 Last 赏。
   * Last 赏永远只在常规奖券剩余归零的那一抽发放，不占常规张数、不计费。
   * 返回新箱状态，不修改传入的 box。
   * @param {object} box createBox 返回的抽奖箱
   * @param {number} count 请求抽取张数（超过剩余时按剩余张数抽完）
   * @param {object} [options] 参数
   * @param {Function} [options.rng] 随机数函数，返回 [0,1)，默认 Math.random
   * @returns {{box:object,draws:Array<object>,regularDrawn:number,lastAwarded:boolean}} 抽取结果
   */
  function drawFromBox(box, count, options) {
    const opt = options || {};
    const rng = typeof opt.rng === 'function' ? opt.rng : Math.random;
    const source = box && Array.isArray(box.rows)
      ? box
      : { rows: [], remaining: 0, initialRemaining: 0, lastAwarded: true, lastPrize: { ...DEFAULT_LAST_PRIZE } };
    const nextBox = {
      rows: source.rows.map((row) => ({ ...row })),
      remaining: Math.max(0, Math.floor(toFinite(source.remaining, 0))),
      initialRemaining: Math.max(0, Math.floor(toFinite(
        source.initialRemaining === undefined ? source.remaining : source.initialRemaining,
        source.remaining || 0
      ))),
      lastAwarded: !!source.lastAwarded,
      lastPrize: source.lastPrize ? { ...source.lastPrize } : { ...DEFAULT_LAST_PRIZE }
    };
    const requested = Math.max(0, Math.floor(toFinite(count, 0)));
    const draws = [];
    let regularDrawn = 0;
    let lastAwardedNow = false;

    for (let d = 0; d < requested && nextBox.remaining > 0; d++) {
      const roll = rng();
      const safeRoll = Number.isFinite(roll) ? Math.min(0.999999999999, Math.max(0, roll)) : 0;
      let pick = Math.floor(safeRoll * nextBox.remaining);
      let chosen = null;
      for (let i = 0; i < nextBox.rows.length; i++) {
        const row = nextBox.rows[i];
        if (row.count <= 0) continue;
        if (pick < row.count) {
          chosen = row;
          break;
        }
        pick -= row.count;
      }
      if (!chosen) {
        for (let i = nextBox.rows.length - 1; i >= 0; i--) {
          if (nextBox.rows[i].count > 0) {
            chosen = nextBox.rows[i];
            break;
          }
        }
      }
      if (!chosen) break;
      chosen.count -= 1;
      nextBox.remaining -= 1;
      regularDrawn += 1;
      draws.push({
        rowIndex: chosen.rowIndex,
        level: chosen.level,
        name: chosen.name,
        role: chosen.role,
        refPrice: chosen.refPrice,
        realValue: chosen.realValue,
        isLast: false
      });
      if (nextBox.remaining === 0 && !nextBox.lastAwarded) {
        const last = nextBox.lastPrize;
        draws.push({
          rowIndex: -1,
          level: last.level || 'Last',
          name: last.name || 'Last 赏',
          role: 'last',
          refPrice: nonNegative(last.refPrice),
          realValue: nonNegative(last.realValue),
          isLast: true
        });
        nextBox.lastAwarded = true;
        lastAwardedNow = true;
      }
    }

    return {
      box: nextBox,
      draws,
      regularDrawn,
      lastAwarded: lastAwardedNow
    };
  }

  /**
   * 汇总抽奖历史：抽数、花费、真实/参考估值、净盈亏与档位计数。
   * Last 赏为额外赠送，不计入 regularCount / 花费，但其估值计入真实估值合计。
   * @param {Array<object>} draws 历史抽奖条目（drawFromBox 的 draws 累积）
   * @param {number} [price=200] 单抽票价
   * @returns {object} 汇总结果
   */
  function summarizeDrawHistory(draws, price) {
    const list = Array.isArray(draws) ? draws : [];
    const singlePrice = nonNegative(price === undefined ? DEFAULT_PRICE : price);
    let regularCount = 0;
    let lastCount = 0;
    let cableCount = 0;
    let mousePlusCount = 0;
    let grandCount = 0;
    let realValueTotal = 0;
    let refValueTotal = 0;
    list.forEach((item) => {
      if (!item) return;
      if (item.isLast) {
        lastCount += 1;
      } else {
        regularCount += 1;
        const role = item.role || 'cable';
        if (role === 'cable') {
          cableCount += 1;
        } else {
          mousePlusCount += 1;
          if (role === 'grand') grandCount += 1;
        }
      }
      realValueTotal += nonNegative(item.realValue);
      refValueTotal += nonNegative(item.refPrice);
    });
    const spent = regularCount * singlePrice;
    return {
      regularCount,
      lastCount,
      awardCount: regularCount + lastCount,
      spent,
      realValueTotal,
      refValueTotal,
      net: realValueTotal - spent,
      cableCount,
      mousePlusCount,
      grandCount,
      cableRatio: regularCount > 0 ? cableCount / regularCount : 0
    };
  }

  const api = {
    DEFAULT_PRICE,
    DEFAULT_REMAINING,
    DEFAULT_LAST_VALUE,
    DEFAULT_LAST_REF_PRICE,
    DEFAULT_BUYOUT_CAP,
    DEFAULT_SIM_REMAINING,
    DEFAULT_LAST_PRIZE,
    DEFAULT_PRIZES,
    DEFAULT_CONFIG,
    cloneDefaultPrizes,
    getRowRole,
    totalCards,
    totalValue,
    calcExpectations,
    calcDrawProbabilities,
    getPremiumStats,
    getBaselineValue,
    calcThreshold,
    calcLeakProbability,
    calcBuyoutProfit,
    calcBuyoutBreakeven,
    buildBuyoutCurve,
    createRng,
    simulateDraws,
    createBox,
    createProportionalBox,
    calcBoxComposition,
    validateDrawCount,
    validateRemainingCount,
    drawFromBox,
    summarizeDrawHistory
  };

  if (typeof window !== 'undefined') {
    window.YibanshangEv = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

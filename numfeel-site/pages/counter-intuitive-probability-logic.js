/**
 * 反直觉概率论（I）核心逻辑（纯函数，不依赖 DOM）。
 * 覆盖：生日悖论、圣彼得堡悖论、两信封悖论、辛普森悖论（药物对照）、
 * 贝特朗悖论、等待时间悖论。
 */
(function (global) {
  'use strict';

  var DAYS_PER_YEAR = 365;

  /**
   * n 个人里没有任何两人同生日的概率。
   * @param {number} n 人数
   * @returns {number}
   */
  function birthdayNoMatchProbability(n) {
    var count = Math.max(0, Math.floor(Number(n) || 0));
    var prob = 1;
    for (var i = 0; i < count; i++) {
      if (i >= DAYS_PER_YEAR) { prob = 0; break; }
      prob *= (DAYS_PER_YEAR - i) / DAYS_PER_YEAR;
    }
    return prob;
  }

  /**
   * 至少两人同生日的概率。
   * @param {number} n 人数
   * @returns {number}
   */
  function birthdayProbability(n) {
    return 1 - birthdayNoMatchProbability(n);
  }

  /**
   * 模拟一次生日实验。
   * @param {number} n 人数
   * @param {() => number} [rng]
   * @returns {{birthdays:number[], hasMatch:boolean, matchIndices:number[]}}
   */
  function simulateBirthdayOnce(n, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.max(0, Math.floor(Number(n) || 0));
    var birthdays = [];
    var seen = new Map();
    var matchIndices = [];
    var hasMatch = false;
    for (var i = 0; i < count; i++) {
      var day = Math.min(DAYS_PER_YEAR - 1, Math.floor(random() * DAYS_PER_YEAR));
      birthdays.push(day);
      if (seen.has(day)) {
        hasMatch = true;
        matchIndices.push(i, seen.get(day));
      } else {
        seen.set(day, i);
      }
    }
    return { birthdays: birthdays, hasMatch: hasMatch, matchIndices: matchIndices };
  }

  /**
   * 圣彼得堡悖论单局：抛到第一次正面为止，第 n 次才正面得 2^n 元。
   * 约定 rng() < 0.5 表示反面（继续抛），>= 0.5 表示正面（停止）。
   * @param {() => number} [rng]
   * @returns {{flips:number, prize:number}}
   */
  function stPetersburgRound(rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var flips = 0;
    while (flips < 1000) {
      flips += 1;
      if (random() >= 0.5) break;
    }
    return { flips: flips, prize: Math.pow(2, flips) };
  }

  /**
   * 批量模拟圣彼得堡游戏。
   * @param {number} times 局数
   * @param {() => number} [rng]
   * @returns {{games:number, totalWin:number, maxWin:number, last:object}}
   */
  function simulateStPetersburgMany(times, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.min(100000, Math.max(1, Math.floor(Number(times) || 0)));
    var totalWin = 0;
    var maxWin = 0;
    var last = null;
    for (var i = 0; i < count; i++) {
      last = stPetersburgRound(random);
      totalWin += last.prize;
      if (last.prize > maxWin) maxWin = last.prize;
    }
    return { games: count, totalWin: totalWin, maxWin: maxWin, last: last };
  }

  /**
   * 两信封单局：较小金额 X 在 [10,109] 均匀取整数，两个信封随机摆放，再随机选一个。
   * @param {() => number} [rng]
   * @returns {{small:number, large:number, amounts:number[], selected:index, myAmount:number, otherAmount:number}}
   */
  function envelopeRound(rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var small = Math.floor(random() * 100) + 10;
    var large = small * 2;
    var amounts = random() < 0.5 ? [small, large] : [large, small];
    var selected = random() < 0.5 ? 0 : 1;
    return {
      small: small,
      large: large,
      amounts: amounts,
      selected: selected,
      myAmount: amounts[selected],
      otherAmount: amounts[1 - selected]
    };
  }

  /**
   * 批量模拟两封信：对同一批对局同时统计“总换”和“总不换”的收益。
   * @param {number} times
   * @param {() => number} [rng]
   * @returns {{games:number, switchTotal:number, stayTotal:number}}
   */
  function simulateEnvelopeMany(times, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.min(100000, Math.max(1, Math.floor(Number(times) || 0)));
    var switchTotal = 0;
    var stayTotal = 0;
    for (var i = 0; i < count; i++) {
      var r = envelopeRound(random);
      switchTotal += r.otherAmount;
      stayTotal += r.myAmount;
    }
    return { games: count, switchTotal: switchTotal, stayTotal: stayTotal };
  }

  /**
   * 生成一组保证出现辛普森悖论的药物对照数据：
   * A 在轻症、重症两个分组里治愈率都更高，但 A 组重症占比更高，导致总体 B 更高。
   * @param {() => number} [rng]
   * @returns {object}
   */
  function generateSimpsonTrial(rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var aLight = 20;
    var aHeavy = 180;
    var bLight = 100;
    var bHeavy = 100;

    var result = null;
    for (var attempt = 0; attempt < 10; attempt++) {
      var aLightRate = 0.92 + random() * 0.05;
      var aHeavyRate = 0.64 + random() * 0.06;
      // 留出足够大的组内差，保证四舍五入取整后 A 在每个分组仍严格高于 B
      var bLightRate = aLightRate - (0.03 + random() * 0.02);
      var bHeavyRate = aHeavyRate - (0.03 + random() * 0.02);

      var aLightCure = Math.round(aLight * aLightRate);
      var aHeavyCure = Math.round(aHeavy * aHeavyRate);
      var bLightCure = Math.round(bLight * bLightRate);
      var bHeavyCure = Math.round(bHeavy * bHeavyRate);

      var aTotal = aLight + aHeavy;
      var bTotal = bLight + bHeavy;
      var aTotalCure = aLightCure + aHeavyCure;
      var bTotalCure = bLightCure + bHeavyCure;

      result = {
        aLight: aLight,
        aLightCure: aLightCure,
        aHeavy: aHeavy,
        aHeavyCure: aHeavyCure,
        bLight: bLight,
        bLightCure: bLightCure,
        bHeavy: bHeavy,
        bHeavyCure: bHeavyCure,
        aTotal: aTotal,
        aTotalCure: aTotalCure,
        bTotal: bTotal,
        bTotalCure: bTotalCure,
        aLightRate: aLightCure / aLight,
        aHeavyRate: aHeavyCure / aHeavy,
        bLightRate: bLightCure / bLight,
        bHeavyRate: bHeavyCure / bHeavy,
        aOverallRate: aTotalCure / aTotal,
        bOverallRate: bTotalCure / bTotal
      };
      if (result.aLightRate > result.bLightRate &&
          result.aHeavyRate > result.bHeavyRate &&
          result.bOverallRate > result.aOverallRate) {
        return result;
      }
    }
    return result;
  }

  /**
   * 贝特朗悖论：单位圆内按指定随机方法生成一条弦。
   * 圆内接等边三角形边长为 √3，弦长 > √3 记为“长弦”。
   * @param {'1'|'2'|'3'|1|2|3} method
   * @param {() => number} [rng]
   * @returns {{x1:number,y1:number,x2:number,y2:number,length:number,isLong:boolean}}
   */
  function bertrandChord(method, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var m = String(method);
    var x1, y1, x2, y2;

    if (m === '1') {
      // 方法 1：圆周上独立均匀选两点
      var angle1 = random() * Math.PI * 2;
      var angle2 = random() * Math.PI * 2;
      x1 = Math.cos(angle1);
      y1 = Math.sin(angle1);
      x2 = Math.cos(angle2);
      y2 = Math.sin(angle2);
    } else if (m === '2') {
      // 方法 2：随机选一条半径，在半径上均匀选一点作为弦中点
      var angle = random() * Math.PI * 2;
      var dist = random();
      var midX = dist * Math.cos(angle);
      var midY = dist * Math.sin(angle);
      var halfLen = Math.sqrt(Math.max(0, 1 - dist * dist));
      var perpAngle = angle + Math.PI / 2;
      x1 = midX + halfLen * Math.cos(perpAngle);
      y1 = midY + halfLen * Math.sin(perpAngle);
      x2 = midX - halfLen * Math.cos(perpAngle);
      y2 = midY - halfLen * Math.sin(perpAngle);
    } else if (m === '3') {
      // 方法 3：在圆面上均匀选一点作为弦中点（拒绝采样）
      var px = 0;
      var py = 0;
      var guard = 0;
      do {
        px = (random() - 0.5) * 2;
        py = (random() - 0.5) * 2;
        guard += 1;
      } while (px * px + py * py > 1 && guard < 10000);
      var dist3 = Math.sqrt(px * px + py * py);
      if (dist3 < 1e-6) {
        var diameterAngle = random() * Math.PI;
        x1 = Math.cos(diameterAngle);
        y1 = Math.sin(diameterAngle);
        x2 = -x1;
        y2 = -y1;
      } else {
        var halfLen3 = Math.sqrt(Math.max(0, 1 - dist3 * dist3));
        var perpAngle3 = Math.atan2(py, px) + Math.PI / 2;
        x1 = px + halfLen3 * Math.cos(perpAngle3);
        y1 = py + halfLen3 * Math.sin(perpAngle3);
        x2 = px - halfLen3 * Math.cos(perpAngle3);
        y2 = py - halfLen3 * Math.sin(perpAngle3);
      }
    } else {
      throw new Error('method 必须是 1、2 或 3');
    }

    var length = Math.hypot(x2 - x1, y2 - y1);
    return {
      x1: x1,
      y1: y1,
      x2: x2,
      y2: y2,
      length: length,
      isLong: length > Math.sqrt(3)
    };
  }

  /**
   * 贝特朗悖论三种方法对应的理论概率。
   * @param {'1'|'2'|'3'|1|2|3} method
   * @returns {number}
   */
  function bertrandTheory(method) {
    var m = String(method);
    if (m === '1') return 1 / 3;
    if (m === '2') return 1 / 2;
    if (m === '3') return 1 / 4;
    throw new Error('method 必须是 1、2 或 3');
  }

  /**
   * 等待时间悖论的理论值（平均间隔 10 分钟）。
   * @param {'fixed'|'uniform'|'exponential'} dist
   * @returns {{mean:number, variance:number, expectedWait:number}}
   */
  function busTheory(dist) {
    if (dist === 'fixed') return { mean: 10, variance: 0, expectedWait: 5 };
    if (dist === 'uniform') {
      // U(5,15)：均值 10，方差 (15-5)^2/12 = 25/3
      return { mean: 10, variance: 100 / 12, expectedWait: 65 / 12 };
    }
    if (dist === 'exponential') return { mean: 10, variance: 100, expectedWait: 10 };
    throw new Error('未知的发车间隔分布');
  }

  /**
   * 生成一个发车间隔。
   * @param {'fixed'|'uniform'|'exponential'} dist
   * @param {() => number} [rng]
   * @returns {number}
   */
  function generateBusInterval(dist, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    if (dist === 'fixed') return 10;
    if (dist === 'uniform') return 5 + random() * 10;
    if (dist === 'exponential') {
      // 1 - random() 避免 random()=0 时 log(0) = -Infinity
      return -10 * Math.log(Math.max(1e-12, 1 - random()));
    }
    throw new Error('未知的发车间隔分布');
  }

  /**
   * 模拟一次“随机时刻到站等公交”。
   * @param {'fixed'|'uniform'|'exponential'} dist
   * @param {() => number} [rng]
   * @returns {number} 等待时间（分钟）
   */
  function simulateBusWaitOnce(dist, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var intervals = [];
    var time = 0;
    var guard = 0;
    while (time < 1440 && guard < 20000) {
      var interval = generateBusInterval(dist, random);
      intervals.push(interval);
      time += interval;
      guard += 1;
    }
    var arrival = random() * 1440;
    var cum = 0;
    for (var i = 0; i < intervals.length; i++) {
      if (cum + intervals[i] > arrival) {
        return cum + intervals[i] - arrival;
      }
      cum += intervals[i];
    }
    return 0;
  }

  /**
   * 批量模拟等公交。
   * @param {number} times
   * @param {'fixed'|'uniform'|'exponential'} dist
   * @param {() => number} [rng]
   * @returns {{total:number, waitSum:number, maxWait:number, last:number}}
   */
  function simulateBusWaitMany(times, dist, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.min(50000, Math.max(1, Math.floor(Number(times) || 0)));
    var waitSum = 0;
    var maxWait = 0;
    var last = 0;
    for (var i = 0; i < count; i++) {
      last = simulateBusWaitOnce(dist, random);
      waitSum += last;
      if (last > maxWait) maxWait = last;
    }
    return { total: count, waitSum: waitSum, maxWait: maxWait, last: last };
  }

  var api = {
    DAYS_PER_YEAR: DAYS_PER_YEAR,
    birthdayNoMatchProbability: birthdayNoMatchProbability,
    birthdayProbability: birthdayProbability,
    simulateBirthdayOnce: simulateBirthdayOnce,
    stPetersburgRound: stPetersburgRound,
    simulateStPetersburgMany: simulateStPetersburgMany,
    envelopeRound: envelopeRound,
    simulateEnvelopeMany: simulateEnvelopeMany,
    generateSimpsonTrial: generateSimpsonTrial,
    bertrandChord: bertrandChord,
    bertrandTheory: bertrandTheory,
    busTheory: busTheory,
    generateBusInterval: generateBusInterval,
    simulateBusWaitOnce: simulateBusWaitOnce,
    simulateBusWaitMany: simulateBusWaitMany
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.CounterIntuitiveProbabilityLogic = api;
  }
})(typeof window !== 'undefined' ? window : this);

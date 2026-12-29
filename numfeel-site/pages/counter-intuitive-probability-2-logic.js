/**
 * 反直觉概率论（II）核心逻辑（纯函数，不依赖 DOM）。
 * 覆盖：非传递骰子、男孩女孩悖论、假阳性悖论、集齐优惠券、睡美人问题。
 */
(function (global) {
  'use strict';

  var DICE = {
    A: [2, 2, 4, 4, 9, 9],
    B: [1, 1, 6, 6, 8, 8],
    C: [3, 3, 5, 5, 7, 7]
  };

  /**
   * 两颗骰子对掷时，左骰点数严格大于右骰点的概率（平局不算赢）。
   * @param {number[]} leftFaces 左骰面值
   * @param {number[]} rightFaces 右骰面值
   * @returns {number} 概率 [0,1]
   */
  function diceWinProbability(leftFaces, rightFaces) {
    if (!Array.isArray(leftFaces) || !Array.isArray(rightFaces) || leftFaces.length === 0 || rightFaces.length === 0) {
      return 0;
    }
    var wins = 0;
    var total = leftFaces.length * rightFaces.length;
    for (var i = 0; i < leftFaces.length; i++) {
      for (var j = 0; j < rightFaces.length; j++) {
        if (leftFaces[i] > rightFaces[j]) wins += 1;
      }
    }
    return wins / total;
  }

  /**
   * 男孩女孩悖论的理论概率。
   * @param {'elder'|'atleast'} condition
   * @returns {number}
   */
  function boyGirlProbability(condition) {
    var combos = [['B', 'B'], ['B', 'G'], ['G', 'B'], ['G', 'G']];
    var valid = 0;
    var bothBoys = 0;
    combos.forEach(function (pair) {
      var match = false;
      if (condition === 'elder') match = pair[0] === 'B';
      else if (condition === 'atleast') match = pair[0] === 'B' || pair[1] === 'B';
      else throw new Error('condition 必须是 elder 或 atleast');
      if (match) {
        valid += 1;
        if (pair[0] === 'B' && pair[1] === 'B') bothBoys += 1;
      }
    });
    return bothBoys / valid;
  }

  /**
   * 按条件直接抽样一个符合条件的家庭（避免拒绝采样在极端 RNG 下死循环）。
   * @param {'elder'|'atleast'} condition
   * @param {() => number} [rng]
   * @returns {{child1:'boy'|'girl', child2:'boy'|'girl', bothBoys:boolean}}
   */
  function simulateBoyGirlOnce(condition, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var child1;
    var child2;
    if (condition === 'elder') {
      child1 = 'boy';
      child2 = random() < 0.5 ? 'boy' : 'girl';
    } else if (condition === 'atleast') {
      // 条件“至少一个男孩”下，BB / BG / GB 三个等概率结果
      var idx = Math.min(2, Math.max(0, Math.floor(random() * 3)));
      if (idx === 0) { child1 = 'boy'; child2 = 'boy'; }
      else if (idx === 1) { child1 = 'boy'; child2 = 'girl'; }
      else { child1 = 'girl'; child2 = 'boy'; }
    } else {
      throw new Error('condition 必须是 elder 或 atleast');
    }
    return { child1: child1, child2: child2, bothBoys: child1 === 'boy' && child2 === 'boy' };
  }

  /**
   * 贝叶斯公式计算阳性预测值：P(患病 | 阳性)。
   * @param {number} prevalence 发病率 [0,1]
   * @param {number} sensitivity 灵敏度 [0,1]
   * @param {number} specificity 特异度 [0,1]
   * @returns {number}
   */
  function bayesPPV(prevalence, sensitivity, specificity) {
    var p = Number(prevalence);
    var se = Number(sensitivity);
    var sp = Number(specificity);
    if (!Number.isFinite(p) || !Number.isFinite(se) || !Number.isFinite(sp)) return 0;
    p = Math.min(1, Math.max(0, p));
    se = Math.min(1, Math.max(0, se));
    sp = Math.min(1, Math.max(0, sp));
    var truePos = p * se;
    var falsePos = (1 - p) * (1 - sp);
    var denom = truePos + falsePos;
    return denom > 0 ? truePos / denom : 0;
  }

  /**
   * 模拟一次检测，返回患病/检测结果与分类。
   * @param {{prevalence:number, sensitivity:number, specificity:number}} params
   * @param {() => number} [rng]
   * @returns {{isSick:boolean, testPositive:boolean, outcome:'truePositive'|'falsePositive'|'trueNegative'|'falseNegative'}}
   */
  function simulateFalsePositiveOnce(params, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var prevalence = Math.min(1, Math.max(0, Number(params.prevalence) || 0));
    var sensitivity = Math.min(1, Math.max(0, Number(params.sensitivity) || 0));
    var specificity = Math.min(1, Math.max(0, Number(params.specificity) || 0));
    var isSick = random() < prevalence;
    var testPositive;
    if (isSick) {
      testPositive = random() < sensitivity;
    } else {
      testPositive = random() > specificity;
    }
    var outcome;
    if (isSick) outcome = testPositive ? 'truePositive' : 'falseNegative';
    else outcome = testPositive ? 'falsePositive' : 'trueNegative';
    return { isSick: isSick, testPositive: testPositive, outcome: outcome };
  }

  /**
   * n 种卡片集齐所需的期望购买包数 n × H_n。
   * @param {number} n 卡片种数
   * @returns {number}
   */
  function couponExpected(n) {
    var count = Math.max(0, Math.floor(Number(n) || 0));
    var sum = 0;
    for (var i = 1; i <= count; i++) sum += 1 / i;
    return count * sum;
  }

  /**
   * 模拟一次集齐 n 种卡片需要买多少包。
   * @param {number} n 卡片种数
   * @param {() => number} [rng]
   * @returns {number}
   */
  function couponSimOnce(n, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.max(1, Math.floor(Number(n) || 0));
    var seen = new Set();
    var bought = 0;
    while (seen.size < count) {
      var card = Math.min(count - 1, Math.max(0, Math.floor(random() * count)));
      seen.add(card);
      bought += 1;
    }
    return bought;
  }

  /**
   * 模拟一次睡美人实验。
   * @param {() => number} [rng]
   * @returns {{isHeads:boolean, wakeups:number, headsWake:number}}
   */
  function sleepingBeautyRound(rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var isHeads = random() < 0.5;
    return {
      isHeads: isHeads,
      wakeups: isHeads ? 1 : 2,
      headsWake: isHeads ? 1 : 0
    };
  }

  /**
   * 批量模拟睡美人实验，统计所有醒来时刻中“正面”的占比。
   * @param {number} experiments
   * @param {() => number} [rng]
   * @returns {{experiments:number, wakeups:number, headsWake:number, ratio:number}}
   */
  function sleepingBeautySim(experiments, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var count = Math.min(100000, Math.max(1, Math.floor(Number(experiments) || 0)));
    var wakeups = 0;
    var headsWake = 0;
    for (var i = 0; i < count; i++) {
      var r = sleepingBeautyRound(random);
      wakeups += r.wakeups;
      headsWake += r.headsWake;
    }
    return {
      experiments: count,
      wakeups: wakeups,
      headsWake: headsWake,
      ratio: wakeups > 0 ? headsWake / wakeups : 0
    };
  }

  var api = {
    DICE: DICE,
    diceWinProbability: diceWinProbability,
    boyGirlProbability: boyGirlProbability,
    simulateBoyGirlOnce: simulateBoyGirlOnce,
    bayesPPV: bayesPPV,
    simulateFalsePositiveOnce: simulateFalsePositiveOnce,
    couponExpected: couponExpected,
    couponSimOnce: couponSimOnce,
    sleepingBeautyRound: sleepingBeautyRound,
    sleepingBeautySim: sleepingBeautySim
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.CounterIntuitiveProbability2Logic = api;
  }
})(typeof window !== 'undefined' ? window : this);

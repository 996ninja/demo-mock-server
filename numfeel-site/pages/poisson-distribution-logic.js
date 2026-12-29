/**
 * 泊松分布核心逻辑（纯函数，不依赖 DOM）。
 */

/**
 * 计算 ln(n!)，用累加对数避免大阶乘溢出。
 * @param {number} n 非负整数
 * @returns {number}
 */
function logFactorial(n) {
  let sum = 0;
  for (let i = 2; i <= n; i++) sum += Math.log(i);
  return sum;
}

/**
 * 泊松分布概率质量函数 P(X = k) = λ^k e^{-λ} / k!。
 * @param {number} k 事件次数（非负整数）
 * @param {number} lambda 平均发生次数 λ ≥ 0
 * @returns {number} 概率 [0,1]
 */
function poissonPMF(k, lambda) {
  const l = Number(lambda);
  if (!Number.isInteger(k) || k < 0 || !Number.isFinite(l) || l < 0) return 0;
  if (l === 0) return k === 0 ? 1 : 0;
  const logP = k * Math.log(l) - l - logFactorial(k);
  const p = Math.exp(logP);
  return Number.isFinite(p) ? p : 0;
}

/**
 * 泊松分布的众数（最可能出现的值）。整数 λ≥1 有两个众数 λ-1 和 λ。
 * @param {number} lambda 平均发生次数 λ ≥ 0
 * @returns {number[]} 众数数组
 */
function poissonModes(lambda) {
  const l = Number(lambda);
  if (!Number.isFinite(l) || l <= 0) return [0];
  const floor = Math.floor(l);
  if (l >= 1 && Number.isInteger(l)) return [floor - 1, floor];
  return [floor];
}

/**
 * 众数的展示文本，如 λ=3 → "2-3"；λ=2.5 → "2"；λ=0.5 → "0"。
 * @param {number} lambda
 * @returns {string}
 */
function poissonModeLabel(lambda) {
  return poissonModes(lambda).join('-');
}

/**
 * 图表横轴建议上限，覆盖绝大多数概率质量。
 * @param {number} lambda
 * @returns {number}
 */
function poissonChartMaxK(lambda) {
  const l = Math.max(0, Number(lambda) || 0);
  return Math.max(12, Math.ceil(l + 4 * Math.sqrt(l)));
}

/**
 * Knuth 算法生成一个服从 Poisson(λ) 的随机整数。
 * @param {number} lambda 平均发生次数 λ ≥ 0
 * @param {() => number} [rng] 随机数函数，返回 [0,1)
 * @returns {number}
 */
function poissonRandom(lambda, rng = Math.random) {
  const l = Number(lambda);
  if (!Number.isFinite(l) || l <= 0) return 0;
  const L = Math.exp(-l);
  let k = 0;
  let p = 1;
  let guard = 0;
  do {
    k += 1;
    p *= rng();
    guard += 1;
  } while (p > L && guard < 100000);
  return Math.max(0, k - 1);
}

/**
 * 计算泊松分布的 95% 中心概率区间（近似）。
 * @param {number} lambda
 * @param {number} [coverage=0.95]
 * @returns {{low:number, high:number}}
 */
function poissonInterval(lambda, coverage = 0.95) {
  const l = Number(lambda);
  if (!Number.isFinite(l) || l <= 0) return { low: 0, high: 0 };
  const tail = (1 - coverage) / 2;
  const maxK = Math.max(60, Math.ceil(l + 10 * Math.sqrt(l) + 10));
  let cdf = 0;
  let low = 0;
  let high = maxK;
  let foundLow = false;
  for (let k = 0; k <= maxK; k++) {
    cdf += poissonPMF(k, l);
    if (!foundLow && cdf >= tail) {
      low = k;
      foundLow = true;
    }
    if (cdf >= 1 - tail) {
      high = k;
      break;
    }
  }
  if (low > high) low = high;
  return { low: low, high: high };
}

/**
 * 用于页面文案的统计摘要。
 * @param {number} lambda
 * @returns {{p0:number, modeLabel:string, modeProb:number, rareK:number, rareProb:number, low:number, high:number}}
 */
function poissonInsights(lambda) {
  const l = Math.max(0, Number(lambda) || 0);
  const modes = poissonModes(l);
  const modeProb = Math.max.apply(null, modes.map(function (k) { return poissonPMF(k, l); }));
  const lastMode = modes[modes.length - 1];
  const rareK = Math.max(lastMode + 3, Math.ceil(l + 3 * Math.sqrt(l) + 1));
  const interval = poissonInterval(l, 0.95);
  return {
    p0: poissonPMF(0, l),
    modeLabel: poissonModeLabel(l),
    modeProb: modeProb,
    rareK: rareK,
    rareProb: poissonPMF(rareK, l),
    low: interval.low,
    high: interval.high
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    poissonPMF: poissonPMF,
    poissonModes: poissonModes,
    poissonModeLabel: poissonModeLabel,
    poissonChartMaxK: poissonChartMaxK,
    poissonRandom: poissonRandom,
    poissonInterval: poissonInterval,
    poissonInsights: poissonInsights
  };
}

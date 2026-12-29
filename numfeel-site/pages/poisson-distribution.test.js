const {
  poissonPMF,
  poissonModes,
  poissonModeLabel,
  poissonChartMaxK,
  poissonRandom,
  poissonInterval,
  poissonInsights
} = require('./poisson-distribution-logic.js');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) { console.log('  ✅ ' + msg); passed += 1; }
  else { console.error('  ❌ ' + msg); failed += 1; }
}

function assertClose(actual, expected, tol, msg) {
  const ok = Math.abs(actual - expected) <= tol;
  if (ok) { console.log('  ✅ ' + msg + ` (${actual.toFixed(6)})`); passed += 1; }
  else { console.error('  ❌ ' + msg + ` expected≈${expected}, got ${actual}`); failed += 1; }
}

function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

console.log('\n📐 PMF 公式');
{
  assertClose(poissonPMF(0, 3), Math.exp(-3), 1e-12, 'P(0 | λ=3) = e^-3');
  assertClose(poissonPMF(3, 3), 27 * Math.exp(-3) / 6, 1e-12, 'P(3 | λ=3) = 27e^-3/6');
  assertClose(poissonPMF(10, 3), Math.pow(3, 10) * Math.exp(-3) / 3628800, 1e-12, 'P(10 | λ=3) 与公式一致');
  assertClose(poissonPMF(0, 0), 1, 1e-12, 'λ=0 时 P(0)=1');
  assert(poissonPMF(1, 0) === 0, 'λ=0 时 P(1)=0');
  assert(poissonPMF(-1, 3) === 0 && poissonPMF(1.5, 3) === 0, '非法 k 返回 0');
  assert(poissonPMF(2, -1) === 0 && poissonPMF(2, NaN) === 0, '非法 λ 返回 0');

  [0.5, 1, 3, 7, 15].forEach(lambda => {
    let sum = 0;
    const maxK = poissonChartMaxK(lambda) + 50;
    for (let k = 0; k <= maxK; k++) sum += poissonPMF(k, lambda);
    assertClose(sum, 1, 1e-6, `λ=${lambda} 时概率总和≈1`);
  });
}

console.log('\n🔢 众数与图表范围');
{
  assert(poissonModeLabel(3) === '2-3', 'λ=3 众数为 2-3');
  assert(poissonModeLabel(1) === '0-1', 'λ=1 众数为 0-1');
  assert(poissonModeLabel(2.5) === '2', 'λ=2.5 众数为 2');
  assert(poissonModeLabel(0.5) === '0', 'λ=0.5 众数为 0');
  assert(poissonModes(4).join(',') === '3,4', 'λ=4 返回两个众数');
  assert(poissonChartMaxK(3) === 12, 'λ=3 图表上限至少 12');
  assert(poissonChartMaxK(15) >= 30 && poissonChartMaxK(15) < 40, 'λ=15 图表上限合理');

  const ins = poissonInsights(3);
  assertClose(ins.p0, 0.049787, 1e-5, 'λ=3 时 0 次概率≈4.98%');
  assertClose(ins.modeProb, 0.224042, 1e-5, 'λ=3 时众数概率≈22.4%');
  assert(ins.rareK === 10, 'λ=3 时稀有高值取 10');
  assertClose(ins.rareProb, 0.000810, 1e-5, 'λ=3 时 k=10 概率≈0.08%');
  assert(ins.low <= 3 && ins.high >= 3, '95% 区间覆盖均值 λ');
}

console.log('\n🎲 泊松随机数');
{
  const rng = makeRng(2026);
  const lambda = 4;
  const trials = 40000;
  let sum = 0;
  let sumSq = 0;
  let invalid = false;
  for (let i = 0; i < trials; i++) {
    const x = poissonRandom(lambda, rng);
    if (!Number.isInteger(x) || x < 0) invalid = true;
    sum += x;
    sumSq += x * x;
  }
  const mean = sum / trials;
  const variance = sumSq / trials - mean * mean;
  assert(!invalid, '随机数均为非负整数');
  assertClose(mean, lambda, 0.06, '40k 样本均值≈λ');
  assertClose(variance, lambda, 0.12, '40k 样本方差≈λ');
  assert(poissonRandom(0, makeRng(1)) === 0, 'λ=0 返回 0');
  assert(poissonRandom(-2, makeRng(1)) === 0, '负 λ 安全返回 0');

  const interval = poissonInterval(4);
  assert(interval.low <= 4 && interval.high >= 4, 'λ=4 的 95% 区间包含 4');
}

console.log(`\n总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
if (failed > 0) process.exit(1);

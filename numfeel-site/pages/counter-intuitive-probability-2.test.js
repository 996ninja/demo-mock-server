/**
 * 反直觉概率论 II — 核心逻辑测试
 * 运行：node pages/counter-intuitive-probability-2.test.js
 */
const L = require('./counter-intuitive-probability-2-logic.js');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) { console.log('  ✅ ' + msg); passed += 1; }
  else { console.error('  ❌ ' + msg); failed += 1; }
}

function assertClose(actual, expected, tol, msg) {
  const ok = Math.abs(actual - expected) <= tol;
  if (ok) { console.log('  ✅ ' + msg + ` (${actual.toFixed(4)})`); passed += 1; }
  else { console.error('  ❌ ' + msg + ` expected≈${expected}, got ${actual}`); failed += 1; }
}

function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

console.log('\n🎲 非传递骰子');
{
  const pAB = L.diceWinProbability(L.DICE.A, L.DICE.B);
  const pBC = L.diceWinProbability(L.DICE.B, L.DICE.C);
  const pCA = L.diceWinProbability(L.DICE.C, L.DICE.A);
  assertClose(pAB, 5 / 9, 1e-12, 'A 赢 B = 5/9');
  assertClose(pBC, 5 / 9, 1e-12, 'B 赢 C = 5/9');
  assertClose(pCA, 5 / 9, 1e-12, 'C 赢 A = 5/9');
  assert(pAB > 0.5 && pBC > 0.5 && pCA > 0.5, '非传递关系成立');
  assert(L.diceWinProbability([5], [5]) === 0, '相同点数平局不算赢');
  assert(L.diceWinProbability([], [1]) === 0, '空骰面安全返回 0');
}

console.log('\n👦👧 男孩女孩悖论');
{
  assertClose(L.boyGirlProbability('elder'), 0.5, 1e-12, '老大是男孩 → 双男概率 1/2');
  assertClose(L.boyGirlProbability('atleast'), 1 / 3, 1e-12, '至少一个男孩 → 双男概率 1/3');

  const rng = makeRng(7);
  let elderTotal = 0, elderBoth = 0, atleastTotal = 0, atleastBoth = 0;
  for (let i = 0; i < 20000; i++) {
    const a = L.simulateBoyGirlOnce('elder', rng);
    elderTotal++;
    if (a.bothBoys) elderBoth++;
    const b = L.simulateBoyGirlOnce('atleast', rng);
    atleastTotal++;
    if (b.bothBoys) atleastBoth++;
  }
  assertClose(elderBoth / elderTotal, 0.5, 0.015, '条件抽样：老大男孩 双男率≈1/2');
  assertClose(atleastBoth / atleastTotal, 1 / 3, 0.015, '条件抽样：至少一男 双男率≈1/3');
  let threw = false;
  try { L.simulateBoyGirlOnce('bad', rng); } catch (e) { threw = true; }
  assert(threw, '非法条件抛错');
}

console.log('\n🧪 假阳性悖论');
{
  assertClose(L.bayesPPV(0.01, 0.99, 0.99), 0.5, 1e-12, '1% 发病率 + 99% 灵敏/特异 → PPV=50%');
  assert(L.bayesPPV(0.1, 0.99, 0.99) > 0.9, '10% 发病率 → PPV > 90%');
  assert(L.bayesPPV(0.01, 0.99, 0.90) < 0.1, '特异度降到 90% → PPV < 10%');
  assert(L.bayesPPV(0, 0.99, 0.99) === 0, '发病率 0 → PPV=0');
  assert(L.bayesPPV(1, 0.99, 0.99) === 1, '发病率 100% → PPV=1');

  const rng = makeRng(13);
  const params = { prevalence: 0.01, sensitivity: 0.99, specificity: 0.99 };
  let truePos = 0, falsePos = 0;
  for (let i = 0; i < 60000; i++) {
    const r = L.simulateFalsePositiveOnce(params, rng);
    if (r.outcome === 'truePositive') truePos++;
    if (r.outcome === 'falsePositive') falsePos++;
  }
  assertClose(truePos / (truePos + falsePos), 0.5, 0.04, '模拟阳性预测值≈50%');
  assert(L.simulateFalsePositiveOnce({ prevalence: 0.01, sensitivity: 0.99, specificity: 0.99 }, () => 0.999).outcome === 'falsePositive',
    '固定 RNG 下结果可复现');
}

console.log('\n🎟️ 集齐优惠券');
{
  assertClose(L.couponExpected(1), 1, 1e-12, '1 种卡片期望 = 1');
  assertClose(L.couponExpected(2), 3, 1e-12, '2 种卡片期望 = 3');
  assertClose(L.couponExpected(5), 11.4167, 0.01, '5 种卡片期望 ≈ 11.42');
  assertClose(L.couponExpected(10), 29.2897, 0.01, '10 种卡片期望 ≈ 29.29');
  assert(L.couponExpected(108) > 560 && L.couponExpected(108) < 580, '108 种卡片期望约 569 包');

  const rng = makeRng(17);
  const n = 5;
  const rounds = 3000;
  let totalBought = 0;
  for (let r = 0; r < rounds; r++) totalBought += L.couponSimOnce(n, rng);
  assertClose(totalBought / rounds, L.couponExpected(n), 0.8, '模拟 5 种卡片平均≈11.42 包');
  assert(L.couponSimOnce(1, () => 0.99) === 1, '1 种卡片只需 1 包');
}

console.log('\n😴 睡美人问题');
{
  const heads = L.sleepingBeautyRound(() => 0.1);
  assert(heads.isHeads && heads.wakeups === 1 && heads.headsWake === 1, '正面只醒来 1 次');
  const tails = L.sleepingBeautyRound(() => 0.9);
  assert(!tails.isHeads && tails.wakeups === 2 && tails.headsWake === 0, '反面醒来 2 次');

  const result = L.sleepingBeautySim(30000, makeRng(29));
  assert(result.experiments === 30000, '实验次数正确');
  assert(result.wakeups === result.experiments + (result.experiments - result.headsWake), '醒来总次数 = 实验数 + 反面实验数');
  assertClose(result.ratio, 1 / 3, 0.02, '所有醒来时刻中正面占比≈1/3');
}

console.log(`\n总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
if (failed > 0) process.exit(1);

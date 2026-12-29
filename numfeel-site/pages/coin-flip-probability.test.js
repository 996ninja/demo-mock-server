const {
  JIA_COINS,
  YI_COINS,
  flipCoins,
  simulateRound,
  simulateMany
} = require('./coin-flip-probability-logic.js');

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

console.log('\n🪙 单轮与边界');
{
  assert(JIA_COINS === 101 && YI_COINS === 100, '硬币数量设定正确');
  const alwaysHeads = flipCoins(101, () => 0.1);
  assert(alwaysHeads.heads === 101 && alwaysHeads.results.length === 101, '固定正面时 101 枚全为正面');
  const alwaysTails = flipCoins(100, () => 0.9);
  assert(alwaysTails.heads === 0, '固定反面时正面数为 0');
  assert(flipCoins(0, () => 0.1).heads === 0, '0 枚硬币返回 0');

  const round = simulateRound(makeRng(123));
  assert(round.jiaResults.length === 101 && round.yiResults.length === 100, '单轮返回完整硬币结果');
  assert(round.jiaHeads === round.jiaResults.filter(Boolean).length, '甲正面数统计一致');
  assert((round.outcome === 'tie') === (round.jiaHeads === round.yiHeads), '平局判定正确');
}

console.log('\n📊 蒙特卡洛验证');
{
  const result = simulateMany(60000, makeRng(2026));
  assert(result.total === 60000, '批量总轮数正确');
  assert(result.jiaWins + result.yiWins + result.ties === 60000, '甲胜+乙胜+平局=总轮数');
  assertClose(result.jiaWins / result.total, 0.5, 0.012, '甲正面更多的概率≈1/2');
  assert(result.yiWins < result.jiaWins, '乙胜次数少于甲（差额由平局吸收）');
  assert(result.ties > 0, '出现平局且被单独统计');
  assert(result.last && result.last.jiaResults, '批量结果包含最后一轮可展示数据');

  const empty = simulateMany(0, makeRng(1));
  assert(empty.total === 1 && empty.last !== null, '0 轮会被钳制为 1 轮且不产生 NaN');
  const huge = simulateMany(1e9, makeRng(1));
  assert(huge.total === 100000, '超大轮数会被限制在上限');
}

console.log(`\n总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
if (failed > 0) process.exit(1);

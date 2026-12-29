const L = require('./counter-intuitive-probability-logic.js');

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

console.log('\n🎂 生日悖论');
{
  assertClose(L.birthdayProbability(23), 0.507297, 1e-5, '23 人至少同生日概率≈50.73%');
  assertClose(L.birthdayNoMatchProbability(23), 0.492703, 1e-5, '23 人全不同生日概率≈49.27%');
  assert(L.birthdayProbability(1) === 0, '1 人概率为 0');
  assert(L.birthdayProbability(366) === 1, '366 人必重复');
  assert(L.birthdayProbability(0) === 0, '0 人安全返回 0');

  const once = L.simulateBirthdayOnce(23, makeRng(9));
  assert(once.birthdays.length === 23 && once.matchIndices.length % 2 === 0, '模拟一次返回 23 个生日与成对索引');
  assert(once.hasMatch === (once.matchIndices.length > 0), '匹配标记与索引一致');
}

console.log('\n🪙 圣彼得堡悖论');
{
  assert(L.stPetersburgRound(() => 0.9).prize === 2, '第一次就正面得 2 元');
  const two = L.stPetersburgRound((() => { const v = [0.1, 0.9]; let i = 0; return () => v[i++]; })());
  assert(two.flips === 2 && two.prize === 4, '反面后正面得 4 元');

  const many = L.simulateStPetersburgMany(5000, makeRng(11));
  assert(many.games === 5000 && many.totalWin >= 10000 && many.maxWin >= 2, '5000 局收益统计正常');
  assert(many.games === 5000 && Number.isFinite(many.totalWin), '批量模拟不产生 NaN/Infinity');
}

console.log('\n✉️ 两信封悖论');
{
  const single = L.envelopeRound(() => 0.5);
  assert(single.amounts.length === 2 && Math.max(...single.amounts) === Math.min(...single.amounts) * 2, '两信封金额为 2 倍关系');
  assert(single.myAmount + single.otherAmount === single.small + single.large, '两边金额守恒');

  const many = L.simulateEnvelopeMany(30000, makeRng(22));
  assertClose(many.switchTotal / many.games, many.stayTotal / many.games, 1.5, '大量模拟下换与不换平均收益相同');
}

console.log('\n💊 辛普森悖论（药物对照）');
{
  const rng = makeRng(33);
  let allValid = true;
  for (let i = 0; i < 500; i++) {
    const r = L.generateSimpsonTrial(rng);
    if (!(r.aLightRate > r.bLightRate && r.aHeavyRate > r.bHeavyRate)) allValid = false;
    if (!(r.bOverallRate > r.aOverallRate)) allValid = false;
    if (r.aLight + r.aHeavy !== 200 || r.bLight + r.bHeavy !== 200) allValid = false;
  }
  assert(allValid, '500 组随机数据均满足：A 分组更优、B 总体更优、各组 200 人');
}

console.log('\n📐 贝特朗悖论');
{
  [['1', 1 / 3], ['2', 1 / 2], ['3', 1 / 4]].forEach(([method, expected]) => {
    const rng = makeRng(100 + Number(method));
    let long = 0;
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const chord = L.bertrandChord(method, rng);
      if (chord.length > Math.sqrt(3) - 1e-12) long += 1;
    }
    assertClose(long / trials, expected, 0.025, `方法${method} 长弦概率≈${expected.toFixed(3)}`);
    assertClose(L.bertrandTheory(method), expected, 1e-12, `方法${method} 理论值正确`);
  });
  const center = L.bertrandChord('3', () => 0.5);
  assert(Math.abs(center.length - 2) < 1e-6, '方法3 中点恰在圆心时返回直径');
}

console.log('\n🚌 等待时间悖论');
{
  assertClose(L.busTheory('fixed').expectedWait, 5, 1e-12, '固定 10 分钟一班：期望等待 5 分钟');
  assertClose(L.busTheory('uniform').expectedWait, 65 / 12, 1e-12, 'U(5,15)：期望等待 5.4167 分钟');
  assertClose(L.busTheory('exponential').expectedWait, 10, 1e-12, '指数分布：期望等待 10 分钟');

  const fixed = L.simulateBusWaitMany(3000, 'fixed', makeRng(55));
  assertClose(fixed.waitSum / fixed.total, 5, 0.25, '固定间隔模拟均值≈5 分钟');
  const uniform = L.simulateBusWaitMany(3000, 'uniform', makeRng(56));
  assertClose(uniform.waitSum / uniform.total, 65 / 12, 0.35, '均匀间隔模拟均值≈5.42 分钟');
  const exp = L.simulateBusWaitMany(3000, 'exponential', makeRng(57));
  assertClose(exp.waitSum / exp.total, 10, 0.7, '指数间隔模拟均值≈10 分钟');
  assert(Number.isFinite(L.generateBusInterval('exponential', () => 0)), '指数分布对 rng=0 也返回有限值');
  let threw = false;
  try { L.busTheory('bad'); } catch (e) { threw = true; }
  assert(threw, '未知分布抛错');
}

console.log(`\n总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
if (failed > 0) process.exit(1);

/**
 * simulation-engine.test.js — 排除选项后改答案 · 核心逻辑测试
 * 运行：node numfeel-site/pages/switch-answer-probability/simulation-engine.test.js
 */

var fs = require('fs');
var path = require('path');
var S = require('./simulation-engine.js');

var passed = 0;
var failed = 0;

function assert(cond, msg) {
  if (cond) { console.log('✅ ' + msg); passed++; }
  else { console.error('❌ ' + msg); failed++; }
}

function assertClose(actual, expected, tol, msg) {
  var ok = Math.abs(actual - expected) <= tol;
  if (ok) { console.log('✅ ' + msg + ' (actual=' + actual.toFixed(6) + ')'); passed++; }
  else { console.error('❌ ' + msg + ' expected=' + expected + ' actual=' + actual); failed++; }
}

function assertThrows(fn, msg) {
  var threw = false;
  try { fn(); } catch (e) { threw = true; }
  if (threw) { console.log('✅ ' + msg); passed++; }
  else { console.error('❌ ' + msg + ' (未抛异常)'); failed++; }
}

// ─────────────────────────────────────────────────────────
// 1. simulateOneRound 基础测试
// ─────────────────────────────────────────────────────────
console.log('\n── 1. simulateOneRound 基础测试 ──');

(function () {
  var r = S.simulateOneRound(4, 2);
  var required = ['correctAnswer', 'initialChoice', 'eliminated', 'remainingOption', 'switchWins', 'stayWins'];
  assert(required.every(function (k) { return k in r; }), '返回对象包含所有必需字段');

  assert(r.correctAnswer >= 0 && r.correctAnswer <= 3, 'correctAnswer 在 [0,3] 范围内');
  assert(r.initialChoice >= 0 && r.initialChoice <= 3, 'initialChoice 在 [0,3] 范围内');
  assert(r.eliminated.length === 2, 'eliminated 数组长度 = eliminateCount(2)');
  assert(r.eliminated.indexOf(r.correctAnswer) === -1, '被排除的选项不包含 correctAnswer');
  assert(r.eliminated.indexOf(r.initialChoice) === -1, '被排除的选项不包含 initialChoice（即使它是错的）');
  assert(r.remainingOption !== r.initialChoice, 'remainingOption 不等于 initialChoice');
  assert(r.eliminated.indexOf(r.remainingOption) === -1, 'remainingOption 不在 eliminated 中');
  // 互斥：只剩两个选项时恰有一个对，switchWins XOR stayWins 恒为 true
  assert(r.switchWins !== r.stayWins, 'switchWins 与 stayWins 互斥（K=N-2 时恒一个对一个错）');
})();

// 多轮验证不变量（覆盖 initialChoice==correctAnswer 的情形）
(function () {
  var ok = true;
  for (var i = 0; i < 2000; i++) {
    var r = S.simulateOneRound(4, 2);
    if (r.eliminated.indexOf(r.correctAnswer) !== -1) { ok = false; break; }
    if (r.eliminated.indexOf(r.initialChoice) !== -1) { ok = false; break; }
    if (r.remainingOption === r.initialChoice) { ok = false; break; }
    if (r.eliminated.indexOf(r.remainingOption) !== -1) { ok = false; break; }
    if (r.switchWins === r.stayWins) { ok = false; break; }
  }
  assert(ok, '2000 轮 4选2 全部满足不变量');
})();

// ─────────────────────────────────────────────────────────
// 2. simulateBatch 统计测试
// ─────────────────────────────────────────────────────────
console.log('\n── 2. simulateBatch 统计测试 ──');

(function () {
  var stay = S.simulateBatch(10000, 'stay', 4, 2);
  assert(stay.total === 10000, 'stay total = 10000');
  assertClose(stay.rate, 0.25, 0.05, "stay 10000 轮正确率 ~0.25");

  var sw = S.simulateBatch(10000, 'switch', 4, 2);
  assertClose(sw.rate, 0.75, 0.05, "switch 10000 轮正确率 ~0.75");

  var rnd = S.simulateBatch(10000, 'random', 4, 2);
  assertClose(rnd.rate, 0.50, 0.05, "random 10000 轮正确率 ~0.50");
})();

// ─────────────────────────────────────────────────────────
// 3. theoreticalRate 精确计算
// ─────────────────────────────────────────────────────────
console.log('\n── 3. theoreticalRate 精确计算 ──');

assertClose(S.theoreticalRate('stay', 4, 2), 0.25, 1e-9, "(stay, N=4, K=2) = 0.25");
assertClose(S.theoreticalRate('switch', 4, 2), 0.75, 1e-9, "(switch, N=4, K=2) = 0.75");
assertClose(S.theoreticalRate('random', 4, 2), 0.5, 1e-9, "(random, N=4, K=2) = 0.5");
assertClose(S.theoreticalRate('stay', 3, 1), 1 / 3, 1e-9, "(stay, N=3, K=1) = 1/3（蒙提霍尔）");
assertClose(S.theoreticalRate('switch', 3, 1), 2 / 3, 1e-9, "(switch, N=3, K=1) = 2/3（经典蒙提霍尔）");
assertClose(S.theoreticalRate('switch', 5, 3), 0.8, 1e-9, "(switch, N=5, K=3) = 0.8 (K=N-2 退化)");

// K < N-2 的非退化情形：(N-1)/(N(N-1-K))
assertClose(S.theoreticalRate('switch', 6, 2), 5 / (6 * 3), 1e-9, "(switch, N=6, K=2) = 5/18");
assertClose(S.theoreticalRate('stay', 6, 2), 1 / 6, 1e-9, "(stay, N=6, K=2) = 1/6");

// ─────────────────────────────────────────────────────────
// 4. validateParams 边界测试
// ─────────────────────────────────────────────────────────
console.log('\n── 4. validateParams 边界测试 ──');

assert(S.validateParams(4, 2).valid === true, '(4,2) valid');
assert(S.validateParams(3, 1).valid === true, '(3,1) valid（最小蒙提霍尔）');
assert(S.validateParams(6, 3).valid === true, '(6,3) valid（K=N-2 边界）');
assert(S.validateParams(4, 3).valid === false, '(4,3) invalid（K > N-2，等于直接给答案）');
assert(S.validateParams(2, 0).valid === false, '(2,0) invalid（无信息增益）');
assert(S.validateParams(1, 0).valid === false, '(1,0) invalid（N 太小）');
assert(S.validateParams(4, 0).valid === false, '(4,0) invalid（K 必须 >=1）');
assert(S.validateParams(4, -1).valid === false, '(4,-1) invalid（K 负数）');

// K < N-2 时，换选仍是从剩余选项里随机挑一个，模拟应贴近理论值
assertClose(S.simulateBatch(30000, 'switch', 6, 2).rate, 5 / 18, 0.015, "模拟 (switch, N=6, K=2) ≈ 5/18");
assertClose(S.theoreticalRate('random', 6, 2), (1 / 6 + 5 / 18) / 2, 1e-9, "(random, N=6, K=2) = 平均");

// 非法参数调用 simulateOneRound 应抛异常
assertThrows(function () { S.simulateOneRound(4, 3); }, 'simulateOneRound(4,3) 抛异常');
assertThrows(function () { S.simulateOneRound(1, 0); }, 'simulateOneRound(1,0) 抛异常');
assertThrows(function () { S.simulateOneRound(0, 2); }, 'simulateOneRound(0,2) 抛异常（0 不会回退到默认值 4）');
assertThrows(function () { S.simulateOneRound(4, NaN); }, 'simulateOneRound(4,NaN) 抛异常');
assertThrows(function () { S.simulateOneRound(Infinity, 2); }, 'simulateOneRound(Infinity,2) 抛异常');

// ─────────────────────────────────────────────────────────
// 5. 入口参数整数化 / 范围校验 / 钳制
// ─────────────────────────────────────────────────────────
console.log('\n── 5. 入口参数整数化 / 范围校验 / 钳制 ──');

// N/K 非整数统一向下取整，模拟与理论口径一致
assert(S.validateParams(4.9, 2.9).valid === true, '(4.9,2.9) 向下取整为 (4,2) 后 valid');
var rFrac = S.simulateOneRound(4.9, 2.9);
assert(rFrac.correctAnswer >= 0 && rFrac.correctAnswer <= 3, 'simulateOneRound(4.9,2.9) 按 N=4 生成 correctAnswer');
assert(rFrac.initialChoice >= 0 && rFrac.initialChoice <= 3, 'simulateOneRound(4.9,2.9) 按 N=4 生成 initialChoice');
assert(rFrac.eliminated.length === 2, 'simulateOneRound(4.9,2.9) 按 K=2 排除');
assert(rFrac.eliminated.every(function (o) { return o >= 0 && o <= 3; }), 'simulateOneRound(4.9,2.9) 排除下标在 [0,3]');
assertClose(S.theoreticalRate('stay', 4.9, 2.9), 0.25, 1e-9, 'theoreticalRate stay(4.9,2.9) 按 (4,2) = 0.25');
assertClose(S.theoreticalRate('switch', 4.9, 2.9), 0.75, 1e-9, 'theoreticalRate switch(4.9,2.9) 按 (4,2) = 0.75');
var batchFrac = S.simulateBatch(10.9, 'stay', 4.9, 2.9);
assert(batchFrac.total === 10, 'simulateBatch rounds 小数 10.9 向下取整为 10');
assert(batchFrac.wins >= 0 && batchFrac.wins <= 10, 'simulateBatch 小数 rounds wins 在 [0,10]');
assertClose(batchFrac.rate, batchFrac.wins / 10, 1e-12, 'simulateBatch 小数 rounds rate 与 total 一致');

// rounds 负数 / NaN / 0 / 小数 / 超大值钳制
var negBatch = S.simulateBatch(-5, 'stay', 4, 2);
assert(negBatch.total === 0 && negBatch.wins === 0 && negBatch.rate === 0, 'simulateBatch 负 rounds 钳制为 0');
var nanBatch = S.simulateBatch(NaN, 'stay', 4, 2);
assert(nanBatch.total === 0 && nanBatch.wins === 0 && nanBatch.rate === 0, 'simulateBatch NaN rounds 钳制为 0');
var zeroBatch = S.simulateBatch(0, 'stay', 4, 2);
assert(zeroBatch.total === 0 && zeroBatch.wins === 0 && zeroBatch.rate === 0, 'simulateBatch 0 rounds 返回 0');
var hugeBatch = S.simulateBatch(1e12, 'stay', 4, 2);
assert(hugeBatch.total === S.MAX_ROUNDS, 'simulateBatch 超大 rounds 钳制到 MAX_ROUNDS');
assert(hugeBatch.wins >= 0 && hugeBatch.wins <= hugeBatch.total, 'simulateBatch 超大 rounds wins 合法');
assert(hugeBatch.rate >= 0 && hugeBatch.rate <= 1, 'simulateBatch 超大 rounds rate 在 [0,1]');
var infBatch = S.simulateBatch(Infinity, 'switch', 4, 2);
assert(infBatch.total === S.MAX_ROUNDS && isFinite(infBatch.rate), 'simulateBatch Infinity rounds 钳制到 MAX_ROUNDS');

// theoreticalRate / simulateBatch 对非法 N/K 统一抛错
assertThrows(function () { S.theoreticalRate('stay', 4, 3); }, 'theoreticalRate(4,3) 抛异常');
assertThrows(function () { S.theoreticalRate('switch', 1, 0); }, 'theoreticalRate(1,0) 抛异常');
assertThrows(function () { S.theoreticalRate('random', 0, 2); }, 'theoreticalRate(0,2) 抛异常');
assertThrows(function () { S.theoreticalRate('stay', 4, NaN); }, 'theoreticalRate(4,NaN) 抛异常');
assertThrows(function () { S.theoreticalRate('stay', Infinity, 2); }, 'theoreticalRate(Infinity,2) 抛异常');
assertThrows(function () { S.simulateBatch(10, 'stay', 4, 3); }, 'simulateBatch(4,3) 抛异常');
assertThrows(function () { S.simulateBatch(10, 'stay', 1, 0); }, 'simulateBatch(1,0) 抛异常');

// ─────────────────────────────────────────────────────────
// 6. 随机排除完整口径（A 25% / D 25% / 正确项已被误删 50%）
// ─────────────────────────────────────────────────────────
console.log('\n── 6. 随机排除完整口径 ──');

var reN4K2 = S.randomExclusionRates(4, 2);
assertClose(reN4K2.chosen, 0.25, 1e-9, '随机排除 N=4,K=2：已选 A 正确率 = 25%');
assertClose(reN4K2.eachRemaining, 0.25, 1e-9, '随机排除 N=4,K=2：剩下每个选项正确率 = 25%');
assertClose(reN4K2.deletedRisk, 0.5, 1e-9, '随机排除 N=4,K=2：正确项已被误删 = 50%');
assertClose(reN4K2.conditionedEachRemaining, 0.5, 1e-9, '事后确认未被误删时 A/D 才各 50%');
var reN3K1 = S.randomExclusionRates(3, 1);
assertClose(reN3K1.chosen, 1 / 3, 1e-9, '随机排除 N=3,K=1：已选正确率 = 1/3');
assertClose(reN3K1.deletedRisk, 1 / 3, 1e-9, '随机排除 N=3,K=1：正确项已被误删 = 1/3');
assertClose(reN3K1.conditionedEachRemaining, 0.5, 1e-9, '随机排除 N=3,K=1：条件未被误删时各 50%');

var appSrc = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
var htmlSrc = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
[
  'A 仍 25%',
  'D 仍 25%',
  '50% 概率正确项已被误删',
  '事后确认 B、C 恰好都错',
  '才各占 50%'
].forEach(function (phrase) {
  assert(appSrc.indexOf(phrase) !== -1, 'app.js 随机排除文案包含：' + phrase);
  assert(htmlSrc.indexOf(phrase) !== -1, 'index.html 随机排除文案包含：' + phrase);
});
[
  '条件概率让两者各占 50%',
  '两者地位对称，各占 50%',
  '它们各占 1/2，改不改都一样',
  'A 和 D 退回各 1/2'
].forEach(function (oldPhrase) {
  assert(appSrc.indexOf(oldPhrase) === -1, 'app.js 已移除旧的错误表述：' + oldPhrase);
  assert(htmlSrc.indexOf(oldPhrase) === -1, 'index.html 已移除旧的错误表述：' + oldPhrase);
});

// ─────────────────────────────────────────────────────────
// 汇总
// ─────────────────────────────────────────────────────────
console.log('\n──────────────────────────────────');
console.log('通过 ' + passed + ' / 失败 ' + failed);
if (failed > 0) {
  process.exit(1);
}

/**
 * 一番赏期望值计算器 · 纯逻辑单测
 * 运行: node numfeel-site/pages/yibanshang-ev/logic.test.js
 * （或进入页面目录运行 node logic.test.js）
 */
'use strict';

let passed = 0;
let failed = 0;

/**
 * 断言条件为真。
 * @param {boolean} condition 条件
 * @param {string} msg 描述
 * @returns {void}
 */
function assert(condition, msg) {
  if (condition) {
    console.log('✅ ' + msg);
    passed++;
  } else {
    console.error('❌ ' + msg);
    failed++;
  }
}

/**
 * 断言两个数在误差内相等。
 * @param {number} actual 实际值
 * @param {number} expected 期望值
 * @param {number} tol 容差
 * @param {string} msg 描述
 * @returns {void}
 */
function assertClose(actual, expected, tol, msg) {
  assert(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    msg + '（实际 ' + actual + '，期望 ' + expected + ' ± ' + tol + '）'
  );
}

const L = require('./logic.js');
const prizes = L.cloneDefaultPrizes();

/* ── 默认奖池与期望 ─────────────────────────────────────── */

assert(prizes.length === 5, '默认奖池共 5 行（A / B / C-H / I / J）');
assert(L.totalCards(prizes) === 9999, '常规奖券总张数 = 9,999（Last 赏不计入）');
assert(L.totalValue(prizes, 'refPrice') === 2115092, '参考价总估值 = 2,115,092');
assert(L.totalValue(prizes, 'realValue') === 207365, '真实估值总额 = 207,365');

const exp = L.calcExpectations(prizes);
assertClose(exp.ref, 211.5, 0.1, '按参考价的单抽期望约 ¥211.5');
assertClose(exp.real, 20.7, 0.1, '按真实估值的单抽期望约 ¥20.7');
assertClose(exp.ratio, 10.2, 0.1, '参考价 / 真实估值约 10.2 倍');
assert(L.DEFAULT_PRICE === 200, '默认票价 ¥200');
assert(L.DEFAULT_LAST_VALUE === 16000, '默认 Last 赏真实估值 ¥16,000');
assert(L.DEFAULT_LAST_REF_PRICE === 20499, '默认 Last 赏参考价 ¥20,499');

/* ── 概率 ───────────────────────────────────────────────── */

const prob = L.calcDrawProbabilities(prizes);
assert(prob.counts.cable === 9991 && prob.counts.mousePlus === 8 && prob.counts.grand === 1, '分类计数：数据线 9991 / 鼠标以上 8 / A 赏 1');
assertClose(prob.cable * 100, 99.92, 0.01, '抽中数据线概率约 99.92%');
assertClose(prob.mousePlus * 100, 0.08, 0.001, '抽中鼠标以上概率约 0.08%');
assertClose(prob.grand * 100, 0.01, 0.0005, '抽中 A 赏概率约 0.01%');
assert(prob.cable + prob.mousePlus <= 1 + 1e-12, '数据线与鼠标以上概率之和 ≤ 1');
assert(prob.counts.cable + prob.counts.mousePlus === 9999, '两类合计张数等于总张数');

/* ── 划算阈值 ───────────────────────────────────────────── */

const premium = L.getPremiumStats(prizes, true);
assert(premium.count === 8 && premium.value === 50000, '鼠标以上大奖共 8 张，真实估值合计 ¥50,000');
assert(L.getBaselineValue(prizes) === 15, '最低档底价 vc = J 赏真实估值 ¥15');
assert(
  L.getBaselineValue(prizes.concat([{ level: 'K', name: '鼠标', count: 1, refPrice: 0, realValue: 0, role: 'mouse' }])) === 15,
  '底价优先取数据线最低估值，不受新增零值鼠标行影响'
);

const threshold = L.calcThreshold(prizes, 200);
assertClose(threshold, 269.6216, 0.001, '阈值公式 R=(50000-8×15)/(200-15)=269.62');
assertClose(threshold, 270, 0.5, '¥200 票价下划算阈值约 270 张');
assert(Math.floor(threshold) === 269, '严格满足单抽期望 ≥ ¥200 的最大整数剩余张数为 269');

const custom = [
  { level: 'A', name: '大奖', count: 2, refPrice: 1000, realValue: 1000, role: 'grand' },
  { level: 'J', name: '保底', count: 98, refPrice: 10, realValue: 10, role: 'cable' }
];
assertClose(L.calcThreshold(custom, 100), (2000 - 2 * 10) / 90, 1e-9, '通用公式推广：R=(V-k·vc)/(c-vc)');
assert(L.calcThreshold([], 200) === 0, '空奖池阈值为 0');
assert(L.calcThreshold(prizes, 15) === Infinity, '票价等于底价时阈值无上限（Infinity）');
assert(L.calcThreshold(prizes, 0) === 0, '票价非正时阈值返回 0');

/* ── 等漏概率（超几何） ─────────────────────────────────── */

const leak270 = L.calcLeakProbability(9999, 270);
const leakFloor = L.calcLeakProbability(9999, Math.floor(threshold));
assertClose(leak270, 0.027, 0.0001, '剩余降到 270 张时 A 还在的概率约 2.7%');
assertClose(leak270, 270 / 9999, 1e-12, '等漏概率等于 R/N（超几何恒等式）');
assertClose(leakFloor, 0.0269, 0.0002, '按整数门槛 269 张计算也约 2.7%');
assert(L.calcLeakProbability(9999, 0) === 0, '剩余 0 张时 A 不可能还在');
assert(L.calcLeakProbability(9999, 9999) === 1, '整箱未动时 A 一定还在');
assert(L.calcLeakProbability(9999, 12000) === 1, '剩余数超过总数时截断为 1');
assert(L.calcLeakProbability(0, 270) === 0, '总张数为 0 时安全返回 0');

/* ── 包尾利润 ───────────────────────────────────────────── */

const profit200 = L.calcBuyoutProfit(prizes, 200, { price: 200, lastValue: 16000 });
const profit270 = L.calcBuyoutProfit(prizes, 270, { price: 200, lastValue: 16000 });
assertClose(profit200, 28880, 1e-9, '剩余 200 张包尾利润 = ¥28,880');
assertClose(profit270, 15930, 1e-9, '剩余 270 张包尾利润 = ¥15,930');
const breakeven = L.calcBuyoutBreakeven(prizes, { price: 200, lastValue: 16000 });
assertClose(breakeven, 356.1081, 0.001, '包尾盈亏平衡点约 356.1 张');
assertClose(L.calcBuyoutProfit(prizes, 356, { price: 200, lastValue: 16000 }), 20, 1e-9, '356 张时包尾仍微赚 ¥20');
assert(L.calcBuyoutProfit(prizes, 357, { price: 200, lastValue: 16000 }) < 0, '357 张时包尾转亏');
assert(L.calcBuyoutProfit(prizes, 7, { price: 200, lastValue: 16000 }) === null, '剩余少于 8 张时无法容纳全部大奖，返回 null');
assert(L.calcBuyoutProfit(prizes, 0, { price: 200, lastValue: 16000 }) === 0, '剩余 0 张包尾利润为 0');

const profitNoLast = L.calcBuyoutProfit(prizes, 200, { price: 200, lastValue: 0 });
assertClose(profit200 - profitNoLast, 16000, 1e-9, 'Last 赏估值只计入包尾利润一次');
const profitNoGrand = L.calcBuyoutProfit(prizes, 200, { price: 200, lastValue: 16000, includeGrand: false });
assertClose(profitNoGrand, -16105, 1e-9, 'A 赏不在时（其余按底价）200 张包尾利润 = -¥16,105');
const breakevenNoGrand = L.calcBuyoutBreakeven(prizes, { price: 200, lastValue: 16000, includeGrand: false });
assertClose(breakevenNoGrand, 112.9459, 0.001, 'A 赏不在时包尾盈亏平衡点约 113 张');

const curve = L.buildBuyoutCurve(prizes, { maxRemaining: 9999, price: 200, lastValue: 16000, extraPoints: [200, 270, 356] });
assert(curve.length > 10, '包尾利润曲线生成足够采样点');
assert(curve[0].remaining === 8, '曲线起点为大奖张数 8');
assert(curve[curve.length - 1].remaining === 9999, '曲线终点为整箱 9999 张');
assert(curve.some((point) => point.remaining === 200) && curve.some((point) => point.remaining === 270), '曲线包含 200 与 270 关键张数');
for (let i = 1; i < curve.length; i++) {
  if (!(curve[i].profit < curve[i - 1].profit)) {
    assert(false, '包尾利润随剩余张数单调下降');
    break;
  }
  if (i === curve.length - 1) assert(true, '包尾利润随剩余张数单调下降');
}

/* ── 参数敏感性 ─────────────────────────────────────────── */

const edited = L.cloneDefaultPrizes();
edited[0].realValue = 99000;
const editedExp = L.calcExpectations(edited);
assertClose(editedExp.real, (207365 - 45000 + 99000) / 9999, 1e-9, '修改 A 赏真实估值后单抽期望同步变化');
assert(editedExp.totalRef === exp.totalRef, '修改真实估值不影响参考价期望（反之亦然）');

const noLastDefault = { ...L.DEFAULT_CONFIG, lastValue: 0 };
assert(L.calcExpectations(prizes).real === exp.real, 'Last 赏估值不影响常规单抽期望（单抽口径）');
assert(noLastDefault.lastValue === 0, '配置对象可安全展开覆盖');

/* ── 辅助函数边界 ───────────────────────────────────────── */

assert(L.totalCards([{ count: -3 }, { count: '2' }, null]) === 2, '非法/负/字符串张数安全处理');
assert(L.calcExpectations([]).ref === 0 && L.calcExpectations([]).real === 0, '空奖池期望为 0');
assert(L.calcDrawProbabilities([]).cable === 0, '空奖池概率为 0');
assert(L.calcDrawProbabilities([{ level: 'K', name: 'Type-C 线', count: 5 }]).cable === 1, '缺少 role 时按名称识别数据线');
assert(L.calcDrawProbabilities([{ level: 'A 赏', name: '神秘大奖', count: 1 }, { level: 'J', name: '线', count: 1 }]).grand === 0.5, '缺少 role 时按奖级识别 A 赏');

/* ── 蒙特卡洛模拟 ───────────────────────────────────────── */

const rngA = L.createRng(12345);
const rngB = L.createRng(12345);
assert(rngA() === rngB() && rngA() === rngB(), '相同种子的随机数序列一致');
assert(L.createRng(1)() !== L.createRng(2)(), '不同种子产生不同随机数');

const simA = L.simulateDraws(prizes, { draws: 1000, trials: 400, seed: 20261227, price: 200, bins: 24 });
const simB = L.simulateDraws(prizes, { draws: 1000, trials: 400, seed: 20261227, price: 200, bins: 24 });
assert(simA.mean === simB.mean && simA.variance === simB.variance, '固定随机种子下模拟结果可复现');
assert(simA.draws === 1000 && simA.trials === 400, '模拟每轮抽 1000 张、共 400 轮');
assert(simA.cost === 200000, '1000 张票款合计 ¥200,000');
assert(simA.variance > 0 && simA.std > 0, '模拟展示出非零方差（收益有波动）');
assert(simA.bins.length === 24 && simA.bins.reduce((sum, bin) => sum + bin.count, 0) === 400, '直方图 24 个分箱覆盖全部模拟轮次');
assertClose(simA.mean, simA.theoreticalMean, 2500, '模拟均值接近理论均值（真实估值 × 1000 − 票款）');
assertClose(simA.theoreticalMean, -179261.43, 1, '1000 抽理论平均净收益约 -¥179,261');
assert(simA.max < 0, '默认案例连抽 1000 张不可能盈利（最高理论回报也不足票款）');

const smallSim = L.simulateDraws([{ level: 'J', name: '线', count: 10, realValue: 15, role: 'cable' }], { draws: 100, trials: 20, seed: 7, price: 200, bins: 4 });
assert(smallSim.draws === 10 && smallSim.variance === 0, '小奖池抽数自动截断且单结果方差为 0');
assert(smallSim.bins.reduce((sum, bin) => sum + bin.count, 0) === 20, '零方差情况下分箱仍统计全部轮次');

const emptySim = L.simulateDraws([], { draws: 1000, trials: 10 });
assert(emptySim.draws === 0 && emptySim.bins.length === 0, '空奖池模拟安全返回空结果');

console.log('\n' + (failed === 0 ? '全部通过' : '存在失败') + '：' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);

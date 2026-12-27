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
assertClose(threshold, 269.62, 0.05, '¥200 票价下划算阈值精确 269.62 张');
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

const leakK2 = 1 - (9730 * 9729) / (9999 * 9998);
assertClose(L.calcLeakProbability(9999, 269, 2), leakK2, 1e-12, 'A 赏 2 张时等漏概率按超几何 1−C(N−R,K)/C(N,K) 计算');
assertClose(L.calcLeakProbability(9999, 269, 2) * 100, 5.31, 0.02, 'A 赏 2 张、剩 269 张时至少 1 张 A 仍在的概率约 5.31%');
assertClose(L.calcLeakProbability(10, 8, 2), 44 / 45, 1e-12, 'A 赏 2 张、10 张剩 8 张时至少 1 张仍在的概率 44/45');
assert(L.calcLeakProbability(10, 9, 2) === 1, '只抽走 1 张时 2 张 A 赏不可能全部离箱');
assert(L.calcLeakProbability(9999, 269, 0) === 0, 'A 赏 0 张时等漏概率为 0');
assertClose(L.calcLeakProbability(9999, 269, 1), 269 / 9999, 1e-12, 'A 赏 1 张与旧公式 R/N 完全一致');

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

/* ── 模拟抽奖：奖池初始化与不放回抽 ─────────────────────── */

function boxCount(box, level) {
  return box.rows.filter((row) => row.level === level).reduce((sum, row) => sum + row.count, 0);
}

const simBox = L.createBox(prizes, L.DEFAULT_SIM_REMAINING);
assert(L.DEFAULT_SIM_REMAINING === 9983, '模拟箱默认剩余 9983 张（对应 B 站截图时点）');
assert(simBox.remaining === 9983 && simBox.initialRemaining === 9983, 'createBox 按 9983 张初始化');
assert(
  boxCount(simBox, 'A') === 1 && boxCount(simBox, 'B') === 1 && boxCount(simBox, 'C-H') === 6 &&
  boxCount(simBox, 'I') === 300 && boxCount(simBox, 'J') === 9675,
  '9983 张开局：A 1 / B 1 / C-H 6 / I 300 / J 9675（先从最低档 J 扣 16 张，大奖全保留）'
);
assert(simBox.rows.reduce((sum, row) => sum + row.count, 0) === simBox.remaining, '箱内各行数量之和等于剩余张数');
assert(simBox.lastAwarded === false && simBox.lastPrize.realValue === 16000, 'Last 赏初始未发放且估值 ¥16,000');

const fullBox = L.createBox(prizes);
assert(fullBox.remaining === 9999 && boxCount(fullBox, 'J') === 9691, '不传 remaining 时按整箱 9999 张初始化');
assert(L.createBox(prizes, 12000).remaining === 9999, 'remaining 超过总数时截断为整箱');
assert(L.createBox(prizes, 0).remaining === 0 && L.createBox(prizes, 0).rows.length === 0, 'remaining=0 时得到空箱');
assert(L.createBox([]).remaining === 0, '空奖池初始化安全返回空箱');

const draw1 = L.drawFromBox(simBox, 1, { rng: L.createRng(42) });
assert(draw1.regularDrawn === 1 && draw1.draws.length === 1 && draw1.draws[0].isLast === false, '单抽只出 1 张常规奖券');
assert(draw1.box.remaining === 9982, '单抽后剩余张数减 1');
assert(draw1.box.rows.reduce((sum, row) => sum + row.count, 0) === 9982, '单抽后各行合计与剩余张数一致');
assert(draw1.lastAwarded === false && draw1.box.lastAwarded === false, '未到箱底不会发 Last 赏');
assert(simBox.remaining === 9983, 'drawFromBox 不修改传入的原箱（纯函数）');

const drawA = L.drawFromBox(simBox, 3, { rng: L.createRng(42) });
const drawB = L.drawFromBox(simBox, 3, { rng: L.createRng(42) });
assert(
  JSON.stringify(drawA.draws) === JSON.stringify(drawB.draws) && drawA.box.remaining === drawB.box.remaining,
  '相同随机种子下不放回抽取结果可复现'
);
assert(drawA.draws.length === 3 && drawA.regularDrawn === 3 && drawA.box.remaining === 9980, '三连抽不放回抽 3 张');

const tinyPrizes = [
  { level: 'A', name: '大奖', count: 1, refPrice: 1000, realValue: 1000, role: 'grand' },
  { level: 'J', name: '线', count: 9, refPrice: 10, realValue: 10, role: 'cable' }
];
const tinyBox = L.createBox(tinyPrizes, 10);
const tinyDraw = L.drawFromBox(tinyBox, 10, { rng: L.createRng(7) });
assert(tinyDraw.regularDrawn === 10 && tinyDraw.box.remaining === 0, '抽空整箱时普通奖券全部抽完');
assert(tinyDraw.draws.length === 11, '抽空整箱：10 张常规奖券 + 1 张 Last 赏');
assert(tinyDraw.draws.filter((item) => item.isLast).length === 1 && tinyDraw.draws[10].isLast === true, 'Last 赏只在最后一张之后追加一次');
assert(tinyDraw.draws.filter((item) => !item.isLast).length === 10, '常规抽奖条目不含 Last 赏');
assert(tinyDraw.lastAwarded === true && tinyDraw.box.lastAwarded === true, '箱底清空时标记 Last 已发放');
const extraDraw = L.drawFromBox(tinyDraw.box, 5);
assert(extraDraw.draws.length === 0 && extraDraw.lastAwarded === false && extraDraw.regularDrawn === 0, '空箱再抽返回空数组且不重复发 Last');
assert(extraDraw.box.lastAwarded === true, '空箱抽奖后仍保持 Last 已发放状态');

const twoBox = L.createBox([{ level: 'J', name: '线', count: 2, realValue: 15, role: 'cable' }], 2);
const twoStep1 = L.drawFromBox(twoBox, 1, { rng: () => 0 });
assert(twoStep1.draws.length === 1 && twoStep1.draws[0].isLast === false && twoStep1.lastAwarded === false, '剩 2 张抽 1 张不发 Last');
const twoStep2 = L.drawFromBox(twoStep1.box, 1, { rng: () => 0 });
assert(twoStep2.draws.length === 2 && twoStep2.draws[0].isLast === false && twoStep2.draws[1].isLast === true, '最后 1 张抽完才附赠 Last 赏');
assert(twoStep2.draws[1].level === 'Last' && twoStep2.draws[1].realValue === 16000, 'Last 赏奖品信息与估值正确');
const overDraw = L.drawFromBox(twoBox, 5, { rng: () => 0 });
assert(overDraw.regularDrawn === 2 && overDraw.draws.length === 3 && overDraw.draws[2].isLast === true, '请求张数超过剩余时抽完剩余并附 Last 赏');

const customLast = L.createBox(tinyPrizes, 1, {
  lastPrize: { level: 'Last', name: '自定 Last', refPrice: 8888, realValue: 6000, role: 'last' }
});
const customLastDraw = L.drawFromBox(customLast, 1, { rng: () => 0 });
assert(customLastDraw.draws[1].isLast === true && customLastDraw.draws[1].realValue === 6000, 'createBox 支持自定义 Last 赏估值');

/* ── 模拟抽奖：历史汇总 ─────────────────────────────────── */

const history = [
  { level: 'J', name: '线', role: 'cable', realValue: 15, refPrice: 200, isLast: false },
  { level: 'A', name: '大奖', role: 'grand', realValue: 45000, refPrice: 49999, isLast: false },
  { level: 'J', name: '线', role: 'cable', realValue: 15, refPrice: 200, isLast: false },
  { level: 'Last', name: '预售 iPhone', role: 'last', realValue: 16000, refPrice: 20499, isLast: true }
];
const summary = L.summarizeDrawHistory(history, 200);
assert(summary.regularCount === 3 && summary.lastCount === 1 && summary.awardCount === 4, '汇总抽数：3 张常规 + 1 张 Last');
assert(summary.spent === 600, '总花费只按常规抽数计费（Last 赏免费赠送）');
assert(summary.realValueTotal === 61030 && summary.refValueTotal === 70898, '真实/参考估值合计包含 Last 赏');
assert(summary.net === 60430, '当前净盈亏 = 真实估值合计 − 总花费');
assert(summary.cableCount === 2 && summary.mousePlusCount === 1 && summary.grandCount === 1, '档位计数：数据线 / 鼠标以上 / A 赏');
assertClose(summary.cableRatio, 2 / 3, 1e-12, '数据线占比按常规抽数计算（Last 不压低占比）');
const emptySummary = L.summarizeDrawHistory([], 200);
assert(emptySummary.regularCount === 0 && emptySummary.spent === 0 && emptySummary.net === 0, '空历史汇总全为 0');

/* ── 抽 N 发校验与不放回 ───────────────────────────────── */

const valid5 = L.validateDrawCount('5', 100);
assert(valid5.ok === true && valid5.count === 5 && valid5.message === '', '合法输入「5」通过校验并返回整数 5');
assert(L.validateDrawCount(' 12 ', 100).ok === true && L.validateDrawCount(12, 100).count === 12, '数字或带空白的整数输入均可通过校验');
assert(L.validateDrawCount('', 100).ok === false, '空输入被拒绝');
assert(L.validateDrawCount('   ', 100).ok === false, '纯空白输入被拒绝');
assert(L.validateDrawCount('0', 100).ok === false, '0 发被拒绝');
assert(L.validateDrawCount('-3', 100).ok === false && L.validateDrawCount(-3, 100).ok === false, '负数输入被拒绝');
assert(L.validateDrawCount('1.5', 100).ok === false && L.validateDrawCount(1.5, 100).ok === false, '小数输入被拒绝');
assert(L.validateDrawCount('2.0', 100).ok === false, '带小数点的 2.0 也按非整数拒绝');
assert(L.validateDrawCount('1e2', 100).ok === false && L.validateDrawCount('abc', 100).ok === false, '科学计数法与非数字输入被拒绝');
assert(L.validateDrawCount('101', 100).ok === false && L.validateDrawCount('101', 100).message.indexOf('100') !== -1, '超过剩余张数被拒绝并提示上限');
assert(L.validateDrawCount('1', 0).ok === false, '箱内剩余 0 张时任何抽数都被拒绝');
assert(L.validateDrawCount('99999999999999999999', 100).ok === false, '超大数字输入被安全拒绝');

const rngN = L.createRng(20261227);
const drawNBox = L.createBox(prizes, L.DEFAULT_SIM_REMAINING);
const drawNResult = L.drawFromBox(drawNBox, 25, { rng: rngN });
const drawNRepeat = L.drawFromBox(drawNBox, 25, { rng: L.createRng(20261227) });
assert(drawNResult.regularDrawn === 25 && drawNResult.draws.length === 25, '抽 N 发（25 发）不放回抽取 25 张常规奖券');
assert(drawNResult.box.remaining === 9958, '抽 25 发后剩余张数从 9983 减到 9958');
assert(drawNResult.box.rows.reduce((sum, row) => sum + row.count, 0) === 9958, '抽 25 发后箱内各行数量之和仍等于剩余张数');
assert(JSON.stringify(drawNResult.draws) === JSON.stringify(drawNRepeat.draws), '抽 N 发在固定随机种子下结果可复现');
assert(drawNBox.remaining === 9983, '抽 N 发不修改传入的原箱状态');

const drawToBottom = L.createBox(tinyPrizes, 10);
const drawAllAtOnce = L.drawFromBox(drawToBottom, 10, { rng: L.createRng(9) });
assert(drawAllAtOnce.regularDrawn === 10 && drawAllAtOnce.draws.length === 11, '抽 N 发一次抽空 10 张时仍追加 1 张 Last 赏');
assert(drawAllAtOnce.draws[10].isLast === true && drawAllAtOnce.lastAwarded === true, '一次抽空时 Last 赏只追加在末尾一次');
const drawBottomOnce = L.createBox(twoBox.rows, 2);
const drawOneShort = L.drawFromBox(drawBottomOnce, 1, { rng: () => 0 });
assert(drawOneShort.lastAwarded === false && drawOneShort.box.remaining === 1, '剩 2 张抽 1 发不触发 Last 赏');
const drawLastOne = L.drawFromBox(drawOneShort.box, 1, { rng: () => 0 });
assert(drawLastOne.draws.length === 2 && drawLastOne.draws[1].isLast === true && drawLastOne.lastAwarded === true, 'Last 赏边界：抽走最后 1 张的抽数触发 Last 赏');

/* ── 设置剩余张数：随机抽取构成与校验 ───────────────────── */

assert(L.validateRemainingCount('1').ok === true && L.validateRemainingCount('1').value === 1, '剩余张数允许 1');
assert(L.validateRemainingCount('9999').ok === true && L.validateRemainingCount('9999').value === 9999, '剩余张数允许 9999');
assert(L.validateRemainingCount('0').ok === false, '剩余张数 0 被拒绝');
assert(L.validateRemainingCount('10000').ok === false, '剩余张数 10000 被拒绝');
assert(L.validateRemainingCount('1.5').ok === false && L.validateRemainingCount('-2').ok === false, '剩余张数小数/负数被拒绝');
assert(L.validateRemainingCount('').ok === false, '剩余张数空输入被拒绝');

const propFull = L.createProportionalBox(prizes, 9999, {
  rng: () => { throw new Error('R=9999 不应消耗随机数'); }
});
assert(propFull.remaining === 9999 && boxCount(propFull, 'A') === 1 && boxCount(propFull, 'J') === 9691, 'R=9999 时构成为完整整箱，不消耗随机数');
assert(propFull.rows.reduce((sum, row) => sum + row.count, 0) === 9999, 'R=9999 时各行合计等于 9999');

function assertProportionalInvariants(box, remaining, label) {
  assert(box.remaining === remaining && box.initialRemaining === remaining, label + '：箱内总数等于 ' + remaining);
  assert(box.rows.reduce((sum, row) => sum + row.count, 0) === remaining, label + '：各行数量之和等于 ' + remaining);
  assert(
    box.rows.every((row) => Number.isInteger(row.count) && row.count > 0 && row.count <= prizes[row.rowIndex].count),
    label + '：各行均为正整数且不超过整箱原始张数'
  );
  assert(new Set(box.rows.map((row) => row.rowIndex)).size === box.rows.length, label + '：同一奖级不会重复出现');
}

const prop500 = L.createProportionalBox(prizes, 500, { rng: L.createRng(20261227) });
assertProportionalInvariants(prop500, 500, 'R=500 固定 RNG');
const prop500Repeat = L.createProportionalBox(prizes, 500, { rng: L.createRng(20261227) });
const prop500Other = L.createProportionalBox(prizes, 500, { rng: L.createRng(20261228) });
assert(
  JSON.stringify(prop500.rows) === JSON.stringify(prop500Repeat.rows),
  '相同随机种子下随机剩余构成可复现'
);
assert(
  JSON.stringify(prop500.rows) !== JSON.stringify(prop500Other.rows),
  '不同随机种子下随机剩余构成通常不同'
);

const prop269 = L.createProportionalBox(prizes, 269, { rng: L.createRng(269) });
assertProportionalInvariants(prop269, 269, 'R=269 固定 RNG');

const prop1 = L.createProportionalBox(prizes, 1, { rng: () => 0.999999 });
assert(prop1.remaining === 1 && prop1.rows.length === 1 && prop1.rows[0].count === 1 && prop1.rows[0].role === 'cable', 'R=1 时只保留 1 张原始奖券且不会崩溃');

const prop5000 = L.createProportionalBox(prizes, 5000, { rng: L.createRng(5000) });
assertProportionalInvariants(prop5000, 5000, 'R=5000 固定 RNG');
assert(
  prop5000.rows.every((row) => row.count <= ([1, 1, 6, 300, 9691][row.rowIndex])),
  'R=5000 时各奖级数量均不超过整箱原始张数（含 A 赏最多 1 张）'
);

const propEmpty = L.createProportionalBox(prizes, 0, { rng: () => 0 });
assert(propEmpty.remaining === 0 && propEmpty.rows.length === 0, 'R=0 时安全返回空箱');

const propTinyLast = L.createProportionalBox(tinyPrizes, 3, {
  rng: L.createRng(3),
  lastPrize: { level: 'Last', name: '自定 Last', refPrice: 8888, realValue: 6000, role: 'last' }
});
assert(propTinyLast.remaining === 3 && propTinyLast.initialRemaining === 3, '小奖池 R=3 时总数正确');
const propTinyDraw = L.drawFromBox(propTinyLast, 3, { rng: L.createRng(3) });
assert(propTinyDraw.regularDrawn === 3 && propTinyDraw.box.remaining === 0, '随机构成箱可按设置张数抽完');
assert(
  propTinyDraw.draws.length === 4 && propTinyDraw.lastAwarded === true &&
  propTinyDraw.draws.filter((item) => item.isLast).length === 1,
  '随机构成箱抽空时 Last 赏边界同样生效且只发一次'
);
assert(propTinyDraw.draws[propTinyDraw.draws.length - 1].realValue === 6000, '随机构成箱保留自定义 Last 赏估值');

const propOneTiny = L.createProportionalBox(tinyPrizes, 1, { rng: () => 0.999999 });
const propOneTinyDraw = L.drawFromBox(propOneTiny, 1, { rng: () => 0 });
assert(
  propOneTinyDraw.regularDrawn === 1 && propOneTinyDraw.box.remaining === 0 &&
  propOneTinyDraw.lastAwarded === true && propOneTinyDraw.draws.length === 2 &&
  propOneTinyDraw.draws[1].isLast === true,
  '设置剩余 1 张时抽走最后 1 张立即触发 Last 赏'
);

const retentionCases = [
  { remaining: 269, tolerance: 0.025 },
  { remaining: 5000, tolerance: 0.08 },
  { remaining: 8000, tolerance: 0.08 }
];
const statTrials = 1000;
retentionCases.forEach(({ remaining, tolerance }) => {
  const rng = L.createRng(20261227 + remaining);
  let retained = 0;
  for (let trial = 0; trial < statTrials; trial++) {
    const box = L.createProportionalBox(prizes, remaining, { rng });
    if (boxCount(box, 'A') > 0) retained += 1;
  }
  assertClose(
    retained / statTrials,
    remaining / 9999,
    tolerance,
    '超几何抽样 A 赏留存频率近似 R/9999（R=' + remaining + '，' + statTrials + ' 次抽样）'
  );
});

const compDefault = L.calcBoxComposition(simBox);
assert(compDefault.total === 9983 && compDefault.counts.cable === 9975 && compDefault.counts.mousePlus === 8 && compDefault.counts.grand === 1, 'calcBoxComposition 汇总初始构成：数据线 9975 / 鼠标以上 8（含 A）/ A 1');
assertClose(compDefault.cable, 9975 / 9983, 1e-12, 'calcBoxComposition 数据线理论占比按当前构成计算');
const compAfterDraw = L.calcBoxComposition(drawNResult.box);
assert(compAfterDraw.total === 9983 && compAfterDraw.counts.grand === 1, '抽奖后 calcBoxComposition 仍按初始构成展示理论占比');

console.log('\n' + (failed === 0 ? '全部通过' : '存在失败') + '：' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);

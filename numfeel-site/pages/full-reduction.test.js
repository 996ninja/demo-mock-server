/**
 * 满减凑单计算器 — 单元测试
 * 用 node pages/full-reduction.test.js 直接运行
 */

const {
  analyzeFullReduction, analyzeTiers, validateTiersInput,
  simulateRegret, batchAnalyze, round2
} = require('./full-reduction-logic.js');

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) {
    passed++;
    console.log(`  ✅ ${msg}`);
  } else {
    failed++;
    console.log(`  ❌ ${msg}`);
  }
}

function approxEqual(a, b, tol = 0.1) {
  return Math.abs(a - b) <= tol;
}

// === round2 ===
console.log('\n📊 round2');
assert(round2(3.1415) === 3.14, 'round2(3.1415) = 3.14');
assert(round2(0.005) === 0.01, 'round2(0.005) = 0.01');
assert(round2(100) === 100, 'round2(100) = 100');

// === analyzeFullReduction 基本场景 ===
console.log('\n📊 analyzeFullReduction — 基本场景');

// 场景1：原价200，满300减50，需要凑100
const r1 = analyzeFullReduction(200, 300, 50);
assert(r1.needPadding === true, '200元需要凑单');
assert(r1.paddingAmount === 100, '需要凑100元');
assert(r1.actualPay === 250, '实付250元');
assert(r1.saved === 50, '省了50元');
assert(r1.wasted === 100, '多花了100元');
assert(r1.netSaving === -50, '净亏50元');
assert(r1.worthIt === false, '不划算');

// 场景2：原价280，满300减50，只需凑20
const r2 = analyzeFullReduction(280, 300, 50);
assert(r2.needPadding === true, '280元需要凑单');
assert(r2.paddingAmount === 20, '需要凑20元');
assert(r2.netSaving === 30, '净省30元');
assert(r2.worthIt === true, '划算');

// 场景3：原价350，已超过门槛
const r3 = analyzeFullReduction(350, 300, 50);
assert(r3.needPadding === false, '350元不需要凑单');
assert(r3.actualPay === 300, '实付300元');
assert(r3.saved === 50, '直接省50元');
assert(r3.worthIt === true, '直接划算');

// 场景4：原价刚好300
const r4 = analyzeFullReduction(300, 300, 50);
assert(r4.needPadding === false, '刚好300不需要凑单');
assert(r4.actualPay === 250, '实付250元');

// === analyzeFullReduction 边界情况 ===
console.log('\n📊 analyzeFullReduction — 边界情况');
const rErr1 = analyzeFullReduction(0, 300, 50);
assert(rErr1.error !== undefined, '原价0报错');
const rErr2 = analyzeFullReduction(200, 300, 300);
assert(rErr2.error !== undefined, '减免>=门槛报错');
const rErr3 = analyzeFullReduction(-100, 300, 50);
assert(rErr3.error !== undefined, '负数报错');
const rErr4 = analyzeFullReduction(NaN, 300, 50);
assert(rErr4.error !== undefined, 'NaN 原价报错而非返回 NaN 结果');
const rErr5 = analyzeFullReduction(200, Infinity, 50);
assert(rErr5.error !== undefined, 'Infinity 门槛报错');
const rErr6 = analyzeFullReduction(200, 300, NaN);
assert(rErr6.error !== undefined, 'NaN 减免报错');
const rErr7 = analyzeFullReduction('200', 300, 50);
assert(rErr7.error !== undefined, '非数字原价报错');

// === analyzeFullReduction 真实折扣率 ===
console.log('\n📊 真实折扣率计算');
// 原价150，满300减50：凑150，净亏100，真实折扣率 = -100/150*100 = -66.67%
const r5 = analyzeFullReduction(150, 300, 50);
assert(r5.realDiscount < 0, '原价150凑到300，真实折扣率为负');
assert(approxEqual(r5.realDiscount, -66.67, 0.1), `真实折扣率约-66.67%，实际${r5.realDiscount}%`);

// 原价290，满300减50：凑10，净省40，真实折扣率 = 40/290*100 ≈ 13.79%
const r6 = analyzeFullReduction(290, 300, 50);
assert(r6.realDiscount > 0, '原价290凑到300，真实折扣率为正');
assert(approxEqual(r6.netSaving, 40, 0.01), '净省40元');

// === 结果字段契约与边界矩阵 ===
console.log('\n📊 结果字段契约与边界矩阵');

// 验收场景（200/300/50）：结果区各字段均为有限数值，凑单多花 = 100
const numericFields = ['paddingAmount', 'originalPrice', 'actualPay', 'saved', 'wasted', 'realDiscount', 'nominalDiscount'];
assert(numericFields.every(k => typeof r1[k] === 'number' && Number.isFinite(r1[k])),
  '凑单场景结果字段全部为有限数值（无 undefined/NaN）');
assert(r1.originalPrice === 200, '你想买的 = 200');
assert(r1.paddingAmount === 100, '凑单多花 = 100');
assert(r1.paddingAmount === r1.wasted, '凑单多花 = wasted');
assert(r1.saved === 50, '满减省了 = 50');
assert(r1.actualPay === 250, '实际支付 = 250');
assert(r1.nominalDiscount === 16.67, '名义折扣率 = 16.67%');
assert(r1.realDiscount === -25, '真实折扣率 = -25%');
assert(r1.netSaving === -50, '净亏 50 元');
assert(r1.worthIt === false, '净亏时不划算');

// 临界 250 划算线附近：249 / 250 / 251
const b249 = analyzeFullReduction(249, 300, 50);
assert(b249.needPadding === true, '249 需要凑单');
assert(b249.paddingAmount === 51, '249 凑单多花 51');
assert(b249.netSaving === -1, '249 净亏 1');
assert(b249.realDiscount === -0.4, '249 真实折扣率 -0.4%');
assert(b249.worthIt === false, '249 不划算');
assert(b249.actualPay === 250, '249 实付 250');

const b250 = analyzeFullReduction(250, 300, 50);
assert(b250.needPadding === true, '250 需要凑单');
assert(b250.paddingAmount === 50, '250 凑单多花 50');
assert(b250.netSaving === 0, '250 净省 0（盈亏平衡）');
assert(b250.realDiscount === 0, '250 真实折扣率 0%');
assert(b250.worthIt === false, '250 处于临界，严格净赚才划算');
assert(b250.actualPay === 250, '250 实付 250');

const b251 = analyzeFullReduction(251, 300, 50);
assert(b251.needPadding === true, '251 需要凑单');
assert(b251.paddingAmount === 49, '251 凑单多花 49');
assert(b251.netSaving === 1, '251 净省 1');
assert(b251.realDiscount === 0.4, '251 真实折扣率 0.4%');
assert(b251.worthIt === true, '251 划算');
assert(b251.actualPay === 250, '251 实付 250');

// 刚好等于门槛 300：无需凑单，凑单多花为 0
assert(numericFields.every(k => typeof r4[k] === 'number' && Number.isFinite(r4[k])),
  '刚好门槛结果字段全部为有限数值');
assert(r4.paddingAmount === 0, '刚好门槛凑单多花 = 0');
assert(r4.wasted === 0, '刚好门槛 wasted = 0');
assert(r4.saved === 50, '刚好门槛满减省 50');
assert(r4.netSaving === 50, '刚好门槛净省 50（netSaving 字段不再缺失）');
assert(r4.actualPay === 250, '刚好门槛实付 250');
assert(r4.realDiscount === 16.67, '刚好门槛真实折扣率 16.67%');
assert(r4.nominalDiscount === 16.67, '刚好门槛名义折扣率 16.67%');

// 高于门槛 350：无需凑单，直接按原价减 50
assert(numericFields.every(k => typeof r3[k] === 'number' && Number.isFinite(r3[k])),
  '高于门槛结果字段全部为有限数值');
assert(r3.paddingAmount === 0, '高于门槛凑单多花 = 0');
assert(r3.wasted === 0, '高于门槛 wasted = 0');
assert(r3.saved === 50, '高于门槛满减省 50');
assert(r3.netSaving === 50, '高于门槛净省 50');
assert(r3.actualPay === 300, '350 实付 300');
assert(r3.realDiscount === 14.29, '350 真实折扣率 14.29%');
assert(r3.nominalDiscount === 16.67, '350 名义折扣率仍为 16.67%');

// 小数金额：凑单多花仍为有限数值并保留两位
const dec = analyzeFullReduction(200.5, 300, 50);
assert(dec.paddingAmount === 99.5, '小数原价 200.5 凑单多花 99.5');
assert(dec.netSaving === -49.5, '小数原价 200.5 净亏 49.5');
assert(dec.actualPay === 250, '小数原价 200.5 实付 250');
assert(dec.realDiscount === -24.69, '小数原价 200.5 真实折扣率 -24.69%');

// === analyzeTiers 多档满减 ===
console.log('\n📊 analyzeTiers — 多档满减');
const tiers = [
  { threshold: 200, discount: 20 },
  { threshold: 300, discount: 50 },
  { threshold: 500, discount: 100 }
];
const mt = analyzeTiers(180, tiers);
assert(mt.results.length === 3, '3个档位都有分析');
assert(mt.best !== null, '有最优推荐');
// 180元：满200减20只需凑20（净省0），满300减50需凑120（净亏70），满500减100需凑320（净亏220）
assert(mt.best.tier.threshold === 200, '最优档位是满200减20');

// === analyzeTiers 非法/边界输入 ===
console.log('\n📊 analyzeTiers — 非法/边界输入');
const mtNoTiers = analyzeTiers(180, []);
assert(mtNoTiers.error !== undefined, '空档位返回错误');
const mtNonArray = analyzeTiers(180, null);
assert(mtNonArray.error !== undefined, '非数组档位返回错误');
const mtBadPrice = analyzeTiers(NaN, tiers);
assert(mtBadPrice.error !== undefined, '非法总价返回错误');
const mtNegativePrice = analyzeTiers(-10, tiers);
assert(mtNegativePrice.error !== undefined, '负数总价返回错误');
const mtBadTiers = analyzeTiers(180, [
  null,
  { threshold: NaN, discount: 20 },
  { threshold: 200, discount: 0 },
  { threshold: 300, discount: 400 }
]);
assert(mtBadTiers.results.length === 4, '非法档位仍逐项返回结果');
assert(mtBadTiers.results.every(r => r.analysis && r.analysis.error), '非法档位全部标记错误');
assert(mtBadTiers.best === null, '全部非法档位时 best 为 null');
const mtMixed = analyzeTiers(180, [
  { threshold: -200, discount: 20 },
  { threshold: 300, discount: 50 }
]);
assert(mtMixed.best && mtMixed.best.tier.threshold === 300, '混合非法档位时仍能选出合法最优');

// === validateTiersInput 多档输入校验 ===
console.log('\n📊 validateTiersInput — 多档输入校验');
const validV = validateTiersInput(180, tiers);
assert(validV.valid && !validV.fatal && validV.tiers.length === 3 && validV.errors.length === 0,
  '合法三档输入通过校验');
const emptyPriceV = validateTiersInput(NaN, tiers);
assert(!emptyPriceV.valid && emptyPriceV.fatal && emptyPriceV.errors.length > 0,
  '空/NaN 总价被拦截并提示');
const negPriceV = validateTiersInput(-1, tiers);
assert(!negPriceV.valid && negPriceV.fatal && negPriceV.errors.length > 0,
  '负数总价被拦截并提示');
const noTiersV = validateTiersInput(180, []);
assert(!noTiersV.valid && noTiersV.fatal && noTiersV.errors.length > 0,
  '空档位被拦截并提示');
const nonArrayV = validateTiersInput(180, null);
assert(!nonArrayV.valid && nonArrayV.fatal, '非数组档位不抛异常并拦截');
const blankTiersV = validateTiersInput(180, [
  { threshold: NaN, discount: NaN },
  { threshold: NaN, discount: NaN }
]);
assert(!blankTiersV.valid && blankTiersV.fatal && blankTiersV.errors.length === 2,
  '空档位逐项提示且不崩');
const nonNumericV = validateTiersInput(180, [{ threshold: 'abc', discount: 20 }]);
assert(!nonNumericV.valid && nonNumericV.fatal, '非数字档位被拦截');
const negativeTierV = validateTiersInput(180, [{ threshold: -200, discount: -20 }]);
assert(!negativeTierV.valid && negativeTierV.fatal, '负数档位被拦截');
const discountTooBigV = validateTiersInput(180, [{ threshold: 200, discount: 200 }]);
assert(!discountTooBigV.valid && discountTooBigV.fatal, '减免>=门槛被拦截');
const inversionV = validateTiersInput(180, [
  { threshold: 200, discount: 50 },
  { threshold: 300, discount: 20 }
]);
assert(!inversionV.valid && inversionV.fatal && inversionV.errors.some(e => e.includes('倒挂')),
  '档位倒挂被拦截并提示');
const unsortedV = validateTiersInput(180, [
  { threshold: 500, discount: 100 },
  { threshold: 200, discount: 20 }
]);
assert(!unsortedV.valid && unsortedV.fatal, '门槛顺序倒挂被拦截');
const partialV = validateTiersInput(180, [
  { threshold: 200, discount: 20 },
  { threshold: NaN, discount: 50 },
  { threshold: 500, discount: 100 }
]);
assert(!partialV.valid && !partialV.fatal && partialV.tiers.length === 2 && partialV.errors.length === 1,
  '部分非法档位被跳过且保留合法档位');

// === simulateRegret ===
console.log('\n📊 simulateRegret — 后悔概率模拟');
const sim = simulateRegret(150, 10000);
assert(sim.runs === 10000, '模拟10000次');
assert(sim.regretCount > 0, '有人后悔');
assert(sim.regretRate > 20 && sim.regretRate < 80, `后悔率${sim.regretRate}%在合理范围`);
assert(sim.avgRegretDay > 0 && sim.avgRegretDay <= 30, `平均后悔天数${sim.avgRegretDay}在合理范围`);
assert(sim.dayDistribution.length === 31, '天数分布数组长度31');

// 金额越大后悔率越高
const simLow = simulateRegret(30, 5000);
const simHigh = simulateRegret(500, 5000);
// 允许一定波动，但大趋势应该是金额大后悔率高
assert(simHigh.regretRate >= simLow.regretRate - 5,
  `高金额后悔率(${simHigh.regretRate}%) >= 低金额(${simLow.regretRate}%) - 5`);

// === batchAnalyze ===
console.log('\n📊 batchAnalyze — 批量分析');
const batch = batchAnalyze(300, 50, 50);
assert(batch.length > 0, '有分析结果');
// 价格从50到450，应该有多个数据点
assert(batch.length >= 5, `至少5个数据点，实际${batch.length}`);
// 价格低于300的需要凑单
const below = batch.filter(b => b.price < 300);
assert(below.every(b => b.needPadding), '低于门槛的都需要凑单');
// 价格>=300的不需要凑单
const above = batch.filter(b => b.price >= 300);
assert(above.every(b => !b.needPadding), '达到门槛的不需要凑单');
// 真实折扣率应该随价格增加而增加（在门槛以下）
assert(below[0].realDiscount < below[below.length - 1].realDiscount,
  '价格越接近门槛，真实折扣率越高');
// 划算线 250 与门槛 300 的数据点
const curve250 = batch.find(b => b.price === 250);
assert(curve250 && curve250.needPadding && curve250.paddingAmount === 50 && curve250.netSaving === 0 && curve250.realDiscount === 0,
  '曲线数据点 250：凑 50、净省 0、真实折扣 0%');
const curve300 = batch.find(b => b.price === 300);
assert(curve300 && !curve300.needPadding && curve300.paddingAmount === 0 && curve300.netSaving === 50 && curve300.realDiscount === 16.67,
  '曲线数据点 300：无需凑单、多花 0、真实折扣 16.67%');

// === 总结 ===
console.log(`\n${'='.repeat(40)}`);
console.log(`总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
process.exit(failed > 0 ? 1 : 0);

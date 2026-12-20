/**
 * engine.test.js — 知乎婚恋选择数据报告纯逻辑与数据自洽测试
 * 运行：node pages/zhihu-marry-choice/engine.test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const E = require('./engine.js');

let passed = 0;
let failed = 0;

/**
 * 基础断言。
 * @param {*} condition 断言条件。
 * @param {string} msg 测试说明。
 * @returns {void}
 */
function assert(condition, msg) {
  if (condition) {
    console.log('  ✅ ' + msg);
    passed += 1;
  } else {
    console.error('  ❌ ' + msg);
    failed += 1;
  }
}

/**
 * 严格相等断言。
 * @param {*} actual 实际值。
 * @param {*} expected 期望值。
 * @param {string} msg 测试说明。
 * @returns {void}
 */
function assertEqual(actual, expected, msg) {
  assert(actual === expected, msg + '（期望 ' + expected + '，实际 ' + actual + '）');
}

/**
 * 浮点数近似断言。
 * @param {number} actual 实际值。
 * @param {number} expected 期望值。
 * @param {number} tol 允许误差。
 * @param {string} msg 测试说明。
 * @returns {void}
 */
function assertClose(actual, expected, tol, msg) {
  assert(Math.abs(actual - expected) <= tol, msg + '（期望 ' + expected + ' ± ' + tol + '，实际 ' + actual + '）');
}

/**
 * 深比较 JSON 值。
 * @param {*} actual 实际值。
 * @param {*} expected 期望值。
 * @param {string} msg 测试说明。
 * @returns {void}
 */
function assertDeepEqual(actual, expected, msg) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), msg);
}

/**
 * 克隆 JSON 数据，避免测试修改共享对象。
 * @param {*} value 任意 JSON 值。
 * @returns {*} 深拷贝。
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// 与浏览器一致：data.js 把数据挂到 window 上
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'data.js'), 'utf8'), sandbox);
const data = sandbox.window.ZHIHU_MARRY_DATA;
const jsonData = JSON.parse(fs.readFileSync(path.join(__dirname, 'report-data.json'), 'utf8'));

console.log('\n── 数据包与一致性 ──');
assert(!!data && typeof data === 'object', 'data.js 暴露 window.ZHIHU_MARRY_DATA');
assertDeepEqual(jsonData, data, 'data.js 与 report-data.json 内容一致');
assertDeepEqual(E.validateData(data), [], 'validateData 对正式数据返回空错误列表');
assertEqual(data.meta.displayedAnswerCount, 2572, '页面显示回答数为 2,572');
assertEqual(data.meta.accessibleAnswers, 2539, '可读回答数为 2,539');
assertEqual(data.meta.normalAnswers + data.meta.collapsedAnswers, 2539, '普通回答与折叠回答相加为 2,539');
assertEqual(data.meta.collapsedAnswers, 23, '折叠区纳入 23 条可读回答');
assertEqual(data.meta.unavailableAnswers, 33, '33 条未被接口返回');
assertEqual(data.meta.totalVotes, 79327, '累计赞数为 79,327');
assertEqual(data.meta.memeAnswers, 20, '顺口溜玩梗回答为 20 条');
assertEqual(data.answers.length, 24, '精选摘录为 24 条');
assertEqual(data.answers.filter(function (a) { return a.featured; }).length, 8, '精选置顶引用为 8 条');
assert(data.answers.every(function (a) { return a.url.indexOf('https://www.zhihu.com/question/1949074584109299266/answer/') === 0; }), '每条精选回答都带原回答链接');
assert(data.answers.every(function (a) { return /^\d{4}-\d{2}-\d{2}$/.test(a.date); }), '每条精选回答都有 YYYY-MM-DD 日期');
const curatedCounts = {};
data.answers.forEach(function (a) { curatedCounts[a.category] = (curatedCounts[a.category] || 0) + 1; });
assertDeepEqual(curatedCounts, { reject: 11, liuyifei: 5, jingtian: 4, both: 3, unclear: 1 }, '精选回答覆盖五类：11/5/4/3/1');

console.log('\n── 数字格式化与百分比 ──');
assertEqual(E.formatNumber(0), '0', 'formatNumber(0) = "0"');
assertEqual(E.formatNumber(2539), '2,539', 'formatNumber(2539) = "2,539"');
assertEqual(E.formatNumber(79327), '79,327', 'formatNumber(79327) = "79,327"');
assertEqual(E.formatNumber('12'), '12', 'formatNumber 接受数字字符串');
assertEqual(E.formatNumber(undefined), '0', 'formatNumber(undefined) = "0"');
assertEqual(E.percentValue(1, 4), 25, 'percentValue(1, 4) = 25');
assertEqual(E.percentValue(3, 0), 0, 'percentValue 分母为 0 时返回 0');
assertEqual(E.percentValue(3, -2), 0, 'percentValue 分母为负时返回 0');
assertEqual(E.formatPercent(1477, 2539), '58.2%', 'formatPercent(1477, 2539) = "58.2%"');
assertEqual(E.formatPercent(4952, 5659), '87.5%', 'formatPercent(4952, 5659) = "87.5%"');
assertEqual(E.formatPercent(1, 3, 2), '33.33%', 'formatPercent 支持自定小数位');
assertEqual(E.formatPercent(1, 0), '0.0%', 'formatPercent 分母为 0 时返回 0.0%');

console.log('\n── 类别查找与总盘 ──');
assertEqual(E.getCategory(data, 'reject').count, 1477, 'reject 类回答数为 1,477');
assertEqual(E.getCategory(data, 'unclear').count, 836, 'unclear 类回答数为 836');
assertEqual(E.getCategory(data, 'liuyifei').count, 85, '刘亦菲类回答数为 85');
assertEqual(E.getCategory(data, 'jingtian').count, 81, '景甜类回答数为 81');
assertEqual(E.getCategory(data, 'both').count, 60, '全都要类回答数为 60');
assertEqual(E.getCategory(data, 'unclear').votes, 13650, 'unclear 类累计 13,650 赞');
assertEqual(E.getCategory(data, 'both').votes, 214, '全都要类累计 214 赞');
assertEqual(E.getCategory(data, 'does-not-exist'), null, '未知类别返回 null');
assertEqual(E.getCategory(null, 'reject'), null, '空数据返回 null');
const countRows = E.computeStanceRows(data, 'count');
const voteRows = E.computeStanceRows(data, 'votes');
assertEqual(countRows.length, 5, '总盘共 5 类');
assertDeepEqual(countRows.map(function (r) { return r.id; }), ['reject', 'unclear', 'liuyifei', 'jingtian', 'both'], '类别顺序与数据一致');
assertEqual(countRows.reduce(function (s, r) { return s + r.value; }, 0), 2539, '按条数口径合计 2,539');
assertEqual(voteRows.reduce(function (s, r) { return s + r.value; }, 0), 79327, '按赞数口径合计 79,327');
assertEqual(voteRows.reduce(function (s, r) { return s + r.value; }, 0), data.meta.totalVotes, '按赞数口径合计等于 totalVotes');
assertClose(countRows.reduce(function (s, r) { return s + r.share; }, 0), 100, 0.001, '按条数占比合计 100%');
assertClose(voteRows.reduce(function (s, r) { return s + r.share; }, 0), 100, 0.001, '按赞数占比合计 100%');
assertClose(countRows[0].share, 58.17, 0.02, 'reject 占全部回答约 58.2%');
assertClose(voteRows[0].share, 75.39, 0.02, 'reject 占总赞数约 75.4%');
assertClose(countRows[2].share, 3.35, 0.02, '明确选刘亦菲的回答数约占 3.3%');
assertClose(voteRows[2].share, 6.24, 0.02, '明确选刘亦菲的赞数约占 6.2%');
assertEqual(voteRows.find(function (r) { return r.id === 'liuyifei'; }).value, 4952, '刘亦菲类累计 4,952 赞');
assertEqual(voteRows.find(function (r) { return r.id === 'jingtian'; }).value, 707, '景甜类累计 707 赞');
assertEqual(countRows[0].color, '#ffd700', '主结论类别沿用金色');

console.log('\n── 明确二选一对比 ──');
const picks = E.computeExplicitStats(data);
assertEqual(picks.totalCount, 166, '明确二选一合计 166 条');
assertEqual(picks.totalVotes, 5659, '明确二选一合计 5,659 赞');
assertEqual(picks.byCount.liuyifei.value, 85, '按条数：刘亦菲 85 条');
assertEqual(picks.byCount.jingtian.value, 81, '按条数：景甜 81 条');
assertEqual(picks.marginCount, 4, '条数差距为 4 条');
assertClose(picks.byCount.liuyifei.share, 51.2048, 0.01, '按条数：刘亦菲占 51.2%');
assertClose(picks.byCount.jingtian.share, 48.7952, 0.01, '按条数：景甜占 48.8%');
assertEqual(picks.countLeader, 'liuyifei', '按条数领先者为刘亦菲');
assertEqual(picks.byVotes.liuyifei.value, 4952, '按赞数：刘亦菲 4,952');
assertEqual(picks.byVotes.jingtian.value, 707, '按赞数：景甜 707');
assertClose(picks.byVotes.liuyifei.share, 87.51, 0.02, '按赞数：刘亦菲占 87.5%');
assertClose(picks.byVotes.jingtian.share, 12.49, 0.02, '按赞数：景甜占 12.5%');
assertEqual(picks.voteLeader, 'liuyifei', '按赞数表面领先者为刘亦菲');
assertClose(picks.voteMultiple, 4952 / 707, 0.0001, '赞数倍数为 4952 / 707');
assertClose(picks.countRatio, 85 / 81, 0.0001, '条数倍数为 85 / 81');
const zeroPick = E.computeExplicitStats({ explicit: { byCount: { jingtian: 0, liuyifei: 5 }, byVotes: { jingtian: 0, liuyifei: 10 } } });
assertEqual(zeroPick.countRatio, null, '一方条数为 0 时 countRatio 为 null，不产生 Infinity');
assertEqual(zeroPick.voteMultiple, null, '一方赞数为 0 时 voteMultiple 为 null');
assertEqual(zeroPick.countLeader, 'liuyifei', '一方条数为 0 时领先者仍可判断');
assertEqual(zeroPick.byCount.liuyifei.share, 100, '一方条数为 0 时占 100%');

console.log('\n── 单条爆款敏感性 ──');
const sens = E.computeSensitivity(data);
assertEqual(sens.top.id, '2039990917885646049', '赞数最高的明确选边回答是 2039990917885646049');
assertEqual(sens.top.author, '康格里夫火箭', '最高赞明确选边回答作者为康格里夫火箭');
assertEqual(sens.top.category, 'liuyifei', '最高赞明确选边回答属于刘亦菲类');
assertEqual(sens.top.votes, 4751, '单条回答贡献 4,751 赞');
assertClose(sens.topShareOfOwnSide, 4751 / 4952 * 100, 0.001, '它占刘亦菲明确选边赞数的 95.9%');
assertClose(sens.topShareOfExplicit, 4751 / 5659 * 100, 0.001, '它占全部明确选边赞数的 84.0%');
assertEqual(sens.excluding.liuyifei, 201, '剔除最高赞后刘亦菲 201 赞');
assertEqual(sens.excluding.jingtian, 707, '剔除最高赞后景甜 707 赞');
assertEqual(sens.excluding.total, 908, '剔除后明确选边合计 908 赞');
assertClose(sens.excluding.jingtianShare, 77.8634, 0.001, '剔除后景甜占 77.9%');
assertClose(sens.excluding.liuyifeiShare, 22.1366, 0.001, '剔除后刘亦菲占 22.1%');
assertEqual(sens.excluding.leader, 'jingtian', '剔除最高赞后按赞数景甜反超');
assertDeepEqual(sens.top50, { liuyifei: 1, jingtian: 1 }, '前 50 高赞里明确选边刘亦菲 1、景甜 1');
assertDeepEqual(sens.top100, { liuyifei: 3, jingtian: 4 }, '前 100 高赞里明确选边刘亦菲 3、景甜 4');
assertEqual(E.computeSensitivity({}), null, '缺少 sensitivity 时返回 null');

console.log('\n── 高赞切片 ──');
const slice10 = E.computeTopSlice(data, 10);
const slice20 = E.computeTopSlice(data, 20);
const slice50 = E.computeTopSlice(data, 50);
const slice100 = E.computeTopSlice(data, 100);
assertEqual(slice10.rows.find(function (r) { return r.id === 'reject'; }).count, 9, '前 10 高赞里 9 条不选两位');
assertEqual(slice10.rows.find(function (r) { return r.id === 'liuyifei'; }).count, 1, '前 10 高赞里 1 条明确选刘亦菲');
assertEqual(slice10.rows.find(function (r) { return r.id === 'unclear'; }).count, 0, '前 10 高赞里没有未明确回答');
assertEqual(slice20.rows.find(function (r) { return r.id === 'reject'; }).count, 14, '前 20 高赞里 14 条不选两位');
assertEqual(slice20.rows.find(function (r) { return r.id === 'unclear'; }).count, 5, '前 20 高赞里 5 条未明确');
assertEqual(slice50.rows.find(function (r) { return r.id === 'reject'; }).count, 33, '前 50 高赞里 33 条不选两位');
assertEqual(slice50.rows.find(function (r) { return r.id === 'jingtian'; }).count, 1, '前 50 高赞里 1 条明确选景甜');
assertEqual(slice100.rows.find(function (r) { return r.id === 'reject'; }).count, 62, '前 100 高赞里 62 条不选两位');
assertEqual(slice100.rows.find(function (r) { return r.id === 'jingtian'; }).count, 4, '前 100 高赞里 4 条明确选景甜');
assertEqual(slice100.rows.find(function (r) { return r.id === 'both'; }).count, 1, '前 100 高赞里 1 条全都要');
assertClose(slice50.rows.reduce(function (s, r) { return s + r.share; }, 0), 100, 0.001, '前 50 高赞各类别占比合计 100%');
assertEqual(E.computeTopSlice(data, 7), null, '不存在的切片返回 null');

console.log('\n── 拒绝理由主题 ──');
const themes = E.computeThemeRows(data);
assertEqual(themes.length, 6, '共统计 6 个理由主题');
assertDeepEqual(themes.map(function (t) { return t.id; }), ['age', 'other', 'value', 'partner', 'mutual', 'question'], '主题按命中数降序排列');
assertEqual(themes[0].count, 387, '年龄主题命中 387 条');
assertEqual(themes[0].votes, 25082, '年龄主题命中回答合计 25,082 赞');
assertEqual(themes[1].count, 128, '换成其他对象命中 128 条');
assertEqual(themes[1].votes, 16660, '换成其他对象命中回答合计 16,660 赞');
assertEqual(themes[2].count, 122, '不值 / 资产折旧命中 122 条');
assertEqual(themes[3].count, 96, '现有伴侣 / 不婚命中 96 条');
assertEqual(themes[4].count, 61, '感情要双向命中 61 条');
assertEqual(themes[5].count, 52, '质疑问题命中 52 条');
assertEqual(themes[0].share, E.percentValue(387, data.rejectTotal), '主题占比以拒绝类总数 1,477 为分母');
assertClose(themes[0].share, 26.2, 0.02, '年龄主题占拒绝类约 26.2%');
assert(themes.every(function (t, i) { return i === 0 || themes[i - 1].count >= t.count; }), '主题按命中数降序排列');
assert(themes.every(function (t) { return t.count <= data.rejectTotal && t.votes <= data.meta.totalVotes; }), '主题计数不超过对应总量');
assert(themes[0].count + themes[1].count > 0, '多标签主题不可相加当总数（一条可命中多个）');

console.log('\n── 精选回答过滤 ──');
assertEqual(E.filterAnswers(data.answers, {}).length, 24, '空筛选返回全部 24 条');
assertEqual(E.filterAnswers(data.answers, { category: 'reject' }).length, 11, 'reject 类精选回答 11 条');
assertEqual(E.filterAnswers(data.answers, { category: 'jingtian' }).length, 4, '景甜类精选回答 4 条');
assertEqual(E.filterAnswers(data.answers, { category: 'liuyifei' }).length, 5, '刘亦菲类精选回答 5 条');
assertEqual(E.filterAnswers(data.answers, { category: 'both' }).length, 3, '全都要类精选回答 3 条');
assertEqual(E.filterAnswers(data.answers, { category: 'unclear' }).length, 1, '未明确类精选回答 1 条');
assertEqual(E.filterAnswers(data.answers, { category: 'all' }).length, 24, 'category=all 不筛分类');
assertEqual(E.filterAnswers(data.answers, { query: '泛舟于吴' }).length, 1, '可按作者名搜索');
assertEqual(E.filterAnswers(data.answers, { query: 'ORC' }).length, 1, '拉丁字母搜索不区分大小写');
assertEqual(E.filterAnswers(data.answers, { query: 'orc' }).length, 1, '小写 latin 搜索同样命中');
assertEqual(E.filterAnswers(data.answers, { query: '  老婆  ' }).length >= 2, true, '可按正文关键词搜索并忽略首尾空格');
assertEqual(E.filterAnswers(data.answers, { category: 'both', query: '做梦' }).length, 1, '分类与关键词可叠加');
assertEqual(E.filterAnswers(data.answers, { query: '不存在的关键字xyz' }).length, 0, '无匹配时返回空数组');
assertEqual(E.filterAnswers(null, {}).length, 0, '空列表安全返回空数组');

console.log('\n── 分页 ──');
const page1 = E.paginate(data.answers, 1, 6);
assertEqual(page1.items.length, 6, '第 1 页返回 6 条');
assertEqual(page1.totalPages, 4, '24 条每页 6 条共 4 页');
assertEqual(page1.start, 1, '起始序号为 1');
assertEqual(page1.end, 6, '结束序号为 6');
assertEqual(page1.hasPrev, false, '第 1 页没有上一页');
assertEqual(page1.hasNext, true, '第 1 页有下一页');
assertEqual(page1.items[0].id, data.answers[0].id, '第 1 页第 1 条对应原列表第 1 条');
const pageLast = E.paginate(data.answers, 99, 6);
assertEqual(pageLast.page, 4, '超出范围的页码夹紧到末页');
assertEqual(pageLast.items.length, 6, '末页 6 条');
assertEqual(pageLast.hasNext, false, '末页没有下一页');
assertEqual(pageLast.hasPrev, true, '末页有上一页');
const page5 = E.paginate(data.answers, 5, 5);
assertEqual(page5.totalPages, 5, '24 条每页 5 条共 5 页');
assertEqual(page5.items.length, 4, '每页 5 条时末页剩 4 条');
assertEqual(page5.end, 24, '末页结束序号为 24');
assertEqual(E.paginate(data.answers, 0, 6).page, 1, '页码 0 夹紧到第 1 页');
assertEqual(E.paginate(data.answers, -3, 6).page, 1, '负页码夹紧到第 1 页');
const emptyPage = E.paginate([], 3, 6);
assertEqual(emptyPage.items.length, 0, '空列表返回空 items');
assertEqual(emptyPage.totalPages, 0, '空列表 totalPages 为 0');
assertEqual(emptyPage.start, 0, '空列表 start 为 0');
assertEqual(emptyPage.end, 0, '空列表 end 为 0');
assertEqual(emptyPage.hasPrev || emptyPage.hasNext, false, '空列表没有上下页');
const filtered = E.filterAnswers(data.answers, { category: 'liuyifei' });
assertEqual(E.paginate(filtered, 1, 6).items.length, 5, '筛选后列表分页使用筛选后的总数');

console.log('\n── 文案生成 ──');
const countInsight = E.buildStanceInsight(data, 'count');
const voteInsight = E.buildStanceInsight(data, 'votes');
assert(countInsight.indexOf('1,477') !== -1 && countInsight.indexOf('58.2%') !== -1, '按条数解读包含 1,477 与 58.2%');
assert(countInsight.indexOf('85') !== -1 && countInsight.indexOf('81') !== -1 && countInsight.indexOf('只差 4') !== -1, '按条数解读包含 85 / 81 与差距 4');
assert(voteInsight.indexOf('59,804') !== -1 && voteInsight.indexOf('4,751') !== -1, '按赞数解读包含 59,804 与 4,751');
assert(voteInsight.indexOf('707 : 201') !== -1 && voteInsight.indexOf('77.9%') !== -1, '按赞数解读包含剔除最高赞后的反转');
assert(countInsight !== voteInsight, '两种口径的解读文案不同');
const summary = E.buildSummaryText(data);
assert(summary.indexOf('2,539') !== -1 && summary.indexOf('2,572') !== -1, '摘要包含可读样本 2,539 与显示回答 2,572');
assert(summary.indexOf('1,477') !== -1 && summary.indexOf('58.2%') !== -1, '摘要包含拒绝类 1,477 与 58.2%');
assert(summary.indexOf('836') !== -1 && summary.indexOf('32.9%') !== -1, '摘要包含未明确 836 与 32.9%');
assert(summary.indexOf('60 条') !== -1 && summary.indexOf('166 条') !== -1, '摘要包含全都要 60 与明确二选一 166');
assert(summary.indexOf('刘亦菲 85 条') !== -1 && summary.indexOf('景甜 81 条') !== -1, '摘要包含 85 条与 81 条');
assert(summary.indexOf('只多 4 条') !== -1, '摘要明确条数只多 4 条');
assert(summary.indexOf('4,952') !== -1 && summary.indexOf('707') !== -1, '摘要包含表面赞数 4,952 与 707');
assert(summary.indexOf('4,751') !== -1 && summary.indexOf('707 : 201') !== -1, '摘要包含单条 4,751 与剔除后 707 : 201');
assert(summary.indexOf('77.9% : 22.1%') !== -1, '摘要包含剔除后的赞数占比');
assert(summary.indexOf('前 10 高赞回答里 9 条') !== -1, '摘要包含前 10 高赞拒绝 9 条');
assert(summary.indexOf('明确选景甜的 4 条、明确选刘亦菲的 3 条') !== -1, '摘要包含前 100 高赞明确选边 4 : 3');
assert(summary.indexOf('不是') === -1, '摘要未使用“不是…”句式');
assert(summary.indexOf('高赞回答更偏向刘亦菲') === -1, '摘要不再声称高赞整体更偏向刘亦菲');

console.log('\n── validateData 能发现坏数据 ──');
const badMeta = clone(data);
badMeta.meta.accessibleAnswers += 1;
assert(E.validateData(badMeta).length > 0, '类别合计与 accessibleAnswers 不一致时报错');
const badVotes = clone(data);
badVotes.meta.totalVotes += 1;
assert(E.validateData(badVotes).length > 0, '类别赞数合计与 totalVotes 不一致时报错');
const badExplicitTotal = clone(data);
badExplicitTotal.explicit.totalCount += 1;
assert(E.validateData(badExplicitTotal).length > 0, 'explicit.totalCount 不一致时报错');
const badExplicitSplit = clone(data);
badExplicitSplit.explicit.byCount.liuyifei += 1;
badExplicitSplit.explicit.byCount.jingtian -= 1;
assert(E.validateData(badExplicitSplit).length > 0, '明确二选一内部 +1/-1 但总数不变时报错');
const badExplicitVotes = clone(data);
badExplicitVotes.explicit.byVotes.liuyifei -= 1;
badExplicitVotes.explicit.byVotes.jingtian += 1;
assert(E.validateData(badExplicitVotes).length > 0, '明确二选一的赞数双方对调时报错');
const badSlice = clone(data);
badSlice.topSlices[0].counts.reject += 1;
assert(E.validateData(badSlice).length > 0, '高赞切片合计不等于 total 时报错');
const badSliceKey = clone(data);
badSliceKey.topSlices[0].counts.unknown = 0;
assert(E.validateData(badSliceKey).length > 0, '高赞切片出现未知类别时报错');
const badSliceTotal = clone(data);
badSliceTotal.topSlices[0].total = 3000;
assert(E.validateData(badSliceTotal).length > 0, '高赞切片 total 超过可读回答数时报错');
const badSensEx = clone(data);
badSensEx.sensitivity.excludingTopExplicit.liuyifei += 1;
assert(E.validateData(badSensEx).length > 0, '敏感性剔除后赞数不一致时报错');
const badSensTop = clone(data);
badSensTop.sensitivity.topExplicitAnswer.votes += 1;
assert(E.validateData(badSensTop).length > 0, '敏感性最高赞回答赞数对不上时报错');
const badSensSlice = clone(data);
badSensSlice.sensitivity.top100Explicit.liuyifei += 1;
assert(E.validateData(badSensSlice).length > 0, '敏感性前 100 选边数与切片不一致时报错');
const badSensId = clone(data);
badSensId.sensitivity.topExplicitAnswer.id = 'not-a-real-answer';
assert(E.validateData(badSensId).length > 0, '敏感性最高赞回答 ID 不在精选回答中时报错');
const badSensAuthor = clone(data);
badSensAuthor.sensitivity.topExplicitAnswer.author = '冒名作者';
assert(E.validateData(badSensAuthor).length > 0, '敏感性最高赞回答作者与精选回答不一致时报错');
const badSensMissing50 = clone(data);
delete badSensMissing50.sensitivity.top50Explicit;
assert(E.validateData(badSensMissing50).length > 0, '缺少敏感性 top50Explicit 时报错');
const badSensMissing100 = clone(data);
delete badSensMissing100.sensitivity.top100Explicit;
assert(E.validateData(badSensMissing100).length > 0, '缺少敏感性 top100Explicit 时报错');
const badRejectTotal = clone(data);
badRejectTotal.rejectTotal += 1;
assert(E.validateData(badRejectTotal).length > 0, 'rejectTotal 与 reject 类计数不一致时报错');
const badMetaSplit = clone(data);
badMetaSplit.meta.collapsedAnswers += 1;
assert(E.validateData(badMetaSplit).length > 0, '普通 + 折叠回答数不等于可读总数时报错');
const badUnavailable = clone(data);
badUnavailable.meta.unavailableAnswers = 0;
assert(E.validateData(badUnavailable).length > 0, '未返回条数不等于显示数减可读数时报错');
const badMeme = clone(data);
badMeme.meta.memeAnswers = 3000;
assert(E.validateData(badMeme).length > 0, 'memeAnswers 超过样本数时报错');
const badCategory = clone(data);
badCategory.answers[0].category = 'nope';
assert(E.validateData(badCategory).length > 0, '精选回答出现未知类别时报错');
const badExcerpt = clone(data);
badExcerpt.answers[0].excerpt = '';
assert(E.validateData(badExcerpt).length > 0, '精选回答缺少摘要时报错');
const badUrl = clone(data);
badUrl.answers[0].url = '';
assert(E.validateData(badUrl).length > 0, '精选回答缺少链接时报错');
const badDupAnswer = clone(data);
badDupAnswer.answers[1].id = badDupAnswer.answers[0].id;
assert(E.validateData(badDupAnswer).length > 0, '精选回答 ID 重复时报错');
const badTheme = clone(data);
badTheme.themes[0].count = badTheme.rejectTotal + 1;
assert(E.validateData(badTheme).length > 0, '主题命中数超过拒绝类总数时报错');
const badThemeVotes = clone(data);
badThemeVotes.themes[0].votes = -1;
assert(E.validateData(badThemeVotes).length > 0, '主题赞数为负时报错');
const badThemeDup = clone(data);
badThemeDup.themes[1].id = badThemeDup.themes[0].id;
assert(E.validateData(badThemeDup).length > 0, '主题 ID 重复时报错');
assert(E.validateData(null).length > 0, '空数据返回错误');
const noExplicit = clone(data);
delete noExplicit.explicit;
assert(E.validateData(noExplicit).length > 0, '缺少 explicit 时报错而不是抛异常');
const noSens = clone(data);
delete noSens.sensitivity;
assert(E.validateData(noSens).length > 0, '缺少 sensitivity 时报错');
const duplicateCat = clone(data);
duplicateCat.categories.push(clone(data.categories[0]));
assert(E.validateData(duplicateCat).length > 0, '类别重复时报错');

// 断言测试的纯函数没有改动共享数据
assertDeepEqual(E.validateData(data), [], '跑完坏数据测试后正式数据仍通过校验');

console.log('\n────────────────────────────────────────');
console.log('通过 ' + passed + ' 项，失败 ' + failed + ' 项');
process.exitCode = failed > 0 ? 1 : 0;

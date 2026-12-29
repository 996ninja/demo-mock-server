/**
 * home-logic 纯逻辑单元测试（Node 直接运行，无测试框架）。
 * 运行：node components/home-logic.test.js
 */
var fs = require('fs');
var path = require('path');
var logic = require('./home-logic.js');

var data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'demos.json'), 'utf8'));
var demos = logic.flattenDemos(data);
var categories = data.categories;

var passed = 0;
var failed = 0;

function assert(condition, msg) {
  if (condition) {
    passed++;
    console.log('\u2705 ' + msg);
  } else {
    failed++;
    console.error('\u274c ' + msg);
  }
}

function assertEqual(actual, expected, msg) {
  assert(actual === expected, msg + ' (got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected) + ')');
}

// ── slug 推导 ────────────────────────────────────────────
assertEqual(logic.slugFromHref('pages/benfords-law.html'), 'benfords-law', '单文件 href 推导 slug');
assertEqual(logic.slugFromHref('pages/switch-answer-probability/'), 'switch-answer-probability', '目录 href 推导 slug');
assertEqual(logic.slugFromHref('/pages/Foo.html?x=1#y'), 'foo', '去掉前导斜杠、query、hash 并转小写');
assertEqual(logic.slugFromHref(''), '', '空 href 返回空串');

// ── 数据与稀有度 ─────────────────────────────────────────
assertEqual(demos.length, 251, 'demos.json 扁平化后共 251 张卡');
assertEqual(new Set(demos.map(function(d) { return d.slug; })).size, 251, '251 张卡 slug 均唯一');
assertEqual(categories.length, 8, '共 8 个分类');
assertEqual(logic.SSR_SLUGS.length, 9, 'SSR 名单 9 个');
var slugSet = new Set(demos.map(function(d) { return d.slug; }));
logic.SSR_SLUGS.forEach(function(slug) {
  assert(slugSet.has(slug), 'SSR 名单存在于 demos.json：' + slug);
});
logic.SR_SLUGS.forEach(function(slug) {
  assert(slugSet.has(slug), 'SR 名单存在于 demos.json：' + slug);
});
var overlap = logic.SR_SLUGS.filter(function(s) { return logic.SSR_SLUGS.indexOf(s) !== -1; });
assertEqual(overlap.length, 0, 'SSR 与 SR 名单不重叠');
assertEqual(logic.rarityForDemo({ href: 'pages/wealth-button-paradox/' }), 'SSR', 'SSR 名单优先判定为 SSR');
assertEqual(logic.rarityForDemo({ href: 'pages/x.html', featured: true }), 'SR', '数据 featured:true 自动归为 SR');
assertEqual(logic.rarityForDemo({ href: 'pages/monty-hall-simulator.html' }), 'SR', 'SR 名单代表作归为 SR');
assertEqual(logic.rarityForDemo({ href: 'pages/right-hand-maze.html' }), 'R', '其余卡片为 R');
var ssrCount = demos.filter(function(d) { return d.rarity === 'SSR'; }).length;
var srCount = demos.filter(function(d) { return d.rarity === 'SR'; }).length;
var rCount = demos.filter(function(d) { return d.rarity === 'R'; }).length;
assertEqual(ssrCount, 9, '数据中 SSR 数量为 9');
assertEqual(ssrCount + srCount + rCount, 251, 'SSR + SR + R 覆盖全部 251 张卡');
assert(srCount >= 8, '每个分类至少有一张 SR 代表作');

var stats = logic.countStats(demos, categories);
assertEqual(stats.total, 251, '统计总数 251');
assertEqual(stats.categoryCount, 8, '统计主题数 8');

// ── 首页精选五张与专属封面 ──────────────────────────────
assertEqual(logic.FEATURED_SLUGS.join(','), 'wealth-button-paradox,invisible-watermark,dithering,browser-fingerprint,phishing-domain', '静态精选五张为历史总榜前五');
var featured = logic.getFeaturedDemos(demos);
assertEqual(featured.length, 5, '精选卡组取到五张卡');
assertEqual(featured.map(function(d) { return d.slug; }).join(','), logic.FEATURED_SLUGS.join(','), '精选卡组顺序与 slug 名单一致');
var featuredCenterA = logic.pickFeaturedCenter(demos, '2026-12-29');
var featuredCenterB = logic.pickFeaturedCenter(demos, '2026-12-29');
assert(featuredCenterA && featuredCenterA.slug, '按日期选出的精选中央卡存在');
assertEqual(featuredCenterA.slug, featuredCenterB.slug, '同一天精选中央卡确定性一致');
assert(logic.FEATURED_SLUGS.indexOf(featuredCenterA.slug) !== -1, '精选中央卡来自精选五张');
var featuredCenters = new Set();
for (var fday = 1; fday <= 30; fday++) {
  var fpick = logic.pickFeaturedCenter(demos, '2026-12-' + String(fday).padStart(2, '0'));
  featuredCenters.add(fpick.slug);
}
assert(featuredCenters.size >= 3, '不同日期会在精选五张之间轮换');
assert(logic.FEATURED_SLUGS.every(function(s) { return featuredCenters.has(s); }), '30 天内五张精选都至少被轮到一次');

// 五卡循环邻居：左右各 2 张，近→远，首尾相接且不重复
var expectedFeaturedNeighbors = {
  'wealth-button-paradox': {
    left: ['phishing-domain', 'browser-fingerprint'],
    right: ['invisible-watermark', 'dithering']
  },
  'invisible-watermark': {
    left: ['wealth-button-paradox', 'phishing-domain'],
    right: ['dithering', 'browser-fingerprint']
  },
  'dithering': {
    left: ['invisible-watermark', 'wealth-button-paradox'],
    right: ['browser-fingerprint', 'phishing-domain']
  },
  'browser-fingerprint': {
    left: ['dithering', 'invisible-watermark'],
    right: ['phishing-domain', 'wealth-button-paradox']
  },
  'phishing-domain': {
    left: ['browser-fingerprint', 'dithering'],
    right: ['wealth-button-paradox', 'invisible-watermark']
  }
};
Object.keys(expectedFeaturedNeighbors).forEach(function(centerSlug) {
  var n = logic.getFeaturedNeighbors(demos, centerSlug);
  var expected = expectedFeaturedNeighbors[centerSlug];
  var expectedLeft = expected.left.join(',');
  var expectedRight = expected.right.join(',');
  var actualLeft = n.left.map(function(d) { return d.slug; }).join(',');
  var actualRight = n.right.map(function(d) { return d.slug; }).join(',');
  assertEqual(n.left.length, 2, '五卡循环左邻两张：' + centerSlug);
  assertEqual(n.right.length, 2, '五卡循环右邻两张：' + centerSlug);
  assertEqual(actualLeft, expectedLeft, '五卡循环左邻顺序（近→远）：' + centerSlug);
  assertEqual(actualRight, expectedRight, '五卡循环右邻顺序（近→远）：' + centerSlug);
  var all = n.left.concat(n.right).map(function(d) { return d.slug; });
  assertEqual(new Set(all).size, 4, '五卡邻居四张互不重复：' + centerSlug);
  assert(all.indexOf(centerSlug) === -1, '五卡邻居不含当前卡：' + centerSlug);
});
// 卡池不足时合理降级：3 张池每侧 1 张，2 张池只给 1 张不重复邻卡
var threePool = logic.FEATURED_SLUGS.slice(0, 3);
var fNeighborsThree = logic.getFeaturedNeighbors(demos, 'wealth-button-paradox', threePool);
assertEqual(fNeighborsThree.left.length, 1, '三张精选池左邻降级为 1 张');
assertEqual(fNeighborsThree.right.length, 1, '三张精选池右邻降级为 1 张');
assertEqual(fNeighborsThree.left[0].slug, 'dithering', '三张精选池左邻循环回最后一张');
assertEqual(fNeighborsThree.right[0].slug, 'invisible-watermark', '三张精选池右邻是第二张');
var twoPool = logic.FEATURED_SLUGS.slice(0, 2);
var fNeighborsTwo = logic.getFeaturedNeighbors(demos, 'wealth-button-paradox', twoPool);
assertEqual(fNeighborsTwo.left.length + fNeighborsTwo.right.length, 1, '两张精选池只返回唯一的另一张邻卡');
assertEqual(fNeighborsTwo.left[0].slug, 'invisible-watermark', '两张精选池邻卡为另一张且不重复');
assertEqual(logic.getFeaturedDemos([], logic.FEATURED_SLUGS).length, 0, '空卡池精选返回空数组');
assertEqual(logic.getFeaturedNeighbors(demos, 'not-exist').left.length, 0, '非精选卡没有精选循环邻卡');
var coverSlugs = [
  'wealth-button-paradox',
  'invisible-watermark',
  'dithering',
  'right-hand-maze',
  'monty-hall-simulator',
  'switch-answer-probability'
];
coverSlugs.forEach(function(slug) {
  var cover = logic.getDemoCover(slug);
  assert(!!cover && cover.src === 'https://img.996.ninja/numfeel-covers/' + slug + '.webp', '专属封面走 R2 地址：' + slug);
});
assertEqual(logic.COVER_SLUGS.length, demos.length, '全量封面清单与 demo 总数一致');
demos.forEach(function(demo) {
  assert(!!logic.getDemoCover(demo.slug), '每个 demo 都有专属封面：' + demo.slug);
});
assertEqual(
  logic.getDemoCover('qr-file-transfer/sender').src,
  'https://img.996.ninja/numfeel-covers/qr-file-transfer-sender.webp',
  '带斜杠的 slug 封面文件名换成连字符'
);
assertEqual(logic.getDemoCover('no-such-demo'), null, '无专属封面的 demo 回退为 null');
assertEqual(logic.getDemoCover(''), null, '空 slug 封面查询容错');
assertEqual(logic.getDemoCover('toString'), null, '不命中原型链属性');

// ── 日期 key 与今日推荐 ──────────────────────────────────
assertEqual(logic.dateKey(new Date('2026-12-26T16:30:00Z')), '2026-12-27', 'dateKey 按 Asia/Shanghai 跨日计算');
var dailyA = logic.pickDailyRecommendation(demos, '2026-12-27');
var dailyB = logic.pickDailyRecommendation(demos, '2026-12-27');
assert(dailyA && dailyA.slug, '今日推荐有结果');
assertEqual(dailyA.slug, dailyB.slug, '同一天推荐结果确定性一致');
assert(dailyA.rarity === 'SSR' || dailyA.rarity === 'SR', '今日推荐来自 SSR/SR 精选池');
var dailySet = new Set();
for (var day = 1; day <= 30; day++) {
  var pick = logic.pickDailyRecommendation(demos, '2026-12-' + String(day).padStart(2, '0'));
  dailySet.add(pick.slug);
  assert(pick.rarity === 'SSR' || pick.rarity === 'SR', '12/' + day + ' 推荐来自精选池');
}
assert(dailySet.size >= 2, '不同日期推荐会变化（30 天至少 2 张不同）');
assertEqual(logic.pickDailyRecommendation([], '2026-12-27'), null, '空卡池今日推荐返回 null');

// ── 相邻推荐 ─────────────────────────────────────────────
var neighbors = logic.getNeighborRecommendations(demos, dailyA.slug, 2);
assertEqual(neighbors.left.length, 2, '左侧给出 2 张相邻卡');
assertEqual(neighbors.right.length, 2, '右侧给出 2 张相邻卡');
var neighborSlugs = neighbors.left.concat(neighbors.right).map(function(d) { return d.slug; });
assertEqual(new Set(neighborSlugs).size, 4, '四张相邻卡互不重复');
assert(neighborSlugs.indexOf(dailyA.slug) === -1, '相邻卡不包含当前卡');
var neighbors2 = logic.getNeighborRecommendations(demos, dailyA.slug, 2);
assertEqual(neighborSlugs.join(','), neighbors2.left.concat(neighbors2.right).map(function(d) { return d.slug; }).join(','), '相邻推荐确定性一致');
var rDemo = demos.filter(function(d) { return d.rarity === 'R'; })[0];
var rNeighbors = logic.getNeighborRecommendations(demos, rDemo.slug, 2);
assert(rNeighbors.left.length === 2 && rNeighbors.right.length === 2, 'R 卡也能拿到 2+2 相邻推荐');
var small = demos.slice(0, 3);
var smallNeighbors = logic.getNeighborRecommendations(small, small[0].slug, 2);
var smallSlugs = smallNeighbors.left.concat(smallNeighbors.right).map(function(d) { return d.slug; });
assert(smallSlugs.indexOf(small[0].slug) === -1 && new Set(smallSlugs).size === smallSlugs.length, '卡池不足时相邻推荐不重复、不含当前卡');

// ── 抽卡权重与避免连抽同一张 ─────────────────────────────
var tri = [
  { slug: 'ssr-1', rarity: 'SSR' },
  { slug: 'sr-1', rarity: 'SR' },
  { slug: 'r-1', rarity: 'R' }
];
assertEqual(logic.weightedPick(tri, function() { return 0; }, null).slug, 'ssr-1', '权重区间首段抽到 SSR');
assertEqual(logic.weightedPick(tri, function() { return 0.5; }, null).slug, 'sr-1', '权重区间中段抽到 SR');
assertEqual(logic.weightedPick(tri, function() { return 0.95; }, null).slug, 'r-1', '权重区间尾段抽到 R');
var i = 0;
var rand = function() { return 0; };
var draw = logic.weightedPick(tri, rand, 'ssr-1');
assert(draw.slug !== 'ssr-1', '抽卡排除上一张，不会连续抽到同一张');
var onlyOther = logic.weightedPick([{ slug: 'a', rarity: 'R' }, { slug: 'b', rarity: 'R' }], function() { return 0; }, 'a');
assertEqual(onlyOther.slug, 'b', '只剩一张非重复卡时必抽它');
assertEqual(logic.weightedPick([], function() { return 0; }, null), null, '空卡池抽卡返回 null');
assertEqual(logic.weightedPick([{ slug: 'a', rarity: 'R' }], function() { return 0; }, 'a').slug, 'a', '卡池只有一张时允许抽到它自身');

// ── 排序 ─────────────────────────────────────────────────
var defaultOrder = logic.sortDemos(demos, 'default');
assertEqual(defaultOrder[0].slug, demos[0].slug, '默认排序保持 demos.json 原始顺序');
var hotOrder = logic.sortDemos(demos, 'hot');
assertEqual(hotOrder[0].rarity, 'SSR', '热门排序 SSR 在最前');
assertEqual(hotOrder[0].slug, logic.SSR_SLUGS[0], '热门排序 SSR 按 SSR 名单顺序');
assertEqual(hotOrder[logic.SSR_SLUGS.length].rarity, 'SR', 'SSR 之后是 SR');
assertEqual(hotOrder[logic.SSR_SLUGS.length].slug, 'monty-hall-simulator', 'SR 按 SR 名单顺序');
var rngValues = [0.1, 0.9, 0.3, 0.7, 0.5];
var k = 0;
var shuffled = logic.sortDemos(demos, 'random', function() {
  var v = rngValues[k % rngValues.length];
  k++;
  return v;
});
assertEqual(shuffled.length, demos.length, '随机洗牌不丢卡');
assertEqual(new Set(shuffled.map(function(d) { return d.slug; })).size, demos.length, '随机洗牌无重复');
var sameOrder = shuffled.every(function(d, idx) { return d.slug === demos[idx].slug; });
assert(!sameOrder, '随机洗牌确实改变了顺序');
assertEqual(logic.hasDateData(demos), false, '当前 demos.json 无日期字段，不提供最新排序');
assertEqual(logic.sortDemos([{ slug: 'a', orderIndex: 0, timestamp: 1 }, { slug: 'b', orderIndex: 1, timestamp: 2 }], 'latest')[0].slug, 'b', '若未来有日期字段，latest 排序可用');

// 随机排序稳定表：搜索/过滤时不应重新洗牌
var rankRngValues = [0.2, 0.8, 0.4, 0.6, 0.1];
var rankK = 0;
var ranks = logic.createShuffleRanks(demos, function() {
  var v = rankRngValues[rankK % rankRngValues.length];
  rankK++;
  return v;
});
assertEqual(Object.keys(ranks).length, demos.length, '随机排名表覆盖全部卡片');
assertEqual(new Set(Object.values(ranks)).size, demos.length, '随机排名表每个名次唯一');
var sortedByRank = logic.sortDemosByRanks(demos, ranks);
var sortedByRankAgain = logic.sortDemosByRanks(demos, ranks);
assertEqual(
  sortedByRank.map(function(d) { return d.slug; }).join(','),
  sortedByRankAgain.map(function(d) { return d.slug; }).join(','),
  '同一份随机排名表重复排序结果稳定'
);
var rankPercentile = {};
sortedByRank.forEach(function(d, idx) { rankPercentile[d.slug] = idx; });
var filteredByRank = logic.sortDemosByRanks(
  logic.filterDemos(demos, { categoryId: 'probability', query: '概率' }),
  ranks
);
assert(filteredByRank.length > 0, '随机排序下搜索仍有结果');
assert(filteredByRank.every(function(d, idx) {
  if (idx === 0) return true;
  return rankPercentile[filteredByRank[idx - 1].slug] < rankPercentile[d.slug];
}), '搜索过滤后仍保持随机洗牌的相对顺序，不会重洗');
var ranks2 = logic.createShuffleRanks(demos, function() { return 0; });
var sortedByRank2 = logic.sortDemosByRanks(demos, ranks2);
assert(!sortedByRank.every(function(d, idx) { return d.slug === sortedByRank2[idx].slug; }), '再次洗牌可得到不同顺序');
var rankless = [{ slug: 'a', orderIndex: 2 }, { slug: 'b', orderIndex: 0 }, { slug: 'c', orderIndex: 1 }];
assertEqual(logic.sortDemosByRanks(rankless, { c: 0 }).map(function(d) { return d.slug; }).join(','), 'c,b,a', '未在排名表中的卡按原顺序稳定排列');

// ── 滑动切换手势判断 ──────────────────────────────────────
var fastSwipeSamples = [{ x: 0, t: 0 }, { x: -14, t: 8 }, { x: -28, t: 16 }];
assertEqual(logic.computeSwipeVelocityX(fastSwipeSamples), -1.75, '快速轻扫按最近样本计算横向速度');
var pausedSwipeSamples = [{ x: 0, t: 0 }, { x: -14, t: 8 }, { x: -28, t: 16 }, { x: -28, t: 616 }];
assertEqual(logic.computeSwipeVelocityX(pausedSwipeSamples), 0, '停顿 600ms 后松手，速度样本过期并清零');
assertEqual(
  logic.resolveSwipeDirection({ dx: -28, dy: 2, vx: logic.computeSwipeVelocityX(pausedSwipeSamples), cardWidth: 300 }),
  null,
  '短距离拖后停顿再松手不误触发切换'
);
assertEqual(
  logic.resolveSwipeDirection({ dx: -28, dy: 2, vx: logic.computeSwipeVelocityX(fastSwipeSamples), cardWidth: 300 }),
  'next',
  '短距离快速左扫（松手样本紧邻）仍触发切换'
);
assertEqual(logic.computeSwipeVelocityX([{ x: 0, t: 0 }]), 0, '样本不足时速度返回 0');
assertEqual(logic.computeSwipeVelocityX(null), 0, '空样本速度容错返回 0');
assertEqual(logic.resolveSwipeDirection({ dx: 0, dy: 0, vx: 0, cardWidth: 300 }), null, '原地点击不触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: 12, dy: 2, vx: 0.1, cardWidth: 300 }), null, '慢速小幅拖动不触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: 0, dy: 80, vx: 0, cardWidth: 300 }), null, '纵向滚动不触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: 30, dy: 60, vx: 0.9, cardWidth: 300 }), null, '斜向但纵向占优不触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: -60, dy: 8, vx: -0.5, cardWidth: 300 }), 'next', '向左滑过阈值切换到右侧相邻卡');
assertEqual(logic.resolveSwipeDirection({ dx: 60, dy: 8, vx: 0.5, cardWidth: 300 }), 'prev', '向右滑过阈值切换到左侧相邻卡');
assertEqual(logic.resolveSwipeDirection({ dx: -25, dy: 2, vx: -0.8, cardWidth: 300 }), 'next', '短距离快速左扫（惯性）触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: 25, dy: 2, vx: 0.8, cardWidth: 300 }), 'prev', '短距离快速右扫（惯性）触发切换');
assertEqual(logic.resolveSwipeDirection({ dx: -25, dy: 2, vx: 0.8, cardWidth: 300 }), null, '速度方向与位移相反时不误判轻扫');
assertEqual(logic.resolveSwipeDirection({ dx: -70, dy: 4, vx: 0, cardWidth: 300 }), 'next', '慢速但拖过阈值仍然切换');
assertEqual(logic.resolveSwipeDirection({ dx: -60, dy: 4, vx: 0, cardWidth: 500 }), null, '宽卡按比例提高距离阈值');
assertEqual(logic.resolveSwipeDirection({ dx: -90, dy: 4, vx: 0, cardWidth: 300 }, { minDistance: 80 }), 'next', '支持自定义距离阈值');
assertEqual(logic.resolveSwipeDirection({ dx: -10, dy: 0, vx: -1, cardWidth: 300 }, { minFlickDistance: 4, minVelocity: 0.2 }), 'next', '支持自定义轻扫阈值');
assertEqual(logic.resolveSwipeDirection(null), null, '空手势容错');
assertEqual(logic.resolveSwipeDirection({ dx: NaN, dy: 0, vx: 0 }), null, '非法数值容错');
assertEqual(logic.clampDragOffset(50, true, true, 300), 50, '有相邻卡时位移 1:1 跟手');
assertEqual(logic.clampDragOffset(-50, true, true, 300), -50, '向左有相邻卡时位移 1:1 跟手');
var edgeDrag = logic.clampDragOffset(120, false, true, 300);
assert(edgeDrag > 0 && edgeDrag < 120 && edgeDrag <= 300, '边缘拖拽施加阻尼且小于原始位移');
var edgeDragLeft = logic.clampDragOffset(-120, true, false, 300);
assert(edgeDragLeft < 0 && Math.abs(edgeDragLeft) < 120, '左侧边缘拖拽同样施加阻尼');
assertEqual(logic.clampDragOffset(0, true, true, 300), 0, '零位移返回 0');
assertEqual(logic.clampDragOffset(NaN, true, true, 300), 0, '非法位移容错返回 0');

// ── 搜索 / 分类 / 分组 ────────────────────────────────────
assertEqual(logic.filterDemos(demos, { categoryId: 'all', query: '' }).length, 251, '空查询返回全部 251 张');
var monty = logic.filterDemos(demos, { categoryId: 'all', query: '蒙提霍尔' });
assert(monty.length >= 1 && monty.every(function(d) {
  return d.searchText.indexOf('蒙提霍尔') !== -1;
}), '中文关键词搜索命中');
var caseHit = logic.filterDemos(demos, { categoryId: 'all', query: 'UUID' });
assert(caseHit.length >= 1, '英文关键词大小写不敏感');
var combined = logic.filterDemos(demos, { categoryId: 'tech', query: 'UUID' });
assert(combined.length >= 1 && combined.every(function(d) { return d.categoryId === 'tech'; }), '分类与关键词可组合过滤');
var none = logic.filterDemos(demos, { categoryId: 'all', query: '完全不存在的关键词zzzz' });
assertEqual(none.length, 0, '无结果搜索返回空数组');
var groups = logic.groupDemosByCategory(logic.sortDemos(demos, 'hot'), categories);
assertEqual(groups.length, 8, '分组保留 8 个分类');
var techGroup = groups.filter(function(g) { return g.id === 'tech'; })[0];
assertEqual(techGroup.demos[0].rarity, 'SSR', '分组内保留排序结果');
var emptyGroups = logic.groupDemosByCategory(none, categories);
assertEqual(emptyGroups.length, 0, '无结果时分组为空，不残留空分类');
assertEqual(logic.filterDemos(demos, { categoryId: 'probability', query: '' }).length, 44, '单分类过滤数量正确');

// ── 高亮片段 ─────────────────────────────────────────────
var parts = logic.splitHighlight('蒙提霍尔问题模拟', '蒙提');
assert(parts.some(function(p) { return p.match && p.text === '蒙提'; }), '高亮切出匹配片段');
assertEqual(parts.map(function(p) { return p.text; }).join(''), '蒙提霍尔问题模拟', '高亮片段拼回原文');
var special = logic.splitHighlight('a+b(c)', '+');
assertEqual(special.map(function(p) { return p.text; }).join(''), 'a+b(c)', '正则特殊字符输入不报错');
assertEqual(logic.splitHighlight('abc', '').length, 1, '空关键词不高亮');

// ── 已玩记录 ─────────────────────────────────────────────
assertEqual(logic.parsePlayed(null).length, 0, 'parsePlayed 空值容错');
assertEqual(logic.parsePlayed('not json').length, 0, 'parsePlayed 坏 JSON 容错');
var legacy = logic.parsePlayed('["foo","bar"]');
assertEqual(legacy.length, 2, '兼容旧版字符串数组');
var parsed = logic.parsePlayed(JSON.stringify([
  { slug: 'foo', at: 100 },
  { slug: 'bar', at: 200 },
  { slug: 'foo', at: 300 },
  { slug: '', at: 5 }
]));
assertEqual(parsed.length, 2, '解析去重并忽略空 slug');
assertEqual(parsed[0].slug, 'foo', '已玩按最新时间倒序');
assertEqual(parsed[0].at, 300, '重复 slug 保留最新时间');
var marked = logic.markPlayed(parsed, 'baz', 400);
assertEqual(marked[0].slug, 'baz', 'markPlayed 把新卡放最前');
assertEqual(marked.length, 3, 'markPlayed 不丢记录');
var markedAgain = logic.markPlayed(marked, 'foo', 500);
assertEqual(markedAgain.length, 3, '重复标记已玩不产生重复项');
assertEqual(markedAgain[0].slug, 'foo', '重复标记会更新到最前');
assertEqual(logic.markPlayed([], '', 1).length, 0, '空 slug 不记录');
var recent = logic.recentPlayed(markedAgain, 2);
assertEqual(recent.length, 2, 'recentPlayed 按上限截取');
assertEqual(recent[0].slug, 'foo', 'recentPlayed 最新在前');

console.log('\n结果：' + passed + ' 通过，' + failed + ' 失败');
if (failed > 0) {
  process.exitCode = 1;
}

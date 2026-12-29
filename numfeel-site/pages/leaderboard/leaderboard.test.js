/**
 * 排行榜逻辑单元测试。运行：node pages/leaderboard/leaderboard.test.js
 */
var L = require('./logic.js');

var passed = 0;
var failed = 0;

function assert(cond, msg) {
  if (cond) { passed++; console.log('✅ ' + msg); }
  else { failed++; console.error('❌ ' + msg); }
}

// ── normalizeKey ──────────────────────────────
assert(L.normalizeKey('/pages/wealth-button-paradox') === 'pages/wealth-button-paradox',
  'normalizeKey 去前导斜杠');
assert(L.normalizeKey('pages/dithering/') === 'pages/dithering',
  'normalizeKey 去尾部斜杠');
assert(L.normalizeKey('pages/coin-flip-probability.html') === 'pages/coin-flip-probability',
  'normalizeKey 去 .html 后缀');
assert(L.normalizeKey('/pages/dithering/#google_vignette') === 'pages/dithering',
  'normalizeKey 去 hash');
assert(L.normalizeKey('') === '' && L.normalizeKey(null) === '',
  'normalizeKey 处理空值');
// 后端 path "pages/xxx" 与 demos.json href "pages/xxx.html" 应归一到同一 key
assert(L.normalizeKey('pages/monty-hall-simulator') === L.normalizeKey('pages/monty-hall-simulator.html'),
  'normalizeKey 让后端路径与 demos.json href 对齐');

// ── buildDemoIndex ────────────────────────────
var demosJson = {
  categories: [
    { id: 'probability', name: '概率与统计', demos: [
      { href: 'pages/monty-hall-simulator.html', icon: 'ti-door', title: '蒙提霍尔问题模拟', desc: 'x' },
      { href: 'pages/dithering/', icon: 'ti-photo', title: '图片做旧实验室', desc: 'y' }
    ]},
    { id: 'tech', name: '技术演示', demos: [
      { href: 'pages/browser-fingerprint.html', icon: 'ti-fingerprint', title: '浏览器指纹实验室', desc: 'z' }
    ]}
  ]
};
var index = L.buildDemoIndex(demosJson);
assert(Object.keys(index).length === 3, 'buildDemoIndex 扁平化全部 demo');
assert(index['pages/monty-hall-simulator'].title === '蒙提霍尔问题模拟',
  'buildDemoIndex 以归一化 key 索引');
assert(index['pages/dithering'].catName === '概率与统计',
  'buildDemoIndex 带上分类名');
assert(L.buildDemoIndex(null).constructor === Object && Object.keys(L.buildDemoIndex(null)).length === 0,
  'buildDemoIndex 处理空输入');

// ── enrichLeaderboard ─────────────────────────
var entries = [
  { path: 'pages/dithering/', views: 2951 },
  { path: 'pages/browser-fingerprint', views: 1955 },   // 后端无 .html
  { path: 'pages/unknown-removed-demo', views: 999 },    // demos.json 里没有 → 应剔除
  { path: 'pages/monty-hall-simulator', views: 195 }
];
var enriched = L.enrichLeaderboard(entries, index);
assert(enriched.length === 3, 'enrichLeaderboard 剔除 demos.json 中不存在的条目');
assert(enriched[0].rank === 1 && enriched[0].title === '图片做旧实验室',
  'enrichLeaderboard 保持顺序并标注名次');
assert(enriched[1].title === '浏览器指纹实验室',
  'enrichLeaderboard 后端无 .html 路径仍能匹配 demos.json 的 .html href');
assert(enriched[2].rank === 3 && enriched[2].views === 195,
  'enrichLeaderboard 名次连续递增（剔除后重新编号）');
assert(L.enrichLeaderboard(null, index).length === 0, 'enrichLeaderboard 处理空输入');

// ── formatViews ───────────────────────────────
assert(L.formatViews(195) === '195', 'formatViews 小数字原样');
assert(L.formatViews(12345) === '1.2万', 'formatViews 万级缩写');
assert(L.formatViews(10000) === '1万', 'formatViews 整万去掉 .0');
assert(L.formatViews(undefined) === '0', 'formatViews 处理 undefined');

// ── 缓存与错误态纯逻辑 ─────────────────────────
var validData = {
  last24Hours: [{ path: 'pages/dithering', views: 10 }],
  last7Days: [],
  last30Days: [],
  allTime: [{ path: 'pages/dithering', views: 100 }],
  updatedAt: 1735440000000
};
assert(L.isValidLeaderboardData(validData) === true, 'isValidLeaderboardData 接受完整结构');
assert(L.isValidLeaderboardData(null) === false, 'isValidLeaderboardData 拒绝 null');
assert(L.isValidLeaderboardData({ last24Hours: [] }) === false, 'isValidLeaderboardData 拒绝缺字段');
assert(L.isUsableLeaderboardData(validData) === true, '有 updatedAt 的响应可用');
var emptyFailed = {
  last24Hours: [], last7Days: [], last30Days: [], allTime: [], updatedAt: 0
};
assert(L.isUsableLeaderboardData(emptyFailed) === false, 'updatedAt=0 的空榜单视为不可用（保留旧缓存）');
var serialized = L.serializeCache(validData, 1735440123456);
var parsedCache = L.parseCache(serialized);
assert(parsedCache && parsedCache.savedAt === 1735440123456, 'serializeCache/parseCache 保留本地时间戳');
assert(parsedCache && parsedCache.data.allTime[0].views === 100, 'parseCache 还原榜单数据');
assert(L.parseCache('not json') === null, 'parseCache 坏 JSON 返回 null');
assert(L.parseCache('') === null && L.parseCache(null) === null, 'parseCache 空值返回 null');
assert(L.parseCache(JSON.stringify({ savedAt: 0, data: validData })) === null, 'parseCache 缺时间戳返回 null');
assert(L.parseCache(JSON.stringify({ savedAt: 123, data: { last24Hours: [] } })) === null, 'parseCache 数据结构不完整返回 null');
assert(L.dataTime(validData, 999) === 1735440000000, 'dataTime 优先后端 updatedAt');
assert(L.dataTime(emptyFailed, 1735440999000) === 1735440999000, 'dataTime 无 updatedAt 时回退本地缓存时间');
assert(L.dataTime(emptyFailed, 0) === 0, 'dataTime 都缺失时返回 0');
assert(L.describeLoadError('timeout', 8000).indexOf('8 秒') !== -1, '超时错误文案包含 8 秒');
assert(L.describeLoadError('network', 8000).indexOf('失败') !== -1, '网络错误文案明确');
assert(L.describeLoadError('empty', 8000).indexOf('不可用') !== -1, '空榜单错误文案明确');
var permissive = {
  last24Hours: [{ path: 'pages/x', views: 1 }],
  last7Days: [],
  last30Days: [],
  allTime: [],
  updatedAt: 0
};
assert(L.isUsableLeaderboardData(permissive) === true, '有榜单条目但缺 updatedAt 仍可用');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);

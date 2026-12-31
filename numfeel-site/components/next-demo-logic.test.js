/**
 * next-demo-logic.test.js — 结论区推荐纯逻辑测试（Node 直接运行）
 * 运行：node components/next-demo-logic.test.js
 */

const path = require('path');
const logic = require('./next-demo-logic.js');
const data = require(path.join(__dirname, '..', 'data', 'demos.json'));
const snapshot = require(path.join(__dirname, '..', 'data', 'leaderboard-snapshot.json'));

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) {
    passed++;
    console.log('✅ ' + msg);
  } else {
    failed++;
    console.error('❌ ' + msg);
  }
}

function assertEqual(actual, expected, msg) {
  assert(actual === expected, msg + ' (got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected) + ')');
}

// ── slug / cover ──────────────────────────────────────────
assertEqual(logic.deriveSlug('/pages/wealth-button-paradox/'), 'wealth-button-paradox', '目录页推导 slug');
assertEqual(logic.deriveSlug('/pages/dithering/index.html'), 'dithering', '目录 index.html 推导 slug');
assertEqual(logic.deriveSlug('/pages/browser-fingerprint.html'), 'browser-fingerprint', '单文件页推导 slug');
assertEqual(logic.deriveSlug('/pages/qr-file-transfer/sender'), 'qr-file-transfer/sender', '多级 clean URL 推导 slug');
assertEqual(logic.deriveSlug('/pages/qr-file-transfer/sender.html'), 'qr-file-transfer/sender', '多级 .html 推导 slug');
assertEqual(logic.deriveSlug('/'), null, '非 demo 页返回 null');
assertEqual(logic.slugFromHref('pages/wealth-button-paradox/'), 'wealth-button-paradox', 'href 推导 slug');
assertEqual(logic.slugFromHref('pages/dithering/'), 'dithering', 'href 目录推导 slug');

assertEqual(
  logic.coverUrl('wealth-button-paradox'),
  'https://img.996.ninja/numfeel-covers/wealth-button-paradox.webp',
  '封面 URL 使用 img.996.ninja/numfeel-covers/<slug>.webp'
);
assertEqual(
  logic.coverUrl('qr-file-transfer/sender'),
  'https://img.996.ninja/numfeel-covers/qr-file-transfer-sender.webp',
  '子路径封面 slug 用 - 连接'
);

// ── 热度图只来自真实榜数据 ────────────────────────────────
const heat = logic.buildHeatMap(snapshot);
assert(Object.keys(heat).length > 0, '快照能生成热度表');
assert(heat['invisible-watermark'] > heat['clipboard-spy'], '历史+近期都靠前的 slug 热度更高');
assertEqual(logic.buildHeatMap(null) && Object.keys(logic.buildHeatMap(null)).length, 0, '空快照返回空热度表');

// ── 三个样板页的选择结果 ──────────────────────────────────
const samples = {
  'wealth-button-paradox': ['kelly-criterion', 'doubling-box', 'gamblers-fallacy'],
  'dithering': ['seam-carving', 'fractal-compression', 'image-retro-lab'],
  'browser-fingerprint': ['invisible-watermark', 'phishing-domain', 'clipboard-spy']
};

Object.keys(samples).forEach(function(slug) {
  const picks = logic.selectNextDemos({ slug: slug, data: data, heat: heat, max: 3 });
  assertEqual(picks.length, 3, slug + ' 返回 3 个推荐');
  assertEqual(
    picks.map(function(p) { return p.slug; }).join(','),
    samples[slug].join(','),
    slug + ' 推荐顺序 = 主题相关度 × 热度'
  );
  assert(picks.every(function(p) { return p.slug !== slug; }), slug + ' 不推荐自己');
  picks.forEach(function(p) {
    assert(p.cover.indexOf('https://img.996.ninja/numfeel-covers/') === 0 && /\.webp$/.test(p.cover), slug + ' → ' + p.slug + ' 有封面 URL');
    assert(typeof p.hook === 'string' && p.hook.length > 0, slug + ' → ' + p.slug + ' 有一句话钩子');
    assert(p.href.indexOf('/pages/') === 0, slug + ' → ' + p.slug + ' 链接以 /pages/ 开头');
  });
});

// 推荐结果不携带任何"已玩人数 / 播放量"字段，避免伪造数据
const samplePicks = logic.selectNextDemos({ slug: 'dithering', data: data, heat: heat });
const allowedKeys = ['slug', 'href', 'title', 'desc', 'icon', 'categoryId', 'categoryName', 'hook', 'cover'];
samplePicks.forEach(function(pick) {
  assert(
    Object.keys(pick).every(function(key) { return allowedKeys.indexOf(key) !== -1; }),
    '推荐对象只包含展示字段（无 views/plays/人数）'
  );
});

// ── 多级 slug：推荐时不把自己推出来 ───────────────────────
const multiPicks = logic.selectNextDemos({ slug: 'qr-file-transfer/sender', data: data, heat: heat, max: 3 });
assertEqual(multiPicks.length, 3, '多级 slug 页面也能返回 3 个推荐');
assert(multiPicks.every(function(p) { return p.slug !== 'qr-file-transfer/sender'; }), '多级 slug 页面不推荐自己');

// ── 通用规则：未配置近邻的页面回落到同分类 + 热度 ──────────
const generic = logic.selectNextDemos({ slug: 'simpsons-paradox', data: data, heat: heat, max: 3 });
assertEqual(generic.length, 3, '未配置近邻的页面也能给出 3 个推荐');
generic.forEach(function(pick) {
  const item = logic.flattenDemos(data).find(function(d) { return d.slug === pick.slug; });
  assert(item && item.categoryId === 'probability', '通用规则优先同分类：' + pick.slug);
});

// ── 边界与容错 ────────────────────────────────────────────
assertEqual(logic.selectNextDemos({ slug: 'nope', data: data, heat: heat }).length, 3, '未知当前 slug 也能走通用规则');
assertEqual(logic.selectNextDemos({ slug: 'dithering', data: null, heat: heat }).length, 0, '数据缺失返回空数组');
assertEqual(logic.selectNextDemos({ slug: 'dithering', data: data, heat: {} }).length, 3, '热度缺失时仍按相关度给 3 个');
assertEqual(logic.selectNextDemos({ slug: 'dithering', data: data, heat: heat, max: 2 }).length, 2, 'max=2 时最多 2 个');
assertEqual(logic.hookFromDesc('第一句话。第二句话。'), '第一句话', 'desc 兜底钩子取首句');
assertEqual(logic.hookFromDesc(''), '点开就能上手玩。', '空 desc 有安全兜底');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);

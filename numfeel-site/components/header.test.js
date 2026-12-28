/**
 * header.js 域名白名单纯逻辑单元测试（Node 直接运行，无测试框架）。
 * 运行：node components/header.test.js
 * 只测纯函数，不测 DOM。
 */
var header = require('./header.js');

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

// ── 正式站域名：原有白名单保持不变，不跳转 ──────────────────
assertEqual(header.isAllowedHostname('numfeel.996.ninja'), true, '正式站域名在白名单内（不跳转）');
assertEqual(header.isAllowedHostname('localhost'), true, 'localhost 保留在白名单内');
assertEqual(header.isAllowedHostname('127.0.0.1'), true, '127.0.0.1 保留在白名单内');

// ── 预览域名：不跳转 ────────────────────────────────────────
assertEqual(header.isAllowedHostname('develop-home-gacha.demo-mock-server.pages.dev'), true, '分支预览域名在白名单内（不跳转）');
assertEqual(header.isAllowedHostname('demo-mock-server.pages.dev'), true, 'Pages 项目根域名在白名单内（不跳转）');
assertEqual(header.isAllowedHostname('feat-other.demo-mock-server.pages.dev'), true, '同项目其他预览子域名在白名单内（不跳转）');
assertEqual(header.isAllowedHostname('DEVELOP-HOME-GACHA.DEMO-MOCK-SERVER.PAGES.DEV'), true, '预览域名大小写不敏感');

// ── 陌生域名：仍跳转 ────────────────────────────────────────
assertEqual(header.isAllowedHostname('evil.example'), false, '陌生域名不在白名单内（仍跳转回正式站）');
assertEqual(header.isAllowedHostname('numfeel.996.ninja.evil.example'), false, '正式站域名后缀伪造域名仍跳转');
assertEqual(header.isAllowedHostname('evil.numfeel.996.ninja'), false, '正式站子域名不在白名单内（仍跳转）');
assertEqual(header.isAllowedHostname('evil-demo-mock-server.pages.dev'), false, '相似 Pages 域名后缀伪造仍跳转');
assertEqual(header.isAllowedHostname('develop-home-gacha.demo-mock-server.pages.dev.evil.example'), false, '预览域名后缀伪造仍跳转');
assertEqual(header.isAllowedHostname('demo-mock-server.pages.dev.evil.example'), false, 'Pages 根域名后缀伪造仍跳转');
assertEqual(header.isAllowedHostname(''), false, '空 hostname 不允许直连');
assertEqual(header.isAllowedHostname(undefined), false, 'undefined hostname 不允许直连');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);

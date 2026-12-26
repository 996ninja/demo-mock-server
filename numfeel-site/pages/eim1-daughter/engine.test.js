/**
 * 「OpenAI 的那个女儿」推理引擎单测
 * 运行: node pages/eim1-daughter/engine.test.js
 *
 * 只测纯逻辑（engine.js + 本地 weights.bin），不测 DOM 与 Worker。
 */
'use strict';

const fs = require('fs');
const path = require('path');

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
  assert(Math.abs(actual - expected) <= tol, msg + '（实际 ' + actual + '，期望 ' + expected + '）');
}

/**
 * 断言函数抛错。
 * @param {Function} fn 待执行函数
 * @param {string} msg 描述
 * @returns {void}
 */
function assertThrows(fn, msg) {
  let threw = false;
  try { fn(); } catch (error) { threw = true; }
  assert(threw, msg);
}

const E = require('./engine.js');

/* ── 元数据与词表 ─────────────────────────────────────── */

const tokens = Array.from(E.MODEL_META.page);
assert(tokens.length === 384, '词表长度 = 384');
assert(new Set(tokens).size === 384, '词表 384 字无重复');
assert(E.MODEL_META.c.vocab === 384, '配置 vocab = 384');
assert(E.MODEL_META.c.width === 128, '配置 width = 128');
assert(E.MODEL_META.c.period === 128, '配置 period = 128');
assert(E.MODEL_META.c.heads === 2 && E.MODEL_META.c.layers === 2, '配置 2 头 / 2 层');
assert(E.WEIGHT_FLOATS === 638976, '参数总量 = 638,976');
assert(E.WEIGHT_BYTES === 2555904, '权重字节数 = 2,555,904');
assert(E.countWeightFloats(E.MODEL_META) === E.WEIGHT_FLOATS, '权重布局累加与常量一致');
assert(tokens[0] === '~' && tokens[1] === '＊', 'id 0 = ~（新诗标记），id 1 = ＊（词表外）');

/* ── 输入构造与词表外字符 ─────────────────────────────── */

assert(E.buildInput('今夜的月', true) === '~今夜的月', '默认在开头补 ~');
assert(E.buildInput('~今夜的月', true) === '~今夜的月', '已有 ~ 时不重复添加');
assert(E.buildInput('今夜的月', false) === '今夜的月', '关闭 prefix 时不加 ~');
assert(E.buildInput('', true) === '~', '空输入回退为 ~');
assert(E.buildInput('', false) === '~', '空输入且关闭 prefix 也回退为 ~');

assert(E.unknownChars('今夜的月').length === 0, '全部在词表内时无词表外字符');
assert(E.unknownChars('花兒❤❤A').join('') === '❤A', '词表外字符去重且保持顺序');
assert(E.unknownChars('今夜的月ABC').join('') === 'ABC', '中英混合输入正确识别词表外字符');
assert(E.unknownChars('').length === 0, '空字符串没有词表外字符');

/* ── 随机数与采样 ─────────────────────────────────────── */

const randA = E.generator(12345);
const randB = E.generator(12345);
const seqA = [randA(), randA(), randA(), randA()];
const seqB = [randB(), randB(), randB(), randB()];
assert(seqA.every((value, i) => value === seqB[i]), '相同种子的 generator 序列完全一致');
assert(seqA.every((value) => value >= 0 && value < 1), 'generator 输出落在 [0, 1)');
const randC = E.generator(12346);
assert(randC() !== seqA[0], '不同种子给出不同随机数');

const fixedLogp = new Array(384).fill(0);
fixedLogp[7] = 10;
fixedLogp[1] = 1000;
const picked = E.sample(fixedLogp, 1, E.generator(1));
assert(picked === 7, 'sample 排除 id 1（＊），选中最高概率的有效字');
const pickedAgain = E.sample(fixedLogp, 1, E.generator(1));
assert(picked === pickedAgain, '固定随机数下采样可复现');
assertThrows(() => E.sample(fixedLogp, 0, E.generator(1)), '温度 0 抛出错误');

/* ── 权重加载与模型前向 ───────────────────────────────── */

const weightsPath = path.join(__dirname, 'weights.bin');
assert(fs.existsSync(weightsPath), 'weights.bin 存在于页面目录');

const raw = fs.readFileSync(weightsPath);
assert(raw.length === E.WEIGHT_BYTES, 'weights.bin 大小 = 2,555,904 字节');
const weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

assertThrows(() => E.createModel(E.MODEL_META, new ArrayBuffer(16)), '权重过短时 createModel 报错');

const model = E.createModel(E.MODEL_META, weights);
assert(model.page === E.MODEL_META.page, 'createModel 返回词表');
assert(typeof model.context === 'function', 'createModel 返回上下文工厂');

const context = model.context();
context.write('~今夜的月');
const logProbs = context.logProbs();
assert(logProbs.length === 384, '单步 log 概率长度 = 384');
assert(Array.from(logProbs).every((value) => value <= 0.0001 && Number.isFinite(value)), 'log 概率为有限非正值');

/* ── 固定种子可复现续写 ───────────────────────────────── */

const first = E.generateText(model, {
  prompt: '今夜的月',
  prefix: true,
  temperature: 0.85,
  length: 32,
  seed: 12345
});
const second = E.generateText(model, {
  prompt: '今夜的月',
  prefix: true,
  temperature: 0.85,
  length: 32,
  seed: 12345
});
assert(Array.from(first.text).length === 32, '生成 32 个字');
assert(first.text.length > 0, '固定种子生成结果非空');
assert(first.text === second.text, '固定种子 + 固定开头输出完全一致');
assert(first.text === '色。年年的月。花寄落了嗎？女兒如初。初戀時候，初知。我來了。我愛', '固定种子输出与基线快照一致');
assert(!first.text.includes('＊'), '采样结果不含未知字符 ＊');
assert(Array.from(first.text).every((char) => E.CHAR_TO_ID.has(char)), '采样结果全部落在 384 字词表内');
assert(first.input === '~今夜的月', '生成结果回传实际模型输入');
assert(first.seed === 12345, '生成结果保留无符号种子');

let streamed = '';
const streamedResult = E.generateText(model, {
  prompt: '花兒',
  prefix: true,
  temperature: 0.85,
  length: 24,
  seed: 7,
  onToken: (token, index) => {
    streamed += token;
    if (index === 0) assert(token.length >= 1, 'onToken 在第一个字触发');
  }
});
assert(streamed === streamedResult.text, 'onToken 逐字拼接结果等于完整文本');
assert(streamedResult.text.length > 0 && streamedResult.text !== first.text, '不同开头 / 种子得到不同续写');

const otherSeed = E.generateText(model, {
  prompt: '今夜的月',
  prefix: true,
  temperature: 0.85,
  length: 16,
  seed: 54321
});
assert(otherSeed.text.length === 16, '另一随机种子仍生成 16 个字');
assert(otherSeed.text !== first.text.slice(0, 16), '不同种子产生不同续写');

const withUnknown = E.generateText(model, {
  prompt: '今夜的月A',
  prefix: true,
  temperature: 0.85,
  length: 8,
  seed: 1
});
assert(withUnknown.input === '~今夜的月A', '词表外字符保留在模型输入文本中');
assert(withUnknown.text.length === 8 && !withUnknown.text.includes('＊'), '词表外字符按官方实现映射为 ＊ 且不导致崩溃');

/* ── 128 字窗口截断与重放 ─────────────────────────────── */

const longPrompt = '今夜的月'.repeat(50);
const longChars = Array.from(longPrompt);
assert(longChars.length === 200 && longChars.length > E.MODEL_META.c.period, '构造超过 128 字窗口的长输入');

const longA = E.generateText(model, {
  prompt: longPrompt,
  prefix: false,
  temperature: 0.85,
  length: 16,
  seed: 20261218
});
const longB = E.generateText(model, {
  prompt: longPrompt,
  prefix: false,
  temperature: 0.85,
  length: 16,
  seed: 20261218
});
assert(longA.input === longPrompt, '长输入完整回传为模型输入');
assert(longA.text.length === 16, '超过 128 字窗口时仍生成 16 个字');
assert(longA.text === longB.text, '>128 字输入经窗口截断/重放后确定性输出一致');
assert(!longA.text.includes('＊') && Array.from(longA.text).every((char) => E.CHAR_TO_ID.has(char)), '截断重放后的输出全部落在词表内');

// 200 字连续触发两次截断（第 129、193 字）：每次保留后半 64 字重放，
// 最终上下文等价于只从第 129 字起写入一次。
const longCtx = model.context();
longCtx.write(longPrompt);
const replayCtx = model.context();
replayCtx.write(longChars.slice(128).join(''));
const longLogp = longCtx.logProbs();
const replayLogp = replayCtx.logProbs();
let replayDiff = 0;
for (let i = 0; i < longLogp.length; i++) {
  replayDiff = Math.max(replayDiff, Math.abs(longLogp[i] - replayLogp[i]));
}
assert(replayDiff <= 1e-6, '窗口截断重放后的 log 概率与只写保留窗口后缀一致（最大差 ' + replayDiff + '）');

assertThrows(() => E.generateText(model, { prompt: '月', length: 0, seed: 1 }), '续写字数为 0 抛出错误');
assertThrows(() => E.generateText(model, { prompt: '月', length: 1.5, seed: 1 }), '续写字数非整数抛出错误');
assertThrows(() => E.generateText(model, { prompt: '月', temperature: 0, seed: 1 }), '生成温度 0 抛出错误');

const deterministicLogp = context.logProbs();
const context2 = model.context();
context2.write('~今夜的月');
const deterministicLogp2 = context2.logProbs();
assertClose(deterministicLogp[3], deterministicLogp2[3], 1e-6, '重复写入同一上下文 log 概率一致');

console.log('\n' + (failed === 0 ? '全部通过' : '存在失败') + '：' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);

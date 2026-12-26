/**
 * 「OpenAI 的那个女儿」本地推理 Worker
 *
 * 负责：
 * 1. 读取同目录 weights.bin（Float32，638,976 参数，2,555,904 字节）并建立模型；
 * 2. 在主线程请求下逐字采样，每生成一个字就 postMessage 回主线程实现流式输出；
 * 3. 在一次生成过程中让出事件循环，使「停下」消息能及时生效。
 *
 * 推理逻辑全部来自 engine.js（移植自官方公开采样页内联 Worker），不发任何推理网络请求。
 */
'use strict';

importScripts('engine.js');

const engine = self.Eim1DaughterEngine;
let model = null;
let busyId = null;
let cancelId = null;

/**
 * 让出 Worker 事件循环，便于处理 stop 等消息。
 * @returns {Promise<void>}
 */
function yieldToEventLoop() {
  return new Promise((resolve) => {
    if (typeof MessageChannel !== 'undefined') {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(0);
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * 加载本地权重并初始化模型。
 * @returns {Promise<void>}
 */
async function initModel() {
  try {
    if (!engine) throw new Error('推理引擎 engine.js 未加载');
    const response = await fetch(new URL('weights.bin', self.location.href), { cache: 'no-store' });
    if (!response.ok) {
      throw new Error('HTTP ' + response.status + ' ' + response.statusText);
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== engine.WEIGHT_BYTES) {
      throw new Error('权重文件大小不符：期望 ' + engine.WEIGHT_BYTES + ' 字节，实际 ' + bytes.byteLength + ' 字节');
    }
    model = engine.createModel(engine.MODEL_META, bytes);
    self.postMessage({
      type: 'ready',
      params: engine.WEIGHT_FLOATS,
      bytes: bytes.byteLength,
      vocab: engine.MODEL_META.c.vocab,
      context: engine.MODEL_META.c.period
    });
  } catch (error) {
    model = null;
    self.postMessage({
      type: 'error',
      stage: 'load',
      message: (error && error.message) || String(error)
    });
  }
}

/**
 * 逐字生成续写。每生成一字发送 token 消息，结束后发送 done / stopped / error。
 * @param {{id: number, prompt: string, prefix: boolean, temperature: number, length: number, seed: number}} msg 生成任务
 * @returns {Promise<void>}
 */
async function runGenerate(msg) {
  if (!model) {
    self.postMessage({ type: 'error', stage: 'generate', id: msg.id, message: '模型尚未加载完成' });
    return;
  }
  if (busyId !== null) {
    self.postMessage({ type: 'busy', id: msg.id });
    return;
  }

  const id = msg.id;
  busyId = id;
  cancelId = null;
  const started = Date.now();

  try {
    const temperature = Number(msg.temperature);
    const length = Math.floor(Number(msg.length));
    if (!(temperature > 0) || !Number.isFinite(temperature)) {
      throw new Error('温度必须大于 0');
    }
    if (!Number.isFinite(length) || length < 1 || length > 512) {
      throw new Error('续写字数需在 1–512 之间');
    }

    const seed = Number(msg.seed) >>> 0;
    const input = engine.buildInput(msg.prompt, msg.prefix !== false);
    const context = model.context();
    context.write(input);
    const tokens = Array.from(model.page);
    const rand = engine.generator(seed);
    let text = '';

    for (let i = 0; i < length; i++) {
      if (cancelId === id) {
        busyId = null;
        self.postMessage({ type: 'stopped', id, text, seed, generated: i });
        return;
      }
      const token = tokens[engine.sample(context.logProbs(), temperature, rand)];
      text += token;
      self.postMessage({ type: 'token', id, token, index: i + 1, total: length });
      if (i < length - 1) context.write(token);
      await yieldToEventLoop();
    }

    busyId = null;
    self.postMessage({
      type: 'done',
      id,
      text,
      seed,
      generated: length,
      elapsed: Date.now() - started
    });
  } catch (error) {
    busyId = null;
    self.postMessage({
      type: 'error',
      stage: 'generate',
      id,
      message: (error && error.message) || String(error)
    });
  }
}

self.onmessage = (event) => {
  const msg = event.data || {};
  if (msg.type === 'init') {
    initModel();
  } else if (msg.type === 'generate') {
    runGenerate(msg);
  } else if (msg.type === 'stop') {
    if (busyId !== null && msg.id === busyId) {
      cancelId = msg.id;
    }
  }
};

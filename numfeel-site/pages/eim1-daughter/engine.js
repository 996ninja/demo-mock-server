/**
 * 「OpenAI 的那个女儿」推理引擎 · 纯逻辑层
 *
 * 移植自 OpenAI 公开采样页（Daughter · Poetry sampler）内联 Web Worker 的
 * createModel / Context / step / rmsNorm / affinity / head / layer / sample / generator。
 * 权重（weights.bin，638,976 个 Float32，2,555,904 字节）来自同一公开页面。
 *
 * 本文件不碰 DOM，也不发起任何网络请求：
 * - 浏览器里由 worker.js 通过 importScripts 加载，权重由 Worker fetch 本地文件；
 * - Node 里可直接 require，配合 fs 读取 weights.bin 做单元测试。
 */
(function (root) {
  'use strict';

  /**
   * 模型元数据：384 字繁体字词表、2 层 / 128 宽 / 128 上下文 / 2 注意力头配置，
   * 以及 Float32 权重矩阵的 [名称, [行, 列]] 排布（与权重文件顺序一一对应）。
   * @type {{page: string, c: object, weights: Array<[string, number[]]>}}
   */
  const MODEL_META = {"page":"~＊。我你愛\n來，的也年一了唱月還 ？花兒聽是夢嗎得在知妳春聲呀如不時歌見歲記忘有問誰名說裏字生君明今青又給日候白人都風千去早初相想昨麼天她道衣輕開晚這要那心多好等影何過歸呢音答會！每點回們夜上亦枝到雨真可落長啊再喚就盈著願玉未暖之冬梨為沒起與樣樂前中聞姊間久遠已秋曾葉頭同幾妹吧十個此髮買像喜老女識故絲及水裡雪光娘思寫更留下家很以歡疼只後紅流看新朵似念成兩手盡萬無若少猶小而吹離兮望世雲寸汝啦句親走能尋身空最吾星第從叫燈總處別隨耳戲金哪百三餘亮戀當深信霜學美意穿遲待讓螢夕舟自里朝酒冷山所共二醉次飛原做然太邊微於返貓清怎越色四滿照謝片完寒憶賣甚出許夏入欲塵杯者曲子依笑情詩荷弦桃才經將舊香侯教七淚戴響宵言窗頁蝶華至漢潮寂永藍寄鈴夠期醒珠樹什童告價路煙草他直碎慢方睡重嘛換訴地復怕行分帶和懷刻黃喊姐皆木橋搬盞門把住袖火面終魂昔繡江輪遍逢半覺雙呼滴話敢眼幸季先午琴紙吻債","c":{"vocab":384,"width":128,"period":128,"heads":2,"layers":2,"dropout":0.03,"batch":8},"weights":[["descriptors",[128,384]],["bias",[128,384]],["position.0",[128,128]],["position.1",[128,128]],["position.2",[128,128]],["input.word",[128,384]],["input.meaning",[128,128]],["output.word",[128,384]],["output.meaning",[128,128]],["layers.0.first",[128,128]],["layers.0.second",[128,128]],["layers.0.heads.0.q",[128,128]],["layers.0.heads.0.k",[128,128]],["layers.0.heads.0.v",[128,128]],["layers.0.heads.0.o",[128,128]],["layers.0.heads.1.q",[128,128]],["layers.0.heads.1.k",[128,128]],["layers.0.heads.1.v",[128,128]],["layers.0.heads.1.o",[128,128]],["layers.1.first",[128,128]],["layers.1.second",[128,128]],["layers.1.heads.0.q",[128,128]],["layers.1.heads.0.k",[128,128]],["layers.1.heads.0.v",[128,128]],["layers.1.heads.0.o",[128,128]],["layers.1.heads.1.q",[128,128]],["layers.1.heads.1.k",[128,128]],["layers.1.heads.1.v",[128,128]],["layers.1.heads.1.o",[128,128]],["pointer.q",[128,128]],["pointer.k",[128,128]]]};

  /** 参数总量：638,976（其中 491,520 为可训练参数，官方公开采样页口径）。 */
  const WEIGHT_FLOATS = MODEL_META.weights.reduce((sum, [, dims]) => sum + dims[0] * dims[1], 0);

  /** weights.bin 的精确字节数（Float32 小端，638,976 × 4 = 2,555,904）。 */
  const WEIGHT_BYTES = WEIGHT_FLOATS * 4;

  /** 词表数组（按 id 顺序），以及字符 → id 映射。 */
  const TOKENS = Array.from(MODEL_META.page);
  const CHAR_TO_ID = new Map(TOKENS.map((char, i) => [char, i]));

  /**
   * 计算给定元数据所需的权重浮点数总量。
   * @param {typeof MODEL_META} metadata 模型元数据
   * @returns {number} 浮点数总量
   */
  function countWeightFloats(metadata) {
    return metadata.weights.reduce((sum, [, dims]) => sum + dims[0] * dims[1], 0);
  }

  /**
   * 按官方 Worker 的实现创建模型：把权重切分为矩阵视图并预处理词嵌入。
   * @param {typeof MODEL_META} metadata 模型元数据
   * @param {ArrayBuffer} weights Float32 权重缓冲区
   * @returns {{page: string, config: object, context: () => object}} 可创建的上下文工厂
   */
  function createModel(metadata, weights) {
    if (Object.prototype.toString.call(weights) !== '[object ArrayBuffer]') {
      throw new Error('权重必须是 ArrayBuffer');
    }
    const expected = countWeightFloats(metadata) * 4;
    if (weights.byteLength !== expected) {
      throw new Error('权重字节数不符：期望 ' + expected + '，实际 ' + weights.byteLength);
    }
    if (Array.from(metadata.page).length !== metadata.c.vocab) {
      throw new Error('词表长度与 vocab 配置不一致');
    }

    const { page, c } = metadata;
    const W = Object.create(null);
    let offset = 0;
    for (const [name, [rows, cols]] of metadata.weights) {
      W[name] = new Float32Array(weights, offset, rows * cols);
      offset += W[name].byteLength;
    }

    const letters = new Map(Array.from(page, (char, i) => [char, i]));
    const input = embedding(c, W, 'input');
    const output = embedding(c, W, 'output');
    const layers = Array.from({ length: c.layers }, (_, i) => layer(c, W, 'layers.' + i));
    const pointer = affinity(c, W, 'pointer', c.heads);

    /**
     * 单步前向：写入一个词 id，返回下一个字的 log 概率数组。
     * @param {number} word 词 id
     * @param {Array} memory 上下文记忆
     * @returns {number[]} log 概率
     */
    function step(word, memory) {
      const note = Object.create(null);
      note.word = word;
      memory.push(note);
      const x = input[word].slice();
      for (const l of layers) l(x, memory);
      const normalized = rmsNorm(x);

      const start = (memory.length - 1) * c.vocab;
      const vocabLogits = output.map((row, i) => dot(row, normalized) + W.bias[start + i]);
      const repeat = pointer(normalized, memory);
      const both = softmax([...vocabLogits, ...repeat]);
      const probabilities = both.slice(0, c.vocab);
      for (let i = 0; i < memory.length; ++i) {
        probabilities[memory[i].word] += both[c.vocab + i];
      }
      return probabilities.map(Math.log);
    }

    /**
     * 创建一个推理上下文；窗口超过 period 时像官方实现一样保留后半段并重放。
     * @param {Array} [snapshotMemory] fork 时复用的记忆
     * @param {number[]} [snapshotLogProbs] fork 时复用的 log 概率
     * @returns {{write: Function, logProbs: Function, fork: Function}} 上下文对象
     */
    function newContext(snapshotMemory, snapshotLogProbs) {
      let memory = snapshotMemory || [];
      let lastLogProbs = snapshotLogProbs;

      /**
       * 写入一段文本；词表外字符按官方实现映射到 id 1（「＊」）。
       * @param {string} text 待写入文本
       * @returns {void}
       */
      function write(text) {
        for (const char of text) {
          if (memory.length === c.period) {
            const earlier = memory.slice(c.period / 2);
            memory = [];
            for (const { word } of earlier) step(word, memory);
          }
          lastLogProbs = step(letters.get(char) ?? 1, memory);
        }
      }

      /**
       * 返回当前上下文的 log 概率副本。
       * @returns {Float32Array} log 概率
       */
      function logProbs() {
        return Float32Array.from(lastLogProbs);
      }

      /**
       * 复制当前上下文，后续采样不会污染原上下文。
       * @returns {{write: Function, logProbs: Function, fork: Function}} 新上下文
       */
      function fork() {
        return newContext(memory.slice(), lastLogProbs);
      }

      return { write, logProbs, fork };
    }

    return { page, config: c, context: () => newContext() };
  }

  /**
   * 词嵌入：word + 含义向量的线性组合，与官方 embedding 一致。
   * @param {object} c 模型配置
   * @param {object} W 权重视图
   * @param {string} name 前缀（input / output）
   * @returns {Float64Array[]} 每个词的嵌入
   */
  function embedding(c, W, name) {
    const column = (table, word) => Float64Array.from(
      { length: c.width }, (_, i) => table[i * c.vocab + word]
    );

    return Array.from({ length: c.vocab }, (_, word) => {
      const x = column(W[name + '.word'], word);
      combine(x, transform(W[name + '.meaning'], column(W.descriptors, word)));
      return x;
    });
  }

  /**
   * 亲和度 / 指针头：计算 q·k 与位置偏置，官方实现里记忆的 k 表头两个头。
   * @param {object} c 模型配置
   * @param {object} W 权重视图
   * @param {string} name 前缀（pointer 或 head 名）
   * @param {number} index 位置表编号
   * @returns {Function} (x, memory) => 分数数组
   */
  function affinity(c, W, name, index) {
    const Q = W[name + '.q'];
    const K = W[name + '.k'];
    const positions = W['position.' + index];
    const half = c.width / 2;
    const zeroKey = new Float64Array(half);
    const scale = 1 / Math.sqrt(c.width);

    return (x, memory) => {
      const now = memory.length - 1;
      const q = transform(Q, x);
      const k = transform(K, x);
      memory[now][name] = { k, next: k.slice(0, half) };
      k.set(now ? memory[now - 1][name].next : zeroKey);
      return memory.map((note, then) =>
        dot(q, note[name].k) * scale + positions[now * c.period + then]
      );
    };
  }

  /**
   * 单注意力头：softmax 加权求和后经输出矩阵投影。
   * @param {object} c 模型配置
   * @param {object} W 权重视图
   * @param {string} name 头名称
   * @param {number} index 头编号
   * @returns {Function} (x, memory) => 输出向量
   */
  function head(c, W, name, index) {
    const attention = affinity(c, W, name, index);
    const V = W[name + '.v'];
    const O = W[name + '.o'];

    return (x, memory) => {
      const weights = softmax(attention(x, memory));
      memory[memory.length - 1][name].v = transform(V, x);

      const v = new Float64Array(c.width);
      memory.forEach((note, then) => combine(v, note[name].v, weights[then]));
      return transform(O, v);
    };
  }

  /**
   * Transformer 层：多头注意力 + RMSNorm + ReLU 前馈 + 残差。
   * @param {object} c 模型配置
   * @param {object} W 权重视图
   * @param {string} name 层名称
   * @returns {Function} (x, memory) => 就地更新 x
   */
  function layer(c, W, name) {
    const heads = Array.from({ length: c.heads }, (_, i) => head(c, W, name + '.heads.' + i, i));
    const first = W[name + '.first'];
    const second = W[name + '.second'];

    return (x, memory) => {
      const attentionInput = rmsNorm(x);
      for (const h of heads) combine(x, h(attentionInput, memory));
      const hidden = transform(first, rmsNorm(x));
      for (let i = 0; i < hidden.length; ++i) {
        hidden[i] = Math.max(0, hidden[i]);
      }
      combine(x, transform(second, hidden));
    };
  }

  /**
   * RMSNorm（eps = 1e-6）。
   * @param {Float64Array} x 输入向量
   * @returns {Float64Array} 归一化向量
   */
  function rmsNorm(x) {
    const norm = Math.sqrt(dot(x, x) / x.length + 1e-6);
    return x.map(a => a / norm);
  }

  /**
   * 向量点积。
   * @param {ArrayLike<number>} a 向量 a
   * @param {ArrayLike<number>} b 向量 b
   * @returns {number} 点积
   */
  function dot(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; ++i) sum += a[i] * b[i];
    return sum;
  }

  /**
   * 就地叠加：a += b * scale。
   * @param {Float64Array} a 目标向量
   * @param {ArrayLike<number>} b 叠加向量
   * @param {number} [scale=1] 系数
   * @returns {void}
   */
  function combine(a, b, scale = 1) {
    for (let i = 0; i < a.length; ++i) a[i] += b[i] * scale;
  }

  /**
   * 矩阵乘向量（矩阵按行主序展开）。
   * @param {Float32Array} matrix 权重矩阵
   * @param {ArrayLike<number>} vector 输入向量
   * @returns {Float64Array} 结果向量
   */
  function transform(matrix, vector) {
    const result = new Float64Array(vector.length);
    let p = 0;
    for (let i = 0; i < result.length; ++i) {
      let sum = 0;
      for (let j = 0; j < vector.length; ++j) {
        sum += vector[j] * matrix[p++];
      }
      result[i] = sum;
    }
    return result;
  }

  /**
   * 数值稳定 softmax。
   * @param {number[]} score 分数
   * @returns {number[]} 概率
   */
  function softmax(score) {
    const highest = Math.max(...score);
    const weights = score.map(x => Math.exp(x - highest));
    const total = weights.reduce((a, b) => a + b);
    return weights.map(w => w / total);
  }

  /**
   * 官方 mulberry32 风格随机数生成器；相同 seed 产生相同序列。
   * @param {number} seed 32 位种子
   * @returns {() => number} [0, 1) 随机数函数
   */
  function generator(seed) {
    return function random() {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let z = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 从 log 概率里按温度采样；按官方实现排除 id 1（未知字「＊」）。
   * 注意：与官方实现一致，会就地修改 logp[1]。
   * @param {ArrayLike<number>} logp log 概率数组
   * @param {number} temperature 温度（需 > 0）
   * @param {() => number} rand 随机数函数
   * @returns {number} 采样到的词 id
   */
  function sample(logp, temperature, rand) {
    if (!(temperature > 0) || !Number.isFinite(temperature)) {
      throw new Error('温度必须大于 0');
    }
    // 排除未知字符「＊」与词表外输出，保留诗行边界。
    logp[1] = -Infinity;
    const max = Math.max(...logp);
    const probs = Array.from(logp, x => Math.exp((x - max) / temperature));
    const sum = probs.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum) || sum <= 0) throw new Error('模型概率无效');
    let draw = rand() * sum;
    for (let i = 0; i < probs.length; i++) {
      draw -= probs[i];
      if (draw < 0) return i;
    }
    return logp.indexOf(max);
  }

  /**
   * 返回文本中不在 384 字词表内的字符（去重、按出现顺序）。
   * @param {string} text 输入文本
   * @param {typeof MODEL_META} [metadata=MODEL_META] 模型元数据
   * @returns {string[]} 词表外字符
   */
  function unknownChars(text, metadata = MODEL_META) {
    const vocab = metadata === MODEL_META ? CHAR_TO_ID : new Set(Array.from(metadata.page));
    const seen = new Set();
    const found = [];
    for (const char of String(text ?? '')) {
      if (!vocab.has(char) && !seen.has(char)) {
        seen.add(char);
        found.push(char);
      }
    }
    return found;
  }

  /**
   * 构造真正送入模型的输入：与官方页面一致，prefix 为真时若开头没有 ~ 就补一个；
   * 空输入回退为 ~。
   * @param {string} prompt 用户开头
   * @param {boolean} [prefix=true] 是否加 ~ 新诗标记
   * @returns {string} 模型输入
   */
  function buildInput(prompt, prefix = true) {
    const text = String(prompt ?? '');
    return ((prefix && !text.startsWith('~') ? '~' : '') + text) || '~';
  }

  /**
   * 同步生成一段续写（纯逻辑，便于 Node 测试；Worker 逐字路径使用同一组底层函数）。
   * @param {ReturnType<typeof createModel>} model 已加载模型
   * @param {{prompt?: string, prefix?: boolean, temperature?: number, length?: number, seed?: number, onToken?: (token: string, index: number) => void}} [options] 生成参数
   * @returns {{text: string, input: string, seed: number, temperature: number, length: number}} 生成结果
   */
  function generateText(model, options = {}) {
    const {
      prompt = '',
      prefix = true,
      temperature = 0.85,
      length = 80,
      seed = 0,
      onToken = null
    } = options;

    if (!(temperature > 0) || !Number.isFinite(temperature)) {
      throw new Error('温度必须大于 0');
    }
    if (!Number.isInteger(length) || length < 1 || length > 1024) {
      throw new Error('续写字数需为 1–1024 的整数');
    }

    const input = buildInput(prompt, prefix);
    const context = model.context();
    context.write(input);
    const tokens = Array.from(model.page);
    const rand = generator(seed >>> 0);
    let text = '';

    for (let i = 0; i < length; i++) {
      const token = tokens[sample(context.logProbs(), temperature, rand)];
      text += token;
      if (onToken) onToken(token, i);
      if (i < length - 1) context.write(token);
    }

    return { text, input, seed: seed >>> 0, temperature, length };
  }

  const api = {
    MODEL_META,
    WEIGHT_FLOATS,
    WEIGHT_BYTES,
    TOKENS,
    CHAR_TO_ID,
    countWeightFloats,
    createModel,
    generator,
    sample,
    unknownChars,
    buildInput,
    generateText
  };

  if (typeof window !== 'undefined') {
    window.Eim1DaughterEngine = api;
  }
  if (typeof self !== 'undefined' && typeof window === 'undefined') {
    self.Eim1DaughterEngine = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

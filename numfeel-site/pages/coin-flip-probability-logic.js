/**
 * 101 vs 100 硬币问题核心逻辑（纯函数，不依赖 DOM）。
 * 甲抛 101 枚，乙抛 100 枚，问甲正面数比乙多的概率。
 * 结论：P(甲 > 乙) = 1/2（平局另计，约 5.6%）。
 */

const JIA_COINS = 101;
const YI_COINS = 100;

/**
 * 抛 n 枚公平硬币，返回正面数与前 n 枚结果（用于展示）。
 * @param {number} count 硬币数
 * @param {() => number} [rng] 随机数函数，返回 [0,1)
 * @returns {{heads:number, results:boolean[]}}
 */
function flipCoins(count, rng = Math.random) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  let heads = 0;
  const results = new Array(n);
  for (let i = 0; i < n; i++) {
    const isHead = rng() < 0.5;
    results[i] = isHead;
    if (isHead) heads += 1;
  }
  return { heads: heads, results: results };
}

/**
 * 只要正面数，不分配结果数组（批量模拟更快）。
 * @param {number} count 硬币数
 * @param {() => number} [rng] 随机数函数
 * @returns {number} 正面数
 */
function countHeads(count, rng = Math.random) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  let heads = 0;
  for (let i = 0; i < n; i++) {
    if (rng() < 0.5) heads += 1;
  }
  return heads;
}

/**
 * 模拟一轮：甲 101 枚 vs 乙 100 枚。
 * @param {() => number} [rng] 随机数函数
 * @returns {{jiaHeads:number, yiHeads:number, jiaResults:boolean[], yiResults:boolean[], outcome:'jia'|'yi'|'tie'}}
 */
function simulateRound(rng = Math.random) {
  const jia = flipCoins(JIA_COINS, rng);
  const yi = flipCoins(YI_COINS, rng);
  return {
    jiaHeads: jia.heads,
    yiHeads: yi.heads,
    jiaResults: jia.results,
    yiResults: yi.results,
    outcome: jia.heads > yi.heads ? 'jia' : (jia.heads < yi.heads ? 'yi' : 'tie')
  };
}

/**
 * 批量模拟 count 轮，返回甲乙胜/平局次数与最后一轮的完整结果。
 * @param {number} count 轮数
 * @param {() => number} [rng] 随机数函数
 * @returns {{total:number, jiaWins:number, yiWins:number, ties:number, last:object}}
 */
function simulateMany(count, rng = Math.random) {
  const n = Math.min(100000, Math.max(1, Math.floor(Number(count) || 0)));
  let jiaWins = 0;
  let yiWins = 0;
  let ties = 0;
  let last = null;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      last = simulateRound(rng);
      if (last.outcome === 'jia') jiaWins += 1;
      else if (last.outcome === 'yi') yiWins += 1;
      else ties += 1;
    } else {
      const jia = countHeads(JIA_COINS, rng);
      const yi = countHeads(YI_COINS, rng);
      if (jia > yi) jiaWins += 1;
      else if (jia < yi) yiWins += 1;
      else ties += 1;
    }
  }
  return { total: n, jiaWins: jiaWins, yiWins: yiWins, ties: ties, last: last };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    JIA_COINS: JIA_COINS,
    YI_COINS: YI_COINS,
    flipCoins: flipCoins,
    countHeads: countHeads,
    simulateRound: simulateRound,
    simulateMany: simulateMany
  };
}

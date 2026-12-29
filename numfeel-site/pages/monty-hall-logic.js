/**
 * 蒙提霍尔问题核心逻辑（纯函数，不依赖 DOM）。
 * 规则：3 扇门后有 1 辆车、2 只羊；玩家先选 1 扇；主持人知道车在哪，
 * 必定打开一扇玩家没选且后面是羊的门；玩家决定换或不换。
 */

const MONTY_DOORS = [1, 2, 3];

/**
 * 校验门编号与随机源。
 * @param {number} value 门编号
 * @param {string} name 参数名
 * @returns {number} 合法门编号
 */
function validateDoor(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > 3) {
    throw new Error(`${name} 必须是 1~3 的整数`);
  }
  return value;
}

/**
 * 主持人打开一扇有羊的门（绝不打开玩家的门或车所在的门）。
 * @param {number} carPosition 车所在门 1~3
 * @param {number} playerChoice 玩家所选门 1~3
 * @param {() => number} [rng] 随机数函数，返回 [0,1)
 * @returns {number} 主持人打开的门 1~3
 */
function hostOpensDoor(carPosition, playerChoice, rng = Math.random) {
  validateDoor(carPosition, 'carPosition');
  validateDoor(playerChoice, 'playerChoice');
  if (typeof rng !== 'function') {
    throw new Error('rng 必须是函数');
  }
  const candidates = MONTY_DOORS.filter(function (door) {
    return door !== playerChoice && door !== carPosition;
  });
  if (candidates.length === 1) return candidates[0];
  const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
  return candidates[idx];
}

/**
 * 剩下的另一扇未开门（玩家换门时的目标门）。
 * @param {number} playerChoice 玩家所选门
 * @param {number} openedDoor 主持人打开的门
 * @returns {number} 换门目标
 */
function remainingDoor(playerChoice, openedDoor) {
  validateDoor(playerChoice, 'playerChoice');
  validateDoor(openedDoor, 'openedDoor');
  if (playerChoice === openedDoor) {
    throw new Error('玩家选择和主持人打开的门不能相同');
  }
  return MONTY_DOORS.find(function (door) {
    return door !== playerChoice && door !== openedDoor;
  });
}

/**
 * 模拟一局蒙提霍尔游戏。
 * @param {() => number} [rng] 随机数函数
 * @returns {{carPosition:number, playerChoice:number, openedDoor:number, switchChoice:number, stayWin:boolean, switchWin:boolean}}
 */
function simulateMontyRound(rng = Math.random) {
  const carPosition = Math.floor(rng() * 3) + 1;
  const playerChoice = Math.floor(rng() * 3) + 1;
  const openedDoor = hostOpensDoor(carPosition, playerChoice, rng);
  const switchChoice = remainingDoor(playerChoice, openedDoor);
  return {
    carPosition: carPosition,
    playerChoice: playerChoice,
    openedDoor: openedDoor,
    switchChoice: switchChoice,
    stayWin: playerChoice === carPosition,
    switchWin: switchChoice === carPosition
  };
}

/**
 * 批量模拟，返回换门/不换两种策略的胜场数。
 * @param {number} trials 局数
 * @param {() => number} [rng] 随机数函数
 * @returns {{trials:number, switchWins:number, stayWins:number, switchRate:number, stayRate:number}}
 */
function simulateMontyTrials(trials, rng = Math.random) {
  const count = Math.min(100000, Math.max(1, Math.floor(Number(trials) || 0)));
  let switchWins = 0;
  let stayWins = 0;
  for (let i = 0; i < count; i++) {
    const round = simulateMontyRound(rng);
    if (round.switchWin) switchWins += 1;
    if (round.stayWin) stayWins += 1;
  }
  return {
    trials: count,
    switchWins: switchWins,
    stayWins: stayWins,
    switchRate: switchWins / count,
    stayRate: stayWins / count
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MONTY_DOORS: MONTY_DOORS,
    hostOpensDoor: hostOpensDoor,
    remainingDoor: remainingDoor,
    simulateMontyRound: simulateMontyRound,
    simulateMontyTrials: simulateMontyTrials
  };
}

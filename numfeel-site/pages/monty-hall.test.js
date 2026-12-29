const {
  hostOpensDoor,
  remainingDoor,
  simulateMontyRound,
  simulateMontyTrials
} = require('./monty-hall-logic.js');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) { console.log('  ✅ ' + msg); passed += 1; }
  else { console.error('  ❌ ' + msg); failed += 1; }
}

function assertClose(actual, expected, tol, msg) {
  const ok = Math.abs(actual - expected) <= tol;
  if (ok) { console.log('  ✅ ' + msg + ` (${actual.toFixed(4)})`); passed += 1; }
  else { console.error('  ❌ ' + msg + ` expected≈${expected}, got ${actual}`); failed += 1; }
}

function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

console.log('\n🚪 主持人开门');
{
  assert(hostOpensDoor(1, 1, makeRng(1)) !== 1, '玩家选中车时，主持人不会开玩家的门');
  assert(hostOpensDoor(1, 1, makeRng(1)) !== 1, '车在玩家门后，主持人打开的是羊门');
  const openedWhenWrong = hostOpensDoor(2, 1, makeRng(3));
  assert(openedWhenWrong === 3, '玩家选错时，主持人只能打开另一扇羊门');
  assert(remainingDoor(1, 3) === 2, '剩余可换门计算正确');

  let openedCar = false;
  let openedPlayer = false;
  const rng = makeRng(42);
  for (let car = 1; car <= 3; car++) {
    for (let choice = 1; choice <= 3; choice++) {
      for (let i = 0; i < 200; i++) {
        const opened = hostOpensDoor(car, choice, rng);
        if (opened === car) openedCar = true;
        if (opened === choice) openedPlayer = true;
      }
    }
  }
  assert(!openedCar, '2000 次随机开门从未打开车所在门');
  assert(!openedPlayer, '2000 次随机开门从未打开玩家所选门');

  let threw = false;
  try { hostOpensDoor(0, 1); } catch (e) { threw = true; }
  assert(threw, '非法门编号会抛错');
}

console.log('\n🎲 单局与批量模拟');
{
  const round = simulateMontyRound(makeRng(7));
  assert(round.stayWin !== round.switchWin, '单局中不换与换门恰好一个赢');

  const result = simulateMontyTrials(50000, makeRng(2026));
  assert(result.trials === 50000, '批量模拟局数正确');
  assertClose(result.switchRate, 2 / 3, 0.02, `换门胜率≈2/3`);
  assertClose(result.stayRate, 1 / 3, 0.02, `不换胜率≈1/3`);

  const clamped = simulateMontyTrials(0, makeRng(1));
  assert(clamped.trials === 1, '0 次模拟会被钳制为 1 次');
  const clampedHigh = simulateMontyTrials(1e9, makeRng(1));
  assert(clampedHigh.trials === 100000, '超大模拟次数会被钳制在上限');
}

console.log(`\n总计: ${passed + failed} 测试, ✅ ${passed} 通过, ❌ ${failed} 失败`);
if (failed > 0) process.exit(1);

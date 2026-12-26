import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRoll, readDice, rollDice, throwDie } from '../js/dice.js';

const fixed = (...values) => () => values.shift();

test('reads dice', () => {
  assert.deepEqual(readDice('2d6 + 3'), [{ sides: 6, count: 2, sign: 1 }, { add: 3 }]);
  assert.deepEqual(readDice('D20−1'), [{ sides: 20, count: 1, sign: 1 }, { add: -1 }]);
  for (const bad of ['', 'd7', '0d6', '99d6', '2d6+', 'abc', '1d6*2', null]) assert.equal(readDice(bad), null, String(bad));
});

test('adds up, and knows advantage', () => {
  assert.equal(rollDice('2d6+3', 'normal', fixed(2, 5)).total, 10);
  assert.equal(rollDice('1d8-1d4-1', 'normal', fixed(6, 4)).total, 1);
  const high = rollDice('1d20+4', 'high', fixed(3, 20));
  assert.deepEqual([high.total, high.best, high.dice.map(d => !!d.out)], [24, 20, [true, false]]);
  assert.equal(rollDice('1d20', 'low', fixed(3, 20)).total, 3);
  assert.equal(rollDice('2d6', 'high', fixed(1, 2)).mode, 'normal');
});

test('dice are fair enough and stay in range', () => {
  const seen = Array(6).fill(0);
  for (let i = 0; i < 6000; i++) seen[throwDie(6) - 1]++;
  for (const n of seen) assert.ok(n > 800 && n < 1200, `${seen}`);
});

test('checks a throw from another computer', () => {
  const roll = { ...rollDice('1d20+4'), who: 'Ann', label: 'Stealth' };
  assert.deepEqual(cleanRoll(JSON.parse(JSON.stringify(roll))), roll);
  assert.equal(cleanRoll({ dice: [{ sides: 6, value: 9 }], total: 'x', add: 0 }), null);
});

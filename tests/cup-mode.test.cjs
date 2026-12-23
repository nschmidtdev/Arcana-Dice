const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupState.js');

const { CupState } = global.Arcana;

test('cup configuration validates rolls and pool specs', () => {
  const cup = new CupState({ dice: '5d6', rolls: 3 });
  let st = cup.getState();
  assert.equal(st.rolls, 3);
  assert.equal(st.rollsLeft, 3);
  assert.equal(st.rollNumber, 0);
  assert.equal(st.dice.length, 5);
  assert.deepEqual(st.held, [false, false, false, false, false]);
  assert.ok(st.dice.every((d) => d.type === 'd6' && d.value >= 1 && d.value <= 6 && d.held === false));

  // Invalid rolls are rejected without changing the current configuration.
  for (const bad of [0, 11, -1, 3.5, 'foo', '0', '11', null]) {
    assert.equal(cup.configure({ rolls: bad }), false, `rolls=${String(bad)} should be rejected`);
    assert.equal(cup.getState().rolls, 3);
  }
  assert.equal(cup.configure({ rolls: 1 }), true);
  assert.equal(cup.getState().rolls, 1);
  assert.equal(cup.getState().rollsLeft, 1);
  assert.equal(cup.configure({ rolls: '10' }), true);
  assert.equal(cup.getState().rolls, 10);

  // Mixed pool, object and array specs reuse the existing pool parser (max 10).
  assert.equal(cup.configure({ dice: '3d6+2d8' }), true);
  st = cup.getState();
  assert.deepEqual(st.dice.map((d) => d.type), ['d6', 'd6', 'd6', 'd8', 'd8']);
  assert.equal(cup.configure({ dice: { d6: 4, d8: 1 } }), true);
  assert.equal(cup.getState().dice.length, 5);
  assert.equal(cup.configure({ dice: ['d20', 'd6', 'd6'] }), true);
  assert.deepEqual(cup.getState().dice.map((d) => d.type), ['d6', 'd6', 'd20']);

  for (const badPool of ['', 'bogus', '11d6', { d6: 11 }, [], 'd7']) {
    assert.equal(cup.configure({ dice: badPool }), false, `pool=${JSON.stringify(badPool)} should be rejected`);
  }
  assert.deepEqual(cup.getState().dice.map((d) => d.type), ['d6', 'd6', 'd20']);

  // Atomic patch: invalid rolls must not partially apply a valid dice patch.
  assert.equal(cup.configure({ rolls: 2, dice: '2d6' }), true);
  assert.equal(cup.configure({ rolls: 0, dice: '3d6' }), false);
  assert.equal(cup.getState().rolls, 2);
  assert.deepEqual(cup.getState().dice.map((d) => d.type), ['d6', 'd6']);
});

test('roll() consumes rolls until rollsLeft reaches 0 and then refuses', () => {
  const cup = new CupState({ dice: '5d6', rolls: 2 });
  const first = cup.roll([1, 2, 3, 4, 5]);
  assert.ok(first);
  assert.equal(first.mode, 'cup');
  assert.equal(first.rollsLeft, 1);
  assert.equal(first.rollNumber, 1);
  assert.equal(first.raw, 15);
  assert.equal(first.sum, 15);
  assert.deepEqual(first.values, [1, 2, 3, 4, 5]);
  assert.equal(cup.getState().rollsLeft, 1);

  const second = cup.roll([6, 6, 6, 6, 6]);
  assert.ok(second);
  assert.equal(second.rollsLeft, 0);
  assert.equal(second.rollNumber, 2);
  assert.equal(second.raw, 30);

  const third = cup.roll([1, 1, 1, 1, 1]);
  assert.equal(third, null);
  const st = cup.getState();
  assert.equal(st.rollsLeft, 0);
  assert.equal(st.rollNumber, 2);
  assert.deepEqual(st.dice.map((d) => d.value), [6, 6, 6, 6, 6]);
});

test('held dice stay unchanged, releasing them lets them roll again, and hold is locked while rolling', () => {
  const cup = new CupState({ dice: '5d6', rolls: 3 });
  assert.equal(cup.toggleHold(0), false, 'cannot hold before the first roll');
  assert.equal(cup.setHeld([0]), false, 'cannot set held before the first roll');

  cup.roll([1, 2, 3, 4, 5]);
  assert.equal(cup.toggleHold(1), true);
  assert.equal(cup.toggleHold(4), true);
  assert.deepEqual(cup.getState().held, [false, true, false, false, true]);

  // While a roll is in progress, hold changes are locked.
  const plan = cup.beginRoll();
  assert.deepEqual(plan.indices, [0, 2, 3]);
  assert.equal(cup.toggleHold(0), false);
  assert.equal(cup.setHeld([true, true, true, true, true]), false);
  const second = cup.finishRoll([6, 6, 6]);
  assert.ok(second);
  assert.deepEqual(second.values, [6, 2, 6, 6, 5]);
  assert.deepEqual(second.held, [false, true, false, false, true]);
  assert.deepEqual(second.values, second.dice.map((d) => d.value));
  assert.deepEqual(second.dice.map((d) => d.held), [false, true, false, false, true]);

  // Release the held dice with index list, then reroll everything.
  assert.equal(cup.setHeld([]), true);
  assert.deepEqual(cup.getState().held, [false, false, false, false, false]);
  const third = cup.roll([1, 2, 3, 4, 5]);
  assert.ok(third);
  assert.deepEqual(third.values, [1, 2, 3, 4, 5]);

  // Boolean form toggles exactly per die.
  assert.equal(cup.setHeld([true, false, true, false, false]), true);
  assert.deepEqual(cup.getState().held, [true, false, true, false, false]);
  assert.equal(cup.setHeld([true, false]), false, 'wrong length must be rejected');
  assert.equal(cup.toggleHold(99), false);
});

test('newTurn resets rollsLeft and clears holds without throwing', () => {
  const cup = new CupState({ dice: '3d6', rolls: 3 });
  cup.roll([1, 2, 3]);
  cup.toggleHold(0);
  cup.roll([6, 6]);
  assert.equal(cup.getState().rollsLeft, 1);
  const before = cup.getState().dice.map((d) => d.value);

  const res = cup.newTurn();
  assert.ok(res);
  const st = cup.getState();
  assert.equal(st.rolls, 3);
  assert.equal(st.rollsLeft, 3);
  assert.equal(st.rollNumber, 0);
  assert.deepEqual(st.held, [false, false, false]);
  assert.deepEqual(st.dice.map((d) => d.value), before);
  assert.equal(st.rollsLeft, 3);
  assert.equal(cup.roll([2, 3, 4]).rollsLeft, 2);
});

test('result keeps raw/bonus/total correct and adds cup fields and per-die state', () => {
  const cup = new CupState({ dice: '3d6', rolls: 3 });
  const check = { bonus: 3, target: 10, label: 'Probe' };
  const res = cup.roll([2, 3, 4], check);
  assert.ok(res);
  assert.equal(res.mode, 'cup');
  assert.equal(res.raw, 9);
  assert.equal(res.sum, 9);
  assert.equal(res.bonus, 3);
  assert.equal(res.total, 12);
  assert.equal(res.target, 10);
  assert.equal(res.success, true);
  assert.equal(res.checkLabel, 'Probe');
  assert.equal(res.rolls, 3);
  assert.equal(res.rollsLeft, 2);
  assert.equal(res.rollNumber, 1);
  assert.deepEqual(res.values, [2, 3, 4]);
  assert.deepEqual(res.held, [false, false, false]);
  assert.equal(res.dice.length, 3);
  assert.deepEqual(res.dice.map((d) => d.type), ['d6', 'd6', 'd6']);
  assert.deepEqual(res.dice.map((d) => d.label), ['W6', 'W6', 'W6']);
  assert.deepEqual(res.dice.map((d) => d.value), [2, 3, 4]);
  assert.deepEqual(res.dice.map((d) => d.max), [6, 6, 6]);
  assert.deepEqual(res.dice.map((d) => d.held), [false, false, false]);
  assert.equal(typeof res.verdict, 'string');
  assert.equal(typeof res.title, 'string');
  assert.ok(res.counts && res.counts.d6 === 3);
  assert.equal(res.poolExpr, '3d6');

  cup.toggleHold(0);
  const second = cup.roll([5, 6], check);
  assert.ok(second);
  assert.equal(second.raw, 13);
  assert.equal(second.sum, 13);
  assert.equal(second.total, 16);
  assert.equal(second.success, true);
  assert.deepEqual(second.values, [2, 5, 6]);
  assert.deepEqual(second.held, [true, false, false]);
  assert.deepEqual(second.dice.map((d) => d.value), [2, 5, 6]);
  assert.deepEqual(second.dice.map((d) => d.held), [true, false, false]);
  assert.equal(second.rollsLeft, 1);
  assert.equal(second.rollNumber, 2);

  // Negative bonus and no target.
  cup.newTurn();
  const third = cup.roll([1, 1, 1], { bonus: -2, target: null, label: '' });
  assert.equal(third.raw, 3);
  assert.equal(third.sum, 3);
  assert.equal(third.bonus, -2);
  assert.equal(third.total, 1);
  assert.equal(third.target, null);
  assert.equal(third.success, null);
});

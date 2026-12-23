const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupBench.js');
require('../src/core/CupInterior.js');
require('../src/core/CupPour.js');
require('../src/core/SettlePop.js');
require('../src/scene/CupSystem.js');

const { SettlePop, CupSystem } = global.Arcana;

test('settle pop triggers exactly once per armed throw and resets scale afterwards', () => {
  const pop = new SettlePop({ boost: 0.12, upMs: 200, downMs: 260, staggerMs: 30 });
  assert.equal(pop.trigger([0, 1, 2], 0), false, 'cannot trigger before arming');

  pop.arm();
  assert.equal(pop.trigger([0, 1, 2], 1000), true);
  assert.equal(pop.trigger([0, 1, 2], 1010), false, 'second trigger in same throw is ignored');
  assert.equal(pop.getState().triggerCount, 1);
  assert.equal(pop.active, true);

  // At peak (~upMs) the scale is boosted by about 12%.
  const peak = pop.scaleFor(0, 1000 + 200);
  assert.ok(peak > 1.115 && peak <= 1.1201, `peak scale ${peak}`);
  assert.ok(pop.scaleFor(1, 1000 + 200) < peak, 'stagger delays later dice');
  assert.equal(pop.scaleFor(99, 1000 + 200), 1);

  const baseScale = 0.75;
  assert.ok(baseScale * peak > baseScale, 'tray scale visibly bumps');
  assert.equal(pop.update(1000 + 200 + 260 + 30 * 2 + 1), false);
  assert.equal(pop.active, false);
  assert.equal(pop.scaleFor(0, 99999), 1);
  assert.equal(baseScale * pop.scaleFor(0, 99999), 0.75, 'returns exactly to tray scale');
});

test('reduced motion disables settle pop completely', () => {
  const pop = new SettlePop({ reducedMotion: true });
  pop.arm();
  assert.equal(pop.trigger([0, 1], 0), false);
  assert.equal(pop.getState().triggerCount, 0);
  assert.equal(pop.active, false);
  assert.equal(pop.scaleFor(0, 1000), 1);
  assert.equal(pop.scaleFor(1, 1000), 1);
});

test('cancel/new throw resets an active pop without leaving a stale scale', () => {
  const pop = new SettlePop();
  pop.arm();
  assert.equal(pop.trigger([0, 1], 0), true);
  assert.ok(pop.scaleFor(0, 100) > 1);
  pop.arm();
  assert.equal(pop.active, false);
  assert.equal(pop.scaleFor(0, 100), 1);
  assert.equal(pop.getState().triggerCount, 1);
  assert.equal(pop.trigger([0, 1], 500), true, 'newly armed throw may pop once');
  assert.equal(pop.getState().triggerCount, 2);
});

function makeScale() {
  return {
    x: 0.75,
    y: 0.75,
    z: 0.75,
    setScalar(v) { this.x = v; this.y = v; this.z = v; }
  };
}

function makeFakeCup(dice) {
  const cup = Object.create(CupSystem.prototype);
  cup.phase = 'idle';
  cup.stage = { pool: { poolDice: dice } };
  cup.settlePop = new SettlePop({ boost: 0.12, upMs: 200, downMs: 260, staggerMs: 30 });
  return cup;
}

function makeFakeDie(index, flags) {
  const f = flags || {};
  return Object.assign({
    index,
    baseScale: 0.75,
    inCup: false,
    inBench: false,
    cupHeld: false,
    mesh: { scale: makeScale() }
  }, f);
}

test('cup system settle pop only animates tray dice and returns them exactly to 0.75', () => {
  const trayA = makeFakeDie(0);
  const trayB = makeFakeDie(1);
  const bench = makeFakeDie(2, { inBench: true, cupHeld: true });
  const inCup = makeFakeDie(3, { inCup: true });
  const cup = makeFakeCup([trayA, trayB, bench, inCup]);
  cup.settlePop.arm();

  assert.equal(cup.triggerSettlePop(1000), true);
  assert.equal(cup.triggerSettlePop(1010), false, 'one-shot per throw');
  assert.equal(cup.settlePop.getState().triggerCount, 1);

  cup._applySettlePop(1200);
  assert.ok(trayA.mesh.scale.x > 0.75 && trayA.mesh.scale.x <= 0.75 * 1.1201, `tray A peak ${trayA.mesh.scale.x}`);
  assert.ok(trayB.mesh.scale.x > 0.75 && trayB.mesh.scale.x < trayA.mesh.scale.x, 'staggered tray B');
  assert.equal(bench.mesh.scale.x, 0.75, 'bench dice never pop');
  assert.equal(inCup.mesh.scale.x, 0.75, 'cup interior dice never pop');

  const end = 1000 + 30 + 200 + 260 + 1;
  cup._applySettlePop(end);
  assert.equal(cup.settlePop.active, false);
  assert.equal(trayA.mesh.scale.x, 0.75, 'tray dice return exactly to normal scale');
  assert.equal(trayB.mesh.scale.x, 0.75);
  assert.equal(bench.mesh.scale.x, 0.75);
  assert.equal(inCup.mesh.scale.x, 0.75);
});

test('cup system settle pop stays off during shake/pour/drag and under reduced motion', () => {
  const die = makeFakeDie(0);
  const cup = makeFakeCup([die]);
  cup.settlePop.arm();
  for (const phase of ['shake', 'pour', 'drag']) {
    cup.phase = phase;
    assert.equal(cup.triggerSettlePop(1000), false, `phase ${phase} must not pop`);
  }
  assert.equal(cup.settlePop.getState().triggerCount, 0);
  assert.equal(cup.settlePop.armed, true, 'phase guard does not consume the armed throw');
  cup.phase = 'idle';
  assert.equal(cup.triggerSettlePop(1000), true);

  const reducedDie = makeFakeDie(0);
  const reducedCup = makeFakeCup([reducedDie]);
  reducedCup.settlePop = new SettlePop({ reducedMotion: true });
  reducedCup.settlePop.arm();
  assert.equal(reducedCup.triggerSettlePop(1000), false);
  reducedCup._applySettlePop(1100);
  assert.equal(reducedCup.settlePop.getState().triggerCount, 0);
  assert.equal(reducedDie.mesh.scale.x, 0.75, 'reduced motion leaves normal scale immediately');
});

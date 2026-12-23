const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
require('../src/core/CupPour.js');
const { CupPour } = global.Arcana;

test('manual pour direction follows the last drag velocity, not the default diagonal', () => {
  const a = CupPour.directionFromDrag(-4.2, 1.5, 1, 1);
  assert.ok(a.x < -0.9 && a.z > 0.3 && a.z < 0.4, `unexpected dir ${JSON.stringify(a)}`);
  assert.ok(Math.abs(Math.hypot(a.x, a.z) - 1) < 1e-9);

  const b = CupPour.directionFromDrag(0.01, -7.5, 1, 0);
  assert.ok(b.x > -0.01 && b.x < 0.01 && b.z < -0.99, `unexpected dir ${JSON.stringify(b)}`);

  const fallback = CupPour.directionFromDrag(0, 0, -2, 3);
  assert.ok(fallback.x < 0 && fallback.z > 0);
});

test('pour power scales strongly with drag speed and has a high capped maximum', () => {
  const slow = CupPour.manualPower(0);
  const medium = CupPour.manualPower(4);
  const fast = CupPour.manualPower(8);
  const max = CupPour.manualPower(40);
  assert.ok(slow >= CupPour.MIN_POWER && slow < medium && medium < fast && fast <= max);
  assert.equal(max, CupPour.MAX_POWER);

  const pSlow = CupPour.throwProfile(slow, false);
  const pFast = CupPour.throwProfile(fast, false);
  const pMax = CupPour.throwProfile(max, false);
  assert.ok(pSlow.speed >= CupPour.MIN_SPEED && pFast.speed > pSlow.speed * 1.25);
  assert.ok(pMax.speed >= 18, `expected a really strong max throw, got ${pMax.speed}`);
  assert.ok(pMax.speed <= CupPour.MAX_SPEED);
  assert.ok(pFast.vy > pSlow.vy && pMax.vy <= CupPour.MAX_VY);
  assert.ok(pFast.spin > pSlow.spin && pMax.spin <= CupPour.MAX_SPIN_BASE);
  assert.ok(pFast.charge > pSlow.charge && pMax.charge <= 1);
  assert.ok(pFast.spread < 1.0, 'manual spread should stay focused on the last drag direction');

  const auto = CupPour.throwProfile(CupPour.AUTO_POWER, true);
  assert.ok(auto.speed >= 13, `auto pour should be strong too, got ${auto.speed}`);
  assert.ok(auto.speed <= CupPour.MAX_SPEED);
  assert.ok(auto.vy >= 4 && auto.charge > 0.6);
  assert.ok(auto.spread >= 0.9);
});

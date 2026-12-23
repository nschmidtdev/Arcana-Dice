const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./cup-drag-harness.cjs');

test('reduced motion: held cup drag still does not auto-pour and pours only on pointercancel', () => {
  const Arcana = harness.loadArcana({ reducedMotion: true });
  assert.equal(Arcana.Rules.reducedMotion, true);
  const ctx = harness.createCup(Arcana, 3);
  const state = harness.startHeldDrag(ctx);

  harness.stepDrag(ctx.cup, state, 1400);
  assert.equal(ctx.cup.phase, 'drag', 'reduced motion must not auto-release after hold');
  assert.equal(ctx.cup.poured, false);
  assert.equal(ctx.cup.lastPourInfo, null);
  assert.equal(ctx.cup.dragActive, true);
  assert.equal(ctx.pourCalls(), 0);
  ctx.stage.pool.poolDice.forEach((d) => assert.equal(d.inCup, true));

  harness.assertHeldState(ctx, state);
  harness.releaseAndVerifyPour(ctx, 'pointercancel');
});

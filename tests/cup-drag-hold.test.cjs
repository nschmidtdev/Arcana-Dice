const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./cup-drag-harness.cjs');

test('held cup drag stays in drag for >1.2 s without movement and pours only on pointerup', () => {
  const Arcana = harness.loadArcana({ reducedMotion: false });
  assert.equal(Arcana.Rules.reducedMotion, false);
  const ctx = harness.createCup(Arcana, 3);
  const state = harness.startHeldDrag(ctx);

  // More than 1.2 s with the pointer still down and no target change.
  harness.stepDrag(ctx.cup, state, 1400);
  assert.equal(ctx.cup.phase, 'drag', 'cup must stay held while the pointer is down');
  assert.equal(ctx.cup.poured, false);
  assert.equal(ctx.cup.lastPourInfo, null);
  assert.equal(ctx.cup.dragActive, true);
  assert.equal(ctx.pourCalls(), 0, 'no pour animation may start while held');
  ctx.stage.pool.poolDice.forEach((d) => assert.equal(d.inCup, true, `die ${d.index} remains in cup`));

  // Moving again seamlessly continues the same drag phase.
  harness.assertHeldState(ctx, state);

  // Only pointerup starts pouring/launching the throw.
  harness.releaseAndVerifyPour(ctx, 'pointerup');
});

test('explicit releaseManualShake still pours after a long hold without movement', () => {
  const Arcana = harness.loadArcana({ reducedMotion: false });
  const ctx = harness.createCup(Arcana, 3);
  const state = harness.startHeldDrag(ctx);
  harness.stepDrag(ctx.cup, state, 1400);
  assert.equal(ctx.cup.phase, 'drag');
  assert.equal(ctx.cup.poured, false);
  assert.equal(ctx.cup.releaseManualShake(), true);
  harness.verifyPourLaunch(ctx);
});

const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupState.js');
require('../src/core/CupBench.js');

const { CupState, CupBench } = global.Arcana;

const BOUNDS = { x: 1.55, z: 2.1 };

test('bench offers readable slots for up to 10 dice, all outside the tray playfield', () => {
  const bounds = BOUNDS;
  const left = CupBench.left(bounds);
  const right = CupBench.right(bounds);
  assert.ok(left > bounds.x + 0.24, 'bench must start beyond the right tray wall');
  assert.ok(right > left);

  for (let n = 1; n <= 10; n++) {
    const layout = CupBench.layout(bounds, n);
    assert.equal(layout.positions.length, n);
    layout.positions.forEach((pos, i) => {
      assert.equal(CupBench.isOutsidePlayArea(pos, bounds), true, `slot ${i} for n=${n} must be outside the playfield`);
      assert.ok(pos.x > bounds.x + 0.24, `slot x=${pos.x} must be right of the playfield/wall`);
      assert.ok(pos.x >= left && pos.x <= right, `slot x=${pos.x} must be on the bench [${left}, ${right}]`);
      assert.ok(pos.z >= layout.zMin && pos.z <= layout.zMax, `slot z=${pos.z} must be within the bench`);
    });
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = Math.hypot(layout.positions[i].x - layout.positions[j].x, layout.positions[i].z - layout.positions[j].z);
        assert.ok(d > 0.1, `slots ${i}/${j} for n=${n} must not coincide`);
      }
    }
  }

  assert.equal(CupBench.layout(bounds, 0).positions.length, 0);
  assert.ok(CupBench.layout(bounds, 10).cols === 2);
  assert.ok(CupBench.layout(bounds, 5).cols === 1);
  assert.ok(CupBench.scaleFor(0.55, CupBench.layout(bounds, 5)) > 1.0);
});

test('bench dice are larger than tray dice and 10 dice fit fully inside the bench', () => {
  const trayScale = global.Arcana.Rules.CUP_TRAY_DIE_SCALE;
  assert.equal(trayScale, 0.75);
  const fullScale = CupBench.defaultScale(false);
  const embedScale = CupBench.defaultScale(true);
  assert.ok(fullScale >= 1.0 && fullScale <= 1.1, `full bench scale ${fullScale} must be >= 1.0`);
  assert.ok(embedScale >= trayScale && embedScale <= 1.1, `embed bench scale ${embedScale} must be >= tray scale`);
  assert.ok(CupBench.scaleFor(0.55, CupBench.layout(BOUNDS, 10)) >= 1.0, 'scaleFor must not cap bench dice at 0.62');

  for (const [label, scale] of [['full', fullScale], ['embed', embedScale]]) {
    for (let n = 1; n <= 10; n++) {
      const layout = CupBench.layout(BOUNDS, n, { scale });
      assert.equal(layout.positions.length, n);
      assert.ok(Math.abs(layout.scale - scale) < 1e-9);
      const footprint = CupBench.DIE_EXTENT * scale;
      const half = footprint / 2;
      assert.ok(layout.right - layout.left >= 2 * footprint, `${label} bench width must fit 2 dice`);
      assert.ok(layout.zMax - layout.zMin >= 5 * footprint, `${label} bench height must fit 5 dice`);
      const trim = 0.025;
      for (let i = 0; i < n; i++) {
        const p = layout.positions[i];
        assert.ok(p.x - half >= layout.left + trim - 1e-6, `${label} n=${n} die ${i} overhangs left/frame`);
        assert.ok(p.x + half <= layout.right - trim + 1e-6, `${label} n=${n} die ${i} overhangs right/frame`);
        assert.ok(p.z - half >= layout.zMin + trim - 1e-6, `${label} n=${n} die ${i} overhangs top/frame`);
        assert.ok(p.z + half <= layout.zMax - trim + 1e-6, `${label} n=${n} die ${i} overhangs bottom/frame`);
        assert.ok(layout.scale >= trayScale, `${label} bench dice must never be smaller than tray dice`);
        for (let j = i + 1; j < n; j++) {
          const q = layout.positions[j];
          const separatedX = Math.abs(p.x - q.x) >= footprint - 1e-6;
          const separatedZ = Math.abs(p.z - q.z) >= footprint - 1e-6;
          assert.ok(separatedX || separatedZ, `${label} n=${n} dice ${i}/${j} overlap`);
        }
      }
    }
  }
});

test('held die moves to an outside bench slot, stays there on the next roll, release and newTurn bring it back', () => {
  const cup = new CupState({ dice: '5d6', rolls: 3 });
  const first = cup.roll([2, 3, 4, 5, 6]);
  assert.ok(first);
  assert.equal(cup.toggleHold(2), true);
  let st = cup.getState();
  assert.deepEqual(st.held, [false, false, true, false, false]);
  assert.equal(st.dice[2].held, true);
  assert.equal(st.dice[2].value, 4);

  const benchPositions = CupBench.heldPositions(BOUNDS, st.held);
  assert.equal(benchPositions.length, 1);
  assert.equal(benchPositions[0].dieIndex, 2);
  assert.equal(CupBench.isOutsidePlayArea(benchPositions[0], BOUNDS), true);

  // Next roll leaves the held die unchanged on the bench; API/state stays compatible.
  const second = cup.roll([6, 6, 6, 6]);
  assert.ok(second);
  assert.deepEqual(second.held, [false, false, true, false, false]);
  assert.equal(second.dice[2].held, true);
  assert.equal(second.dice[2].value, 4);
  assert.deepEqual(second.values, [6, 6, 4, 6, 6]);
  st = cup.getState();
  assert.equal(st.dice[2].value, 4);
  assert.equal(st.held[2], true);
  assert.equal(CupBench.heldPositions(BOUNDS, st.held).length, 1);

  // Releasing removes it from the bench and includes it in the next throw again.
  assert.equal(cup.setHeld([]), true);
  st = cup.getState();
  assert.deepEqual(st.held, [false, false, false, false, false]);
  assert.equal(CupBench.heldPositions(BOUNDS, st.held).length, 0);
  const third = cup.roll([1, 1, 1, 1, 1]);
  assert.deepEqual(third.values, [1, 1, 1, 1, 1]);

  // Two held dice get distinct bench slots; newTurn clears the bench.
  assert.equal(cup.setHeld([0, 2]), true);
  const two = CupBench.heldPositions(BOUNDS, cup.getState().held);
  assert.equal(two.length, 2);
  assert.notEqual(two[0].x === two[1].x && two[0].z === two[1].z, true);
  cup.newTurn();
  st = cup.getState();
  assert.deepEqual(st.held, [false, false, false, false, false]);
  assert.equal(st.rollsLeft, 3);
  assert.equal(CupBench.heldPositions(BOUNDS, st.held).length, 0);
});

test('cup parking spot is left of the tray with no overlap of the left wall', () => {
  for (const bounds of [{ x: 1.75, z: 2.3 }, { x: 2.37, z: 1.9 }, { x: 1.1, z: 1.6 }]) {
    const wallLeft = -(bounds.x + CupBench.WALL_T);
    const cup = CupBench.cupParking(bounds);
    assert.ok(CupBench.isCupOutsideTray(bounds, { x: cup.centerX }), 'cup center must be outside the tray');
    assert.ok(cup.rightEdge <= wallLeft - CupBench.CUP_GAP + 1e-6, `cup right edge ${cup.rightEdge} crosses left wall ${wallLeft}`);
    assert.ok(cup.leftEdge < cup.centerX && cup.leftEdge < wallLeft);
    assert.ok(cup.stripWidth >= CupBench.CUP_GAP + CupBench.CUP_RADIUS_TOP + CupBench.CUP_LEFT_EXTENT);
    assert.ok(cup.stripWidth >= CupBench.CUP_STRIP_WIDTH - 1e-9);
    assert.ok(CupBench.CUP_SLACK > 0, 'cup needs room to swing left during drag');
    const leftEdgeWithSlack = cup.centerX - CupBench.CUP_LEFT_EXTENT - CupBench.CUP_SLACK;
    assert.ok(leftEdgeWithSlack < wallLeft - CupBench.CUP_LEFT_EXTENT, 'view reserve includes left swing room');
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupState.js');
require('../src/core/CupBench.js');

const { Rules, CupState, CupBench } = global.Arcana;

const BOUNDS = { x: 1.55, z: 2.1 };
const typesOf = (n, type) => Array(n).fill(type);

function assertSlotsFit(layout, scale, label) {
  const footprint = layout.footprint != null ? layout.footprint : layout.extent * scale;
  const half = footprint / 2;
  const trim = 0.025;
  const n = layout.positions.length;
  assert.equal(n, layout.count, `${label}: positions must match slot count`);
  for (let i = 0; i < n; i++) {
    const p = layout.positions[i];
    assert.ok(p.x - half >= layout.left + trim - 1e-6, `${label} die ${i} overhangs left/frame`);
    assert.ok(p.x + half <= layout.right - trim + 1e-6, `${label} die ${i} overhangs right/frame`);
    assert.ok(p.z - half >= layout.zMin + trim - 1e-6, `${label} die ${i} overhangs top/frame`);
    assert.ok(p.z + half <= layout.zMax - trim + 1e-6, `${label} die ${i} overhangs bottom/frame`);
    for (let j = i + 1; j < n; j++) {
      const q = layout.positions[j];
      const separatedX = Math.abs(p.x - q.x) >= footprint - 1e-6;
      const separatedZ = Math.abs(p.z - q.z) >= footprint - 1e-6;
      assert.ok(separatedX || separatedZ, `${label} dice ${i}/${j} overlap`);
    }
  }
}

test('bench offers exact slots for 1..10 dice outside the playfield with 1/2-row arrangement', () => {
  const bounds = BOUNDS;
  const left = CupBench.left(bounds);
  assert.ok(left > bounds.x + CupBench.WALL_T, 'bench must start beyond the right tray wall');

  for (let n = 1; n <= 10; n++) {
    const types = typesOf(n, 'd6');
    const layout = CupBench.layout(bounds, n, { types });
    assert.equal(layout.positions.length, n);
    assert.equal(layout.count, n);
    assert.equal(layout.cols, Math.min(5, n));
    assert.equal(layout.rows, n <= 5 ? 1 : 2);
    assert.equal(layout.left, left);
    assert.equal(layout.right, layout.left + layout.width);
    if (n <= 5) {
      assert.ok(layout.positions.every((p) => Math.abs(p.z) < 1e-9), `n=${n} must be a single row`);
    } else {
      const rows = new Map();
      layout.positions.forEach((p) => rows.set(p.z.toFixed(6), (rows.get(p.z.toFixed(6)) || 0) + 1));
      assert.equal(rows.size, 2, `n=${n} must use two rows`);
      const counts = Array.from(rows.values()).sort((a, b) => b - a);
      assert.deepEqual(counts, [5, n - 5], `n=${n} must be laid out 5 + rest`);
    }
    layout.positions.forEach((pos, i) => {
      assert.equal(CupBench.isOutsidePlayArea(pos, bounds), true, `slot ${i} for n=${n} must be outside the playfield`);
      assert.ok(pos.x > bounds.x + CupBench.WALL_T, `slot x=${pos.x} must be right of the playfield/wall`);
      assert.ok(pos.x >= layout.left && pos.x <= layout.right, `slot x=${pos.x} must be on the bench [${layout.left}, ${layout.right}]`);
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
  assert.equal(CupBench.layout(bounds, 0).cols, 0);
  assert.equal(CupBench.layout(bounds, 0).rows, 0);
  assert.equal(CupBench.layout(bounds, 5, { types: typesOf(5, 'd6') }).rows, 1);
  assert.equal(CupBench.layout(bounds, 8, { types: typesOf(8, 'd6') }).rows, 2);
  assert.ok(CupBench.scaleFor(0.55, CupBench.layout(bounds, 5, { types: typesOf(5, 'd6') })) > 1.0);
});

test('bench slot count, arrangement and cell size follow actual cup pool count and largest die', () => {
  const pools = [
    { spec: '3d6', count: 3 },
    { spec: '5d6', count: 5 },
    { spec: '8d6', count: 8 },
    { spec: '10d6', count: 10 },
    { spec: '2d6+1d8+1d20', count: 4 }
  ];
  for (const entry of pools) {
    const counts = Rules.parsePoolSpec(entry.spec);
    const types = Rules.poolTypes(counts);
    assert.equal(types.length, entry.count, entry.spec);
    const layout = CupBench.layout(BOUNDS, entry.count, { types });
    assert.equal(layout.positions.length, entry.count, `${entry.spec}: no fixed 10-slot extras`);
    assert.equal(layout.cols, Math.min(5, entry.count));
    assert.equal(layout.rows, entry.count <= 5 ? 1 : 2);
    assert.equal(layout.count, entry.count);
  }

  const full = CupBench.defaultScale(false);
  const d6 = CupBench.layout(BOUNDS, 5, { types: typesOf(5, 'd6'), scale: full });
  const d100 = CupBench.layout(BOUNDS, 5, { types: typesOf(5, 'd100'), scale: full });
  assert.ok(d6.cellSize < d100.cellSize * 0.7,
    `5d6 cells (${d6.cellSize}) must be noticeably smaller than 5d100 cells (${d100.cellSize})`);
  assert.ok(d6.width < d100.width && d6.height < d100.height);

  const mixed = CupBench.layout(BOUNDS, 4, { types: ['d6', 'd6', 'd8', 'd20'], scale: full });
  assert.ok(Math.abs(mixed.extent - CupBench.dieExtent('d20')) < 1e-9, 'mixed pool uses the largest die footprint');
  assert.ok(mixed.cellSize > d6.cellSize && mixed.cellSize < d100.cellSize);

  const one = CupBench.layout(BOUNDS, 1, { types: ['d6'], scale: full });
  const five = CupBench.layout(BOUNDS, 5, { types: typesOf(5, 'd6'), scale: full });
  const six = CupBench.layout(BOUNDS, 6, { types: typesOf(6, 'd6'), scale: full });
  assert.ok(one.width < five.width, 'one-die frame is narrower than five slots');
  assert.ok(six.height > five.height, 'six dice need a taller two-row frame');
  assert.ok(Math.abs(six.width - five.width) < 1e-9, 'second row keeps five columns');

  // Explicit pool/spec options work as well as a types array.
  const fromSpec = CupBench.layout(BOUNDS, 4, { pool: '2d6+1d8+1d20', scale: full });
  assert.equal(fromSpec.positions.length, 4);
  assert.ok(Math.abs(fromSpec.extent - mixed.extent) < 1e-9);
  assert.ok(Math.abs(CupBench.extentForPool('2d6+1d8+1d20') - CupBench.dieExtent('d20')) < 1e-9);
});

test('bench dice are larger than tray dice and all dynamic slots fit fully inside the bench', () => {
  const trayScale = global.Arcana.Rules.CUP_TRAY_DIE_SCALE;
  assert.equal(trayScale, 0.75);
  const fullScale = CupBench.defaultScale(false);
  const embedScale = CupBench.defaultScale(true);
  assert.equal(fullScale, CupBench.BENCH_SCALE_FULL);
  assert.equal(embedScale, CupBench.BENCH_SCALE_EMBED);
  assert.equal(CupBench.BENCH_SCALE_MOBILE, 0.90);
  assert.ok(CupBench.scaleFor(0.55, CupBench.layout(BOUNDS, 10, { types: typesOf(10, 'd6') })) >= 1.0, 'scaleFor must not cap bench dice at 0.62');

  const cases = [
    { types: typesOf(1, 'd6'), label: '1d6' },
    { types: typesOf(3, 'd6'), label: '3d6' },
    { types: typesOf(5, 'd6'), label: '5d6' },
    { types: typesOf(8, 'd6'), label: '8d6' },
    { types: typesOf(10, 'd100'), label: '10d100' },
    { types: ['d6', 'd6', 'd8', 'd20'], label: 'mixed' }
  ];

  for (const [label, scale] of [['full', fullScale], ['embed', embedScale]]) {
    for (const entry of cases) {
      const count = entry.types.length;
      const layout = CupBench.layout(BOUNDS, count, { scale, types: entry.types });
      assert.equal(layout.positions.length, count);
      assert.ok(Math.abs(layout.scale - scale) < 1e-9);
      assert.ok(layout.scale >= trayScale, `${label} bench dice must never be smaller than tray dice`);
      assert.equal(layout.left, CupBench.left(BOUNDS));
      assert.ok(layout.right - layout.left >= layout.cols * layout.footprint, `${label} ${entry.label} frame fits columns`);
      assert.ok(layout.zMax - layout.zMin >= layout.rows * layout.footprint, `${label} ${entry.label} frame fits rows`);
      assertSlotsFit(layout, scale, `${label} ${entry.label}`);
    }
  }

  // Mobile dock bench uses its 0.90 scale and the same dynamic geometry.
  const mobileCases = cases.slice();
  for (const entry of mobileCases) {
    const count = entry.types.length;
    const layout = CupBench.mobileLayout(BOUNDS, count, { scale: CupBench.BENCH_SCALE_MOBILE, types: entry.types });
    assert.equal(layout.positions.length, count);
    assert.equal(layout.scale, CupBench.BENCH_SCALE_MOBILE);
    assert.equal(layout.cols, Math.min(5, count));
    assert.equal(layout.rows, count <= 5 ? 1 : 2);
    assert.ok(layout.scale >= trayScale);
    assertSlotsFit(layout, layout.scale, `mobile ${entry.label}`);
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

  const benchOpts = { types: typesOf(5, 'd6') };
  const fullBench = CupBench.layout(BOUNDS, 5, benchOpts);
  const benchPositions = CupBench.heldPositions(BOUNDS, st.held, benchOpts);
  assert.equal(benchPositions.length, 1);
  assert.equal(benchPositions[0].dieIndex, 2);
  assert.equal(benchPositions[0].x, fullBench.positions[0].x, 'held die uses the first slot of the full 5-slot bench');
  assert.equal(fullBench.positions.length, 5, 'bench keeps one slot per pool die, no extra empty slots');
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
  assert.equal(CupBench.heldPositions(BOUNDS, st.held, benchOpts).length, 1);

  // Releasing removes it from the bench and includes it in the next throw again.
  assert.equal(cup.setHeld([]), true);
  st = cup.getState();
  assert.deepEqual(st.held, [false, false, false, false, false]);
  assert.equal(CupBench.heldPositions(BOUNDS, st.held, benchOpts).length, 0);
  const third = cup.roll([1, 1, 1, 1, 1]);
  assert.deepEqual(third.values, [1, 1, 1, 1, 1]);

  // Two held dice get distinct bench slots; newTurn clears the bench.
  assert.equal(cup.setHeld([0, 2]), true);
  const two = CupBench.heldPositions(BOUNDS, cup.getState().held, benchOpts);
  assert.equal(two.length, 2);
  assert.notEqual(two[0].x === two[1].x && two[0].z === two[1].z, true);
  cup.newTurn();
  st = cup.getState();
  assert.deepEqual(st.held, [false, false, false, false, false]);
  assert.equal(st.rollsLeft, 3);
  assert.equal(CupBench.heldPositions(BOUNDS, st.held, benchOpts).length, 0);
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

const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
require('../src/core/CupInterior.js');
const { CupInterior } = global.Arcana;

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCup(seed = 42) {
  return new CupInterior({
    topR: 0.70,
    bottomR: 0.50,
    height: 1.0,
    random: seeded(seed)
  });
}

function assertInside(interior, p, label) {
  const eps = 1e-6;
  const minY = p.r;
  const maxY = interior.height - p.r;
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `${label}: finite position`);
  assert.ok(p.y >= minY - eps, `${label}: y=${p.y} below floor ${minY}`);
  assert.ok(p.y <= maxY + eps, `${label}: y=${p.y} above top ${maxY}`);
  const radial = Math.hypot(p.x, p.z);
  const maxR = interior.radiusAt(p.y) - p.r;
  assert.ok(radial <= maxR + 1e-5, `${label}: radial=${radial} > maxR=${maxR} at y=${p.y}`);
}

test('cup interior particles stay inside cone boundaries while shaking hard', () => {
  const cup = makeCup(7);
  cup.reset([
    { id: 0, r: 0.16, x: 0, y: 0.25, z: 0 },
    { id: 1, r: 0.16, x: 0.12, y: 0.45, z: -0.08 },
    { id: 2, r: 0.14, x: -0.1, y: 0.7, z: 0.1 },
    { id: 3, r: 0.15, x: 0.05, y: 0.9, z: 0.05 },
    { id: 4, r: 0.14, x: -0.05, y: 0.1, z: -0.12 }
  ]);
  for (let i = 0; i < 360; i++) {
    const t = i / 60;
    cup.step(1 / 60, {
      ax: Math.sin(t * 31) * 65,
      az: Math.cos(t * 27) * 65,
      ay: Math.sin(t * 23) * 25,
      jitter: 45
    });
    for (const p of cup.getParticles()) {
      assertInside(cup, p, `step ${i} id ${p.id}`);
    }
  }
});

test('shaking moves particles and keeps them energetic', () => {
  const cup = makeCup(11);
  cup.reset([
    { id: 0, r: 0.16, x: 0, y: 0.16, z: 0 },
    { id: 1, r: 0.16, x: 0.1, y: 0.16, z: 0.05 },
    { id: 2, r: 0.15, x: -0.1, y: 0.16, z: -0.05 }
  ]);
  const before = cup.getParticles().map((p) => [p.x, p.y, p.z]);
  const e0 = cup.kineticEnergy();
  for (let i = 0; i < 120; i++) {
    const t = i / 60;
    cup.step(1 / 60, {
      ax: Math.sin(t * 36) * 55,
      az: Math.cos(t * 31) * 55,
      ay: Math.sin(t * 24) * 20,
      jitter: 38
    });
  }
  const after = cup.getParticles();
  let moved = 0;
  after.forEach((p, i) => {
    moved += Math.hypot(p.x - before[i][0], p.y - before[i][1], p.z - before[i][2]);
  });
  assert.ok(moved > 0.25, `expected visible movement, got ${moved}`);
  assert.ok(cup.kineticEnergy() > e0 + 0.01, 'shaking should inject energy');
  assert.equal(cup.isSettled(), false);
});

test('damping has a defined end: particles settle, then stay still', () => {
  const cup = makeCup(23);
  cup.reset([
    { id: 0, r: 0.16, x: 0.2, y: 0.75, z: 0.1, vx: 1.8, vy: -0.6, vz: -1.2 },
    { id: 1, r: 0.16, x: -0.1, y: 0.6, z: -0.2, vx: -1.1, vy: 1.4, vz: 0.9 },
    { id: 2, r: 0.15, x: 0.05, y: 0.4, z: 0.15, vx: 0.7, vy: 0.2, vz: 1.5 }
  ]);
  const e0 = cup.kineticEnergy();
  assert.ok(e0 > 1);
  for (let i = 0; i < 720; i++) cup.step(1 / 60, {});
  const eEnd = cup.kineticEnergy();
  assert.ok(eEnd < e0 * 0.01, `energy should decay: ${e0} -> ${eEnd}`);
  assert.equal(cup.isSettled(), true);
  const rest = cup.getParticles().map((p) => [p.x, p.y, p.z]);
  for (let i = 0; i < 90; i++) cup.step(1 / 60, {});
  const later = cup.getParticles();
  later.forEach((p, i) => {
    assert.ok(Math.hypot(p.x - rest[i][0], p.y - rest[i][1], p.z - rest[i][2]) < 1e-3, 'settled particles should stay still');
    assertInside(cup, p, `rest ${i}`);
  });

  // A new shake impulse wakes the cup again.
  cup.step(1 / 60, { jitter: 30 });
  assert.equal(cup.isSettled(), false);
  assert.ok(cup.kineticEnergy() > 0);
});

test('visible die bounding sphere stays fully inside the cup at maximum shake', () => {
  const scale = CupInterior.DIE_SCALE;
  assert.ok(scale > 0 && scale < 0.5, `expected visibly smaller cup dice, got scale ${scale}`);
  // Worst-case die radius among the catalog (W4/W100 are largest).
  const dieRadius = 0.74;
  const meshRadius = CupInterior.dieMeshRadius(dieRadius);
  const collisionRadius = CupInterior.dieCollisionRadius(dieRadius);
  assert.ok(meshRadius === dieRadius * scale);
  assert.ok(collisionRadius >= meshRadius + 1e-6, 'collision radius must cover the full visible mesh radius');

  const cup = new CupInterior({ random: seeded(99) });
  const defs = [];
  for (let i = 0; i < 5; i++) {
    defs.push({ id: i, r: collisionRadius, x: 0, y: collisionRadius + i * 0.02, z: 0 });
  }
  cup.reset(defs);
  for (let i = 0; i < 420; i++) {
    const t = i / 60;
    // Stronger than the maximum drag/auto shake acceleration.
    cup.step(1 / 60, {
      ax: Math.sin(t * 37) * 80,
      az: Math.cos(t * 33) * 80,
      ay: Math.sin(t * 29) * 35,
      jitter: 65
    });
    for (const p of cup.getParticles()) {
      const eps = 1e-5;
      const radial = Math.hypot(p.x, p.z);
      const maxCenter = cup.radiusAt(p.y) - meshRadius;
      assert.ok(radial <= maxCenter + eps, `radial ${radial} exceeds cone minus visible radius ${maxCenter}`);
      assert.ok(p.y - meshRadius >= -eps, `visible die pokes through floor: y=${p.y}, meshR=${meshRadius}`);
      assert.ok(p.y + meshRadius <= cup.height + eps, `visible die pokes through opening: y=${p.y}, meshR=${meshRadius}`);
    }
  }
});

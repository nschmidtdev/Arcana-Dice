const test = require('node:test');
const assert = require('node:assert/strict');

const THREE = global.THREE = require('../three.min.js');
global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupPour.js');
require('../src/physics/DieBody.js');
require('../src/scene/PoolSystem.js');

const { Rules, PoolSystem, CupPour } = global.Arcana;

function makeCubeAsset() {
  const h = 0.30;
  const vertices = [];
  for (const x of [-h, h]) {
    for (const y of [-h, h]) {
      for (const z of [-h, h]) vertices.push(new THREE.Vector3(x, y, z));
    }
  }
  const dirs = [
    [new THREE.Vector3(0, 1, 0), 6],
    [new THREE.Vector3(0, -1, 0), 1],
    [new THREE.Vector3(1, 0, 0), 3],
    [new THREE.Vector3(-1, 0, 0), 4],
    [new THREE.Vector3(0, 0, 1), 2],
    [new THREE.Vector3(0, 0, -1), 5]
  ];
  const anchors = dirs.map(([dir, value]) => ({ dir, value, face: null }));
  const byValue = new Map(anchors.map((a) => [a.value, a]));
  return {
    type: 'd6',
    cfg: { start: 6, max: 6 },
    radius: Math.sqrt(3) * h,
    inradius: h,
    hitR: 0.45,
    vertices,
    anchors,
    byValue,
    geometry: new THREE.BoxGeometry(h * 2, h * 2, h * 2)
  };
}

function makeStage(uiMode) {
  const asset = makeCubeAsset();
  const stage = {
    uiMode,
    scene: new THREE.Scene(),
    bounds: { x: 1.3, z: 1.3 },
    consts: { MAX_LAUNCH_SPEED: 20.5, MAX_SPIN: 30, POOL_ROLL_MAX: 6.5, LIFT: 0.58 },
    catalog: { assets: { d6: asset } },
    makePoolDieMaterial: () => new THREE.MeshBasicMaterial(),
    handleImpact() {},
    triggerBurst() {},
    hooks: { onPoolSettle() {} },
    drag: { drag: { active: false } },
    dom: { canvas: { style: {} } },
    ringMesh: { visible: true },
    groupRingMesh: { visible: false },
    groupRingMaterial: { opacity: 0 },
    aimGroup: { visible: false },
    aimMaterial: { opacity: 0 }
  };
  return { stage, asset };
}

function minYOf(d) {
  let minY = Infinity;
  const v = new THREE.Vector3();
  for (const vert of d.vertices) {
    v.copy(vert).applyQuaternion(d.physics.body.q);
    minY = Math.min(minY, d.physics.body.p.y + v.y);
  }
  return minY;
}

function assertInsideTray(d, bounds, label) {
  const v = new THREE.Vector3();
  // Small transient solver tolerance for high-speed impacts; stays visually inside.
  const eps = 0.01;
  for (const vert of d.vertices) {
    v.copy(vert).applyQuaternion(d.physics.body.q).add(d.physics.body.p);
    assert.ok(v.x <= bounds.x + eps && v.x >= -bounds.x - eps, `${label}: x=${v.x} outside ±${bounds.x}`);
    assert.ok(v.z <= bounds.z + eps && v.z >= -bounds.z - eps, `${label}: z=${v.z} outside ±${bounds.z}`);
    assert.ok(v.y >= -eps, `${label}: y=${v.y} below mat`);
  }
}

test('cup-mode tray dice are 25% smaller with consistently scaled physics geometry', () => {
  assert.equal(Rules.CUP_TRAY_DIE_SCALE, 0.75);

  const cupSetup = makeStage('cup');
  const customSetup = makeStage('custom');
  const cupPool = new PoolSystem(cupSetup.stage);
  const customPool = new PoolSystem(customSetup.stage);
  const cupDie = cupPool.createDie('d6', 0, { x: 0, z: 0 }, 6, false);
  const customDie = customPool.createDie('d6', 0, { x: 0, z: 0 }, 6, false);

  assert.equal(cupDie.baseScale, 0.75);
  assert.equal(customDie.baseScale, 1);
  assert.equal(cupDie.mesh.scale.x, 0.75);
  assert.equal(customDie.mesh.scale.x, 1);
  assert.ok(cupDie.R < customDie.R);
  assert.ok(Math.abs(cupDie.R - customDie.R * 0.75) < 1e-9);
  assert.ok(Math.abs(cupDie.inradius - customDie.inradius * 0.75) < 1e-9);
  assert.ok(Math.abs(cupDie.hitR - customDie.hitR * 0.75) < 1e-9);
  assert.equal(cupDie.physics.R, cupDie.R);
  assert.equal(cupDie.physics.inradius, cupDie.inradius);
  assert.equal(cupDie.physics.vertices, cupDie.vertices);

  let maxR = 0;
  for (const v of cupDie.vertices) maxR = Math.max(maxR, v.length());
  assert.ok(Math.abs(maxR - cupDie.R) < 1e-9, 'scaled physics vertices match scaled radius');

  // Unscaled asset radius remains available for the cup interior (unchanged size).
  assert.equal(cupDie.assetRadius, customDie.assetRadius);
  assert.ok(Math.abs(cupDie.assetRadius - cupSetup.asset.radius) < 1e-9);

  // Resting pose: the scaled mesh sits exactly on the mat (no sinking/floating).
  assert.ok(Math.abs(cupDie.physics.body.p.y - cupDie.inradius) < 1e-9);
  const minY = minYOf(cupDie);
  assert.ok(Math.abs(minY) < 1e-6, `scaled rest die should touch y=0, got ${minY}`);
});

test('scaled cup tray dice stay inside rails and settle without interpenetration', () => {
  const { stage } = makeStage('cup');
  const pool = new PoolSystem(stage);
  const bounds = stage.bounds;
  const d0 = pool.createDie('d6', 0, { x: -0.1, z: -0.2 }, 6, false);
  const d1 = pool.createDie('d6', 1, { x: 0.1, z: 0.1 }, 6, false);
  pool.poolDice.push(d0, d1);

  // Start the two scaled dice close together and let PoolSystem/DieBody resolve
  // collisions plus a wall hit.
  const z0 = d0.inradius;
  d0.physics.launch(new THREE.Vector3(-0.9, z0 + 0.05, 0), new THREE.Quaternion(), new THREE.Vector3(4.5, 1.0, 0.8), new THREE.Vector3(2.2, -1.4, 1.1), 0);
  d1.physics.launch(new THREE.Vector3(-0.2, z0 + 0.05, 0), new THREE.Quaternion(), new THREE.Vector3(4.0, 0.8, -0.5), new THREE.Vector3(-1.5, 1.8, 0.9), 0);
  pool.poolRollActive = true;
  pool.poolHardStop = false;
  let settled = false;
  stage.hooks.onPoolSettle = () => { settled = true; pool.poolRollActive = false; };

  const realPerf = global.performance;
  let fakeNow = 1000;
  global.performance = { now: () => fakeNow };
  pool.poolRollStart = performance.now();
  let elapsed = 0;
  try {
    for (let frame = 0; frame < 900 && !settled; frame++) {
      fakeNow += 1000 / 60;
      elapsed += 1 / 60;
      pool.update(1 / 60, performance.now(), elapsed);
      if (frame % 10 === 0 || pool.poolRollActive === false) {
        if (pool.poolRollActive) {
          assertInsideTray(d0, bounds, `d0 frame ${frame}`);
          assertInsideTray(d1, bounds, `d1 frame ${frame}`);
        }
      }
    }
  } finally {
    global.performance = realPerf;
  }
  assert.equal(settled, true, 'dice should reach rest within the simulation window');
  assertInsideTray(d0, bounds, 'd0 settled');
  assertInsideTray(d1, bounds, 'd1 settled');
  assert.ok(Math.abs(minYOf(d0)) < 0.02, `d0 should rest on mat, minY=${minYOf(d0)}`);
  assert.ok(Math.abs(minYOf(d1)) < 0.02, `d1 should rest on mat, minY=${minYOf(d1)}`);
  assert.ok(Math.abs(d0.mesh.position.y - d0.physics.body.p.y) < 1e-6);
  assert.equal(d0.mesh.scale.x, 0.75);
  assert.equal(d1.mesh.scale.x, 0.75);

  const dist = d0.physics.body.p.distanceTo(d1.physics.body.p);
  const minDist = d0.hitR + d1.hitR;
  assert.ok(dist >= minDist * 0.95, `settled dice overlap: dist=${dist}, minDist=${minDist}`);
});

test('maximum-power cup pour keeps scaled tray dice inside the rails and settles', () => {
  const { stage } = makeStage('cup');
  const pool = new PoolSystem(stage);
  const bounds = stage.bounds;
  const die = pool.createDie('d6', 0, { x: 0, z: 0 }, 6, false);
  pool.poolDice.push(die);

  const profile = CupPour.throwProfile(CupPour.MAX_POWER, false);
  assert.ok(profile.speed >= 18);
  const limX = bounds.x - die.R * 1.02;
  const start = new THREE.Vector3(-limX + 0.01, die.inradius + 0.3, 0.1);
  const velocity = new THREE.Vector3(profile.speed, profile.vy, -0.8);
  const spin = new THREE.Vector3(8, -12, 10);
  die.physics.launch(start, new THREE.Quaternion(), velocity, spin, profile.charge);
  pool.poolRollActive = true;
  pool.poolHardStop = false;

  let settled = false;
  stage.hooks.onPoolSettle = () => { settled = true; pool.poolRollActive = false; };
  const realPerf = global.performance;
  let fakeNow = 1000;
  global.performance = { now: () => fakeNow };
  pool.poolRollStart = performance.now();
  let elapsed = 0;
  try {
    for (let frame = 0; frame < 1200 && !settled; frame++) {
      fakeNow += 1000 / 60;
      elapsed += 1 / 60;
      pool.update(1 / 60, performance.now(), elapsed);
      assertInsideTray(die, bounds, `max speed frame ${frame}`);
    }
  } finally {
    global.performance = realPerf;
  }
  assert.equal(settled, true, 'max-power pour must settle within the pool deadline');
  assertInsideTray(die, bounds, 'max speed settled');
  assert.ok(Math.abs(minYOf(die)) < 0.02, `expected resting on mat, minY=${minYOf(die)}`);
  assert.equal(die.mesh.scale.x, 0.75);
});

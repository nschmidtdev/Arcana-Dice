// Shared Node test harness for exercising the real CupSystem drag/update code
// without a browser/WebGL context.
const THREE = global.THREE = global.THREE || require('../three.min.js');

function loadArcana(options) {
  const opts = options && typeof options === 'object' ? options : {};
  global.window = global;
  global.location = { search: '' };
  global.matchMedia = () => ({ matches: !!opts.reducedMotion });

  require('../src/core/Rules.js');
  require('../src/core/CupBench.js');
  require('../src/core/CupInterior.js');
  require('../src/core/CupPour.js');
  require('../src/core/SettlePop.js');
  require('../src/scene/CupSystem.js');
  require('../src/scene/DragController.js');
  return global.Arcana;
}

function makeFakeCanvas() {
  const listeners = {};
  return {
    style: {},
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
    setPointerCapture() {},
    releasePointerCapture() {},
    dispatch(type, event) {
      const fns = listeners[type] || [];
      fns.forEach((fn) => fn(event || { preventDefault() {} }));
    }
  };
}

function makeDie(index, type) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.6, 0.6),
    new THREE.MeshBasicMaterial()
  );
  mesh.position.set(0, 0.3, 0);
  mesh.quaternion.identity();
  mesh.scale.setScalar(0.75);
  const body = {
    p: new THREE.Vector3(0, 0.3, 0),
    q: new THREE.Quaternion()
  };
  const physics = {
    body,
    launched: null,
    isActive() { return false; },
    holdAt() {},
    launch(p, q, v, w, charge) {
      this.launched = {
        p: p.clone(),
        q: q.clone(),
        v: v.clone(),
        w: w.clone(),
        charge
      };
    }
  };
  return {
    index,
    type: type || 'd6',
    mesh,
    R: 0.5,
    inradius: 0.3,
    hitR: 0.4,
    assetRadius: 0.7,
    assetHitR: 0.68,
    assetInradius: 0.3,
    baseScale: 0.75,
    physics,
    settleAnim: null,
    cupHeld: false,
    inCup: true,
    inBench: false,
    cupSpinQ: new THREE.Quaternion()
  };
}

function createCup(Arcana, count) {
  const n = count == null ? 3 : count;
  const canvas = makeFakeCanvas();
  const stage = {
    uiMode: 'cup',
    scene: new THREE.Scene(),
    bounds: { x: 2.0, z: 1.9 },
    consts: { MAX_LAUNCH_SPEED: 20.5, SPIN_BOOST: 4, MAX_SPIN: 30 },
    pool: {
      poolDice: [],
      poolRollActive: false,
      poolHardStop: false,
      poolRollStart: 0,
      poolHoverIndex: -1
    },
    drag: { hoveringDie: false, drag: { active: false } },
    dom: { canvas },
    hooks: { onCupPour: null, onCupRattle: null },
    ringMesh: { visible: true },
    isDockAboveMode: () => false,
    getDockScale: () => Arcana.CupBench.BENCH_SCALE_FULL
  };
  for (let i = 0; i < n; i++) stage.pool.poolDice.push(makeDie(i, 'd6'));

  let pourCalls = 0;
  stage.hooks.onCupPour = () => { pourCalls += 1; };

  const cup = new Arcana.CupSystem(stage);
  stage.cup = cup;
  const controller = new Arcana.DragController(stage);
  return {
    stage,
    cup,
    controller,
    canvas,
    pourCalls: () => pourCalls
  };
}

function stepDrag(cup, state, durationMs) {
  const dt = 1 / 60;
  const frames = Math.ceil(durationMs / (1000 / 60));
  for (let i = 0; i < frames; i++) {
    state.now += 1000 / 60;
    state.elapsed += dt;
    cup.updateDrag(dt, state.now, state.elapsed);
  }
  return state;
}

function startHeldDrag(ctx) {
  const { cup, controller } = ctx;
  assertEqual(cup.startManualShake([0, 1, 2]), true, 'manual shake must start');
  assertEqual(cup.phase, 'drag', 'phase starts as drag');
  controller.cupDrag = { active: true, pointerId: 7 };
  const state = { now: 1000, elapsed: 0 };
  cup.setDragTarget(cup.basePos.x + 0.8, cup.basePos.z + 0.5);
  stepDrag(cup, state, 350);
  return state;
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || 'assertEqual'}: expected ${expected}, got ${actual}`);
  }
}

function assertHeldState(ctx, state) {
  const { cup, stage } = ctx;
  assertEqual(cup.phase, 'drag', 'cup must remain in drag while pointer is down');
  assertEqual(cup.dragActive, true, 'dragActive stays true');
  assertEqual(cup.poured, false, 'cup must not pour while held');
  assertEqual(cup.lastPourInfo, null, 'no pour info before release');
  assertEqual(stage.pool.poolRollActive, false, 'pool roll must not start while held');
  assertEqual(ctx.pourCalls(), 0, 'onCupPour must not fire while held');
  stage.pool.poolDice.forEach((d) => {
    assertEqual(d.inCup, true, `die ${d.index} stays in cup while held`);
    assertEqual(d.physics.launched, null, `die ${d.index} must not launch while held`);
  });
  // Movement after the pause resumes seamlessly in the same drag phase.
  const posBefore = cup.group.position.clone();
  cup.setDragTarget(cup.basePos.x + 0.15, cup.basePos.z + 0.85);
  stepDrag(cup, state, 90);
  assertEqual(cup.phase, 'drag', 'cup stays in drag when moving again');
  if (!(cup.group.position.distanceTo(posBefore) > 0.004)) {
    throw new Error('cup did not resume moving after the hold pause');
  }
  assertEqual(ctx.pourCalls(), 0, 'resumed shaking still must not pour');
}

function verifyPourLaunch(ctx) {
  const { cup, stage } = ctx;
  assertEqual(cup.phase, 'pour', 'release must start the pour phase');
  assertEqual(cup.dragActive, false, 'dragActive clears on release');

  let now = cup.pourStartAt;
  let elapsed = 0;
  for (let i = 0; i < 160 && !stage.pool.poolRollActive; i++) {
    now += 1000 / 60;
    elapsed += 1 / 60;
    cup.update(1 / 60, now, elapsed);
  }
  assertEqual(stage.pool.poolRollActive, true, 'release must launch the throw');
  if (!(ctx.pourCalls() > 0)) throw new Error('onCupPour should fire after release');
  if (!cup.lastPourInfo) throw new Error('lastPourInfo missing after release pour');
  stage.pool.poolDice.forEach((d) => {
    assertEqual(d.inCup, false, `die ${d.index} leaves cup after pour launch`);
    if (!d.physics.launched) throw new Error(`die ${d.index} did not launch`);
  });
}

function releaseAndVerifyPour(ctx, releaseEventType) {
  const { cup, canvas } = ctx;
  canvas.dispatch(releaseEventType, { pointerId: 7, preventDefault() {} });
  assertEqual(cup.phase, 'pour', `${releaseEventType} must start the pour phase`);
  verifyPourLaunch(ctx);
}

module.exports = {
  THREE,
  loadArcana,
  createCup,
  stepDrag,
  startHeldDrag,
  assertHeldState,
  verifyPourLaunch,
  releaseAndVerifyPour,
  assertEqual
};

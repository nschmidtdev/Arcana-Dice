const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupBench.js');
const { CupBench } = global.Arcana;

test('mobile dock activates only for narrow portrait non-embed viewports', () => {
  assert.equal(CupBench.isMobileDockViewport(390, 844, false), true);
  assert.equal(CupBench.isMobileDockViewport(360, 640, false), true);
  assert.equal(CupBench.isMobileDockViewport(560, 800, false), true);

  assert.equal(CupBench.isMobileDockViewport(561, 844, false), false);
  assert.equal(CupBench.isMobileDockViewport(844, 390, false), false, 'landscape stays 3-zone');
  assert.equal(CupBench.isMobileDockViewport(360, 260, false), false, 'embed landscape stays 3-zone');
  assert.equal(CupBench.isMobileDockViewport(390, 844, true), false, 'embeds always keep 3-zone');
});

test('mobile dock places cup upper-left and 5x2 bench upper-right, both fully above the tray', () => {
  for (const aspect of [0.65, 0.74, 0.76]) {
    const fit = CupBench.mobileStageFit(aspect);
    const { Wx, Wz, left, right, top, bottom, dock, trayOuter } = fit;
    assert.ok(Wx > 0 && Wz > 0);
    assert.ok(Wz > Wx, `tray stays portrait for aspect ${aspect}: Wz=${Wz}, Wx=${Wx}`);

    // Camera frustum keeps the exact viewport aspect (no stretching/distortion).
    const cameraAspect = (right - left) / (top + bottom);
    assert.ok(Math.abs(cameraAspect - aspect) < 1e-6, `camera aspect ${cameraAspect} != ${aspect}`);

    // Dock is strictly above the tray top wall, with a gap.
    const trayTopOuter = trayOuter.top;
    assert.ok(dock.bench.zMax < trayTopOuter, 'bench must be above tray');
    assert.ok(dock.cup.z + dock.cup.radius < trayTopOuter, 'cup must be above tray');
    assert.ok(trayOuter.top - dock.bench.zMax > 0.15, 'visible gap between bench and tray');

    // Cup left, bench right, no overlap and inside the tray width.
    assert.ok(dock.cup.left >= trayOuter.left - 1e-6);
    assert.ok(dock.cup.right + CupBench.MOBILE_GAP_X <= dock.bench.left + 1e-6, 'cup and bench do not overlap');
    assert.ok(dock.bench.right <= trayOuter.right + 1e-6);
    assert.ok(dock.bench.left > dock.cup.right);

    // Camera shows dock top and tray bottom.
    const benchTopView = -dock.bench.zMax * Math.cos(17 * Math.PI / 180);
    assert.ok(top > benchTopView, 'camera top includes bench');
    assert.ok(bottom > (Wz + 0.24) * Math.cos(17 * Math.PI / 180), 'camera bottom includes tray');
  }
});

test('mobile bench 5x2 grid holds all 10 dice at scale >= tray without overlap or frame clipping', () => {
  const fit = CupBench.mobileStageFit(0.65);
  const bounds = fit.bounds;
  const layout = CupBench.mobileLayout(bounds, 10);
  assert.equal(layout.cols, 5);
  assert.equal(layout.rows, 2);
  assert.equal(layout.positions.length, 10);
  assert.ok(layout.scale >= global.Arcana.Rules.CUP_TRAY_DIE_SCALE, 'bench dice never smaller than tray dice');
  assert.ok(layout.scale <= CupBench.BENCH_MAX_SCALE);

  const footprint = CupBench.DIE_EXTENT * layout.scale;
  const half = footprint / 2;
  const trim = 0.025;
  for (let i = 0; i < layout.positions.length; i++) {
    const p = layout.positions[i];
    assert.ok(p.x - half >= layout.left + trim - 1e-6, `mobile die ${i} overhangs left/frame`);
    assert.ok(p.x + half <= layout.right - trim + 1e-6, `mobile die ${i} overhangs right/frame`);
    assert.ok(p.z - half >= layout.zMin + trim - 1e-6, `mobile die ${i} overhangs top/frame`);
    assert.ok(p.z + half <= layout.zMax - trim + 1e-6, `mobile die ${i} overhangs bottom/frame`);
    for (let j = i + 1; j < layout.positions.length; j++) {
      const q = layout.positions[j];
      const sepX = Math.abs(p.x - q.x) >= footprint - 1e-6;
      const sepZ = Math.abs(p.z - q.z) >= footprint - 1e-6;
      assert.ok(sepX || sepZ, `mobile dice ${i}/${j} overlap`);
    }
  }
});

test('desktop 3-zone geometry remains unchanged', () => {
  const bounds = { x: 1.75, z: 2.3 };
  const layout = CupBench.layout(bounds, 10);
  assert.equal(layout.cols, 2);
  assert.equal(layout.rows, 5);
  assert.equal(layout.scale, CupBench.BENCH_SCALE_FULL);
  assert.ok(layout.scale >= 1.0);
  const wallRight = bounds.x + CupBench.WALL_T;
  assert.ok(layout.left > wallRight, 'desktop bench remains right of tray');
  assert.ok(CupBench.cupParking(bounds).rightEdge < -(bounds.x + CupBench.WALL_T), 'desktop cup remains left of tray');
  assert.equal(CupBench.isMobileDockViewport(1440, 900, false), false);
  assert.equal(CupBench.isMobileDockViewport(360, 260, true), false);
});

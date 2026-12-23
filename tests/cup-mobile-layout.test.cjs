const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });

require('../src/core/Rules.js');
require('../src/core/CupBench.js');
const { Rules, CupBench } = global.Arcana;

const typesOf = (n, type) => Array(n).fill(type);

function assertSlotsFit(layout, scale, label) {
  const footprint = layout.footprint != null ? layout.footprint : layout.extent * scale;
  const half = footprint / 2;
  const trim = 0.025;
  const n = layout.positions.length;
  for (let i = 0; i < n; i++) {
    const p = layout.positions[i];
    assert.ok(p.x - half >= layout.left + trim - 1e-6, `${label} die ${i} overhangs left/frame`);
    assert.ok(p.x + half <= layout.right - trim + 1e-6, `${label} die ${i} overhangs right/frame`);
    assert.ok(p.z - half >= layout.zMin + trim - 1e-6, `${label} die ${i} overhangs top/frame`);
    assert.ok(p.z + half <= layout.zMax - trim + 1e-6, `${label} die ${i} overhangs bottom/frame`);
    for (let j = i + 1; j < n; j++) {
      const q = layout.positions[j];
      const sepX = Math.abs(p.x - q.x) >= footprint - 1e-6;
      const sepZ = Math.abs(p.z - q.z) >= footprint - 1e-6;
      assert.ok(sepX || sepZ, `${label} dice ${i}/${j} overlap`);
    }
  }
}

test('mobile dock activates only for narrow portrait non-embed viewports', () => {
  assert.equal(CupBench.isMobileDockViewport(390, 844, false), true);
  assert.equal(CupBench.isMobileDockViewport(360, 640, false), true);
  assert.equal(CupBench.isMobileDockViewport(560, 800, false), true);

  assert.equal(CupBench.isMobileDockViewport(561, 844, false), false);
  assert.equal(CupBench.isMobileDockViewport(844, 390, false), false, 'landscape stays 3-zone');
  assert.equal(CupBench.isMobileDockViewport(360, 260, false), false, 'embed landscape stays 3-zone');
  assert.equal(CupBench.isMobileDockViewport(390, 844, true), false, 'embeds always keep 3-zone');
});

test('mobile dock places cup upper-left and a dynamic bench upper-right, both fully above the tray', () => {
  const cases = [
    { types: typesOf(1, 'd6'), scale: CupBench.BENCH_SCALE_MOBILE },
    { types: typesOf(3, 'd6'), scale: CupBench.BENCH_SCALE_MOBILE },
    { types: typesOf(5, 'd6'), scale: CupBench.BENCH_SCALE_MOBILE },
    { types: typesOf(8, 'd6'), scale: CupBench.BENCH_SCALE_MOBILE },
    { types: typesOf(10, 'd100'), scale: CupBench.BENCH_SCALE_MOBILE },
    { types: ['d6', 'd6', 'd8', 'd20'], scale: CupBench.BENCH_SCALE_MOBILE },
    { types: typesOf(5, 'd6'), scale: CupBench.BENCH_SCALE_FULL }
  ];
  for (const aspect of [0.65, 0.74, 0.76]) {
    for (const entry of cases) {
      const count = entry.types.length;
      const fit = CupBench.mobileStageFit(aspect, { scale: entry.scale, count, types: entry.types });
      const { Wx, Wz, left, right, top, bottom, dock, trayOuter } = fit;
      assert.ok(Wx > 0 && Wz > 0);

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

      const layout = CupBench.mobileLayout(fit.bounds, count, { scale: entry.scale, types: entry.types });
      assert.equal(layout.positions.length, count);
      assert.equal(layout.cols, Math.min(5, count));
      assert.equal(layout.rows, count <= 5 ? 1 : 2);
      assert.equal(layout.left, dock.bench.left);
      assert.equal(layout.right, dock.bench.right);
      assert.equal(layout.zMin, dock.bench.zMin);
      assert.equal(layout.zMax, dock.bench.zMax);
      assertSlotsFit(layout, layout.scale, `mobile fit ${count} dice @${aspect}`);
    }
  }
});

test('mobileStageFit aspect/pool sweep always gives valid minimum tray bounds with dock fully above', () => {
  const aspects = [0.45, 0.6, 0.75, 1.0, 1.2, 1.33, 1.45, 1.6, 1.78, 2.0, 2.4];
  const pools = [
    { types: typesOf(1, 'd6') },
    { types: typesOf(5, 'd6') },
    { types: typesOf(8, 'd6') },
    { types: typesOf(10, 'd6') },
    { types: ['d8', 'd8', 'd8', 'd100'] },
    { types: typesOf(10, 'd100') }
  ];
  const scales = [CupBench.BENCH_SCALE_MOBILE, CupBench.BENCH_SCALE_FULL];
  for (const scale of scales) {
    for (const aspect of aspects) {
      for (const pool of pools) {
        const label = `aspect=${aspect} scale=${scale} pool=${pool.types.join('+')}`;
        const fit = CupBench.mobileStageFit(aspect, { scale, count: pool.types.length, types: pool.types });
        ['Wx', 'Wz', 'halfW', 'left', 'right', 'top', 'bottom', 'viewHeight', 'requiredTrayWidth'].forEach((key) => {
          assert.ok(Number.isFinite(fit[key]), `${label}: ${key} must be finite`);
        });
        assert.ok(fit.Wx >= CupBench.MIN_WX - 1e-6, `${label}: Wx=${fit.Wx} below minimum ${CupBench.MIN_WX}`);
        assert.ok(fit.Wz >= CupBench.MIN_WZ - 1e-6, `${label}: Wz=${fit.Wz} below minimum ${CupBench.MIN_WZ}`);
        assert.ok(fit.Wx >= 1.55 - 1e-6, `${label}: Wx=${fit.Wx} below 1.55`);
        assert.ok(fit.Wz >= 1.9 - 1e-6, `${label}: Wz=${fit.Wz} below 1.90`);

        // Uniform camera: exact viewport aspect.
        const cameraAspect = (fit.right - fit.left) / (fit.top + fit.bottom);
        assert.ok(Math.abs(cameraAspect - aspect) < 1e-6, `${label}: camera aspect ${cameraAspect} != ${aspect}`);

        const { dock, trayOuter } = fit;
        ['left', 'right', 'zMin', 'zMax', 'centerX', 'centerZ'].forEach((key) => {
          assert.ok(Number.isFinite(dock.bench[key]), `${label}: dock.bench.${key} must be finite`);
        });
        assert.ok(dock.bench.zMax < trayOuter.top, `${label}: bench must be completely above tray`);
        assert.ok(dock.cup.z + dock.cup.radius < trayOuter.top, `${label}: cup must be completely above tray`);
        assert.ok(trayOuter.top - dock.bench.zMax > 0.15, `${label}: gap between bench and tray`);
        assert.ok(dock.cup.left >= trayOuter.left - 1e-6, `${label}: cup inside tray width`);
        assert.ok(dock.cup.right + CupBench.MOBILE_GAP_X <= dock.bench.left + 1e-6, `${label}: cup/bench must not overlap`);
        assert.ok(dock.bench.right <= trayOuter.right + 1e-6, `${label}: bench inside tray width`);
        assert.ok(trayOuter.right - trayOuter.left >= fit.requiredTrayWidth - 1e-6, `${label}: tray wide enough for dock`);

        const benchTopView = -dock.bench.zMax * Math.cos(17 * Math.PI / 180);
        assert.ok(fit.top > benchTopView, `${label}: camera top includes bench`);
        assert.ok(fit.bottom > (fit.Wz + CupBench.WALL_T) * Math.cos(17 * Math.PI / 180), `${label}: camera bottom includes tray`);
      }
    }
  }
});

test('dynamic dock fit zooms/adapts when the bench gets narrower or needs a second row', () => {
  const base = { scale: CupBench.BENCH_SCALE_MOBILE };
  const fit3 = CupBench.mobileStageFit(0.65, Object.assign({ count: 3, types: typesOf(3, 'd6') }, base));
  const fit5 = CupBench.mobileStageFit(0.65, Object.assign({ count: 5, types: typesOf(5, 'd6') }, base));
  const fit8 = CupBench.mobileStageFit(0.65, Object.assign({ count: 8, types: typesOf(8, 'd6') }, base));
  const fit5d100 = CupBench.mobileStageFit(0.65, Object.assign({ count: 5, types: typesOf(5, 'd100') }, base));

  assert.ok(fit3.requiredTrayWidth < fit5.requiredTrayWidth, '3-slot bench is narrower than 5-slot bench');
  assert.ok(fit5.requiredTrayWidth < fit5d100.requiredTrayWidth, 'd6 bench is narrower than d100 bench');
  assert.ok(fit3.viewHeight < fit5.viewHeight, 'narrower bench lets camera zoom in');
  assert.ok(fit5.viewHeight < fit5d100.viewHeight, 'd6 bench lets camera zoom in more than d100');
  assert.ok(fit5.Wz > fit8.Wz, 'single-row bench gives the tray more vertical space than two rows');
  assert.equal(fit5.Wx, fit8.Wx, 'five columns keep the same tray width');
});

test('mobile bench fits 1, 3, 5, 8, 10 and mixed dice at scale >= tray without overlap or frame clipping', () => {
  const cases = [
    { count: 1, types: typesOf(1, 'd6') },
    { count: 3, types: typesOf(3, 'd6') },
    { count: 4, types: ['d6', 'd6', 'd8', 'd20'] },
    { count: 5, types: typesOf(5, 'd6') },
    { count: 8, types: typesOf(8, 'd6') },
    { count: 10, types: typesOf(10, 'd6') },
    { count: 10, types: typesOf(10, 'd100') }
  ];
  for (const entry of cases) {
    const scale = CupBench.BENCH_SCALE_MOBILE;
    const fit = CupBench.mobileStageFit(0.65, { scale, count: entry.count, types: entry.types });
    const layout = CupBench.mobileLayout(fit.bounds, entry.count, { scale, types: entry.types });
    assert.equal(layout.positions.length, entry.count);
    assert.equal(layout.cols, Math.min(5, entry.count));
    assert.equal(layout.rows, entry.count <= 5 ? 1 : 2);
    assert.ok(layout.scale >= Rules.CUP_TRAY_DIE_SCALE, 'bench dice never smaller than tray dice');
    assert.ok(layout.scale <= CupBench.BENCH_MAX_SCALE);
    assert.equal(layout.scale, scale);
    assertSlotsFit(layout, scale, `mobile ${entry.count} dice`);
  }
});

test('dock scale selection: desktop 1.05, narrow mobile 0.90, embed keeps 3-zone', () => {
  assert.equal(CupBench.isDockAboveViewport(false), true);
  assert.equal(CupBench.isDockAboveViewport(true), false);
  assert.equal(CupBench.dockScaleFor(1440, 1000, false), CupBench.BENCH_SCALE_FULL);
  assert.equal(CupBench.dockScaleFor(1280, 800, false), CupBench.BENCH_SCALE_FULL);
  assert.equal(CupBench.dockScaleFor(390, 844, false), CupBench.BENCH_SCALE_MOBILE);
  assert.equal(CupBench.dockScaleFor(360, 260, true), null);
  assert.equal(CupBench.dockScaleFor(390, 844, true), null);
});

test('desktop dock-above fit places cup and dynamic bench above tray, keeps aspect and margins', () => {
  const pools = [
    { count: 3, types: typesOf(3, 'd6') },
    { count: 5, types: typesOf(5, 'd6') },
    { count: 8, types: typesOf(8, 'd6') },
    { count: 10, types: typesOf(10, 'd100') },
    { count: 4, types: ['d6', 'd6', 'd8', 'd20'] }
  ];
  for (const aspect of [835 / 864, 747 / 670, 1.2]) {
    const scale = CupBench.dockScaleFor(1440, 1000, false);
    for (const pool of pools) {
      const fit = CupBench.mobileStageFit(aspect, { scale, count: pool.count, types: pool.types });
      const { Wx, Wz, left, right, top, bottom, dock, trayOuter } = fit;
      assert.ok(Wx > 0 && Wz > 0);
      assert.equal(fit.scale, CupBench.BENCH_SCALE_FULL);
      assert.equal(fit.benchCount, pool.count);

      const cameraAspect = (right - left) / (top + bottom);
      assert.ok(Math.abs(cameraAspect - aspect) < 1e-6, `camera aspect ${cameraAspect} != ${aspect}`);

      // Both dock elements are above the tray, with the cup handle fully in view.
      assert.ok(dock.bench.zMax < trayOuter.top, 'desktop bench above tray');
      assert.ok(dock.cup.z + dock.cup.radius < trayOuter.top, 'desktop cup above tray');
      assert.ok(dock.cup.left >= trayOuter.left - 1e-6 && dock.cup.left - left > 0.15, 'cup handle not clipped');
      assert.ok(dock.cup.right + CupBench.MOBILE_GAP_X <= dock.bench.left + 1e-6, 'cup and bench do not overlap');
      assert.ok(dock.bench.right <= trayOuter.right + 1e-6 && right - dock.bench.right > 0.15);
      assert.ok(dock.bench.left > dock.cup.right, 'cup left of bench');

      const layout = CupBench.mobileLayout(fit.bounds, pool.count, { scale, types: pool.types });
      assert.equal(layout.cols, Math.min(5, pool.count));
      assert.equal(layout.rows, pool.count <= 5 ? 1 : 2);
      assert.equal(layout.positions.length, pool.count);
      assert.ok(layout.scale >= 1.0);
      assertSlotsFit(layout, scale, `desktop ${pool.count} dice`);
    }
  }
});

test('embed 3-zone geometry keeps cup left, tray center and dynamic right-side bench', () => {
  const bounds = { x: 1.75, z: 2.3 };
  const embedScale = CupBench.defaultScale(true);
  assert.equal(embedScale, CupBench.BENCH_SCALE_EMBED);
  const wallRight = bounds.x + CupBench.WALL_T;
  const cases = [
    { count: 1, types: typesOf(1, 'd6') },
    { count: 3, types: typesOf(3, 'd6') },
    { count: 5, types: typesOf(5, 'd6') },
    { count: 8, types: typesOf(8, 'd6') },
    { count: 10, types: typesOf(10, 'd100') },
    { count: 4, types: ['d6', 'd6', 'd8', 'd20'] }
  ];
  for (const entry of cases) {
    const layout = CupBench.layout(bounds, entry.count, { scale: embedScale, types: entry.types });
    assert.equal(layout.positions.length, entry.count);
    assert.equal(layout.cols, Math.min(5, entry.count));
    assert.equal(layout.rows, entry.count <= 5 ? 1 : 2);
    assert.equal(layout.scale, CupBench.BENCH_SCALE_EMBED);
    assert.ok(layout.left > wallRight, 'embed bench remains right of tray');
    assert.ok(layout.left >= CupBench.left(bounds) - 1e-9);
    assert.ok(CupBench.cupParking(bounds).rightEdge < -(bounds.x + CupBench.WALL_T), 'embed cup remains left of tray');
    assertSlotsFit(layout, embedScale, `embed ${entry.count} dice`);
  }

  const strip3 = CupBench.stripWidth(true, { count: 3, types: typesOf(3, 'd6') });
  const strip5 = CupBench.stripWidth(true, { count: 5, types: typesOf(5, 'd6') });
  const strip5d100 = CupBench.stripWidth(true, { count: 5, types: typesOf(5, 'd100') });
  assert.ok(strip3 < strip5 && strip5 < strip5d100, 'embed right strip follows count and die size');
  const height5 = CupBench.metrics(embedScale, { count: 5, types: typesOf(5, 'd6') }).height;
  const height8 = CupBench.metrics(embedScale, { count: 8, types: typesOf(8, 'd6') }).height;
  assert.ok(height5 < height8, 'embed bench uses one row for 5 dice and two rows for 8');

  assert.equal(CupBench.isMobileDockViewport(360, 260, false), false);
  assert.equal(CupBench.isMobileDockViewport(360, 260, true), false);

  // Mixed pool parser matches the slot count (2d6+1d8+1d20 = 4 slots).
  const mixedTypes = Rules.poolTypes(Rules.parsePoolSpec('2d6+1d8+1d20'));
  assert.equal(CupBench.layout(bounds, mixedTypes.length, { scale: embedScale, types: mixedTypes }).positions.length, 4);
});

const test = require('node:test');
const assert = require('node:assert/strict');

const THREE = global.THREE = require('../three.min.js');
global.window = global;
global.Arcana = {
  Rules: {
    TAU: Math.PI * 2,
    DICE: {},
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    EMBED: false
  }
};
require('../src/scene/MatTexture.js');
require('../src/scene/TrayScene.js');

function makeTray(fit) {
  const t = Object.create(Arcana.TrayScene.prototype);
  t.scene = new THREE.Scene();
  t.dom = { stageView: { clientWidth: 900, clientHeight: 600 } };
  t.renderer = { setSize() {} };
  t.initCamera();
  t.initTray();
  t.bounds = { x: 2.2, z: 2.1 };
  const created = [];
  t.matTextureFactory = {
    create(wx, wz) {
      if (!(Number.isFinite(wx) && wx > 0 && Number.isFinite(wz) && wz > 0)) {
        throw new Error(`invalid mat dimensions ${wx} ${wz}`);
      }
      created.push([wx, wz]);
      return new THREE.Texture();
    }
  };
  t.matTexture = null;
  t.drag = { drag: { active: false } };
  t.pool = { layout() {} };
  t.fitCameraToBounds = () => fit;
  return { t, created };
}

test('TrayScene.layout clamps invalid Wx/Wz before creating the mat texture', () => {
  for (const fit of [
    { Hc: 2.55, halfW: 2.55, Wx: -4, Wz: 0, centerX: 0 },
    { Hc: NaN, halfW: NaN, Wx: NaN, Wz: -Infinity, centerX: 0 }
  ]) {
    const { t, created } = makeTray(fit);
    assert.doesNotThrow(() => t.layout(), 'layout must not abort 3D initialization');
    assert.ok(t.bounds.x >= 1 && Number.isFinite(t.bounds.x), `Wx clamped: ${t.bounds.x}`);
    assert.ok(t.bounds.z >= 1 && Number.isFinite(t.bounds.z), `Wz clamped: ${t.bounds.z}`);
    assert.equal(created.length, 1);
    assert.ok(created[0][0] >= 1 && created[0][1] >= 1, 'mat texture receives safe positive bounds');
  }
});

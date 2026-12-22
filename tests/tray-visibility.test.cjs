const test = require('node:test');
const assert = require('node:assert/strict');
const THREE = global.THREE = require('../three.min.js');
global.window = global;
global.Arcana = { Rules: { TAU: Math.PI * 2, DICE: {}, clamp: (v, a, b) => Math.min(b, Math.max(a, v)), EMBED: false } };
require('../src/scene/MatTexture.js');
require('../src/scene/TrayScene.js');

function makeTray(width, height) {
  const t = Object.create(Arcana.TrayScene.prototype);
  t.scene = new THREE.Scene();
  t.dom = { stageView: { clientWidth: width, clientHeight: height } };
  t.renderer = { setSize() {} };
  t.initCamera();
  t.initTray();
  t.bounds = { x: 2.2, z: 2.1 };
  t.matTextureFactory = { create: () => new THREE.Texture() };
  t.matTexture = null;
  t.drag = { drag: { active: false } };
  t.pool = { layout() {} };
  t.layout();
  t.scene.updateMatrixWorld(true);
  return t;
}

test('all four impact markers are visible from the camera at desktop and portrait sizes', () => {
  for (const [w, h] of [[834, 859], [390, 540], [900, 500]]) {
    const tray = makeTray(w, h);
    for (const [side, entry] of Object.entries(tray.railGlow)) {
      entry.mesh.visible = true;
      entry.mat.opacity = 1;
      const center = entry.mesh.getWorldPosition(new THREE.Vector3());
      const ndc = center.clone().project(tray.camera);
      assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1, `${w}x${h}: ${side} marker outside viewport`);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), tray.camera);
      const hits = ray.intersectObjects([...Object.values(tray.walls), entry.mesh]);
      assert.equal(hits[0]?.object, entry.mesh, `${w}x${h}: ${side} marker occluded by a wall`);
    }
  }
});

test('tray walls do not cast offset dark strips on the mat', () => {
  const tray = makeTray(834, 859);
  for (const [side, wall] of Object.entries(tray.walls)) {
    assert.equal(wall.castShadow, false, `${side} wall should not cast a mat shadow`);
  }
});

test('the rear wall does not create a large black bar above the felt', () => {
  for (const [w, h] of [[834, 859], [390, 540], [900, 500]]) {
    const tray = makeTray(w, h);
    const z = -tray.bounds.z;
    const top = new THREE.Vector3(0, Arcana.MatTextureFactory.WALL_H, z).project(tray.camera);
    const bottom = new THREE.Vector3(0, 0, z).project(tray.camera);
    const fraction = Math.abs(top.y - bottom.y) / 2;
    assert.ok(fraction < 0.004, `${w}x${h}: rear wall occupies ${(fraction * 100).toFixed(2)}% of the viewport`);
  }
});

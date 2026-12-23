const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.location = { search: '' };
global.matchMedia = () => ({ matches: false });
global.THREE = require('../three.min.js');

require('../src/core/Rules.js');
require('../src/scene/MatTexture.js');

const { MatTextureFactory } = global.Arcana;

function makeCanvasStub() {
  const gradients = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      const values = [x0, y0, r0, x1, y1, r1];
      if (!values.every((v) => Number.isFinite(v))) {
        throw new Error('IndexSizeError: radial gradient arguments must be finite');
      }
      if (r0 < 0 || r1 < 0) {
        throw new Error(`IndexSizeError: The r0/r1 provided is less than 0 (${r0}, ${r1})`);
      }
      const grad = { r0, r1, addColorStop() {} };
      gradients.push(grad);
      return grad;
    },
    addColorStop() {},
    fillRect(x, y, w, h) {
      if (![x, y, w, h].every((v) => Number.isFinite(v))) throw new Error('non-finite fillRect');
    },
    strokeRect() {},
    roundRect(x, y, w, h, r) {
      if (w < 0 || h < 0 || r < 0) throw new Error('roundRect negative size/radius');
    },
    rect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc(x, y, r) {
      if (!Number.isFinite(r) || r < 0) throw new Error(`arc radius invalid ${r}`);
    },
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    setLineDash() {}
  };
  const canvas = {
    width: 0,
    height: 0,
    gradients,
    getContext(type) {
      assert.equal(type, '2d');
      return ctx;
    }
  };
  return canvas;
}

test('MatTextureFactory.create safely handles tiny, extreme and invalid W/H dimensions', () => {
  let lastCanvas = null;
  global.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      lastCanvas = makeCanvasStub();
      return lastCanvas;
    }
  };
  const factory = new MatTextureFactory({
    capabilities: { getMaxAnisotropy: () => 4 }
  });

  const cases = [
    [2.2, 2.1],
    [0, 0],
    [0, -5],
    [-5, 0],
    [-0.01, -0.02],
    [1e-9, 1e-9],
    [0.001, 10],
    [10, 0.001],
    [NaN, Infinity],
    [Infinity, -Infinity]
  ];
  for (const [wx, wz] of cases) {
    let tex = null;
    assert.doesNotThrow(() => {
      tex = factory.create(wx, wz);
    }, `create(${wx}, ${wz}) must not throw`);
    assert.ok(tex, `create(${wx}, ${wz}) must return a texture`);
    assert.ok(lastCanvas.width >= 1 && Number.isFinite(lastCanvas.width), 'canvas width >= 1');
    assert.ok(lastCanvas.height >= 1 && Number.isFinite(lastCanvas.height), 'canvas height >= 1');
    assert.ok(lastCanvas.gradients.length >= 3, 'radial gradients were created');
    lastCanvas.gradients.forEach((g, i) => {
      assert.ok(g.r0 >= 0 && Number.isFinite(g.r0), `gradient ${i} r0 valid`);
      assert.ok(g.r1 >= 0 && Number.isFinite(g.r1), `gradient ${i} r1 valid`);
    });
  }

  // Normal wait dimensions keep the full 1024px canvas resolution.
  factory.create(2.2, 2.1);
  assert.equal(lastCanvas.width, 1024);
  assert.equal(lastCanvas.height, Math.round(1024 * (2.1 / 2.2)));
});

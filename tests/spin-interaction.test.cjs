const test = require('node:test');
const assert = require('node:assert/strict');
global.THREE = require('../three.min.js');
global.window = global;
global.Arcana = { Rules: { TAU: Math.PI * 2, DICE: {}, clamp: (v, a, b) => Math.min(b, Math.max(a, v)), randFloat: () => 0.5, EMBED: false } };
require('../src/scene/MatTexture.js');
require('../src/scene/DragController.js');
require('../src/scene/TrayScene.js');

function controller() {
  return new Arcana.DragController({dom: {canvas: {addEventListener(){}}}});
}

test('spin axis follows gesture direction and reverses with pointer movement', () => {
  const c = controller();
  c.updateHeldSpinAxis(5, 0, 0, 1);
  const right = [c.drag.holdAxisX, c.drag.holdAxisY, c.drag.holdAxisZ];
  c.updateHeldSpinAxis(0, 5, 0, 1);
  const down = [c.drag.holdAxisX, c.drag.holdAxisY, c.drag.holdAxisZ];
  c.updateHeldSpinAxis(-5, 0, 0, 1);
  const left = [c.drag.holdAxisX, c.drag.holdAxisY, c.drag.holdAxisZ];
  assert.ok(Math.abs(right[2]) > 0.7 && Math.abs(down[0]) > 0.7, `right=${right} down=${down}`);
  assert.ok(right[2] * left[2] < -0.5, `right=${right} left=${left}`);
});

test('spin direction reverses smoothly across normal animation frames', () => {
  const c = controller();
  c.drag.holdAxisX = 0;
  c.drag.holdAxisY = 0;
  c.drag.holdAxisZ = -1;
  for (let i = 0; i < 30; i++) c.updateHeldSpinAxis(-5, 0, 0, 1 / 60);
  assert.ok(c.drag.holdAxisZ > 0.9, `axis did not reverse: ${c.drag.holdAxisZ}`);
});

test('spin axis reflects clockwise versus counter-clockwise movement', () => {
  const c = controller();
  c.updateHeldSpinAxis(3, 0, 0.7, 1);
  const clockwise = c.drag.holdAxisY;
  c.updateHeldSpinAxis(3, 0, -0.7, 1);
  assert.ok(clockwise * c.drag.holdAxisY < -0.1);
});

test('spin multiplier can exceed the old 3.2 ceiling', () => {
  const src = require('fs').readFileSync(require.resolve('../src/scene/TrayScene.js'), 'utf8');
  const match = src.match(/const SPIN_BOOST\s*=\s*([\d.]+)/);
  assert.ok(match && 1 + Number(match[1]) > 3.2);
});

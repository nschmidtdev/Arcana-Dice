const test = require('node:test');
const assert = require('node:assert/strict');
global.THREE = require('../three.min.js');
global.window = global;
global.Arcana = {Rules: {clamp: (v, a, b) => Math.min(b, Math.max(a, v))}};
require('../src/physics/DieBody.js');

function impact(side, random, speed = 3) {
  const vertices = [];
  for (const x of [-.3,.3]) for (const y of [-.3,.3]) for (const z of [-.3,.3]) vertices.push(new THREE.Vector3(x,y,z));
  const body = new Arcana.DieBody({vertices, anchors: [{dir:new THREE.Vector3(0,1,0), value:1}], R:.52, inradius:.3, onRest() {}});
  body.setBounds(2, 2);
  const axis = side === 'E' || side === 'W' ? 'x' : 'z';
  const direction = side === 'E' || side === 'S' ? 1 : -1;
  const p = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
  p[axis] = direction * 1.65; v[axis] = direction * speed;
  body.launch(p, new THREE.Quaternion(), v, new THREE.Vector3(), 0);
  const orig = Math.random; Math.random = () => random;
  try {
    for (let i=0; i<100; i++) {
      body.substep(body.STEP);
      if (body.stepWallKick > body.WALL_BOUNCE_MIN) return -direction * body.body.v[axis];
    }
  } finally { Math.random = orig; }
  throw Error(`no collision: ${side}`);
}

test('wall rebound varies with randomness for the same incoming hit', () => {
  const low = impact('E', 0), high = impact('E', .9999);
  assert.ok(high > low + .1, `low=${low} high=${high}`);
});

test('all four walls return a meaningful hit with at least a minimum inward speed', () => {
  for (const side of ['N','S','E','W']) for (const random of [0,.5,.9999]) {
    const speed = impact(side, random, 1.05);
    assert.ok(speed >= 1.15, `${side} random=${random} rebound=${speed}`);
  }
});

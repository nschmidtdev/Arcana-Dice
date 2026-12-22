/*
 * Arcana Dice Tray – rigid-body physics for a convex polyhedral die.
 * Per-vertex table/rail contacts, Coulomb friction, charged bumper rails,
 * rest-pose detection and a body-vs-body substep hook for custom pools.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const { clamp } = Arcana.Rules;
  const UP = new THREE.Vector3(0, 1, 0);

  function quaternionForAnchor(anchor) {
    // Resting pose: the anchor points straight up, face numbers read toward screen-up (-Z).
    if (anchor.face) {
      const face = anchor.face;
      const up = new THREE.Vector3(0, 0, -1);
      const right = new THREE.Vector3().crossVectors(up, UP).normalize(); // +X
      const localBasis = new THREE.Matrix4().makeBasis(face.right, face.up, face.n);
      const worldBasis = new THREE.Matrix4().makeBasis(right, up, UP);
      const rotation = worldBasis.multiply(localBasis.transpose());
      return new THREE.Quaternion().setFromRotationMatrix(rotation).normalize();
    }
    return new THREE.Quaternion().setFromUnitVectors(anchor.dir, UP).normalize();
  }

  function topAnchorFor(anchors, q) {
    const n = new THREE.Vector3();
    let best = null;
    let bestY = -Infinity;
    for (let i = 0; i < anchors.length; i++) {
      n.copy(anchors[i].dir).applyQuaternion(q);
      if (n.y > bestY) {
        bestY = n.y;
        best = anchors[i];
      }
    }
    return { anchor: best, value: best ? best.value : null, topY: bestY };
  }

  function computeRestPose(body, anchors, vertices, bounds, force) {
    const _n = new THREE.Vector3();
    const _v = new THREE.Vector3();
    let bestAnchor = null;
    let bestY = -Infinity;
    let bestN = null;
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      _n.copy(anchor.dir).applyQuaternion(body.q);
      if (_n.y > bestY) {
        bestY = _n.y;
        bestAnchor = anchor;
        bestN = _n.clone();
      }
    }
    if (!bestAnchor || (!force && bestY < 0.93)) return null;

    let qTarget;
    if (bestAnchor.face) {
      // Align the top face with +Y, then spin gently around Y so the
      // number reads upright. The result never changes.
      const qAlign = new THREE.Quaternion().setFromUnitVectors(bestN, UP);
      const q1 = qAlign.multiply(body.q.clone()).normalize();
      const upVec = bestAnchor.face.up.clone().applyQuaternion(q1);
      const phi = Math.atan2(upVec.x, -upVec.z);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, phi);
      qTarget = qYaw.multiply(q1).normalize();
    } else {
      // W4: the top vertex points up.
      qTarget = new THREE.Quaternion().setFromUnitVectors(bestN, UP).multiply(body.q.clone()).normalize();
    }

    let minY = Infinity;
    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let i = 0; i < vertices.length; i++) {
      _v.copy(vertices[i]).applyQuaternion(qTarget);
      if (_v.y < minY) minY = _v.y;
      maxAbsX = Math.max(maxAbsX, Math.abs(_v.x));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(_v.z));
    }
    const limX = Math.max(0.1, bounds.x - maxAbsX - 0.012);
    const limZ = Math.max(0.1, bounds.z - maxAbsZ - 0.012);
    const pTarget = new THREE.Vector3(
      clamp(body.p.x, -limX, limX),
      -minY,
      clamp(body.p.z, -limZ, limZ)
    );

    return { result: bestAnchor.value, qTarget, pTarget, topY: bestY };
  }

  const Arcana_DieBody = class DieBody {
    constructor({ vertices, anchors, R, inradius, onRest, onImpact, onSubstep }) {
      this.vertices = vertices;
      this.anchors = anchors;
      this.R = R;
      this.inradius = inradius;
      this.onRest = onRest;
      this.onImpact = onImpact || (() => {});
      this.onSubstep = onSubstep || null;

      this.invMass = 1;
      // A regular / isohedral die is close enough to isotropic inertia; R² scaling dominates.
      this.invI = 1 / ((2 / 3) * R * R);
      this.STEP = 1 / 240;
      this.GRAV = -15.5;
      this.REST_E = 0.4;
      // Bumper rails: soft contact is calm, hard hits rebound super-lively.
      // A charged rail (whirl charge on launch / previous hard hits + spin)
      // adds another restitution + spin boost ("Bande aufladen").
      this.WALL_E_MIN = 0.68;
      this.WALL_E_MAX = 1.10;
      this.WALL_E_CHARGE = 0.12;
      this.WALL_E_CAP = 1.2;
      this.WALL_BOUNCE_MIN = 0.9;    // inward speed where rail restitution starts
      this.WALL_BOUNCE_SPAN = 6.0;   // inward speed to reach full hard-hit bounce
      this.FRICTION = 0.45;
      this.WALL_FRICTION = 0.07;     // glancing rim bounces keep their speed
      this.WALL_KICK = 0.5;          // extra spin on rail impacts
      this.WALL_KICK_MAX = 8.0;
      this.WALL_MAX_SPIN = 24;
      this.WALL_CHARGE_DECAY = 0.14; // charge bleeds off slowly in flight
      this.MAX_BOUNCE_H = 23;        // hard caps so charged rails never leak into orbit
      this.MAX_BOUNCE_V = 11;
      // Many-faced dice (W100 hull) have tiny faces and lots of contacts: settle a bit earlier.
      this.DENSE = anchors.length >= 90;
      this.REST_SPEED = this.DENSE ? 0.16 : 0.1;
      this.REST_SPIN = this.DENSE ? 0.52 : 0.36;
      this.REST_HOLD = this.DENSE ? 0.15 : 0.22;

      this.bounds = { x: 2.2, z: 2.1 };
      this.body = {
        p: new THREE.Vector3(0, inradius, 0),
        q: new THREE.Quaternion(),
        v: new THREE.Vector3(),
        w: new THREE.Vector3()
      };

      this.mode = 'asleep'; // asleep | active
      this.accumulator = 0;
      this.restTime = 0;
      this.flightTime = 0;
      this.lastImpactAt = 0;
      this.stepImpact = 0;
      this.stepImpactKind = 'table';
      this.stepWallKick = 0;
      this.stepWallPreSpin = 0;
      this.stepWallRandom = {};
      this.stepWallHits = {};
      this.railCharge = 0;            // 0..1, charged by launch whirl / hard hits
      this.lastTableCount = 0;
      this.lastSpeed = 0;
      this.lastSpin = 0;
      this.lastTopY = 0;

      this._v = new THREE.Vector3();
      this._axis = new THREE.Vector3();
      this._dq = new THREE.Quaternion();
      this._n = new THREE.Vector3();
      this._tmpN = new THREE.Vector3();
      this._topN = new THREE.Vector3();
      this.contacts = [];
    }

    pushContact(rx, ry, rz, nx, ny, nz, kind) {
      const v = this.body.v, w = this.body.w;
      const ux = v.x + w.y * rz - w.z * ry;
      const uy = v.y + w.z * rx - w.x * rz;
      const uz = v.z + w.x * ry - w.y * rx;
      const un = ux * nx + uy * ny + uz * nz;
      if (un < -1.0 && -un > this.stepImpact) {
        this.stepImpact = -un;
        this.stepImpactKind = kind;
      }
      let e = 0;
      if (kind === 'table') {
        if (un < -1.15) e = this.REST_E;
      } else if (-un > this.WALL_BOUNCE_MIN) {
        const hitSpeed = -un;
        // Share one random sample between all vertices hitting the same rail.
        if (this.stepWallRandom[kind] === undefined) this.stepWallRandom[kind] = Math.random();
        this.stepWallHits[kind] = Math.max(this.stepWallHits[kind] || 0, hitSpeed);
        if (hitSpeed > this.stepWallKick) this.stepWallKick = hitSpeed;
        if (w.length() > this.stepWallPreSpin) this.stepWallPreSpin = w.length();
        const hardness = clamp((hitSpeed - this.WALL_BOUNCE_MIN) / this.WALL_BOUNCE_SPAN, 0, 1);
        e = this.WALL_E_MIN + (this.WALL_E_MAX - this.WALL_E_MIN) * Math.pow(hardness, 0.85) + this.WALL_E_CHARGE * this.railCharge;
        e = clamp(e * (0.9 + this.stepWallRandom[kind] * 0.4), 0.8, this.WALL_E_CAP);
      }
      this.contacts.push({ rx, ry, rz, nx, ny, nz, e });
    }

    substep(h) {
      if (this.mode !== 'active') return;
      const body = this.body;
      const vertices = this.vertices;
      const anchors = this.anchors;
      const v = body.v, w = body.w;

      body.v.y += this.GRAV * h;
      body.v.multiplyScalar(Math.exp(-0.05 * h));
      body.w.multiplyScalar(Math.exp(-0.16 * h));
      if (this.railCharge > 0) {
        this.railCharge *= Math.exp(-this.WALL_CHARGE_DECAY * h);
        if (this.railCharge < 0.002) this.railCharge = 0;
      }

      const wl = body.w.length();
      if (wl > 1e-6) {
        this._axis.copy(body.w).multiplyScalar(1 / wl);
        this._dq.setFromAxisAngle(this._axis, wl * h);
        body.q.premultiply(this._dq).normalize();
      }
      body.p.addScaledVector(body.v, h);
      this.flightTime += h;

      this.contacts.length = 0;
      this.stepImpact = 0;
      this.stepImpactKind = 'table';
      this.stepWallKick = 0;
      this.stepWallPreSpin = 0;
      this.stepWallRandom = {};
      this.stepWallHits = {};
      let tableCount = 0;
      let penY = 0, penPX = 0, penNX = 0, penPZ = 0, penNZ = 0;
      const bx = this.bounds.x, bz = this.bounds.z;

      for (let i = 0; i < vertices.length; i++) {
        this._v.copy(vertices[i]).applyQuaternion(body.q);
        const rx = this._v.x, ry = this._v.y, rz = this._v.z;
        const x = body.p.x + rx;
        const y = body.p.y + ry;
        const z = body.p.z + rz;

        if (y < 0) {
          tableCount++;
          const d = -y;
          if (d > penY) penY = d;
          this.pushContact(rx, ry, rz, 0, 1, 0, 'table');
        }
        if (x > bx) {
          const d = x - bx;
          if (d > penPX) penPX = d;
          this.pushContact(rx, ry, rz, -1, 0, 0, 'wallE');
        }
        if (x < -bx) {
          const d = -bx - x;
          if (d > penNX) penNX = d;
          this.pushContact(rx, ry, rz, 1, 0, 0, 'wallW');
        }
        if (z > bz) {
          const d = z - bz;
          if (d > penPZ) penPZ = d;
          this.pushContact(rx, ry, rz, 0, 0, -1, 'wallS');
        }
        if (z < -bz) {
          const d = -bz - z;
          if (d > penNZ) penNZ = d;
          this.pushContact(rx, ry, rz, 0, 0, 1, 'wallN');
        }
      }

      // Positional correction.
      const CORR = 0.8;
      if (penY > 0) body.p.y += penY * CORR;
      if (penPX > 0) body.p.x -= penPX * CORR;
      if (penNX > 0) body.p.x += penNX * CORR;
      if (penPZ > 0) body.p.z -= penPZ * CORR;
      if (penNZ > 0) body.p.z += penNZ * CORR;

      // Sequential impulses with Coulomb friction.
      const invMass = this.invMass;
      const invI = this.invI;
      for (let iter = 0; iter < 7; iter++) {
        for (let ci = 0; ci < this.contacts.length; ci++) {
          const c = this.contacts[ci];

          let ux = v.x + w.y * c.rz - w.z * c.ry;
          let uy = v.y + w.z * c.rx - w.x * c.rz;
          let uz = v.z + w.x * c.ry - w.y * c.rx;
          const un = ux * c.nx + uy * c.ny + uz * c.nz;
          if (un >= 0) continue;

          const rnx = c.ry * c.nz - c.rz * c.ny;
          const rny = c.rz * c.nx - c.rx * c.nz;
          const rnz = c.rx * c.ny - c.ry * c.nx;
          const denom = invMass + invI * (rnx * rnx + rny * rny + rnz * rnz);
          const jn = -(1 + c.e) * un / denom;
          if (jn <= 0) continue;

          const px = c.nx * jn, py = c.ny * jn, pz = c.nz * jn;
          v.x += px * invMass;
          v.y += py * invMass;
          v.z += pz * invMass;
          w.x += invI * (c.ry * pz - c.rz * py);
          w.y += invI * (c.rz * px - c.rx * pz);
          w.z += invI * (c.rx * py - c.ry * px);

          // Friction opposes tangential slip at this contact.
          ux = v.x + w.y * c.rz - w.z * c.ry;
          uy = v.y + w.z * c.rx - w.x * c.rz;
          uz = v.z + w.x * c.ry - w.y * c.rx;
          const un2 = ux * c.nx + uy * c.ny + uz * c.nz;
          let tx = ux - un2 * c.nx;
          let ty = uy - un2 * c.ny;
          let tz = uz - un2 * c.nz;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (tl > 1e-5) {
            tx /= tl; ty /= tl; tz /= tl;
            const rtx = c.ry * tz - c.rz * ty;
            const rty = c.rz * tx - c.rx * tz;
            const rtz = c.rx * ty - c.ry * tx;
            const denomT = invMass + invI * (rtx * rtx + rty * rty + rtz * rtz);
            let jt = tl / denomT;
            const mu = c.ny > 0.5 ? this.FRICTION : this.WALL_FRICTION;
            const maxF = mu * jn;
            if (jt > maxF) jt = maxF;
            if (jt > 0) {
              const fx = -tx * jt, fy = -ty * jt, fz = -tz * jt;
              v.x += fx * invMass;
              v.y += fy * invMass;
              v.z += fz * invMass;
              w.x += invI * (c.ry * fz - c.rz * fy);
              w.y += invI * (c.rz * fx - c.rx * fz);
              w.z += invI * (c.rx * fy - c.ry * fx);
            }
          }
        }
      }

      // Meaningful impacts always kick inward; gentle resting contacts do not.
      for (const [kind, hitSpeed] of Object.entries(this.stepWallHits)) {
        if (hitSpeed < 1.0) continue;
        // A high random roll can cross the full tray even under a conservative
        // sliding-friction estimate; lower samples preserve shorter rebounds.
        const halfSize = kind === 'wallE' || kind === 'wallW' ? this.bounds.x : this.bounds.z;
        const crossingSpeed = Math.min(this.MAX_BOUNCE_H, Math.sqrt(2 * this.FRICTION * -this.GRAV * 2 * halfSize) + 1);
        const minimum = 1.2 + this.stepWallRandom[kind] * Math.max(0, crossingSpeed - 1.2);
        if (kind === 'wallE') v.x = Math.min(v.x, -minimum);
        if (kind === 'wallW') v.x = Math.max(v.x, minimum);
        if (kind === 'wallS') v.z = Math.min(v.z, -minimum);
        if (kind === 'wallN') v.z = Math.max(v.z, minimum);
      }

      // Hard rim hits: speed-dependent chaotic spin (stronger when charged).
      if (this.stepWallKick > this.WALL_BOUNCE_MIN) {
        const charged = 1 + 0.85 * this.railCharge;
        const kick = Math.min(this.WALL_KICK_MAX, this.stepWallKick * this.WALL_KICK * charged);
        w.x += (Math.random() * 2 - 1) * kick;
        w.y += (Math.random() * 2 - 1) * kick * 1.6;
        w.z += (Math.random() * 2 - 1) * kick;
        // A hard hit + existing spin recharges the bumper for the next rail
        // contact, so energetic throws chain into even livelier rebounds.
        const hitEnergy = clamp((this.stepWallKick - this.WALL_BOUNCE_MIN) / 7.0, 0, 1);
        const spinEnergy = clamp(this.stepWallPreSpin / 16, 0, 1);
        const gain = clamp(hitEnergy * 0.7 + spinEnergy * 0.3, 0, 1);
        this.railCharge = clamp(Math.max(this.railCharge * 0.72 + gain * 0.55, gain * 0.9), 0, 1);
      }

      // Keep super-elastic rail bounces bounded.
      const hv = Math.hypot(v.x, v.z);
      if (hv > this.MAX_BOUNCE_H) {
        v.x *= this.MAX_BOUNCE_H / hv;
        v.z *= this.MAX_BOUNCE_H / hv;
      }
      if (v.y > this.MAX_BOUNCE_V) v.y = this.MAX_BOUNCE_V;
      if (v.y < -18) v.y = -18;
      if (w.length() > this.WALL_MAX_SPIN) w.setLength(this.WALL_MAX_SPIN);

      // External body-vs-body hitbox pass (custom pool). May wake peers and
      // change velocities before rest detection runs for this substep.
      if (this.onSubstep) this.onSubstep(h);

      // Which anchor is currently closest to pointing up?
      let topY = -Infinity;
      for (let fi = 0; fi < anchors.length; fi++) {
        this._tmpN.copy(anchors[fi].dir).applyQuaternion(body.q);
        if (this._tmpN.y > topY) {
          topY = this._tmpN.y;
          this._topN.copy(this._tmpN);
        }
      }

      // Rolling resistance while touching the felt.
      if (tableCount > 0) {
        const gw = Math.exp(-(this.DENSE ? 1.15 : 0.82) * h);
        const gl = Math.exp(-(this.DENSE ? 0.24 : 0.16) * h);
        w.x *= gw; w.y *= gw; w.z *= gw;
        v.x *= gl; v.z *= gl;
      }

      // Impact sound hook (throttled).
      if (this.stepImpact > 1.0) {
        const nowMs = performance.now();
        if (nowMs - this.lastImpactAt > 55) {
          this.lastImpactAt = nowMs;
          this.onImpact(this.stepImpact, this.stepImpactKind);
        }
      }

      // Sleep when the die has been resting stably for a moment.
      const speed = v.length();
      const spin = w.length() * this.R;
      this.lastTableCount = tableCount;
      this.lastSpeed = speed;
      this.lastSpin = spin;
      this.lastTopY = topY;

      // If the die is stuck balancing on an edge, nudge it toward the nearest face.
      if (tableCount > 0 && topY < 0.93 && speed < 0.28 && spin < 0.7) {
        const nudge = 6.0 * h;
        w.x += -this._topN.z * nudge;
        w.z += this._topN.x * nudge;
      }

      if (tableCount >= 1 && topY >= 0.93 && speed < this.REST_SPEED && spin < this.REST_SPIN) this.restTime += h;
      else this.restTime = 0;

      if (this.flightTime > 4.8) {
        const k = Math.exp(-2.4 * h);
        w.multiplyScalar(k);
        v.x *= k;
        v.z *= k;
      }

      if (this.restTime > this.REST_HOLD || this.flightTime > 6.0) {
        const rest = computeRestPose(body, anchors, vertices, this.bounds, false);
        if (rest) {
          v.set(0, 0, 0);
          w.set(0, 0, 0);
          this.mode = 'asleep';
          this.restTime = 0;
          this.accumulator = 0;
          this.onRest(rest);
        } else if (this.flightTime > 6.4) {
          const forced = computeRestPose(body, anchors, vertices, this.bounds, true);
          v.set(0, 0, 0);
          w.set(0, 0, 0);
          this.mode = 'asleep';
          this.restTime = 0;
          this.accumulator = 0;
          if (forced) this.onRest(forced);
        }
      }
    }

    update(dt) {
      if (this.mode !== 'active') return;
      this.accumulator += Math.min(dt, 0.05);
      let steps = 0;
      while (this.accumulator >= this.STEP && steps < 14) {
        this.substep(this.STEP);
        this.accumulator -= this.STEP;
        steps++;
        if (this.mode !== 'active') break;
      }
      if (steps >= 14) this.accumulator = 0;
    }

    setBounds(x, z) {
      this.bounds.x = x;
      this.bounds.z = z;
    }

    launch(p, q, v, w, charge) {
      const body = this.body;
      body.p.copy(p);
      body.q.copy(q).normalize();
      body.v.copy(v);
      body.w.copy(w);
      this.railCharge = clamp(Number(charge) || 0, 0, 1);
      this.mode = 'active';
      this.accumulator = 0;
      this.restTime = 0;
      this.flightTime = 0;
    }

    holdAt(p, q) {
      const body = this.body;
      body.p.copy(p);
      body.q.copy(q).normalize();
      body.v.set(0, 0, 0);
      body.w.set(0, 0, 0);
      this.railCharge = 0;
      this.mode = 'asleep';
      this.accumulator = 0;
      this.restTime = 0;
    }

    isActive() { return this.mode === 'active'; }

    wake() {
      if (this.mode === 'active') return;
      this.mode = 'active';
      this.accumulator = 0;
      this.restTime = 0;
      this.flightTime = 0;
      this.lastSpeed = 0;
      this.lastSpin = 0;
    }

    forceRest() {
      if (this.mode !== 'active') return false;
      const rest = computeRestPose(this.body, this.anchors, this.vertices, this.bounds, true);
      this.body.v.set(0, 0, 0);
      this.body.w.set(0, 0, 0);
      this.mode = 'asleep';
      this.restTime = 0;
      this.accumulator = 0;
      if (rest) {
        this.onRest(rest);
        return true;
      }
      return false;
    }

    getInternals() {
      return {
        mode: this.mode,
        restTime: this.restTime,
        flightTime: this.flightTime,
        tableCount: this.lastTableCount,
        speed: this.lastSpeed,
        spin: this.lastSpin,
        topY: this.lastTopY,
        charge: this.railCharge
      };
    }
  };

  Arcana.DieBody = Arcana_DieBody;
  Arcana.DieMath = { quaternionForAnchor, topAnchorFor, computeRestPose };
})(window);

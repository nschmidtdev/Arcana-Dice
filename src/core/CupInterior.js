/*
 * Arcana Dice Tray – lightweight cup interior physics (DOM-free, testable in Node).
 * Not a rigid-body simulation: dice are spheres bounced inside a truncated cone
 * with gravity, wall/floor restitution and damping. Collision radii are sized
 * to the full visible die mesh bounding sphere (see dieCollisionRadius).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const TAU = Math.PI * 2;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function num(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    if (min != null && n < min) return min;
    if (max != null && n > max) return max;
    return n;
  }

  class CupInterior {
    static DEFAULTS = {
      topR: 0.675,
      bottomR: 0.495,
      height: 0.965,
      gravity: 9.5,
      airDamping: 0.35,
      wallRestitution: 0.48,
      floorRestitution: 0.38,
      wallFriction: 0.9,
      floorFriction: 0.86,
      maxSpeed: 6.0,
      settleSpeed: 0.06,
      settleHold: 0.25,
      restThreshold: 0.18
    };

    // Visible dice inside the cup use this uniform scale. Collision bounds use
    // the full mesh bounding sphere (R * DIE_SCALE) plus a small safety margin,
    // so rotated meshes never poke through wall, floor or rim.
    static DIE_SCALE = 0.30;
    static COLLISION_MARGIN = 1.04;
    static PAIR_FACTOR = 0.84;

    static dieMeshRadius(dieRadius) {
      return Math.max(0.001, Number(dieRadius) || 0) * CupInterior.DIE_SCALE;
    }

    static dieCollisionRadius(dieRadius) {
      return CupInterior.dieMeshRadius(dieRadius) * CupInterior.COLLISION_MARGIN;
    }

    constructor(options) {
      const opts = options && typeof options === 'object' ? options : {};
      const D = CupInterior.DEFAULTS;
      this.topR = num(opts.topR, D.topR, 0.05);
      this.bottomR = num(opts.bottomR, D.bottomR, 0.05);
      this.height = num(opts.height, D.height, 0.1);
      this.gravity = num(opts.gravity, D.gravity);
      this.airDamping = num(opts.airDamping, D.airDamping, 0);
      this.wallRestitution = num(opts.wallRestitution, D.wallRestitution, 0, 1);
      this.floorRestitution = num(opts.floorRestitution, D.floorRestitution, 0, 1);
      this.wallFriction = num(opts.wallFriction, D.wallFriction, 0, 1);
      this.floorFriction = num(opts.floorFriction, D.floorFriction, 0, 1);
      this.maxSpeed = num(opts.maxSpeed, D.maxSpeed, 0.1);
      this.settleSpeed = num(opts.settleSpeed, D.settleSpeed, 0);
      this.settleHold = num(opts.settleHold, D.settleHold, 0);
      this.restThreshold = num(opts.restThreshold, D.restThreshold, 0);
      this.stepSize = num(opts.stepSize, 1 / 120, 1 / 480, 1 / 30);
      this.maxStep = num(opts.maxStep, 0.05, 0.001, 0.1);
      this.random = typeof opts.random === 'function' ? opts.random : Math.random;

      this.particles = [];
      this.accumulator = 0;
      this.time = 0;
      this.lastImpact = 0;
    }

    radiusAt(y) {
      const t = clamp(y / this.height, 0, 1);
      return this.bottomR + (this.topR - this.bottomR) * t;
    }

    maxCenterRadius(p, y) {
      const yy = y == null ? p.y : y;
      return Math.max(0, this.radiusAt(yy) - p.r);
    }

    clampParticle(p) {
      const minY = p.r;
      const maxY = Math.max(minY, this.height - p.r);
      p.y = clamp(p.y, minY, maxY);
      const maxR = Math.max(0, this.radiusAt(p.y) - p.r);
      const rad = Math.hypot(p.x, p.z);
      if (rad > maxR) {
        if (rad > 1e-9) {
          const f = maxR / rad;
          p.x *= f;
          p.z *= f;
        } else {
          p.x = 0;
          p.z = 0;
        }
      }
      return p;
    }

    clear() {
      this.particles = [];
      this.accumulator = 0;
      this.time = 0;
      this.lastImpact = 0;
    }

    add(def) {
      const d = def && typeof def === 'object' ? def : {};
      const r = Math.max(0.001, num(d.r, 0.15, 0.001));
      const p = {
        id: d.id != null ? d.id : this.particles.length,
        r,
        x: num(d.x, 0),
        y: num(d.y, r, 0),
        z: num(d.z, 0),
        vx: num(d.vx, 0),
        vy: num(d.vy, 0),
        vz: num(d.vz, 0),
        restTime: 0
      };
      this.clampParticle(p);
      this.particles.push(p);
      return p;
    }

    reset(defs) {
      this.clear();
      if (!Array.isArray(defs)) return this;
      defs.forEach((def) => this.add(def));
      return this;
    }

    spawn(id, r) {
      const rad = Math.max(0.001, num(r, 0.15, 0.001));
      const maxR = Math.max(0, this.radiusAt(rad) - rad);
      const rr = Math.sqrt(this.random()) * maxR * 0.85;
      const a = this.random() * TAU;
      return this.add({
        id,
        r: rad,
        x: Math.cos(a) * rr,
        y: rad,
        z: Math.sin(a) * rr,
        vx: 0,
        vy: 0,
        vz: 0
      });
    }

    get(id) {
      for (let i = 0; i < this.particles.length; i++) {
        if (this.particles[i].id === id) return this.particles[i];
      }
      return null;
    }

    remove(id) {
      const i = this.particles.findIndex((p) => p.id === id);
      if (i >= 0) this.particles.splice(i, 1);
    }

    getParticles() {
      return this.particles.map((p) => ({
        id: p.id,
        r: p.r,
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        restTime: p.restTime
      }));
    }

    kineticEnergy() {
      let e = 0;
      for (const p of this.particles) {
        e += 0.5 * (p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
      }
      return e;
    }

    maxSpeed() {
      let m = 0;
      for (const p of this.particles) {
        const s = Math.hypot(p.vx, p.vy, p.vz);
        if (s > m) m = s;
      }
      return m;
    }

    isSettled() {
      for (const p of this.particles) {
        if (p.restTime < this.settleHold - 1e-9) return false;
      }
      return true;
    }

    isInside(p, eps) {
      const tol = eps == null ? 1e-6 : eps;
      if (p.y < p.r - tol || p.y > this.height - p.r + tol) return false;
      const radial = Math.hypot(p.x, p.z);
      return radial <= Math.max(0, this.radiusAt(p.y) - p.r) + tol;
    }

    consumeImpact() {
      const v = this.lastImpact;
      this.lastImpact = 0;
      return v;
    }

    step(dt, input) {
      const delta = num(dt, 0);
      if (delta <= 0) return this;
      const inp = input && typeof input === 'object' ? input : {};
      const ax = num(inp.ax, 0);
      const ay = num(inp.ay, 0);
      const az = num(inp.az, 0);
      const jitter = Math.max(0, num(inp.jitter, 0));
      const active = Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 1e-6 || jitter > 1e-6;
      if (active) {
        for (const p of this.particles) p.restTime = 0;
      }
      const h = Math.min(delta, this.maxStep);
      this.accumulator += h;
      let steps = 0;
      const frameInput = { ax, ay, az, jitter, active };
      while (this.accumulator >= this.stepSize && steps < 32) {
        this._substep(this.stepSize, frameInput);
        this.accumulator -= this.stepSize;
        steps++;
      }
      if (steps >= 32) this.accumulator = 0;
      return this;
    }

    _substep(h, input) {
      this.time += h;
      let frameImpact = 0;
      const jitter = input.jitter;
      for (const p of this.particles) {
        let ax = input.ax;
        let ay = input.ay;
        let az = input.az;
        if (jitter > 0) {
          ax += (this.random() * 2 - 1) * jitter;
          ay += (this.random() * 2 - 1) * jitter * 0.8;
          az += (this.random() * 2 - 1) * jitter;
        }
        p.vx += ax * h;
        p.vy += (ay - this.gravity) * h;
        p.vz += az * h;

        const damp = Math.exp(-this.airDamping * h);
        p.vx *= damp;
        p.vy *= damp;
        p.vz *= damp;

        const speed = Math.hypot(p.vx, p.vy, p.vz);
        if (speed > this.maxSpeed) {
          const k = this.maxSpeed / speed;
          p.vx *= k;
          p.vy *= k;
          p.vz *= k;
        }

        p.x += p.vx * h;
        p.y += p.vy * h;
        p.z += p.vz * h;

        frameImpact = Math.max(frameImpact, this._collide(p, h, !input.active));
      }
      if (input.active) this._separatePairs();
      if (frameImpact > 0) this.lastImpact = Math.max(this.lastImpact, frameImpact);
    }

    _separatePairs() {
      const ps = this.particles;
      if (ps.length < 2) return;
      const factor = CupInterior.PAIR_FACTOR;
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i];
        for (let j = i + 1; j < ps.length; j++) {
          const b = ps[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dz = b.z - a.z;
          let dist = Math.hypot(dx, dy, dz);
          const minDist = (a.r + b.r) * factor;
          if (dist >= minDist) continue;
          if (dist < 1e-6) {
            const ang = this.random() * TAU;
            dx = Math.cos(ang);
            dy = 0.15;
            dz = Math.sin(ang);
            dist = Math.hypot(dx, dy, dz);
          }
          dx /= dist;
          dy /= dist;
          dz /= dist;
          const overlap = minDist - dist;
          const push = overlap * 0.5;
          a.x -= dx * push;
          a.y -= dy * push;
          a.z -= dz * push;
          b.x += dx * push;
          b.y += dy * push;
          b.z += dz * push;
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const rvz = b.vz - a.vz;
          const vn = rvx * dx + rvy * dy + rvz * dz;
          if (vn < 0) {
            const imp = vn * 0.5 * 1.2;
            a.vx += dx * imp;
            a.vy += dy * imp;
            a.vz += dz * imp;
            b.vx -= dx * imp;
            b.vy -= dy * imp;
            b.vz -= dz * imp;
          }
        }
      }
      for (let i = 0; i < ps.length; i++) this.clampParticle(ps[i]);
    }

    _collide(p, h, allowSettle) {
      let impact = 0;
      const minY = p.r;
      const maxY = Math.max(minY, this.height - p.r);

      if (p.y < minY) {
        p.y = minY;
        if (p.vy < 0) {
          const hit = -p.vy;
          impact = Math.max(impact, hit);
          p.vy = hit > this.restThreshold ? hit * this.floorRestitution : 0;
        }
        const fr = Math.pow(this.floorFriction, h * 60);
        p.vx *= fr;
        p.vz *= fr;
      } else if (p.y > maxY) {
        p.y = maxY;
        if (p.vy > 0) {
          const hit = p.vy;
          impact = Math.max(impact, hit);
          p.vy = hit > this.restThreshold ? -hit * this.wallRestitution : 0;
        }
      }

      const rad = Math.hypot(p.x, p.z);
      const maxR = Math.max(0, this.radiusAt(p.y) - p.r);
      if (rad > maxR && rad > 1e-9) {
        const nx = p.x / rad;
        const nz = p.z / rad;
        p.x = nx * maxR;
        p.z = nz * maxR;
        const vn = p.vx * nx + p.vz * nz;
        const tx = p.vx - vn * nx;
        const tz = p.vz - vn * nz;
        if (vn > 0) {
          const hit = vn;
          impact = Math.max(impact, hit);
          const bounce = hit > this.restThreshold ? this.wallRestitution : 0;
          const newN = -bounce * vn;
          p.vx = newN * nx + tx * this.wallFriction;
          p.vz = newN * nz + tz * this.wallFriction;
        }
      }

      this.clampParticle(p);

      const speed = Math.hypot(p.vx, p.vy, p.vz);
      if (allowSettle && speed < this.settleSpeed) {
        p.restTime += h;
        if (p.restTime >= this.settleHold) {
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
        }
      } else {
        p.restTime = 0;
      }
      return impact;
    }
  }

  Arcana.CupInterior = CupInterior;
})(window);

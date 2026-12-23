/*
 * Arcana Dice Tray – settle "pop" accent for tray dice (DOM-free, testable).
 * Purely visual: a short, slightly staggered scale bump when a cup throw has
 * physically settled. Physics/collision values are never touched.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  class SettlePop {
    static BOOST = 0.12;
    static UP_MS = 200;
    static DOWN_MS = 260;
    static STAGGER_MS = 30;

    constructor(options) {
      const opts = options && typeof options === 'object' ? options : {};
      this.boost = Number.isFinite(Number(opts.boost)) ? Math.max(0, Number(opts.boost)) : SettlePop.BOOST;
      this.upMs = Number.isFinite(Number(opts.upMs)) ? Math.max(1, Number(opts.upMs)) : SettlePop.UP_MS;
      this.downMs = Number.isFinite(Number(opts.downMs)) ? Math.max(1, Number(opts.downMs)) : SettlePop.DOWN_MS;
      this.staggerMs = Number.isFinite(Number(opts.staggerMs)) ? Math.max(0, Number(opts.staggerMs)) : SettlePop.STAGGER_MS;
      this.reducedMotion = !!opts.reducedMotion;
      this.armed = false;
      this.active = false;
      this.triggerCount = 0;
      this.start = 0;
      this.items = [];
    }

    arm() {
      this.armed = true;
      this.active = false;
      this.items = [];
      this.start = 0;
    }

    cancel() {
      this.armed = false;
      this.active = false;
      this.items = [];
      this.start = 0;
    }

    trigger(ids, now) {
      if (this.reducedMotion) {
        this.cancel();
        return false;
      }
      if (!this.armed) return false;
      this.armed = false;
      const list = Array.isArray(ids) ? ids.slice() : [];
      const t = Number.isFinite(Number(now)) ? Number(now) : 0;
      this.start = t;
      this.items = list.map((id, i) => ({ id, offset: i * this.staggerMs }));
      this.active = this.items.length > 0;
      if (!this.active) return false;
      this.triggerCount += 1;
      return true;
    }

    _factor(item, now) {
      const t = (Number(now) || 0) - this.start - item.offset;
      if (t <= 0) return 1;
      if (t < this.upMs) {
        return 1 + this.boost * easeOutCubic(t / this.upMs);
      }
      const tDown = t - this.upMs;
      if (tDown < this.downMs) {
        return 1 + this.boost * (1 - easeOutCubic(tDown / this.downMs));
      }
      return 1;
    }

    scaleFor(id, now) {
      if (!this.active) return 1;
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.id === id) return this._factor(item, now);
      }
      return 1;
    }

    update(now) {
      if (!this.active) return false;
      const t = Number(now) || 0;
      let stillActive = false;
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (t < this.start + item.offset + this.upMs + this.downMs) {
          stillActive = true;
          break;
        }
      }
      if (!stillActive) {
        this.active = false;
        this.items = [];
      }
      return this.active;
    }

    durationMs() {
      if (!this.items.length) return 0;
      const maxOffset = this.items.reduce((m, it) => Math.max(m, it.offset), 0);
      return maxOffset + this.upMs + this.downMs;
    }

    getState() {
      return {
        armed: this.armed,
        active: this.active,
        triggerCount: this.triggerCount,
        reducedMotion: this.reducedMotion,
        count: this.items.length
      };
    }
  }

  Arcana.SettlePop = SettlePop;
})(window);

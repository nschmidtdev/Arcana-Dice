/*
 * Arcana Dice Tray – cup pour profile (DOM-free, testable in Node).
 * Computes the launch direction and a strong, bounded throw profile from the
 * last drag direction/peak speed (manual) or a fixed auto-shake profile.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const MAX_POWER = 1.6;
  const MIN_POWER = 0.55;
  const AUTO_POWER = 0.95;
  const MAX_SPEED = 20.0;
  const MIN_SPEED = 8.5;
  const MAX_VY = 5.6;
  const MAX_SPIN_BASE = 13.0;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  class CupPour {
    static MAX_POWER = MAX_POWER;
    static MIN_POWER = MIN_POWER;
    static AUTO_POWER = AUTO_POWER;
    static MAX_SPEED = MAX_SPEED;
    static MIN_SPEED = MIN_SPEED;
    static MAX_VY = MAX_VY;
    static MAX_SPIN_BASE = MAX_SPIN_BASE;

    static normalizeDir(x, z, fallbackX, fallbackZ) {
      let dx = Number(x) || 0;
      let dz = Number(z) || 0;
      let len = Math.hypot(dx, dz);
      if (len < 1e-4) {
        dx = Number(fallbackX) || 0;
        dz = Number(fallbackZ) || 0;
        len = Math.hypot(dx, dz);
      }
      if (len < 1e-4) return { x: 1, z: 0 };
      return { x: dx / len, z: dz / len };
    }

    static directionFromDrag(velX, velZ, fallbackX, fallbackZ) {
      return CupPour.normalizeDir(velX, velZ, fallbackX, fallbackZ);
    }

    static powerFromSpeed(speed) {
      const s = Math.max(0, Number(speed) || 0);
      return clamp(s / 8, 0, 1.25);
    }

    static manualPower(peakSpeed) {
      const s = Math.max(0, Number(peakSpeed) || 0);
      return clamp(MIN_POWER + CupPour.powerFromSpeed(s) * 0.84, MIN_POWER, MAX_POWER);
    }

    static throwProfile(power, automatic) {
      const p = clamp(Number(power) || 0, 0, MAX_POWER);
      const speed = clamp(7.0 + p * 8.2, MIN_SPEED, MAX_SPEED);
      const vy = clamp(2.8 + p * 1.75, 3.4, MAX_VY);
      const spin = clamp(4.0 + p * 5.5, 5.0, MAX_SPIN_BASE);
      const charge = clamp(0.3 + p * 0.45, 0.35, 1.0);
      return {
        power: p,
        speed,
        vy,
        spin,
        charge,
        spread: automatic ? 1.0 : 0.72,
        automatic: !!automatic
      };
    }
  }

  Arcana.CupPour = CupPour;
})(window);

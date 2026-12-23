/*
 * Arcana Dice Tray – procedural felt/tray mat texture.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const { clamp, easeOutCubic, TAU } = Arcana.Rules;

  const TILT = THREE.MathUtils.degToRad(17);
  const COS_T = Math.cos(TILT);
  const SIN_T = Math.sin(TILT);
  // A low visual rim keeps the rear inner face from looking like a black bar.
  // The physics bounds remain vertical planes, so dice cannot escape the tray.
  const WALL_H = 0.04;
  // Half of the projected wall height: used to center the raised gold frame
  // and the mat artwork on the same optical midpoint.
  const FRAME_LIFT = (WALL_H + 0.015) * SIN_T * 0.5;

  class MatTextureFactory {
    constructor(renderer) {
      this.renderer = renderer;
    }

    create(Wx, Wz) {
      const maxDim = 1024;
      // Guard against extreme/invalid layout dimensions: all gradient radii
      // and canvas pixel dimensions must stay finite and non-negative.
      const safeWx = Number.isFinite(Number(Wx)) && Number(Wx) > 0 ? Number(Wx) : 1;
      const safeWz = Number.isFinite(Number(Wz)) && Number(Wz) > 0 ? Number(Wz) : 1;
      let W = safeWx >= safeWz ? maxDim : Math.round(maxDim * (safeWx / safeWz));
      let H = safeWx >= safeWz ? Math.round(maxDim * (safeWz / safeWx)) : maxDim;
      W = Math.max(1, W);
      H = Math.max(1, H);
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas context unavailable');

      const cx = W / 2;
      // The walls rise toward the camera, so the gold frame optically sits a
      // little higher than the floor. Lift the mat artwork by the same amount
      // to keep ring and frame centered on each other.
      const liftPx = (FRAME_LIFT / COS_T) / (2 * safeWz) * H;
      const cy = H * 0.5 - liftPx;

      const bgOuter = Math.max(0, Math.max(W, H) * 0.68);
      const bgInner = Math.max(0, Math.min(10, bgOuter));
      const bg = ctx.createRadialGradient(cx, cy, bgInner, cx, cy, bgOuter);
      bg.addColorStop(0, '#401b26');
      bg.addColorStop(0.42, '#2b121b');
      bg.addColorStop(0.8, '#190d14');
      bg.addColorStop(1, '#0e090f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      let seed = 0x9e3779b9;
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const fibres = Math.round((W * H) / 380);
      for (let i = 0; i < fibres; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        const len = 1 + rnd() * 3.2;
        const a = rnd() * TAU;
        const light = rnd() < 0.45;
        ctx.strokeStyle = light
          ? `rgba(255, 216, 190, ${0.018 + rnd() * 0.032})`
          : `rgba(0, 0, 0, ${0.04 + rnd() * 0.06})`;
        ctx.lineWidth = 0.8 + rnd() * 0.9;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
      }

      const vigInner = Math.max(0, Math.min(W, H) * 0.34);
      const vigOuter = Math.max(0, Math.max(W, H) * 0.72);
      const vig = ctx.createRadialGradient(W / 2, H / 2, vigInner, W / 2, H / 2, vigOuter);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.72, 'rgba(0,0,0,0.12)');
      vig.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      const unit = Math.max(1, Math.min(W, H));
      const inset = Math.min(15, unit * 0.08);
      const inset2 = Math.min(11, unit * 0.06);
      const corner1 = Math.min(14, unit * 0.08);
      const corner2 = Math.min(8, unit * 0.05);
      const dotInset = Math.min(30, unit * 0.16);
      const hasRoundRect = typeof ctx.roundRect === 'function';
      const strokeRect = (x, y, w, h, r, color, lw) => {
        ctx.beginPath();
        const safeW = Math.max(0, w);
        const safeH = Math.max(0, h);
        const safeR = Math.max(0, Math.min(r, safeW / 2, safeH / 2));
        if (hasRoundRect) ctx.roundRect(x, y, safeW, safeH, safeR);
        else ctx.rect(x, y, safeW, safeH);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      strokeRect(inset, inset, W - inset * 2, H - inset * 2, corner1, 'rgba(240, 198, 130, 0.26)', 2.4);
      strokeRect(inset + inset2, inset + inset2, W - (inset + inset2) * 2, H - (inset + inset2) * 2, corner2, 'rgba(240, 198, 130, 0.08)', 1.3);

      [[inset + dotInset, inset + dotInset], [W - inset - dotInset, inset + dotInset], [inset + dotInset, H - inset - dotInset], [W - inset - dotInset, H - inset - dotInset]].forEach(([x, y]) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = 'rgba(255, 210, 146, 0.34)';
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      });

      const base = Math.max(0, Math.min(W, H));
      const R0 = base * 0.385;

      const glowOuter = Math.max(0, R0 * 1.22);
      const glowInner = Math.max(0, Math.min(20, glowOuter));
      const glow = ctx.createRadialGradient(cx, cy, glowInner, cx, cy, glowOuter);
      glow.addColorStop(0, 'rgba(255, 168, 92, 0.17)');
      glow.addColorStop(0.55, 'rgba(215, 112, 62, 0.07)');
      glow.addColorStop(1, 'rgba(215, 112, 62, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(0, R0 * 1.22), 0, TAU);
      ctx.fill();

      const ring = (radius, lw, alpha) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TAU);
        ctx.strokeStyle = `rgba(255, 208, 148, ${alpha})`;
        ctx.lineWidth = lw;
        ctx.stroke();
      };

      ring(R0 * 1.03, 1.5, 0.18);
      ring(R0 * 0.955, 2.2, 0.34);
      ring(R0 * 0.895, 1.4, 0.2);
      ring(R0 * 0.68, 1.4, 0.14);

      ctx.save();
      ctx.setLineDash([3, 10]);
      ctx.lineCap = 'round';
      ring(R0 * 0.985, 2, 0.28);
      ctx.restore();

      const polyR = R0 * 1.04;
      const rot = -Math.PI / 2 + Math.PI / 20;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = rot + (i / 20) * TAU;
        const x = cx + Math.cos(a) * polyR;
        const y = cy + Math.sin(a) * polyR;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255, 208, 148, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let i = 0; i < 20; i++) {
        const a = rot + (i / 20) * TAU;
        const x = cx + Math.cos(a) * polyR;
        const y = cy + Math.sin(a) * polyR;
        ctx.fillStyle = 'rgba(255, 216, 160, 0.42)';
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, TAU);
        ctx.fill();
      }

      for (let i = 0; i < 80; i++) {
        const major = i % 4 === 0;
        const a = (i / 80) * TAU;
        const r1 = R0 * 0.955;
        const r2 = major ? R0 * 1.02 : R0 * 0.99;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.strokeStyle = major ? 'rgba(255, 214, 158, 0.5)' : 'rgba(255, 208, 148, 0.2)';
        ctx.lineWidth = major ? 2.5 : 1.3;
        ctx.stroke();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    }
  }

  MatTextureFactory.FRAME_LIFT = FRAME_LIFT;
  MatTextureFactory.TILT = TILT;
  MatTextureFactory.COS_T = COS_T;
  MatTextureFactory.SIN_T = SIN_T;
  MatTextureFactory.WALL_H = WALL_H;
  Arcana.MatTextureFactory = MatTextureFactory;
})(window);

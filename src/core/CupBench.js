/*
 * Arcana Dice Tray – cup mode "Ablage" (bench) layout beside the tray.
 * DOM-free geometry/placement helper so held dice are unambiguously outside
 * the playfield and testable in Node.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const MAX_SLOTS = 10;
  const GAP = 0.12;
  const WIDTH = 1.50;
  const PAD = 0.08;
  const WALL_T = 0.24;
  const SURFACE_Y = 0.05;
  const CUP_RADIUS_TOP = 0.72;
  const CUP_RADIUS_BOTTOM = 0.54;
  const CUP_GAP = 0.12;
  // Outer handle extent to the left of the cup center.
  const CUP_LEFT_EXTENT = 1.024;
  // Extra room left of the parked cup so dragging/shaking can swing left.
  const CUP_SLACK = 0.26;
  const CUP_STRIP_WIDTH = CUP_GAP + CUP_RADIUS_TOP + CUP_LEFT_EXTENT + CUP_SLACK;
  const BENCH_STRIP_WIDTH = GAP + WIDTH;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  class CupBench {
    static MAX_SLOTS = MAX_SLOTS;
    static GAP = GAP;
    static WIDTH = WIDTH;
    static PAD = PAD;
    static WALL_T = WALL_T;
    static SURFACE_Y = SURFACE_Y;
    static CUP_RADIUS_TOP = CUP_RADIUS_TOP;
    static CUP_RADIUS_BOTTOM = CUP_RADIUS_BOTTOM;
    static CUP_GAP = CUP_GAP;
    static CUP_LEFT_EXTENT = CUP_LEFT_EXTENT;
    static CUP_SLACK = CUP_SLACK;
    static CUP_STRIP_WIDTH = CUP_STRIP_WIDTH;
    static BENCH_STRIP_WIDTH = BENCH_STRIP_WIDTH;

    static cupCenterX(bounds) {
      return -(bounds.x + WALL_T + CUP_GAP + CUP_RADIUS_TOP);
    }

    static cupCenterZ() {
      return 0;
    }

    static cupRightEdge(bounds) {
      return CupBench.cupCenterX(bounds) + CUP_RADIUS_TOP;
    }

    static cupLeftEdge(bounds) {
      return CupBench.cupCenterX(bounds) - CUP_LEFT_EXTENT;
    }

    static isCupOutsideTray(bounds, pos) {
      const right = pos && Number.isFinite(pos.x) ? pos.x + CUP_RADIUS_TOP : CupBench.cupRightEdge(bounds);
      return right <= -(bounds.x + WALL_T) - CUP_GAP + 1e-6;
    }

    static left(bounds) {
      return bounds.x + WALL_T + GAP;
    }

    static right(bounds) {
      return CupBench.left(bounds) + WIDTH;
    }

    static centerX(bounds) {
      return CupBench.left(bounds) + WIDTH / 2;
    }

    static zMin(bounds) {
      return -bounds.z + 0.10;
    }

    static zMax(bounds) {
      return bounds.z - 0.10;
    }

    static layout(bounds, count) {
      const n = Math.max(0, Math.min(MAX_SLOTS, Math.floor(Number(count) || 0)));
      const left = CupBench.left(bounds);
      const right = CupBench.right(bounds);
      const zMin = CupBench.zMin(bounds);
      const zMax = CupBench.zMax(bounds);
      if (!n) {
        return { count: 0, cols: 0, rows: 0, left, right, zMin, zMax, cellW: 0, cellH: 0, positions: [] };
      }
      const cols = n <= 5 ? 1 : 2;
      const rows = Math.ceil(n / cols);
      const usableW = Math.max(0.1, WIDTH - PAD * 2);
      const usableH = Math.max(0.1, (zMax - zMin) - PAD * 2);
      const cellW = usableW / cols;
      const cellH = usableH / rows;
      const cx = CupBench.centerX(bounds);
      const cz = 0;
      const positions = [];
      for (let k = 0; k < n; k++) {
        const col = Math.floor(k / rows);
        const row = k % rows;
        positions.push({
          x: cx + (col - (cols - 1) / 2) * cellW,
          z: cz + (row - (rows - 1) / 2) * cellH
        });
      }
      return { count: n, cols, rows, left, right, zMin, zMax, cellW, cellH, positions };
    }

    static slotFor(bounds, slotIndex, count) {
      const l = CupBench.layout(bounds, count);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= l.positions.length) return null;
      return l.positions[slotIndex];
    }

    static heldPositions(bounds, heldFlags) {
      const indices = [];
      if (Array.isArray(heldFlags)) {
        heldFlags.forEach((v, i) => { if (v) indices.push(i); });
      }
      const l = CupBench.layout(bounds, indices.length);
      return indices.map((dieIndex, k) => ({
        dieIndex,
        x: l.positions[k].x,
        z: l.positions[k].z
      }));
    }

    static cupParking(bounds) {
    const stripWidth = CUP_STRIP_WIDTH;
    return {
      centerX: CupBench.cupCenterX(bounds),
      rightEdge: CupBench.cupRightEdge(bounds),
      leftEdge: CupBench.cupLeftEdge(bounds),
      stripWidth,
      slack: CUP_SLACK
    };
  }

  static isOutsidePlayArea(pos, bounds) {
      return !!pos && pos.x > bounds.x + WALL_T;
    }

    static scaleFor(hitRadius, layout, maxScale) {
      if (!layout || !layout.count) return 0.58;
      const cellMin = Math.min(layout.cellW, layout.cellH);
      const footprint = Math.max(0.5, (Number(hitRadius) || 0.55) * 2);
      const fit = cellMin * 0.92 / footprint;
      return clamp(fit, 0.34, maxScale == null ? 0.62 : maxScale);
    }
  }

  Arcana.CupBench = CupBench;
})(window);

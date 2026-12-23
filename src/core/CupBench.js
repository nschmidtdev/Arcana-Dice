/*
 * Arcana Dice Tray – cup mode "Ablage" (bench) layout beside the tray and the
 * parked cup position left of the tray. DOM-free geometry helper, testable in Node.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const MAX_SLOTS = 10;
  const GAP = 0.12;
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

  // Largest die footprint extent at scale 1.0 (measured across all die types
  // and rest orientations; W100 is the worst case at ~1.44 world units).
  const DIE_EXTENT = 1.44;
  const CELL_GAP = 0.10;
  const BENCH_SCALE_FULL = 1.05;
  const BENCH_SCALE_EMBED = 0.90;
  const BENCH_MIN_SCALE = 0.75;
  const BENCH_MAX_SCALE = 1.10;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function clampScale(scale) {
    const minScale = Math.max(BENCH_MIN_SCALE, (Arcana.Rules && Number(Arcana.Rules.CUP_TRAY_DIE_SCALE)) || 0.75);
    return clamp(Number(scale) || BENCH_SCALE_FULL, minScale, BENCH_MAX_SCALE);
  }

  function metricsFor(scale) {
    const s = clampScale(scale);
    const cellSize = DIE_EXTENT * s + CELL_GAP;
    const width = 2 * cellSize + PAD * 2;
    const height = 5 * cellSize + PAD * 2;
    return {
      scale: s,
      cellSize,
      footprint: DIE_EXTENT * s,
      width,
      height,
      cols: 2,
      rows: 5
    };
  }

  const BENCH_STRIP_WIDTH = GAP + metricsFor(BENCH_SCALE_FULL).width;

  class CupBench {
    static MAX_SLOTS = MAX_SLOTS;
    static GAP = GAP;
    static PAD = PAD;
    static WIDTH = metricsFor(BENCH_SCALE_FULL).width;
    static WALL_T = WALL_T;
    static SURFACE_Y = SURFACE_Y;
    static CUP_RADIUS_TOP = CUP_RADIUS_TOP;
    static CUP_RADIUS_BOTTOM = CUP_RADIUS_BOTTOM;
    static CUP_GAP = CUP_GAP;
    static CUP_LEFT_EXTENT = CUP_LEFT_EXTENT;
    static CUP_SLACK = CUP_SLACK;
    static CUP_STRIP_WIDTH = CUP_STRIP_WIDTH;
    static BENCH_STRIP_WIDTH = BENCH_STRIP_WIDTH;
    static DIE_EXTENT = DIE_EXTENT;
    static CELL_GAP = CELL_GAP;
    static BENCH_SCALE_FULL = BENCH_SCALE_FULL;
    static BENCH_SCALE_EMBED = BENCH_SCALE_EMBED;
    static BENCH_MIN_SCALE = BENCH_MIN_SCALE;
    static BENCH_MAX_SCALE = BENCH_MAX_SCALE;

    static defaultScale(embed) {
      const isEmbed = embed == null
        ? !!(Arcana.Rules && Arcana.Rules.EMBED)
        : !!embed;
      return clampScale(isEmbed ? BENCH_SCALE_EMBED : BENCH_SCALE_FULL);
    }

    static metrics(scale) {
      return metricsFor(scale == null ? CupBench.defaultScale() : scale);
    }

    static stripWidth(embed) {
      return GAP + metricsFor(CupBench.defaultScale(embed)).width;
    }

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
      return CupBench.left(bounds) + metricsFor(CupBench.defaultScale()).width;
    }

    static centerX(bounds) {
      return CupBench.left(bounds) + metricsFor(CupBench.defaultScale()).width / 2;
    }

    static zMin() {
      return -metricsFor(CupBench.defaultScale()).height / 2;
    }

    static zMax() {
      return metricsFor(CupBench.defaultScale()).height / 2;
    }

    static layout(bounds, count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const scale = opts.scale != null
        ? clampScale(opts.scale)
        : CupBench.defaultScale(opts.embed);
      const m = metricsFor(scale);
      const left = bounds.x + WALL_T + GAP;
      const right = left + m.width;
      const zMin = -m.height / 2;
      const zMax = m.height / 2;
      const n = Math.max(0, Math.min(MAX_SLOTS, Math.floor(Number(count) || 0)));
      if (!n) {
        return {
          count: 0, cols: 0, rows: 0, left, right, zMin, zMax,
          cellW: m.cellSize, cellH: m.cellSize, cellSize: m.cellSize,
          scale: m.scale, metrics: m, positions: []
        };
      }
      const cols = n <= 5 ? 1 : 2;
      const rows = Math.ceil(n / cols);
      const cell = m.cellSize;
      const cx = left + m.width / 2;
      const positions = [];
      for (let k = 0; k < n; k++) {
        const col = Math.floor(k / rows);
        const row = k % rows;
        positions.push({
          x: cx + (col - (cols - 1) / 2) * cell,
          z: (row - (rows - 1) / 2) * cell
        });
      }
      return {
        count: n, cols, rows, left, right, zMin, zMax,
        cellW: cell, cellH: cell, cellSize: cell,
        scale: m.scale, metrics: m, positions
      };
    }

    static slotFor(bounds, slotIndex, count, options) {
      const l = CupBench.layout(bounds, count, options);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= l.positions.length) return null;
      return l.positions[slotIndex];
    }

    static heldPositions(bounds, heldFlags, options) {
      const indices = [];
      if (Array.isArray(heldFlags)) {
        heldFlags.forEach((v, i) => { if (v) indices.push(i); });
      }
      const l = CupBench.layout(bounds, indices.length, options);
      return indices.map((dieIndex, k) => ({
        dieIndex,
        x: l.positions[k].x,
        z: l.positions[k].z
      }));
    }

    static cupParking(bounds) {
      return {
        centerX: CupBench.cupCenterX(bounds),
        rightEdge: CupBench.cupRightEdge(bounds),
        leftEdge: CupBench.cupLeftEdge(bounds),
        stripWidth: CUP_STRIP_WIDTH,
        slack: CUP_SLACK
      };
    }

    static isOutsidePlayArea(pos, bounds) {
      return !!pos && pos.x > bounds.x + WALL_T;
    }

    static scaleFor(hitRadius, layout, maxScale) {
      const base = layout && Number.isFinite(layout.scale)
        ? layout.scale
        : CupBench.defaultScale();
      const minScale = Math.max(BENCH_MIN_SCALE, (Arcana.Rules && Number(Arcana.Rules.CUP_TRAY_DIE_SCALE)) || 0.75);
      const cap = maxScale == null ? BENCH_MAX_SCALE : Math.max(minScale, maxScale);
      return clamp(base, minScale, cap);
    }
  }

  Arcana.CupBench = CupBench;
})(window);

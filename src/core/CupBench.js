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
  const BENCH_SCALE_MOBILE = 0.90;
  const BENCH_MIN_SCALE = 0.75;
  const BENCH_MAX_SCALE = 1.10;
  const MOBILE_MAX_WIDTH = 560;
  const MOBILE_COLS = 5;
  const MOBILE_ROWS = 2;
  const MOBILE_GAP_X = 0.16;
  const MOBILE_GAP_Z = 0.18;
  const MOBILE_INSET = 0.12;
  const MOBILE_SIDE_MARGIN = 0.10;
  const MOBILE_MARGIN_Y = 0.12;
  const CUP_HEIGHT = 1.04;
  const WALL_H = 0.04;
  const COS_TILT = Math.cos(17 * Math.PI / 180);
  const SIN_TILT = Math.sin(17 * Math.PI / 180);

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
    static BENCH_SCALE_MOBILE = BENCH_SCALE_MOBILE;
    static BENCH_MIN_SCALE = BENCH_MIN_SCALE;
    static BENCH_MAX_SCALE = BENCH_MAX_SCALE;
    static MOBILE_MAX_WIDTH = MOBILE_MAX_WIDTH;
    static MOBILE_COLS = MOBILE_COLS;
    static MOBILE_ROWS = MOBILE_ROWS;
    static MOBILE_GAP_X = MOBILE_GAP_X;
    static MOBILE_GAP_Z = MOBILE_GAP_Z;
    static MOBILE_INSET = MOBILE_INSET;

    static isMobileDockViewport(width, height, embed) {
      if (embed) return false;
      const w = Number(width);
      const h = Number(height);
      return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 &&
        w <= MOBILE_MAX_WIDTH && h > w;
    }

    static isDockAboveViewport(embed) {
      return !embed;
    }

    /**
     * Bench scale for the dock-above layout:
     * narrow portrait mobile -> 0.90, desktop/landscape -> 1.05, embed -> null
     * (embed keeps the 3-zone layout with its own 0.90 scale).
     */
    static dockScaleFor(width, height, embed) {
      if (embed) return null;
      return CupBench.isMobileDockViewport(width, height, false)
        ? BENCH_SCALE_MOBILE
        : BENCH_SCALE_FULL;
    }

    static mobileMetrics(scale) {
      const s = clampScale(scale == null ? BENCH_SCALE_MOBILE : scale);
      const cellSize = DIE_EXTENT * s + CELL_GAP;
      const width = MOBILE_COLS * cellSize + PAD * 2;
      const height = MOBILE_ROWS * cellSize + PAD * 2;
      return {
        scale: s,
        cellSize,
        footprint: DIE_EXTENT * s,
        width,
        height,
        cols: MOBILE_COLS,
        rows: MOBILE_ROWS
      };
    }

    static mobileDock(bounds, scale) {
      const m = CupBench.mobileMetrics(scale);
      const outerLeft = -(bounds.x + WALL_T);
      const outerRight = bounds.x + WALL_T;
      const benchRight = outerRight - MOBILE_INSET;
      const benchLeft = benchRight - m.width;
      const benchZMax = -(bounds.z + WALL_T + MOBILE_GAP_Z);
      const benchZMin = benchZMax - m.height;
      const benchCenterX = (benchLeft + benchRight) / 2;
      const benchCenterZ = (benchZMin + benchZMax) / 2;
      const cupLeft = outerLeft + MOBILE_INSET;
      const cupX = cupLeft + CUP_LEFT_EXTENT;
      const cupZ = benchCenterZ;
      return {
        scale: m.scale,
        metrics: m,
        bench: {
          left: benchLeft,
          right: benchRight,
          zMin: benchZMin,
          zMax: benchZMax,
          centerX: benchCenterX,
          centerZ: benchCenterZ
        },
        cup: {
          x: cupX,
          z: cupZ,
          left: cupLeft,
          right: cupX + CUP_RADIUS_TOP,
          radius: CUP_RADIUS_TOP,
          leftExtent: CUP_LEFT_EXTENT
        }
      };
    }

    static mobileLayout(bounds, count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const scale = opts.scale != null ? clampScale(opts.scale) : BENCH_SCALE_MOBILE;
      const dock = CupBench.mobileDock(bounds, scale);
      const m = dock.metrics;
      const n = Math.max(0, Math.min(MAX_SLOTS, Math.floor(Number(count) || 0)));
      const cell = m.cellSize;
      const positions = [];
      for (let k = 0; k < n; k++) {
        const col = k % MOBILE_COLS;
        const row = Math.floor(k / MOBILE_COLS);
        positions.push({
          x: dock.bench.centerX + (col - (MOBILE_COLS - 1) / 2) * cell,
          z: dock.bench.centerZ + (row - (MOBILE_ROWS - 1) / 2) * cell
        });
      }
      return {
        mobile: true,
        count: n,
        cols: MOBILE_COLS,
        rows: MOBILE_ROWS,
        left: dock.bench.left,
        right: dock.bench.right,
        zMin: dock.bench.zMin,
        zMax: dock.bench.zMax,
        cellW: cell,
        cellH: cell,
        cellSize: cell,
        scale: m.scale,
        metrics: m,
        positions,
        cup: dock.cup,
        bench: dock.bench
      };
    }

    /**
     * Pure camera/tray fit for the narrow-portrait mobile dock layout:
     * cup upper-left, 5x2 bench upper-right, tray below maximized in width.
     * Returns metric-compatible tray bounds plus asymmetric camera frustum.
     */
    static mobileStageFit(aspect, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const aspectN = Number(aspect);
      const safeAspect = Number.isFinite(aspectN) && aspectN > 0.15 ? aspectN : 0.65;
      const scale = opts.scale != null ? clampScale(opts.scale) : BENCH_SCALE_MOBILE;
      const m = CupBench.mobileMetrics(scale);
      const cupWidth = CUP_LEFT_EXTENT + CUP_RADIUS_TOP;
      const requiredTrayWidth = 2 * MOBILE_INSET + cupWidth + MOBILE_GAP_X + m.width;
      const halfW = requiredTrayWidth / 2 + MOBILE_SIDE_MARGIN;
      const Wx = halfW - MOBILE_SIDE_MARGIN - WALL_T;
      const viewHeight = (2 * halfW) / safeAspect;
      const topExtra = Math.max(
        WALL_T * COS_TILT + WALL_H * SIN_TILT,
        (WALL_T + MOBILE_GAP_Z + m.height) * COS_TILT + SURFACE_Y * SIN_TILT,
        (WALL_T + MOBILE_GAP_Z + m.height / 2 + CUP_RADIUS_TOP) * COS_TILT + CUP_HEIGHT * SIN_TILT
      );
      const bottomExtra = WALL_T * COS_TILT;
      const Wz = (viewHeight - topExtra - bottomExtra - 2 * MOBILE_MARGIN_Y) / (2 * COS_TILT);
      const top = Wz * COS_TILT + topExtra + MOBILE_MARGIN_Y;
      const bottom = Wz * COS_TILT + bottomExtra + MOBILE_MARGIN_Y;
      const bounds = { x: Wx, z: Wz };
      return {
        mobile: true,
        aspect: safeAspect,
        scale,
        Wx,
        Wz,
        bounds,
        halfW,
        centerX: 0,
        left: -halfW,
        right: halfW,
        top,
        bottom,
        viewHeight: top + bottom,
        requiredTrayWidth,
        dock: CupBench.mobileDock(bounds, scale),
        trayOuter: {
          left: -(Wx + WALL_T),
          right: Wx + WALL_T,
          top: -(Wz + WALL_T),
          bottom: Wz + WALL_T
        }
      };
    }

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

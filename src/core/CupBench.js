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

  // Measured die footprint extents at scale 1.0 (largest bounding-box extent
  // across rest orientations). The bench cell only needs to fit the largest
  // die type that is actually in the cup pool; d100 remains the worst case.
  const DIE_EXTENTS = {
    d4: 1.167,
    d6: 0.808,
    d8: 1.012,
    d10: 1.110,
    d12: 1.139,
    d20: 1.218,
    d100: 1.440
  };
  const DIE_EXTENT = 1.44;
  const BENCH_COLS = 5;
  const CELL_GAP = 0.10;
  const BENCH_SCALE_FULL = 1.05;
  const BENCH_SCALE_EMBED = 0.90;
  const BENCH_SCALE_MOBILE = 0.90;
  const BENCH_MIN_SCALE = 0.75;
  const BENCH_MAX_SCALE = 1.10;
  const MOBILE_MAX_WIDTH = 560;
  const MOBILE_COLS = BENCH_COLS;
  const MOBILE_ROWS = 2;
  const MOBILE_GAP_X = 0.16;
  const MOBILE_GAP_Z = 0.18;
  const MOBILE_INSET = 0.12;
  const MOBILE_SIDE_MARGIN = 0.10;
  const MOBILE_MARGIN_Y = 0.12;
  // Minimum world-space tray dimensions for the dock-above fit. Wide viewports
  // zoom out (larger halfW/Wx) instead of letting Wz collapse to zero/negative.
  const MIN_WX = 1.55;
  const MIN_WZ = 1.90;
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

  function normalizeDieType(raw) {
    const Rules = Arcana.Rules;
    if (Rules && typeof Rules.normalizeDieType === 'function') {
      const t = Rules.normalizeDieType(raw);
      if (t) return t;
    }
    const s = String(raw == null ? '' : raw).toLowerCase().trim().replace(/^w/, 'd');
    return DIE_EXTENTS[s] ? s : null;
  }

  function typesFromCounts(counts) {
    if (!counts || typeof counts !== 'object') return [];
    const sums = {};
    Object.keys(counts).forEach((rawKey) => {
      const key = normalizeDieType(rawKey);
      const n = Number(counts[rawKey]);
      if (!key || !Number.isFinite(n) || n <= 0) return;
      sums[key] = (sums[key] || 0) + Math.floor(n);
    });
    const order = (Arcana.Rules && Arcana.Rules.DICE_ORDER) || Object.keys(DIE_EXTENTS);
    const out = [];
    order.forEach((rawType) => {
      const type = normalizeDieType(rawType);
      if (!type || !sums[type]) return;
      const n = Math.min(MAX_SLOTS, sums[type]);
      for (let i = 0; i < n; i++) out.push(type);
    });
    Object.keys(sums).forEach((type) => {
      if (order.some((t) => normalizeDieType(t) === type)) return;
      const n = Math.min(MAX_SLOTS, sums[type]);
      for (let i = 0; i < n; i++) out.push(type);
    });
    return out.slice(0, MAX_SLOTS);
  }

  function typesFromInput(input) {
    if (input == null) return [];
    if (Array.isArray(input)) {
      const out = [];
      input.forEach((raw) => {
        const type = normalizeDieType(raw);
        if (type) out.push(type);
      });
      return out.slice(0, MAX_SLOTS);
    }
    if (typeof input === 'string') {
      const direct = normalizeDieType(input);
      if (direct) return [direct];
      const Rules = Arcana.Rules;
      if (Rules && typeof Rules.parsePoolSpec === 'function') {
        const counts = Rules.parsePoolSpec(input);
        if (counts) return typesFromCounts(counts);
      }
      return [];
    }
    if (typeof input === 'object') return typesFromCounts(input);
    return [];
  }

  function maxExtentForTypes(types) {
    if (!types || !types.length) return DIE_EXTENT;
    let max = 0;
    types.forEach((raw) => {
      const type = normalizeDieType(raw);
      if (!type) return;
      max = Math.max(max, DIE_EXTENTS[type] || DIE_EXTENT);
    });
    return max > 0 ? max : DIE_EXTENT;
  }

  /**
   * Resolve bench geometry input. `count` is authoritative when given; the
   * options may carry `types` (array), `pool`/`dice` (counts, spec string or
   * type array), `dieType`, or an explicit `extent`. Slot count always follows
   * the actual cup pool count, never a fixed 10-slot raster.
   */
  function resolveSpec(count, options) {
    const opts = options && typeof options === 'object' ? options : {};
    let source = null;
    if (Object.prototype.hasOwnProperty.call(opts, 'types')) source = opts.types;
    else if (Object.prototype.hasOwnProperty.call(opts, 'diceTypes')) source = opts.diceTypes;
    else if (Object.prototype.hasOwnProperty.call(opts, 'pool')) source = opts.pool;
    else if (Object.prototype.hasOwnProperty.call(opts, 'dice')) source = opts.dice;
    else if (Object.prototype.hasOwnProperty.call(opts, 'dieType')) source = opts.dieType;

    const types = typesFromInput(source);
    let n;
    if (count !== undefined && count !== null && Number.isFinite(Number(count))) {
      n = Math.floor(Number(count));
    } else if (opts.count !== undefined && opts.count !== null && Number.isFinite(Number(opts.count))) {
      n = Math.floor(Number(opts.count));
    } else {
      n = types.length || MAX_SLOTS;
    }
    n = Math.max(0, Math.min(MAX_SLOTS, n));

    let extent = null;
    if (opts.extent !== undefined && opts.extent !== null && Number.isFinite(Number(opts.extent)) && Number(opts.extent) > 0) {
      extent = Number(opts.extent);
    } else if (opts.maxExtent !== undefined && opts.maxExtent !== null && Number.isFinite(Number(opts.maxExtent)) && Number(opts.maxExtent) > 0) {
      extent = Number(opts.maxExtent);
    } else if (types.length) {
      extent = maxExtentForTypes(types);
    } else {
      extent = DIE_EXTENT;
    }

    return { count: n, types, extent };
  }

  function specFromOptions(options, fallbackCount) {
    const opts = options && typeof options === 'object' ? options : {};
    const count = fallbackCount !== undefined && fallbackCount !== null && Number.isFinite(Number(fallbackCount))
      ? fallbackCount
      : (opts.count !== undefined && opts.count !== null ? opts.count : null);
    return resolveSpec(count, opts);
  }

  /**
   * Horizontal bench composition: one row up to 5 slots, two rows from 6
   * slots (5 + remainder). Cell size follows the largest die in the pool.
   */
  function computeMetrics(spec, scale) {
    const s = clampScale(scale);
    const n = spec.count;
    const ext = spec.extent > 0 ? spec.extent : DIE_EXTENT;
    const cols = n <= 0 ? 0 : Math.min(BENCH_COLS, n);
    const rows = n <= 0 ? 0 : (n <= BENCH_COLS ? 1 : Math.ceil(n / BENCH_COLS));
    const footprint = ext * s;
    const cellSize = footprint + CELL_GAP;
    const width = cols * cellSize + PAD * 2;
    const height = rows * cellSize + PAD * 2;
    return {
      scale: s,
      extent: ext,
      cellSize,
      footprint,
      width,
      height,
      cols,
      rows,
      count: n,
      slots: n
    };
  }

  function positionsFor(centerX, centerZ, metrics) {
    const n = metrics.count;
    if (!n) return [];
    const cell = metrics.cellSize;
    const positions = [];
    for (let k = 0; k < n; k++) {
      const row = k < BENCH_COLS ? 0 : 1;
      const rowStart = row * BENCH_COLS;
      const rowLen = Math.min(BENCH_COLS, n - rowStart);
      const col = k - rowStart;
      positions.push({
        x: centerX + (col - (rowLen - 1) / 2) * cell,
        z: centerZ + (row - (metrics.rows - 1) / 2) * cell
      });
    }
    return positions;
  }

  function defaultScaleFor(embed) {
    const isEmbed = embed == null
      ? !!(Arcana.Rules && Arcana.Rules.EMBED)
      : !!embed;
    return clampScale(isEmbed ? BENCH_SCALE_EMBED : BENCH_SCALE_FULL);
  }

  function metricsFor(scale, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const s = scale == null ? defaultScaleFor(opts.embed) : clampScale(scale);
    return computeMetrics(specFromOptions(opts, null), s);
  }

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
    static BENCH_STRIP_WIDTH = GAP + metricsFor(BENCH_SCALE_FULL).width;
    static DIE_EXTENT = DIE_EXTENT;
    static DIE_EXTENTS = DIE_EXTENTS;
    static BENCH_COLS = BENCH_COLS;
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
    static MIN_WX = MIN_WX;
    static MIN_WZ = MIN_WZ;

    static dieExtent(type) {
      const t = normalizeDieType(type);
      return t ? (DIE_EXTENTS[t] || DIE_EXTENT) : DIE_EXTENT;
    }

    static extentForPool(input) {
      const types = typesFromInput(input);
      return types.length ? maxExtentForTypes(types) : DIE_EXTENT;
    }

    static extentFor(input) {
      return CupBench.extentForPool(input);
    }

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

    static mobileMetrics(scaleOrOptions, maybeOptions) {
      let scale = null;
      let opts = {};
      if (scaleOrOptions && typeof scaleOrOptions === 'object') {
        opts = scaleOrOptions;
        scale = opts.scale;
      } else {
        scale = scaleOrOptions;
        opts = maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {};
      }
      const s = scale == null ? (opts.scale != null ? opts.scale : BENCH_SCALE_MOBILE) : scale;
      const spec = specFromOptions(opts, opts.count != null ? opts.count : null);
      return computeMetrics(spec, s);
    }

    static mobileDock(bounds, scaleOrOptions, maybeOptions) {
      let scale = null;
      let opts = {};
      if (scaleOrOptions && typeof scaleOrOptions === 'object') {
        opts = scaleOrOptions;
        scale = opts.scale;
      } else {
        scale = scaleOrOptions;
        opts = maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {};
      }
      const s = scale == null ? (opts.scale != null ? opts.scale : BENCH_SCALE_MOBILE) : scale;
      const spec = specFromOptions(opts, opts.count != null ? opts.count : null);
      const m = computeMetrics(spec, s);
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
      // Center the cup vertically with the bench, but never let a single short
      // bench row push the cup past the bench's lower edge toward the tray.
      const cupZ = benchZMax - Math.max(m.height / 2, CUP_RADIUS_TOP);
      return {
        scale: m.scale,
        metrics: m,
        spec: { count: spec.count, types: spec.types, extent: spec.extent },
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
      const spec = specFromOptions(opts, count);
      const m = computeMetrics(spec, scale);
      const dock = CupBench.mobileDock(bounds, scale, { count: spec.count, extent: spec.extent });
      const positions = positionsFor(dock.bench.centerX, dock.bench.centerZ, m);
      return {
        mobile: true,
        count: spec.count,
        cols: m.cols,
        rows: m.rows,
        left: dock.bench.left,
        right: dock.bench.right,
        zMin: dock.bench.zMin,
        zMax: dock.bench.zMax,
        cellW: m.cellSize,
        cellH: m.cellSize,
        cellSize: m.cellSize,
        footprint: m.footprint,
        extent: m.extent,
        width: m.width,
        height: m.height,
        scale: m.scale,
        metrics: m,
        positions,
        cup: dock.cup,
        bench: dock.bench,
        types: spec.types
      };
    }

    /**
     * Pure camera/tray fit for the dock-above layout (desktop + narrow portrait):
     * cup upper-left, dynamic bench upper-right, tray below maximized in width.
     * Returns metric-compatible tray bounds plus asymmetric camera frustum.
     */
    static mobileStageFit(aspect, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const aspectN = Number(aspect);
      const safeAspect = Number.isFinite(aspectN) && aspectN > 0.15 ? aspectN : 0.65;
      const scale = opts.scale != null ? clampScale(opts.scale) : BENCH_SCALE_MOBILE;
      const spec = specFromOptions(opts, opts.count != null ? opts.count : null);
      const m = computeMetrics(spec, scale);
      const cupWidth = CUP_LEFT_EXTENT + CUP_RADIUS_TOP;
      const requiredTrayWidth = 2 * MOBILE_INSET + cupWidth + MOBILE_GAP_X + m.width;
      const cupDockOffset = Math.max(m.height / 2, CUP_RADIUS_TOP);
      const topExtra = Math.max(
        WALL_T * COS_TILT + WALL_H * SIN_TILT,
        (WALL_T + MOBILE_GAP_Z + m.height) * COS_TILT + SURFACE_Y * SIN_TILT,
        (WALL_T + MOBILE_GAP_Z + cupDockOffset + CUP_RADIUS_TOP) * COS_TILT + CUP_HEIGHT * SIN_TILT
      );
      const bottomExtra = WALL_T * COS_TILT;
      const requiredViewHeight = topExtra + bottomExtra + 2 * MOBILE_MARGIN_Y + 2 * COS_TILT * MIN_WZ;
      // Keep the dock width/tray minimum and give tall dock+minimum tray enough
      // vertical view height for the viewport aspect. Wide viewports therefore
      // widen the tray instead of collapsing Wz.
      const halfW = Math.max(
        requiredTrayWidth / 2 + MOBILE_SIDE_MARGIN,
        MIN_WX + MOBILE_SIDE_MARGIN + WALL_T,
        (requiredViewHeight * safeAspect) / 2
      );
      const Wx = halfW - MOBILE_SIDE_MARGIN - WALL_T;
      const viewHeight = (2 * halfW) / safeAspect;
      const Wz = (viewHeight - topExtra - bottomExtra - 2 * MOBILE_MARGIN_Y) / (2 * COS_TILT);
      const top = Wz * COS_TILT + topExtra + MOBILE_MARGIN_Y;
      const bottom = Wz * COS_TILT + bottomExtra + MOBILE_MARGIN_Y;
      const bounds = { x: Wx, z: Wz };
      const dockOpts = { count: spec.count, extent: spec.extent };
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
        benchCount: spec.count,
        benchExtent: spec.extent,
        dock: CupBench.mobileDock(bounds, scale, dockOpts),
        trayOuter: {
          left: -(Wx + WALL_T),
          right: Wx + WALL_T,
          top: -(Wz + WALL_T),
          bottom: Wz + WALL_T
        }
      };
    }

    static defaultScale(embed) {
      return defaultScaleFor(embed);
    }

    static metrics(scaleOrOptions, maybeOptions) {
      let scale = null;
      let opts = {};
      if (scaleOrOptions && typeof scaleOrOptions === 'object') {
        opts = scaleOrOptions;
        scale = opts.scale;
      } else {
        scale = scaleOrOptions;
        opts = maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {};
      }
      const s = scale == null ? (opts.scale != null ? opts.scale : CupBench.defaultScale(opts.embed)) : scale;
      return metricsFor(s, opts);
    }

    static metricsForCount(count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const scale = opts.scale != null ? opts.scale : CupBench.defaultScale(opts.embed);
      return computeMetrics(specFromOptions(opts, count), scale);
    }

    static stripWidth(embed, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const isEmbed = embed == null ? opts.embed : embed;
      const scale = opts.scale != null ? opts.scale : CupBench.defaultScale(isEmbed);
      const spec = specFromOptions(opts, opts.count != null ? opts.count : null);
      return GAP + computeMetrics(spec, scale).width;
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

    static right(bounds, count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const spec = specFromOptions(opts, count != null ? count : null);
      const m = computeMetrics(spec, CupBench.defaultScale(opts.embed));
      return CupBench.left(bounds) + m.width;
    }

    static centerX(bounds, count, options) {
      return (CupBench.left(bounds) + CupBench.right(bounds, count, options)) / 2;
    }

    static zMin(count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const spec = specFromOptions(opts, count != null ? count : null);
      const m = computeMetrics(spec, CupBench.defaultScale(opts.embed));
      return -m.height / 2;
    }

    static zMax(count, options) {
      return -CupBench.zMin(count, options);
    }

    static layout(bounds, count, options) {
      const opts = options && typeof options === 'object' ? options : {};
      const scale = opts.scale != null
        ? clampScale(opts.scale)
        : CupBench.defaultScale(opts.embed);
      const spec = specFromOptions(opts, count);
      const m = computeMetrics(spec, scale);
      const left = bounds.x + WALL_T + GAP;
      const right = left + m.width;
      const zMin = -m.height / 2;
      const zMax = m.height / 2;
      const cx = left + m.width / 2;
      const positions = positionsFor(cx, 0, m);
      return {
        mobile: false,
        count: spec.count,
        cols: m.cols,
        rows: m.rows,
        left,
        right,
        zMin,
        zMax,
        cellW: m.cellSize,
        cellH: m.cellSize,
        cellSize: m.cellSize,
        footprint: m.footprint,
        extent: m.extent,
        width: m.width,
        height: m.height,
        scale: m.scale,
        metrics: m,
        positions,
        types: spec.types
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
      if (!indices.length) return [];
      const total = Array.isArray(heldFlags) ? heldFlags.length : indices.length;
      const l = CupBench.layout(bounds, total, options);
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

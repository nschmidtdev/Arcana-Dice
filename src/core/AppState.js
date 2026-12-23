/*
 * Arcana Dice Tray – persistent application state (stats, history, pool, check config).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { DICE, DICE_ORDER, MAX_POOL, EMBED } = Rules;

  class AppState {
    constructor() {
      this.storageKey = 'arcana-dice-tray-v2';
      this.state = {
        dieType: 'd20',
        uiMode: 'single', // single | custom
        stats: Rules.blankStats(),
        history: Rules.blankHistory(),
        last: Rules.blankLast(),
        custom: Rules.defaultCustom(),
        cup: {
          pool: Object.assign(Rules.blankPool(), Rules.parsePoolSpec('5d6') || {}),
          rolls: 3
        },
        soundOn: true,
        mode: 'idle' // idle | dragging | flying
      };
      // Per-roll D&D-style check configuration (optional): flat bonus, target/DC, label.
      this.checkConfig = { bonus: 0, target: null, label: '' };
      // Compact widget roll button behaviour after a result.
      this.rollUi = { reroll: 'label', exportButton: true };
    }

    poolTypes(pool) {
      return Rules.poolTypes(pool || this.state.custom.pool);
    }

    poolSize(pool) {
      return Rules.poolSize(pool || this.state.custom.pool);
    }

    poolMaxTotal(pool) {
      return Rules.poolMaxTotal(pool || this.state.custom.pool);
    }

    poolExprFromCounts(counts) {
      return Rules.poolExprFromCounts(counts || this.state.custom.pool);
    }

    resetCustomResults() {
      this.state.custom.last = null;
      this.state.custom.history = [];
      this.state.custom.stats = { rolls: 0, sum: 0, best: 0 };
    }

    load() {
      if (EMBED) return;
      try {
        const raw = global.localStorage.getItem(this.storageKey);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (!saved || typeof saved !== 'object') return;
        const state = this.state;

        if (typeof saved.dieType === 'string' && DICE[saved.dieType]) state.dieType = saved.dieType;
        if (typeof saved.soundOn === 'boolean') state.soundOn = saved.soundOn;
        if (saved.uiMode === 'custom' || saved.uiMode === 'single' || saved.uiMode === 'cup') state.uiMode = saved.uiMode;

        DICE_ORDER.forEach((type) => {
          const max = DICE[type].max;
          const st = saved.stats && saved.stats[type];
          if (st && typeof st === 'object') {
            if (Number.isInteger(st.rolls) && st.rolls >= 0) state.stats[type].rolls = st.rolls;
            if (Number.isFinite(st.sum) && st.sum >= 0) state.stats[type].sum = st.sum;
            if (Number.isInteger(st.maxCount) && st.maxCount >= 0) state.stats[type].maxCount = st.maxCount;
            if (Number.isInteger(st.minCount) && st.minCount >= 0) state.stats[type].minCount = st.minCount;
          }
          const hist = saved.history && saved.history[type];
          if (Array.isArray(hist)) {
            state.history[type] = hist.filter((n) => Number.isInteger(n) && n >= 1 && n <= max).slice(0, 12);
          }
          const last = saved.last && saved.last[type];
          if (Number.isInteger(last) && last >= 1 && last <= max) state.last[type] = last;
        });

        const sc = saved.custom;
        if (sc && typeof sc === 'object') {
          const parsedPool = Rules.parsePoolSpec(sc.pool);
          if (parsedPool) state.custom.pool = parsedPool;
          const expected = this.poolTypes(state.custom.pool);
          const last = Rules.validPoolEntry(sc.last, expected);
          state.custom.last = last;
          if (Array.isArray(sc.history)) {
            const hist = [];
            for (const rawEntry of sc.history) {
              const entry = Rules.validPoolEntry(rawEntry, expected);
              if (entry) hist.push(entry);
              if (hist.length >= 12) break;
            }
            state.custom.history = hist;
          }
          if (sc.stats && typeof sc.stats === 'object') {
            const rolls = Number.isInteger(sc.stats.rolls) && sc.stats.rolls >= 0 ? sc.stats.rolls : 0;
            const sum = Number.isFinite(sc.stats.sum) && sc.stats.sum >= 0 ? sc.stats.sum : 0;
            const best = Number.isFinite(sc.stats.best) && sc.stats.best >= 0 ? sc.stats.best : 0;
            state.custom.stats = { rolls, sum, best };
          }
        }

        const scup = saved.cup;
        if (scup && typeof scup === 'object') {
          const parsedCupPool = Rules.parsePoolSpec(scup.pool);
          if (parsedCupPool && Rules.poolSize(parsedCupPool) > 0) state.cup.pool = parsedCupPool;
          const rolls = Number(scup.rolls);
          if (Number.isInteger(rolls) && rolls >= 1 && rolls <= 10) state.cup.rolls = rolls;
        }
      } catch (_) { /* localStorage can be unavailable on file:// – that's fine */ }
    }

    save() {
      if (EMBED) return;
      const state = this.state;
      try {
        global.localStorage.setItem(this.storageKey, JSON.stringify({
          dieType: state.dieType,
          uiMode: state.uiMode,
          soundOn: state.soundOn,
          stats: state.stats,
          history: state.history,
          last: state.last,
          custom: state.custom,
          cup: state.cup
        }));
      } catch (_) { /* ignore */ }
    }
  }

  Arcana.AppState = AppState;
})(window);

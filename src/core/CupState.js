/*
 * Arcana Dice Tray – cup / Kniffel state machine (DOM-free, testable in Node).
 * Owns the pool configuration, roll budget, hold flags and result snapshots.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;

  const MIN_ROLLS = 1;
  const MAX_ROLLS = 10;
  const DEFAULT_ROLLS = 3;
  const DEFAULT_POOL = '5d6';

  class CupState {
    static MIN_ROLLS = MIN_ROLLS;
    static MAX_ROLLS = MAX_ROLLS;
    static DEFAULT_ROLLS = DEFAULT_ROLLS;
    static DEFAULT_POOL = DEFAULT_POOL;

    static validateRolls(raw) {
      if (raw == null) return null;
      let n;
      if (typeof raw === 'number') {
        n = raw;
      } else if (typeof raw === 'string') {
        const s = raw.trim();
        if (!/^\d+$/.test(s)) return null;
        n = Number(s);
      } else {
        return null;
      }
      if (!Number.isInteger(n) || n < MIN_ROLLS || n > MAX_ROLLS) return null;
      return n;
    }

    static validatePool(raw) {
      if (raw == null) return null;
      const counts = Rules.parsePoolSpec(raw);
      if (!counts) return null;
      const size = Rules.poolSize(counts);
      if (size < 1 || size > Rules.MAX_POOL) return null;
      return counts;
    }

    constructor(options) {
      const opts = options && typeof options === 'object' ? options : {};
      const defaults = Rules.parsePoolSpec(DEFAULT_POOL) || Rules.blankPool();
      this.rolls = DEFAULT_ROLLS;
      this.pool = Object.assign(Rules.blankPool(), defaults);
      this.rollsLeft = this.rolls;
      this.rollNumber = 0;
      this.rolling = false;
      this.dice = [];
      this._pendingIndices = null;
      this._lastResult = null;

      const hasConfig = Object.prototype.hasOwnProperty.call(opts, 'dice') ||
        Object.prototype.hasOwnProperty.call(opts, 'pool') ||
        Object.prototype.hasOwnProperty.call(opts, 'rolls');
      if (hasConfig && !this.configure(opts)) {
        throw new TypeError('Ungültige Becher-Konfiguration.');
      } else if (!hasConfig) {
        this._resetDice();
        this.newTurn();
      }
    }

    _resetDice() {
      const types = Rules.poolTypes(this.pool);
      const startValues = this._startValues ? this._startValues.slice() : [];
      this.dice = types.map((type, i) => {
        const start = Rules.DICE[type] ? Rules.DICE[type].start : 1;
        const value = startValues[i] != null && this._validValue(type, startValues[i]) ? startValues[i] : start;
        return { type, value, held: false };
      });
    }

    _validValue(type, value) {
      const cfg = Rules.DICE[type];
      return !!cfg && Number.isInteger(value) && value >= 1 && value <= cfg.max;
    }

    _resetForConfig() {
      this._startValues = null;
      this._pendingIndices = null;
      this.rolling = false;
      this._lastResult = null;
      this._resetDice();
      this.rollsLeft = this.rolls;
      this.rollNumber = 0;
    }

    configure(options) {
      const opts = options && typeof options === 'object' ? options : {};
      let nextRolls = this.rolls;
      let nextPool = this.pool;
      let changed = false;

      if (Object.prototype.hasOwnProperty.call(opts, 'rolls')) {
        const r = CupState.validateRolls(opts.rolls);
        if (r === null) return false;
        nextRolls = r;
        changed = true;
      }
      const diceRaw = Object.prototype.hasOwnProperty.call(opts, 'dice') ? opts.dice
        : (Object.prototype.hasOwnProperty.call(opts, 'pool') ? opts.pool : undefined);
      if (diceRaw !== undefined) {
        const p = CupState.validatePool(diceRaw);
        if (!p) return false;
        nextPool = p;
        changed = true;
      }
      if (!changed) return true;

      this.rolls = nextRolls;
      this.pool = Object.assign(Rules.blankPool(), nextPool);
      this._resetForConfig();
      return true;
    }

    getConfig() {
      return {
        rolls: this.rolls,
        pool: Object.assign({}, this.pool),
        poolExpr: Rules.poolExprFromCounts(this.pool)
      };
    }

    newTurn() {
      this.rollsLeft = this.rolls;
      this.rollNumber = 0;
      this.rolling = false;
      this._pendingIndices = null;
      this._lastResult = null;
      this.dice.forEach((d) => { d.held = false; });
      return this.getState();
    }

    beginRoll() {
      if (this.rolling || this.rollsLeft <= 0) return null;
      this.rolling = true;
      this.rollsLeft -= 1;
      this.rollNumber += 1;
      const indices = [];
      this.dice.forEach((d, i) => { if (!d.held) indices.push(i); });
      this._pendingIndices = indices;
      return {
        indices: indices.slice(),
        rollNumber: this.rollNumber,
        rollsLeft: this.rollsLeft,
        dice: this.getDice()
      };
    }

    _rollbackPending() {
      this.rollsLeft += 1;
      this.rollNumber -= 1;
      this.rolling = false;
      this._pendingIndices = null;
    }

    cancelRoll() {
      if (!this.rolling) return false;
      this._rollbackPending();
      return true;
    }

    finishRoll(values, checkConfig) {
      if (!this.rolling || !Array.isArray(this._pendingIndices)) return null;
      const indices = this._pendingIndices;
      if (!Array.isArray(values) || values.length !== indices.length) {
        this._rollbackPending();
        return null;
      }
      for (let k = 0; k < indices.length; k++) {
        const die = this.dice[indices[k]];
        if (!die || !this._validValue(die.type, values[k])) {
          this._rollbackPending();
          return null;
        }
      }
      for (let k = 0; k < indices.length; k++) {
        this.dice[indices[k]].value = values[k];
      }
      this.rolling = false;
      this._pendingIndices = null;
      const result = this.buildResult(checkConfig);
      this._lastResult = result;
      return result;
    }

    roll(values, checkConfig) {
      const plan = this.beginRoll();
      if (!plan) return null;
      const vals = Array.isArray(values)
        ? values
        : plan.indices.map((i) => Rules.randomRawFor(this.dice[i].type));
      return this.finishRoll(vals, checkConfig);
    }

    _canChangeHold() {
      return !this.rolling && this.rollNumber > 0;
    }

    toggleHold(index) {
      if (!this._canChangeHold()) return false;
      if (!Number.isInteger(index) || index < 0 || index >= this.dice.length) return false;
      this.dice[index].held = !this.dice[index].held;
      return true;
    }

    setHeld(spec) {
      if (!this._canChangeHold() || !Array.isArray(spec)) return false;
      const n = this.dice.length;
      let next;
      if (spec.length === n && spec.every((v) => typeof v === 'boolean')) {
        next = spec.slice();
      } else if (spec.every((v) => Number.isInteger(v) && v >= 0 && v < n)) {
        next = new Array(n).fill(false);
        spec.forEach((i) => { next[i] = true; });
      } else {
        return false;
      }
      this.dice.forEach((d, i) => { d.held = !!next[i]; });
      return true;
    }

    buildResult(checkConfig) {
      const cfg = checkConfig && typeof checkConfig === 'object'
        ? checkConfig
        : { bonus: 0, target: null, label: '' };
      let sum = 0;
      const dice = this.dice.map((d) => {
        sum += d.value;
        return {
          type: d.type,
          label: Rules.DICE[d.type].label,
          value: d.value,
          max: Rules.DICE[d.type].max,
          held: !!d.held
        };
      });
      const values = dice.map((d) => d.value);
      const held = dice.map((d) => d.held);
      const chk = Rules.evaluateCheck(sum, dice, cfg);
      const verdict = Rules.customVerdict({ total: sum, dice });
      return {
        mode: 'cup',
        raw: sum,
        sum,
        bonus: chk.bonus,
        total: chk.total,
        target: chk.target,
        success: chk.success,
        natural20: chk.natural20,
        natural1: chk.natural1,
        checkLabel: cfg.label || '',
        dice,
        values,
        held,
        rolls: this.rolls,
        rollsLeft: this.rollsLeft,
        rollNumber: this.rollNumber,
        verdict: verdict.key,
        title: verdict.title,
        counts: Object.assign({}, this.pool),
        poolExpr: Rules.poolExprFromCounts(this.pool)
      };
    }

    getDice() {
      return this.dice.map((d) => ({ type: d.type, value: d.value, held: !!d.held }));
    }

    getState() {
      const dice = this.getDice();
      return {
        rolls: this.rolls,
        rollsLeft: this.rollsLeft,
        rollNumber: this.rollNumber,
        rolling: this.rolling,
        pool: Object.assign({}, this.pool),
        poolExpr: Rules.poolExprFromCounts(this.pool),
        dice,
        held: dice.map((d) => d.held),
        lastResult: this._lastResult
      };
    }
  }

  Arcana.CupState = CupState;
})(window);

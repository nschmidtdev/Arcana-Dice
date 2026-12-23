/*
 * Arcana Dice Tray – application session: roll flow, state transitions, persistence,
 * audio/FX coordination and the public operations used by the embed bridge.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { DICE, MAX_POOL, POOL_PRESETS, TAU, signedBonus, reducedMotion, EMBED } = Rules;
  const {
    AppState, EventBus, AudioEngine, WidgetView, MainView, TrayScene, EmbedBridge
  } = Arcana;

  class GameSession {
    constructor(dom) {
      this.dom = dom;
      this.store = new AppState();
      this.bus = new EventBus();
      this.cup = new Arcana.CupState({ rules: Rules });
      this.cupPendingIndices = null;
      this.audio = new AudioEngine(this.store);
      this.widget = new WidgetView({ dom, store: this.store, cup: this.cup });
      this.mainView = new MainView({ dom, store: this.store, widget: this.widget, cup: this.cup });
      this.three = null;
      this.pendingRoll = null;
      this.lastResultPayload = null;

      this.hooks = {
        onDragStart: (kind) => {
          this.mainView.applyModeUI('dragging');
          if (kind === 'group') {
            dom.stageHintText.textContent = 'Pool kreisen · loslassen wirft';
            dom.resultSub.textContent = 'Kreis den ganzen Pool für mehr Tempo – dann loslassen.';
          }
          this.audio.playPickupSound();
        },
        onRelease: (whirlCharge) => {
          this.mainView.applyModeUI('flying');
          this.emitStart();
          this.audio.playWhooshSound(whirlCharge);
        },
        onImpact: (strength, kind) => {
          this.audio.playImpactSound(strength, kind);
        },
        onSettle: (rawResult) => {
          this.finishThrow(rawResult);
        },
        onPoolSettle: (results) => {
          if (this.store.state.uiMode === 'cup') {
            if (this.three && typeof this.three.triggerCupSettlePop === 'function') {
              this.three.triggerCupSettlePop();
            }
            this.finishCupThrow(results);
          } else {
            this.finishPoolThrow(results);
          }
        },
        onCupDieClick: (index) => {
          this.apiToggleHold(index);
        },
        onCupDragStart: () => this.beginCupDragRoll(),
        onCupPour: (profile) => {
          const power = profile && Number.isFinite(profile.power) ? profile.power : 0.9;
          this.audio.playWhooshSound(Math.min(0.95, Math.max(0.35, power * 0.62)));
          if (this.three && power >= 0.8) {
            this.three.burst(0xffd07a, Math.round(18 + power * 26), 0.8 + power * 0.35);
          }
        },
        onCupRattle: (intensity) => {
          this.audio.playCupRattle(intensity);
        }
      };

      this.bridge = new EmbedBridge({ session: this, bus: this.bus, dom });
    }

    getCupState() {
      return this.cup ? this.cup.getState() : null;
    }

    getCupValues() {
      return this.cup ? this.cup.dice.map((d) => d.value) : [];
    }

    getCupHeld() {
      return this.cup ? this.cup.dice.map((d) => !!d.held) : [];
    }

    syncCupFromStore() {
      if (!this.cup) return;
      const cupCfg = this.store.state.cup || { pool: Rules.blankPool(), rolls: 3 };
      if (!this.cup.configure({ dice: cupCfg.pool, rolls: cupCfg.rolls })) {
        this.cup.configure({ dice: '5d6', rolls: 3 });
      }
      this.cup.newTurn();
      this.store.state.cup.pool = Object.assign({}, this.cup.pool);
      this.store.state.cup.rolls = this.cup.rolls;
    }

    syncCupHeldToThree(options) {
      if (this.three && this.store.state.uiMode === 'cup') {
        this.three.setCupHeld(this.getCupHeld(), options);
      }
    }

    emitStart() {
      const state = this.store.state;
      const base = { check: Object.assign({}, this.store.checkConfig), formula: this.widget.formulaText() };
      let detail;
      if (state.uiMode === 'custom') {
        detail = Object.assign({
          mode: 'custom',
          pool: Object.assign({}, state.custom.pool),
          poolExpr: this.store.poolExprFromCounts(state.custom.pool)
        }, base);
      } else if (state.uiMode === 'cup' && this.cup) {
        const cs = this.cup.getState();
        detail = Object.assign({
          mode: 'cup',
          pool: Object.assign({}, cs.pool),
          poolExpr: cs.poolExpr,
          rolls: cs.rolls,
          rollsLeft: cs.rollsLeft,
          rollNumber: cs.rollNumber
        }, base);
      } else {
        detail = Object.assign({ mode: 'single', die: state.dieType, label: DICE[state.dieType].label }, base);
      }
      this.bus.emitEvent('start', detail);
    }

    resolvePendingRoll(payload) {
      const pending = this.pendingRoll;
      this.pendingRoll = null;
      if (pending) pending.resolve(payload);
    }

    singleResultPayload(type, value) {
      const verdict = Rules.verdictFor(type, value);
      const dice = [{ type, label: DICE[type].label, value, max: DICE[type].max }];
      const chk = Rules.evaluateCheck(value, dice, this.store.checkConfig);
      return {
        mode: 'single',
        die: type,
        label: DICE[type].label,
        value,
        raw: value,
        bonus: chk.bonus,
        total: chk.total,
        target: chk.target,
        success: chk.success,
        natural20: chk.natural20,
        natural1: chk.natural1,
        checkLabel: this.store.checkConfig.label,
        dice,
        verdict: verdict.key,
        title: verdict.title
      };
    }

    poolResultPayload(entry) {
      const verdict = Rules.customVerdict(entry);
      const dice = entry.dice.map((d) => ({ type: d.type, label: DICE[d.type].label, value: d.value, max: DICE[d.type].max }));
      const chk = Rules.evaluateCheck(entry.total, dice, this.store.checkConfig);
      return {
        mode: 'custom',
        raw: entry.total,
        bonus: chk.bonus,
        total: chk.total,
        target: chk.target,
        success: chk.success,
        natural20: chk.natural20,
        natural1: chk.natural1,
        checkLabel: this.store.checkConfig.label,
        dice,
        verdict: verdict.key,
        title: verdict.title,
        counts: Object.assign({}, this.store.state.custom.pool),
        poolExpr: this.store.poolExprFromCounts(this.store.state.custom.pool)
      };
    }

    finishThrow(rawResult) {
      const state = this.store.state;
      const type = state.dieType;
      const value = rawResult;
      state.last[type] = value;

      const hist = state.history[type];
      hist.unshift(value);
      if (hist.length > 12) hist.length = 12;

      const st = state.stats[type];
      st.rolls += 1;
      st.sum += value;
      if (value === DICE[type].max) st.maxCount += 1;
      if (value === 1) st.minCount += 1;

      this.store.save();
      this.mainView.renderStats();
      this.mainView.renderHistory(true);
      this.mainView.applyModeUI('idle');
      this.mainView.showResult(type, value, true);

      const verdict = Rules.verdictFor(type, value);
      const payload = this.singleResultPayload(type, value);
      const fxKey = payload.target != null ? (payload.success ? (payload.natural20 ? 'crit' : 'good') : 'fail') : verdict.key;
      this.mainView.triggerStageFx(fxKey);
      this.audio.playResultCue(fxKey);
      if (this.three) {
        if (fxKey === 'crit') this.three.burst(0xffd07a, 100, 1.35);
        else if (fxKey === 'fail') this.three.burst(0xff5f57, 58, 0.95);
        else this.three.burst(0xf3d6aa, 28, 0.66);
      }
      this.widget.renderWidgetResult(payload);
      this.lastResultPayload = payload;
      this.resolvePendingRoll(payload);
      this.bus.emitEvent('result', payload);
      return payload;
    }

    finishPoolThrow(results) {
      const state = this.store.state;
      const expected = this.store.poolTypes(state.custom.pool);
      if (state.uiMode !== 'custom' || !expected.length || !Array.isArray(results) || results.length !== expected.length) return null;
      const dice = [];
      let total = 0;
      for (let i = 0; i < expected.length; i++) {
        const type = expected[i];
        const value = results[i].value;
        if (!Number.isInteger(value) || value < 1 || value > DICE[type].max) return null;
        dice.push({ type, value });
        total += value;
      }
      const entry = { total, dice };
      state.custom.last = entry;
      state.custom.history.unshift(entry);
      if (state.custom.history.length > 12) state.custom.history.length = 12;
      state.custom.stats.rolls += 1;
      state.custom.stats.sum += total;
      state.custom.stats.best = Math.max(state.custom.stats.best, total);

      this.store.save();
      this.mainView.renderCustomStats();
      this.mainView.renderCustomHistory(true);
      this.mainView.applyModeUI('idle');
      this.mainView.showCustomResult(entry, true);

      const verdict = Rules.customVerdict(entry);
      const payload = this.poolResultPayload(entry);
      const fxKey = payload.target != null ? (payload.success ? (payload.natural20 ? 'crit' : 'good') : 'fail') : verdict.key;
      this.mainView.triggerStageFx(fxKey);
      this.audio.playResultCue(fxKey);
      if (this.three) {
        if (fxKey === 'crit') this.three.burst(0xffd07a, 110, 1.35);
        else if (fxKey === 'fail') this.three.burst(0xff5f57, 64, 0.95);
        else this.three.burst(0xf3d6aa, 38, 0.72);
      }
      this.widget.renderWidgetResult(payload);
      this.lastResultPayload = payload;
      this.resolvePendingRoll(payload);
      this.bus.emitEvent('result', payload);
      return payload;
    }

    finishCupThrow(results) {
      const state = this.store.state;
      if (state.uiMode !== 'cup' || !this.cup) return null;
      const indices = Array.isArray(this.cupPendingIndices) ? this.cupPendingIndices : [];
      const values = indices.map((i) => (results && results[i] ? results[i].value : undefined));
      const payload = this.cup.finishRoll(values, this.store.checkConfig);
      if (!payload) {
        this.cupPendingIndices = null;
        state.mode = 'idle';
        this.mainView.applyModeUI('idle');
        const pending = this.pendingRoll;
        this.pendingRoll = null;
        if (pending) pending.reject(new Error('Becher-Wurf konnte nicht ausgewertet werden.'));
        return null;
      }
      this.cupPendingIndices = null;

      this.mainView.applyModeUI('idle');
      this.mainView.showCupResult(payload, true);
      this.mainView.refreshCupHeld();
      this.widget.renderWidgetResult(payload);
      this.lastResultPayload = payload;

      const verdict = Rules.customVerdict({ total: payload.raw, dice: payload.dice });
      const fxKey = payload.target != null ? (payload.success ? (payload.natural20 ? 'crit' : 'good') : 'fail') : verdict.key;
      this.mainView.triggerStageFx(fxKey);
      this.audio.playResultCue(fxKey);
      if (this.three) {
        if (fxKey === 'crit') this.three.burst(0xffd07a, 110, 1.35);
        else if (fxKey === 'fail') this.three.burst(0xff5f57, 64, 0.95);
        else this.three.burst(0xf3d6aa, 38, 0.72);
      }
      this.resolvePendingRoll(payload);
      this.bus.emitEvent('result', payload);
      return payload;
    }

    revealStage() {
      if (EMBED) return;
      const r = this.dom.stageShell.getBoundingClientRect();
      const vh = global.innerHeight || document.documentElement.clientHeight || 0;
      if (!vh || !r.height) return;
      const visible = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (visible < Math.min(r.height * 0.6, 320)) {
        const top = Math.max(0, global.scrollY + r.top - 10);
        try {
          global.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
        } catch (_) {
          global.scrollTo(0, top);
        }
      }
    }

    startAutoThrow() {
      const state = this.store.state;
      if (state.mode !== 'idle' || state.uiMode !== 'single') return false;
      this.revealStage();
      if (!this.three) {
        state.mode = 'flying';
        this.mainView.applyModeUI('flying');
        this.emitStart();
        global.setTimeout(() => this.finishThrow(Rules.randomRawFor(state.dieType)), 700);
        return true;
      }
      state.mode = 'flying';
      this.mainView.applyModeUI('flying');
      if (!this.three.autoThrow()) {
        state.mode = 'idle';
        this.mainView.applyModeUI('idle');
        return false;
      }
      this.emitStart();
      this.audio.playWhooshSound(0);
      return true;
    }

    startPoolThrow() {
      const state = this.store.state;
      if (state.mode !== 'idle' || state.uiMode !== 'custom') return false;
      const types = this.store.poolTypes(state.custom.pool);
      if (!types.length) return false;
      this.revealStage();
      if (!this.three) {
        state.mode = 'flying';
        this.mainView.applyModeUI('flying');
        this.emitStart();
        global.setTimeout(() => {
          this.finishPoolThrow(types.map((t) => ({ type: t, value: Rules.randomRawFor(t) })));
        }, 700);
        return true;
      }
      state.mode = 'flying';
      this.mainView.applyModeUI('flying');
      if (!this.three.autoThrowPool()) {
        state.mode = 'idle';
        this.mainView.applyModeUI('idle');
        return false;
      }
      this.emitStart();
      this.audio.playWhooshSound(0);
      return true;
    }

    startCupThrow() {
      const state = this.store.state;
      if (state.mode !== 'idle' || state.uiMode !== 'cup' || !this.cup) return false;
      const plan = this.cup.beginRoll();
      if (!plan) return false;
      this.cupPendingIndices = plan.indices.slice();
      this.revealStage();
      if (!this.three) {
        state.mode = 'flying';
        this.mainView.applyModeUI('flying');
        this.emitStart();
        this.audio.playWhooshSound(0.2);
        global.setTimeout(() => {
          if (this.store.state.mode !== 'flying' || this.store.state.uiMode !== 'cup') return;
          const pending = this.cupPendingIndices || [];
          const all = this.cup.dice.map((d) => ({ type: d.type, value: d.value }));
          pending.forEach((idx) => {
            all[idx].value = Rules.randomRawFor(this.cup.dice[idx].type);
          });
          this.finishCupThrow(all);
        }, 700);
        return true;
      }
      state.mode = 'flying';
      this.mainView.applyModeUI('flying');
      if (!this.three.startCupThrow(plan.indices)) {
        this.cup.cancelRoll();
        this.cupPendingIndices = null;
        state.mode = 'idle';
        this.mainView.applyModeUI('idle');
        return false;
      }
      this.emitStart();
      return true;
    }

    beginCupDragRoll() {
      const state = this.store.state;
      if (state.mode !== 'idle' || state.uiMode !== 'cup' || !this.cup || !this.three) return false;
      if (this.cup.rollsLeft <= 0 || this.cup.rolling) return false;
      const plan = this.cup.beginRoll();
      if (!plan) return false;
      this.cupPendingIndices = plan.indices.slice();
      state.mode = 'flying';
      this.mainView.applyModeUI('flying');
      if (!this.three.startCupManualShake(plan.indices)) {
        this.cup.cancelRoll();
        this.cupPendingIndices = null;
        state.mode = 'idle';
        this.mainView.applyModeUI('idle');
        return false;
      }
      this.emitStart();
      this.audio.playPickupSound();
      return true;
    }

    startPrimaryThrow() {
      if (this.store.state.uiMode === 'cup') return this.startCupThrow();
      return this.store.state.uiMode === 'custom' ? this.startPoolThrow() : this.startAutoThrow();
    }

    selectDie(type) {
      const state = this.store.state;
      const t = Rules.normalizeDieType(type);
      if (!t || state.uiMode !== 'single' || t === state.dieType || state.mode !== 'idle') return;
      state.dieType = t;
      this.mainView.uiForDie();
      const last = state.last[t];
      if (last !== null) this.mainView.showResult(t, last, false);
      else this.mainView.setResultIdle();
      this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      if (this.three) {
        this.three.setDie(t, last !== null ? last : DICE[t].start);
      }
      this.store.save();
    }

    setUiMode(nextMode, options) {
      const state = this.store.state;
      const next = nextMode === 'custom' || nextMode === 'pool' ? 'custom'
        : nextMode === 'single' || nextMode === 'solo' ? 'single'
          : nextMode === 'cup' || nextMode === 'becher' ? 'cup' : null;
      if (!next || next === state.uiMode || state.mode !== 'idle') return false;
      state.uiMode = next;
      this.updateMobileDockClass();
      if (next === 'custom') {
        const values = state.custom.last ? state.custom.last.dice.map((d) => d.value) : null;
        if (this.three) this.three.setUiMode('custom', state.custom.pool, values);
      } else if (next === 'cup') {
        if (this.three) {
          this.three.setUiMode('cup', this.cup.pool, this.getCupValues(), this.getCupHeld(), {
            inCup: this.cup.rollNumber === 0
          });
        }
      } else {
        if (this.three) {
          this.three.setUiMode('single');
          const last = state.last[state.dieType];
          this.three.setDie(state.dieType, last !== null ? last : DICE[state.dieType].start);
        }
      }
      this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      this.dom.resultNumber.classList.remove('is-pop');
      this.mainView.uiForMode();
      if (next === 'single') {
        const last = state.last[state.dieType];
        if (last !== null) this.mainView.showResult(state.dieType, last, false);
        else this.mainView.setResultIdle();
      }
      this.mainView.applyModeUI('idle');
      if (!options || !options.silent) this.store.save();
      return true;
    }

    showPoolLimitFeedback() {
      const panel = this.dom.poolPanel;
      if (!panel) return;
      panel.classList.remove('is-limit');
      void panel.offsetWidth;
      panel.classList.add('is-limit');
      global.setTimeout(() => panel && panel.classList.remove('is-limit'), 380);
    }

    addPoolDie(type) {
      const state = this.store.state;
      const t = Rules.normalizeDieType(type);
      if (!t || state.mode !== 'idle') return false;
      if (state.uiMode === 'cup') {
        if (this.cup.dice.length >= MAX_POOL) {
          this.showPoolLimitFeedback();
          return false;
        }
        const next = Object.assign(Rules.blankPool(), this.cup.pool);
        next[t] += 1;
        return this.apiSetCup({ dice: next });
      }
      if (state.uiMode !== 'custom') return false;
      if (this.store.poolSize() >= MAX_POOL) {
        this.showPoolLimitFeedback();
        return false;
      }
      state.custom.pool[t] += 1;
      this.onPoolChanged();
      return true;
    }

    removePoolDie(type) {
      const state = this.store.state;
      const t = Rules.normalizeDieType(type);
      if (!t || state.mode !== 'idle') return false;
      if (state.uiMode === 'cup') {
        const next = Object.assign(Rules.blankPool(), this.cup.pool);
        if ((next[t] | 0) <= 0) return false;
        next[t] -= 1;
        if (Rules.poolSize(next) < 1) return false;
        return this.apiSetCup({ dice: next });
      }
      if (state.uiMode !== 'custom') return false;
      if (state.custom.pool[t] <= 0) return false;
      state.custom.pool[t] -= 1;
      this.onPoolChanged();
      return true;
    }

    setPoolCounts(pool) {
      const state = this.store.state;
      if (state.mode !== 'idle') return false;
      const counts = Rules.parsePoolSpec(pool);
      if (!counts) return false;
      state.uiMode = 'custom';
      state.custom.pool = counts;
      this.store.resetCustomResults();
      this.store.save();
      if (this.three) this.three.setUiMode('custom', state.custom.pool, null);
      this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      this.dom.resultNumber.classList.remove('is-pop');
      this.mainView.uiForMode();
      this.mainView.applyModeUI('idle');
      return true;
    }

    applyPoolPreset(presetId) {
      if (this.store.state.mode !== 'idle') return false;
      const preset = POOL_PRESETS.find((p) => p.id === presetId);
      if (!preset) return false;
      return this.setPoolCounts(preset.pool);
    }

    onPoolChanged() {
      const state = this.store.state;
      this.store.resetCustomResults();
      this.store.save();
      if (this.three) this.three.setUiMode('custom', state.custom.pool, null);
      this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      this.dom.resultNumber.classList.remove('is-pop');
      if (state.uiMode === 'custom') this.mainView.uiForCustom();
      else this.mainView.uiForDie();
      this.mainView.applyModeUI('idle');
    }

    clearCurrent() {
      const state = this.store.state;
      if (state.mode !== 'idle') return false;
      this.dom.resultNumber.classList.remove('is-pop');
      this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      if (state.uiMode === 'cup') {
        if (!this.cup) return false;
        this.cup.configure({ dice: this.cup.pool, rolls: this.cup.rolls });
        this.cup.newTurn();
        this.cupPendingIndices = null;
        this.lastResultPayload = null;
        this.store.state.cup.pool = Object.assign({}, this.cup.pool);
        this.store.state.cup.rolls = this.cup.rolls;
        if (this.three) this.three.setUiMode('cup', this.cup.pool, this.getCupValues(), this.getCupHeld(), { inCup: true });
        this.mainView.uiForCup();
        this.mainView.applyModeUI('idle');
        this.store.save();
      } else if (state.uiMode === 'custom') {
        this.store.resetCustomResults();
        this.store.save();
        if (this.three) this.three.setUiMode('custom', state.custom.pool, null);
        this.mainView.uiForCustom();
        this.mainView.applyModeUI('idle');
      } else {
        state.stats = Rules.blankStats();
        state.history = Rules.blankHistory();
        state.last = Rules.blankLast();
        this.store.save();
        this.mainView.uiForDie();
        this.mainView.setResultIdle();
        this.mainView.applyModeUI('idle');
        if (this.three) this.three.setDie(state.dieType, DICE[state.dieType].start);
      }
      return true;
    }

    setDieFromApi(type) {
      const state = this.store.state;
      const t = Rules.normalizeDieType(type);
      if (!t || state.mode !== 'idle') return false;
      if (state.uiMode !== 'single') {
        state.uiMode = 'single';
        state.dieType = t;
        this.store.save();
        if (this.three) {
          this.three.setUiMode('single');
          const last = state.last[t];
          this.three.setDie(t, last !== null ? last : DICE[t].start);
        }
        this.mainView.syncModeSwitch();
        this.mainView.uiForDie();
        if (state.last[t] !== null) this.mainView.showResult(t, state.last[t], false);
        else this.mainView.setResultIdle();
        this.mainView.applyModeUI('idle');
        this.dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
        return true;
      }
      if (t === state.dieType) return true;
      this.selectDie(t);
      return state.dieType === t;
    }

    updateMobileDockClass() {
      const Bench = Arcana.CupBench;
      const enabled = !!(Bench && this.store.state.uiMode === 'cup' &&
        Bench.isMobileDockViewport(global.innerWidth, global.innerHeight, EMBED));
      if (this.dom.app) this.dom.app.classList.toggle('is-mobile-cup-dock', enabled);
      return enabled;
    }

    handleViewportChange() {
      this.updateMobileDockClass();
      if (this.three && typeof this.three.layout === 'function') this.three.layout();
    }

    getPublicState() {
      const state = this.store.state;
      const base = {
        uiMode: state.uiMode,
        phase: state.mode,
        busy: state.mode !== 'idle',
        soundOn: state.soundOn,
        check: Object.assign({}, this.store.checkConfig),
        reroll: this.store.rollUi.reroll,
        exportButton: this.store.rollUi.exportButton,
        formula: this.widget.formulaText(),
        lastResult: this.lastResultPayload,
        cup: this.getCupState()
      };
      if (state.uiMode === 'custom') {
        base.pool = Object.assign({}, state.custom.pool);
        base.poolExpr = this.store.poolExprFromCounts();
        base.last = state.custom.last;
        base.history = state.custom.history.slice();
        base.stats = Object.assign({}, state.custom.stats);
        base.dice = this.three && this.three.getPoolDebug ? this.three.getPoolDebug() : null;
      } else if (state.uiMode === 'cup') {
        const cs = this.cup.getState();
        base.pool = Object.assign({}, cs.pool);
        base.poolExpr = cs.poolExpr;
        base.last = this.lastResultPayload && this.lastResultPayload.mode === 'cup' ? this.lastResultPayload : cs.lastResult;
        base.history = [];
        base.stats = { rolls: cs.rollNumber, sum: 0, best: 0 };
        base.dice = this.three && this.three.getPoolDebug ? this.three.getPoolDebug() : null;
        base.cupDebug = this.three && this.three.getCupDebug ? this.three.getCupDebug() : null;
      } else {
        base.die = state.dieType;
        base.last = state.last[state.dieType];
        base.history = state.history[state.dieType].slice();
        base.stats = Object.assign({}, state.stats[state.dieType]);
        base.physics = this.three && this.three.getDebug ? this.three.getDebug() : null;
      }
      return base;
    }

    apiRoll(target) {
      return new Promise((resolve, reject) => {
        const state = this.store.state;
        if (state.mode !== 'idle') { reject(new Error('Die Würfel sind noch in Bewegung.')); return; }
        if (this.pendingRoll) { reject(new Error('Ein Wurf ist bereits aktiv.')); return; }
        if (target !== undefined && target !== null) {
          if (state.uiMode === 'cup') {
            if (!this.apiSetCup({ dice: target })) { reject(new Error('Ungültiger Würfel-Pool: ' + String(target))); return; }
          } else {
            const isSingleName = typeof target === 'string' && /^(?:d|w)?(4|6|8|10|12|20|100)$/i.test(target.trim());
            if (isSingleName) {
              if (!this.setDieFromApi(target)) { reject(new Error('Dieser Würfel konnte nicht gewählt werden.')); return; }
            } else {
              if (!this.setPoolCounts(target)) { reject(new Error('Ungültiger Würfel-Pool: ' + String(target))); return; }
            }
          }
        }
        if (state.uiMode === 'cup' && this.cup && this.cup.rollsLeft <= 0) {
          reject(new Error('Keine Würfe mehr in diesem Zug. Bitte newTurn() aufrufen.'));
          return;
        }
        if (state.uiMode === 'cup' && this.cup && this.cup.rolling) {
          reject(new Error('Der Becher wird bereits geschüttelt.'));
          return;
        }
        this.pendingRoll = { resolve, reject };
        if (!this.startPrimaryThrow()) {
          this.pendingRoll = null;
          reject(new Error('Wurf konnte nicht gestartet werden.'));
        }
      });
    }

    apiSetPool(pool) {
      if (this.store.state.uiMode === 'cup') {
        return this.apiSetCup({ dice: pool });
      }
      const counts = Rules.parsePoolSpec(pool);
      if (!counts) return false;
      return this.setPoolCounts(counts);
    }

    apiSetMode(mode) {
      const next = mode === 'custom' || mode === 'pool' ? 'custom'
        : mode === 'single' || mode === 'solo' ? 'single'
          : mode === 'cup' || mode === 'becher' ? 'cup' : null;
      if (!next) return false;
      if (this.store.state.uiMode === next) return true;
      return this.setUiMode(next);
    }

    apiSetCup(options) {
      const state = this.store.state;
      if (state.mode !== 'idle' || !this.cup) return false;
      const opts = options && typeof options === 'object' ? options : {};
      const patch = {};
      if (Object.prototype.hasOwnProperty.call(opts, 'rolls')) patch.rolls = opts.rolls;
      const diceRaw = Object.prototype.hasOwnProperty.call(opts, 'dice') ? opts.dice
        : (Object.prototype.hasOwnProperty.call(opts, 'pool') ? opts.pool : undefined);
      if (diceRaw !== undefined) patch.dice = diceRaw;
      const prevRolls = this.cup.rolls;
      const prevExpr = Rules.poolExprFromCounts(this.cup.pool);
      if (!this.cup.configure(patch)) return false;
      const changed = this.cup.rolls !== prevRolls || Rules.poolExprFromCounts(this.cup.pool) !== prevExpr;
      state.cup.pool = Object.assign({}, this.cup.pool);
      state.cup.rolls = this.cup.rolls;
      const wasCup = state.uiMode === 'cup';
      state.uiMode = 'cup';
      this.updateMobileDockClass();
      this.cupPendingIndices = null;
      if (changed || !wasCup) {
        this.lastResultPayload = null;
        if (this.three) this.three.setUiMode('cup', this.cup.pool, this.getCupValues(), this.getCupHeld(), { inCup: true });
        this.mainView.uiForMode();
        this.mainView.applyModeUI('idle');
        this.store.save();
      } else {
        this.mainView.applyModeUI('idle');
      }
      return true;
    }

    apiToggleHold(index) {
      const state = this.store.state;
      if (!this.cup || state.uiMode !== 'cup' || state.mode !== 'idle') return false;
      if (!this.cup.toggleHold(index)) return false;
      this.afterCupHoldChanged();
      return true;
    }

    apiSetHeld(spec) {
      const state = this.store.state;
      if (!this.cup || state.uiMode !== 'cup' || state.mode !== 'idle') return false;
      if (!this.cup.setHeld(spec)) return false;
      this.afterCupHoldChanged();
      return true;
    }

    afterCupHoldChanged() {
      this.syncCupHeldToThree();
      this.mainView.refreshCupHeld();
      this.mainView.applyModeUI('idle');
    }

    apiNewTurn() {
      const state = this.store.state;
      if (state.mode !== 'idle' || !this.cup) return false;
      this.cup.newTurn();
      this.cupPendingIndices = null;
      if (state.uiMode === 'cup') {
        this.syncCupHeldToThree({ instant: true });
        if (this.three) this.three.resetCupDiceToCup();
        this.mainView.setCupResultIdle();
        this.mainView.applyModeUI('idle');
        this.widget.renderWidgetIdle();
      }
      return true;
    }

    setCheckConfig(patch) {
      const cfg = this.store.checkConfig;
      if (!patch || typeof patch !== 'object') return false;
      const has = (key) => Object.prototype.hasOwnProperty.call(patch, key);
      let changed = false;
      let bonus = cfg.bonus;
      let target = cfg.target;
      let label = cfg.label;
      if (has('bonus')) {
        const b = Rules.parseBonusValue(patch.bonus);
        if (b === null) return false;
        bonus = b;
        changed = true;
      }
      if (has('target') || has('dc')) {
        const raw = has('target') ? patch.target : patch.dc;
        if (raw == null || raw === '') {
          target = null;
        } else {
          const t = Rules.parseTargetValue(raw);
          if (t === null) return false;
          target = t;
        }
        changed = true;
      }
      if (has('label')) {
        label = Rules.sanitizeCheckLabel(patch.label);
        changed = true;
      }
      if (!changed) return true;
      cfg.bonus = bonus;
      cfg.target = target;
      cfg.label = label;
      if (this.store.state.mode === 'idle') this.widget.renderWidgetIdle();
      else this.widget.syncWidgetHeader();
      return true;
    }

    setRerollSetting(raw) {
      this.store.rollUi.reroll = Rules.normalizeRerollValue(raw);
      this.widget.syncWidgetButton(this.store.state.mode);
      return this.store.rollUi.reroll;
    }

    setExportButtonSetting(enabled) {
      this.store.rollUi.exportButton = !!enabled;
      this.widget.syncWidgetButton(this.store.state.mode);
      this.widget.syncResultExportButton();
      return this.store.rollUi.exportButton;
    }

    triggerBlobDownload(blob, filename) {
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        global.setTimeout(() => URL.revokeObjectURL(url), 4000);
        return true;
      } catch (_) {
        return false;
      }
    }

    defaultExportFilename(img) {
      const state = this.store.state;
      const payload = this.lastResultPayload;
      let tag = this.store.checkConfig.label;
      if (!tag) {
        if (state.uiMode === 'custom') tag = this.store.poolExprFromCounts() || 'pool';
        else if (state.uiMode === 'cup' && this.cup) tag = Rules.poolExprFromCounts(this.cup.pool) || 'becher';
        else tag = state.dieType || 'wurf';
      }
      tag = String(tag).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'wurf';
      const total = payload && Number.isFinite(payload.total) ? '-' + payload.total : '';
      const ext = img.format === 'webp' ? 'webp' : 'png';
      return `arcana-${tag}${total}.${ext}`;
    }

    async exportResultImage(options, control) {
      const state = this.store.state;
      const opts = options && typeof options === 'object' ? options : {};
      if (!this.three || !this.three.captureResultImage) throw new Error('Bild-Export ist ohne 3D-Ansicht nicht verfügbar.');
      if (state.mode !== 'idle') throw new Error('Der Wurf ist noch nicht fertig.');
      const hasResult = state.uiMode === 'custom' ? !!state.custom.last
        : state.uiMode === 'cup' ? !!(this.cup && this.cup.getState().lastResult)
          : state.last[state.dieType] !== null;
      if (!hasResult) throw new Error('Noch kein Ergebnis zum Exportieren.');
      if (state.uiMode === 'custom' && this.store.poolSize() === 0) throw new Error('Keine Würfel im Pool.');
      if (state.uiMode === 'cup' && (!this.cup || this.cup.dice.length === 0)) throw new Error('Keine Würfel im Becher.');
      const img = await this.three.captureResultImage({ format: opts.format, size: opts.size, quality: opts.quality });
      const filename = (typeof opts.filename === 'string' && opts.filename.trim()) ? opts.filename.trim() : this.defaultExportFilename(img);
      const out = {
        blob: img.blob,
        dataUrl: img.dataUrl,
        mime: img.mime,
        format: img.format,
        width: img.width,
        height: img.height,
        bytes: img.bytes,
        filename,
        cols: img.cols,
        rows: img.rows,
        cellSize: img.cellSize,
        diceCount: img.diceCount
      };
      if (opts.download) this.triggerBlobDownload(img.blob, filename);
      if (!control || control.emit !== false) {
        this.bus.emitEvent('image', {
          dataUrl: out.dataUrl,
          mime: out.mime,
          format: out.format,
          width: out.width,
          height: out.height,
          bytes: out.bytes,
          filename: out.filename,
          cols: out.cols,
          rows: out.rows,
          cellSize: out.cellSize,
          diceCount: out.diceCount,
          mode: state.uiMode
        });
      }
      return out;
    }

    apiAddDie(type) {
      const state = this.store.state;
      const t = Rules.normalizeDieType(type);
      if (!t || state.mode !== 'idle') return false;
      if (state.uiMode !== 'custom') {
        const pool = Object.assign(Rules.blankPool(), state.custom.pool);
        pool[t] = (pool[t] | 0) + 1;
        if (Rules.poolSize(pool) > MAX_POOL) return false;
        return this.setPoolCounts(pool);
      }
      return this.addPoolDie(t);
    }

    apiClear() {
      return this.clearCurrent();
    }

    handleKeydown(event) {
      const state = this.store.state;
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const isRollKey = event.code === 'Space' || event.code === 'KeyR';
      if (!isRollKey) return;
      // Space/Enter on a focused roll button uses its native click; everywhere else
      // (including after clicking a die-picker chip) Space always throws the die.
      const onRollButton = target && target.closest && target.closest('#rollBtn, #widgetRollBtn, #widgetExportBtn, #resultExportBtn');
      if (onRollButton && event.code === 'Space') return;
      if (state.mode !== 'idle') return;
      if (this.widget.widgetRerollLocked()) return;
      event.preventDefault();
      this.startPrimaryThrow();
    }

    getDebugState() {
      const state = this.store.state;
      const type = state.dieType;
      const single = state.uiMode === 'single';
      const physics = this.three && single ? this.three.getDebug() : null;
      return {
        mode: state.mode,
        uiMode: state.uiMode,
        dieType: type,
        last: state.last[type],
        history: state.history[type].slice(),
        stats: Object.assign({}, state.stats[type]),
        allStats: JSON.parse(JSON.stringify(state.stats)),
        physics,
        custom: JSON.parse(JSON.stringify(state.custom)),
        cup: this.getCupState(),
        poolDebug: this.three && !single ? this.three.getPoolDebug() : null,
        cupDebug: this.three && state.uiMode === 'cup' ? this.three.getCupDebug() : null,
        check: Object.assign({}, this.store.checkConfig)
      };
    }

    screenCenter() {
      if (!this.three) return null;
      return this.store.state.uiMode === 'custom' || this.store.state.uiMode === 'cup'
        ? this.three.poolScreenCenter()
        : this.three.screenCenter();
    }

    bindControls() {
      const dom = this.dom;
      dom.rollBtn.addEventListener('click', () => this.startPrimaryThrow());
      if (dom.widgetRollBtn) dom.widgetRollBtn.addEventListener('click', () => this.startPrimaryThrow());
      const onExportClick = () => {
        this.exportResultImage({ download: true }).catch(() => { /* no result yet / busy */ });
      };
      if (dom.widgetExportBtn) dom.widgetExportBtn.addEventListener('click', onExportClick);
      if (dom.resultExportBtn) dom.resultExportBtn.addEventListener('click', onExportClick);

      dom.dieBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const type = btn.dataset.die;
          if (this.store.state.uiMode === 'custom') this.addPoolDie(type);
          else this.selectDie(type);
        });
      });

      dom.modeBtns.forEach((btn) => {
        btn.addEventListener('click', () => this.setUiMode(btn.dataset.uiMode));
      });

      dom.poolPanel.addEventListener('click', (event) => {
        const btn = event.target.closest('button');
        if (!btn || btn.disabled) return;
        if (btn.dataset.poolInc) this.addPoolDie(btn.dataset.poolInc);
        else if (btn.dataset.poolDec) this.removePoolDie(btn.dataset.poolDec);
        else if (btn.dataset.preset) this.applyPoolPreset(btn.dataset.preset);
      });

      dom.clearBtn.addEventListener('click', () => this.clearCurrent());
      if (dom.cupNewTurnBtn) dom.cupNewTurnBtn.addEventListener('click', () => this.apiNewTurn());

      dom.soundBtn.addEventListener('click', () => {
        const state = this.store.state;
        state.soundOn = !state.soundOn;
        this.mainView.updateSoundButton();
        this.store.save();
        if (state.soundOn) {
          const ctx = this.audio.ensureAudio();
          if (ctx) this.audio.scheduleTone(ctx, ctx.currentTime + 0.02, 783.99, 0.16, 0.035, 'sine');
        }
      });

      global.addEventListener('keydown', (event) => this.handleKeydown(event));
      global.addEventListener('message', (event) => this.bridge.handleIncomingMessage(event));
      global.addEventListener('resize', () => this.handleViewportChange());
      global.addEventListener('orientationchange', () => this.handleViewportChange());
      global.addEventListener('blur', () => {
        if (this.three) this.three.cancelDragSafe();
      });
    }

    init() {
      const store = this.store;
      const state = store.state;
      const dom = this.dom;

      store.load();
      this.bridge.applyUrlConfig();
      this.syncCupFromStore();
      this.updateMobileDockClass();
      this.mainView.updateSoundButton();

      this.mainView.syncModeSwitch();
      this.mainView.uiForMode();
      if (state.uiMode === 'single') {
        if (state.last[state.dieType] !== null) this.mainView.showResult(state.dieType, state.last[state.dieType], false);
        else this.mainView.setResultIdle();
      }
      this.mainView.applyModeUI('idle');

      const initialType = state.dieType;
      const initialLast = state.last[initialType];
      const initialAnchor = initialLast !== null ? initialLast : DICE[initialType].start;
      const initialCupState = this.cup.getState();
      const initialPoolCounts = state.uiMode === 'cup' ? this.cup.pool : state.custom.pool;
      const initialPoolValues = state.uiMode === 'cup'
        ? initialCupState.dice.map((d) => d.value)
        : (state.custom.last ? state.custom.last.dice.map((d) => d.value) : null);
      const initialPoolHeld = state.uiMode === 'cup' ? initialCupState.held : null;

      try {
        if (!global.THREE) throw new Error('THREE ist nicht geladen.');
        this.three = new TrayScene({
          hooks: this.hooks,
          dom,
          isRerollLocked: () => this.widget.widgetRerollLocked(),
          initialType,
          initialValue: initialAnchor,
          initialUiMode: state.uiMode,
          initialPoolCounts,
          initialPoolValues,
          initialPoolHeld,
          initialCupInCup: true
        });
      } catch (error) {
        console.error('3D initialization failed:', error);
        this.three = null;
      }

      if (!this.three) dom.stageFallback.hidden = false;

      this.bindControls();
      this.bridge.exposeGlobals();
      this.bridge.scheduleReady();
    }
  }

  Arcana.GameSession = GameSession;
})(window);

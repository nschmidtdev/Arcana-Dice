/*
 * Arcana Dice Tray – compact embed widget bars (header, total, breakdown, buttons).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { DICE, DICE_ORDER, EMBED, signedBonus, signedBonusSpaced } = Rules;

  class WidgetView {
    constructor({ dom, store, cup }) {
      this.dom = dom;
      this.store = store;
      this.cup = cup || null;
      this.widgetHasResult = false;
    }

    formulaCoreText() {
      const state = this.store.state;
      if (state.uiMode === 'cup' && this.cup) {
        const pool = this.cup.pool;
        const parts = [];
        DICE_ORDER.forEach((t) => {
          const n = pool[t] | 0;
          if (n > 0) parts.push(n > 1 ? `${n}× ${DICE[t].label}` : DICE[t].label);
        });
        return parts.length ? parts.join(' + ') : 'Leerer Becher';
      }
      if (state.uiMode === 'custom') {
        const parts = [];
        DICE_ORDER.forEach((t) => {
          const n = state.custom.pool[t] | 0;
          if (n > 0) parts.push(n > 1 ? `${n}× ${DICE[t].label}` : DICE[t].label);
        });
        return parts.length ? parts.join(' + ') : 'Leerer Pool';
      }
      return DICE[state.dieType].label;
    }

    formulaText() {
      const core = this.formulaCoreText();
      const bonus = this.store.checkConfig.bonus;
      return bonus ? `${core} ${signedBonus(bonus)}` : core;
    }

    widgetEmptyPool() {
      const state = this.store.state;
      if (state.uiMode === 'cup') return !this.cup || this.cup.dice.length === 0;
      return state.uiMode === 'custom' && this.store.poolSize() === 0;
    }

    syncWidgetHeader() {
      const dom = this.dom;
      const check = this.store.checkConfig;
      if (!dom.widgetTitle) return;
      const label = check.label;
      const formula = this.formulaText();
      dom.widgetTitle.textContent = label || formula;
      dom.widgetFormula.textContent = label ? formula : '';
      dom.widgetFormula.hidden = !label;
      if (check.target != null) {
        dom.widgetTarget.textContent = `Ziel ${check.target}`;
        dom.widgetTarget.hidden = false;
      } else {
        dom.widgetTarget.textContent = '';
        dom.widgetTarget.hidden = true;
      }
    }

    widgetRerollLocked() {
      const state = this.store.state;
      if (state.uiMode === 'cup') return false;
      return EMBED && state.mode === 'idle' && this.widgetHasResult && this.store.rollUi.reroll === false;
    }

    syncWidgetButton(mode) {
      const dom = this.dom;
      const state = this.store.state;
      const rollUi = this.store.rollUi;
      if (!dom.widgetRollBtn) return;
      const busy = mode !== 'idle';
      const empty = this.widgetEmptyPool();
      if (state.uiMode === 'cup') {
        const cs = this.cup ? this.cup.getState() : null;
        const noRolls = !!cs && cs.rollsLeft <= 0;
        const disabled = busy || empty || noRolls;
        const label = busy
          ? 'Schütteln …'
          : empty ? 'Becher leer' : noRolls ? 'Neuer Zug' : `Schütteln · noch ${cs ? cs.rollsLeft : 0}`;
        dom.widgetRollBtn.hidden = false;
        dom.widgetRollBtn.disabled = disabled;
        dom.widgetRollBtn.classList.toggle('is-rolling', busy);
        dom.widgetRollBtn.setAttribute('aria-hidden', 'false');
        dom.widgetRollBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
        dom.widgetRollLabel.textContent = label;
        dom.widgetRollBtn.title = busy
          ? 'Becher wird geschüttelt …'
          : empty
            ? 'Keine Würfel im Becher'
            : noRolls
              ? 'Keine Würfe mehr – neuer Zug nötig (newTurn)'
              : 'Becher schütteln – nicht gehaltene Würfel werden neu geworfen';
        if (dom.widgetExportBtn) {
          const showExport = rollUi.exportButton !== false && !busy && this.widgetHasResult && !empty;
          dom.widgetExportBtn.hidden = !showExport;
          dom.widgetExportBtn.disabled = !showExport;
        }
        return;
      }
      const afterResult = !busy && this.widgetHasResult;
      const hideAfterResult = afterResult && rollUi.reroll === false;
      const rerollLabel = typeof rollUi.reroll === 'string' && rollUi.reroll !== 'label' ? rollUi.reroll : 'Würfeln';
      const label = busy ? 'Würfelt …' : empty ? 'Pool leer' : afterResult ? (hideAfterResult ? 'Würfeln' : rerollLabel) : 'Würfeln';
      dom.widgetRollBtn.hidden = hideAfterResult;
      dom.widgetRollBtn.disabled = busy || empty || hideAfterResult;
      dom.widgetRollBtn.classList.toggle('is-rolling', busy);
      dom.widgetRollBtn.setAttribute('aria-hidden', hideAfterResult ? 'true' : 'false');
      dom.widgetRollBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
      dom.widgetRollLabel.textContent = label;
      dom.widgetRollBtn.title = busy
        ? 'Wurf läuft …'
        : empty
          ? 'Keine Würfel im Pool'
          : hideAfterResult
            ? ''
            : afterResult && rerollLabel !== 'Würfeln'
              ? 'Noch einmal würfeln'
              : 'Würfeln';
      if (dom.widgetExportBtn) {
        const showExport = rollUi.exportButton !== false && afterResult && !empty;
        dom.widgetExportBtn.hidden = !showExport;
        dom.widgetExportBtn.disabled = !showExport;
      }
      void state;
    }

    syncResultExportButton() {
      const dom = this.dom;
      const state = this.store.state;
      if (!dom.resultExportBtn) return;
      let hasResult;
      if (state.uiMode === 'custom') hasResult = !!state.custom.last;
      else if (state.uiMode === 'cup') hasResult = !!(this.cup && this.cup.getState().lastResult);
      else hasResult = state.last[state.dieType] !== null;
      const show = this.store.rollUi.exportButton !== false && state.mode === 'idle' && hasResult;
      dom.resultExportBtn.hidden = !show;
      dom.resultExportBtn.disabled = !show;
    }

    renderWidgetIdle() {
      const dom = this.dom;
      const state = this.store.state;
      if (!dom.widgetBottom) return;
      this.widgetHasResult = false;
      this.syncWidgetHeader();
      dom.widgetBottom.dataset.state = 'idle';
      dom.widgetTotal.textContent = '–';
      dom.widgetTotal.classList.remove('is-pop');
      const empty = this.widgetEmptyPool();
      if (state.uiMode === 'cup') {
        const cs = this.cup ? this.cup.getState() : null;
        const noRolls = !!cs && cs.rollsLeft <= 0;
        dom.widgetHeadline.textContent = empty ? 'Becher ist leer' : noRolls ? 'Neuer Zug nötig' : 'Bereit';
        dom.widgetBreakdown.textContent = empty
          ? 'Keine Würfel konfiguriert.'
          : noRolls
            ? 'Keine Würfe mehr – neuer Zug.'
            : `Noch ${cs ? cs.rollsLeft : 0} von ${cs ? cs.rolls : 0} Würfen.`;
        dom.widgetBreakdown.removeAttribute('title');
        this.syncWidgetButton(state.mode);
        return;
      }
      dom.widgetHeadline.textContent = empty ? 'Pool ist leer' : 'Bereit';
      dom.widgetBreakdown.textContent = empty ? 'Keine Würfel konfiguriert.' : 'Würfeln für Ergebnis.';
      dom.widgetBreakdown.removeAttribute('title');
      this.syncWidgetButton(state.mode);
    }

    renderWidgetBusy(mode) {
      const dom = this.dom;
      if (!dom.widgetBottom) return;
      this.syncWidgetHeader();
      dom.widgetBottom.dataset.state = 'rolling';
      dom.widgetTotal.textContent = '…';
      dom.widgetTotal.classList.remove('is-pop');
      if (this.store.state.uiMode === 'cup') {
        dom.widgetHeadline.textContent = 'Becher schüttelt …';
        dom.widgetBreakdown.textContent = 'Die Würfel fallen auf die Matte.';
        dom.widgetBreakdown.removeAttribute('title');
        this.syncWidgetButton(mode);
        return;
      }
      dom.widgetHeadline.textContent = mode === 'dragging' ? 'Wurf im Gange' : 'Würfelt …';
      dom.widgetBreakdown.textContent = mode === 'dragging' ? 'Loslassen zum Werfen.' : 'Die Physik entscheidet.';
      dom.widgetBreakdown.removeAttribute('title');
      this.syncWidgetButton(mode);
    }

    breakdownForPayload(payload) {
      const dice = payload.dice || [];
      const parts = dice.map((d) => `${d.label || DICE[d.type].label} ${d.value}`);
      let text = parts.join(' · ');
      if (payload.bonus) text += ` ${signedBonusSpaced(payload.bonus)} = ${payload.total}`;
      return text;
    }

    renderWidgetResult(payload) {
      const dom = this.dom;
      if (!dom.widgetBottom) return;
      this.widgetHasResult = true;
      this.syncWidgetHeader();
      const target = payload.target;
      const natTag = payload.natural20 ? 'Nat 20' : payload.natural1 ? 'Nat 1' : '';
      let stateKey = 'neutral';
      let headline = 'Ergebnis';
      if (target != null) {
        if (payload.success) {
          stateKey = payload.natural20 ? 'crit' : 'success';
          headline = natTag ? `${natTag} · Erfolg` : 'Erfolg';
        } else {
          stateKey = 'fail';
          headline = natTag ? `${natTag} · Fehlschlag` : 'Fehlschlag';
        }
      } else if (payload.natural20) {
        stateKey = 'crit';
        headline = 'Nat 20';
      } else if (payload.natural1) {
        stateKey = 'fail';
        headline = 'Nat 1';
      }
      const breakdown = this.breakdownForPayload(payload);
      dom.widgetBottom.dataset.state = stateKey;
      dom.widgetTotal.textContent = String(payload.total);
      dom.widgetHeadline.textContent = headline;
      dom.widgetBreakdown.textContent = breakdown;
      dom.widgetBreakdown.title = target != null ? `${breakdown} · Ziel ${target}` : breakdown;
      this.syncWidgetButton('idle');
      dom.widgetTotal.classList.remove('is-pop');
      void dom.widgetTotal.offsetWidth;
      dom.widgetTotal.classList.add('is-pop');
    }
  }

  Arcana.WidgetView = WidgetView;
})(window);

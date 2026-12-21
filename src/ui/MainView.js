/*
 * Arcana Dice Tray – main page UI: result card, stats, history, pool picker, HUD hints.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const {
    DICE, DICE_ORDER, MAX_POOL, POOL_PRESETS, reducedMotion,
    verdictFor, customVerdict, poolMatchesSpec
  } = Rules;

  class MainView {
    constructor({ dom, store, widget }) {
      this.dom = dom;
      this.store = store;
      this.widget = widget;
      this.meterSegments = [];
    }

    fillMeter(segCount) {
      const dom = this.dom;
      dom.resultMeter.innerHTML = '';
      this.meterSegments = [];
      for (let i = 0; i < segCount; i++) {
        const seg = document.createElement('i');
        dom.resultMeter.appendChild(seg);
        this.meterSegments.push(seg);
      }
    }

    buildMeter(type) {
      const max = DICE[type].max;
      this.fillMeter(Math.min(max, 20));
    }

    buildCustomMeter() {
      const max = this.store.poolMaxTotal();
      if (max <= 0) { this.fillMeter(0); return; }
      this.fillMeter(Math.min(max, 20));
    }

    setMeter(value, stateKey, maxOverride) {
      const state = this.store.state;
      const max = maxOverride || DICE[state.dieType].max;
      const segCount = this.meterSegments.length || 1;
      const active = value > 0 ? Math.max(1, Math.round((value / max) * segCount)) : 0;
      this.dom.resultMeter.dataset.state = stateKey || '';
      this.meterSegments.forEach((seg, i) => {
        seg.classList.toggle('is-on', i < active);
      });
    }

    renderStats() {
      const dom = this.dom;
      const type = this.store.state.dieType;
      const st = this.store.state.stats[type];
      dom.statCount.textContent = String(st.rolls);
      dom.statAvg.textContent = st.rolls > 0 ? (st.sum / st.rolls).toFixed(1).replace('.', ',') : '–';
      dom.statMax.textContent = String(st.maxCount);
      dom.statMin.textContent = String(st.minCount);
    }

    renderHistory(animateNewest) {
      const dom = this.dom;
      const type = this.store.state.dieType;
      const cfg = DICE[type];
      const list = this.store.state.history[type];
      dom.historyList.innerHTML = '';
      if (!list.length) {
        const empty = document.createElement('li');
        empty.className = 'history-empty';
        empty.textContent = 'Noch keine Würfe.';
        dom.historyList.appendChild(empty);
        return;
      }
      list.forEach((n, i) => {
        const chip = document.createElement('li');
        chip.className = 'history-chip';
        if (String(n).length >= 3) chip.classList.add('is-wide');
        if (n === cfg.max) chip.classList.add('is-crit');
        if (n === 1) chip.classList.add('is-fail');
        if (animateNewest && i === 0) chip.classList.add('is-new');
        chip.textContent = String(n);
        chip.title = `${cfg.label}: ${n}`;
        dom.historyList.appendChild(chip);
      });
    }

    poolEntryTitle(entry) {
      return entry.dice.map((d) => `${DICE[d.type].label} ${d.value}`).join(' · ') + ` = ${entry.total}`;
    }

    renderCustomStats() {
      const dom = this.dom;
      const st = this.store.state.custom.stats;
      dom.statCount.textContent = String(st.rolls);
      dom.statAvg.textContent = st.rolls > 0 ? (st.sum / st.rolls).toFixed(1).replace('.', ',') : '–';
      dom.statMax.textContent = st.rolls > 0 ? String(st.best) : '–';
      dom.statMin.textContent = String(this.store.poolSize());
    }

    renderCustomHistory(animateNewest) {
      const dom = this.dom;
      const list = this.store.state.custom.history;
      dom.historyList.innerHTML = '';
      if (!list.length) {
        const empty = document.createElement('li');
        empty.className = 'history-empty';
        empty.textContent = 'Noch keine Pool-Würfe.';
        dom.historyList.appendChild(empty);
        return;
      }
      list.forEach((entry, i) => {
        const verdict = customVerdict(entry);
        const chip = document.createElement('li');
        chip.className = 'history-chip';
        if (String(entry.total).length >= 3) chip.classList.add('is-wide');
        if (verdict.key === 'crit') chip.classList.add('is-crit');
        if (verdict.key === 'fail') chip.classList.add('is-fail');
        if (animateNewest && i === 0) chip.classList.add('is-new');
        chip.textContent = String(entry.total);
        chip.title = this.poolEntryTitle(entry);
        dom.historyList.appendChild(chip);
      });
    }

    renderPoolChips() {
      const dom = this.dom;
      const pool = this.store.state.custom.pool;
      const size = this.store.poolSize();
      dom.poolCount.innerHTML = `<b>${size}</b>/${MAX_POOL} Würfel`;
      const types = DICE_ORDER.filter((t) => pool[t] > 0);
      if (!types.length) {
        dom.poolChips.innerHTML = '<span class="pool-empty">Noch leer – tippe oben auf Würfel, um sie hinzuzufügen.</span>';
      } else {
        dom.poolChips.innerHTML = types.map((t) => (
          `<span class="pool-chip" data-type="${t}">` +
            `<span class="pool-chip-name">${DICE[t].label}</span>` +
            `<button type="button" class="pool-step" data-pool-dec="${t}" aria-label="${DICE[t].label} entfernen" title="Einen ${DICE[t].label} entfernen">−</button>` +
            `<b>${pool[t]}</b>` +
            `<button type="button" class="pool-step" data-pool-inc="${t}" aria-label="${DICE[t].label} hinzufügen" title="Einen ${DICE[t].label} hinzufügen">+</button>` +
          `</span>`
        )).join('');
      }
      Array.from(dom.poolPresets.querySelectorAll('.pool-preset')).forEach((btn) => {
        const preset = POOL_PRESETS.find((p) => p.id === btn.dataset.preset);
        btn.classList.toggle('is-active', !!preset && poolMatchesSpec(pool, preset.pool));
      });
      this.syncPoolControls();
    }

    syncPoolControls() {
      const dom = this.dom;
      const busy = this.store.state.mode !== 'idle';
      dom.poolPanel.querySelectorAll('button').forEach((btn) => {
        if (btn.classList.contains('pool-step')) {
          const inc = btn.dataset.poolInc;
          const dec = btn.dataset.poolDec;
          if (inc) btn.disabled = busy || this.store.poolSize() >= MAX_POOL;
          if (dec) btn.disabled = busy;
        } else if (btn.classList.contains('pool-preset')) {
          btn.disabled = busy;
        }
      });
    }

    syncModeSwitch() {
      const dom = this.dom;
      const state = this.store.state;
      dom.app.dataset.uiMode = state.uiMode;
      dom.modeBtns.forEach((btn) => {
        const active = btn.dataset.uiMode === state.uiMode;
        btn.setAttribute('aria-pressed', String(active));
        btn.disabled = state.mode !== 'idle';
      });
      dom.poolPanel.hidden = state.uiMode !== 'custom';
      const intro = document.querySelector('.intro');
      if (intro) intro.hidden = state.uiMode === 'custom';
    }

    syncPicker() {
      const dom = this.dom;
      const state = this.store.state;
      const busy = state.mode !== 'idle';
      const custom = state.uiMode === 'custom';
      const poolFull = custom && this.store.poolSize() >= MAX_POOL;
      dom.dieBtns.forEach((btn) => {
        if (!btn.dataset.baseTitle) btn.dataset.baseTitle = btn.title;
        const type = btn.dataset.die;
        if (custom) {
          const count = state.custom.pool[type] | 0;
          btn.setAttribute('aria-pressed', 'false');
          btn.classList.add('is-add');
          btn.classList.toggle('has-dice', count > 0);
          btn.dataset.poolCount = count > 0 ? String(count) : '+';
          btn.disabled = busy || poolFull;
          btn.title = `${DICE[type].label} zum Pool hinzufügen (${count} im Pool)`;
          btn.setAttribute('aria-label', `${DICE[type].label} zum Pool hinzufügen`);
        } else {
          const active = type === state.dieType;
          btn.setAttribute('aria-pressed', String(active));
          btn.classList.remove('is-add', 'has-dice');
          delete btn.dataset.poolCount;
          btn.disabled = busy;
          btn.title = btn.dataset.baseTitle;
          btn.removeAttribute('aria-label');
        }
      });
    }

    uiForDie() {
      const dom = this.dom;
      const state = this.store.state;
      const type = state.dieType;
      const cfg = DICE[type];
      dom.app.dataset.uiMode = 'single';
      dom.resultBadge.textContent = cfg.label;
      dom.stageMeta.textContent = cfg.meta;
      dom.statMaxLabel.textContent = type === 'd20' ? 'Nat 20' : 'Maximum';
      dom.statMinLabel.textContent = type === 'd20' ? 'Nat 1' : 'Patzer';
      dom.poolResults.hidden = true;
      dom.poolResults.innerHTML = '';
      this.syncModeSwitch();
      this.buildMeter(type);
      this.renderStats();
      this.renderHistory(false);
      this.syncPicker();
      this.widget.renderWidgetIdle();
      this.widget.syncResultExportButton();
    }

    setResultIdle() {
      const dom = this.dom;
      dom.resultCard.dataset.state = 'idle';
      dom.resultNumber.textContent = '?';
      dom.resultNumber.classList.remove('is-wide');
      dom.resultTitle.textContent = 'Bereit für den Wurf';
      dom.resultSub.textContent = 'Greif den Würfel, zieh ihn und lass los – oder starte einen Zufallswurf.';
      this.setMeter(0, 'idle');
    }

    showResult(type, n, animate) {
      const dom = this.dom;
      const verdict = verdictFor(type, n);
      dom.resultCard.dataset.state = verdict.key;
      dom.resultNumber.textContent = String(n);
      dom.resultNumber.classList.toggle('is-wide', String(n).length >= 3);
      dom.resultTitle.textContent = verdict.title;
      dom.resultSub.textContent = verdict.sub;
      this.setMeter(n, verdict.key);
      if (animate) {
        dom.resultNumber.classList.remove('is-pop');
        void dom.resultNumber.offsetWidth;
        dom.resultNumber.classList.add('is-pop');
      }
    }

    setCustomResultIdle() {
      const dom = this.dom;
      const size = this.store.poolSize();
      dom.resultCard.dataset.state = 'idle';
      dom.resultBadge.textContent = 'Custom';
      dom.resultNumber.textContent = '?';
      dom.resultNumber.classList.remove('is-wide');
      dom.poolResults.hidden = true;
      dom.poolResults.innerHTML = '';
      this.buildCustomMeter();
      this.setMeter(0, 'idle');
      if (!size) {
        dom.resultTitle.textContent = 'Pool ist leer';
        dom.resultSub.textContent = 'Tippe oben auf Würfel, um deinen Custom-Pool zusammenzustellen.';
      } else {
        dom.resultTitle.textContent = 'Pool bereit';
        dom.resultSub.textContent = 'Wirf alle zusammen – oder schleudere einen Würfel in die anderen.';
      }
    }

    renderPoolResults(entry, animate) {
      const dom = this.dom;
      dom.poolResults.innerHTML = '';
      if (!entry || !entry.dice.length) {
        dom.poolResults.hidden = true;
        return;
      }
      dom.poolResults.hidden = false;
      entry.dice.forEach((d, i) => {
        const cfg = DICE[d.type];
        const chip = document.createElement('span');
        chip.className = 'pool-result';
        if (d.value === cfg.max) chip.classList.add('is-max');
        if (d.value === 1) chip.classList.add('is-one');
        if (animate) {
          chip.classList.add('is-new');
          chip.style.animationDelay = `${Math.min(i * 38, 260)}ms`;
        }
        const label = document.createElement('span');
        label.textContent = cfg.label;
        const strong = document.createElement('b');
        strong.textContent = String(d.value);
        chip.append(label, strong);
        dom.poolResults.appendChild(chip);
      });
    }

    showCustomResult(entry, animate) {
      const dom = this.dom;
      const verdict = customVerdict(entry);
      dom.resultCard.dataset.state = verdict.key;
      dom.resultBadge.textContent = 'Custom';
      dom.resultNumber.textContent = String(entry.total);
      dom.resultNumber.classList.toggle('is-wide', String(entry.total).length >= 3);
      dom.resultTitle.textContent = verdict.title;
      dom.resultSub.textContent = verdict.sub;
      this.buildCustomMeter();
      this.setMeter(entry.total, verdict.key, Math.max(1, this.store.poolMaxTotal()));
      this.renderPoolResults(entry, animate);
      if (animate) {
        dom.resultNumber.classList.remove('is-pop');
        void dom.resultNumber.offsetWidth;
        dom.resultNumber.classList.add('is-pop');
      }
    }

    uiForCustom() {
      const dom = this.dom;
      const state = this.store.state;
      dom.app.dataset.uiMode = 'custom';
      const size = this.store.poolSize();
      dom.stageMeta.textContent = size
        ? `${size} Würfel · Hitbox-Kollisionen · Summe`
        : 'Custom-Pool · noch leer';
      dom.statMaxLabel.textContent = 'Bestwert';
      dom.statMinLabel.textContent = 'Würfel';
      this.syncModeSwitch();
      this.renderPoolChips();
      this.renderCustomStats();
      this.renderCustomHistory(false);
      this.syncPicker();
      dom.resultBadge.textContent = 'Custom';
      if (state.custom.last) this.showCustomResult(state.custom.last, false);
      else this.setCustomResultIdle();
      this.widget.renderWidgetIdle();
      this.widget.syncResultExportButton();
    }

    uiForMode() {
      if (this.store.state.uiMode === 'custom') this.uiForCustom();
      else this.uiForDie();
    }

    applyModeUI(mode) {
      const dom = this.dom;
      const store = this.store;
      const state = store.state;
      state.mode = mode;
      const busy = mode !== 'idle';
      const custom = state.uiMode === 'custom';
      const emptyPool = custom && store.poolSize() === 0;
      dom.rollBtn.disabled = busy || emptyPool;
      dom.rollBtn.classList.toggle('is-rolling', busy);
      dom.clearBtn.disabled = busy;
      if (custom) {
        dom.rollBtnLabel.textContent = mode === 'dragging' ? 'Wurf im Gange …' : mode === 'flying' ? 'Pool rollt …' : emptyPool ? 'Pool ist leer' : 'Alle auf einmal werfen';
      } else {
        dom.rollBtnLabel.textContent = mode === 'dragging' ? 'Wurf im Gange …' : mode === 'flying' ? 'Würfel fliegt …' : 'Zufällig werfen';
      }
      dom.rollBtn.title = custom
        ? 'Alle Würfel gleichzeitig werfen – sie kollidieren per Hitbox'
        : 'Würfel automatisch mit zufälligem Stoß werfen';

      if (custom) {
        dom.stageHintText.textContent = mode === 'dragging'
          ? 'Loslassen zum Schleudern'
          : mode === 'flying'
            ? 'Würfel kollidieren …'
            : 'Würfel greifen · leere Fläche greift Pool';
      } else {
        dom.stageHintText.textContent = mode === 'dragging'
          ? 'Loslassen zum Werfen'
          : mode === 'flying'
            ? 'Der Würfel rollt …'
            : 'Würfel greifen · ziehen · loslassen';
      }
      dom.stageHint.classList.toggle('is-active', busy);
      dom.stageHint.classList.toggle('is-charging', mode === 'dragging');
      if (mode !== 'dragging') {
        dom.spinFill.style.width = '0%';
        dom.spinMult.textContent = '×1.0';
      }

      this.syncPicker();
      this.syncModeSwitch();
      this.syncPoolControls();
      if (busy) this.widget.renderWidgetBusy(mode);
      else this.widget.syncWidgetButton('idle');
      this.widget.syncResultExportButton();

      if (busy) {
        dom.resultCard.dataset.state = 'rolling';
        dom.resultBadge.textContent = custom ? 'Custom' : DICE[state.dieType].label;
        dom.resultNumber.textContent = '…';
        dom.resultNumber.classList.remove('is-wide');
        if (custom) {
          dom.resultTitle.textContent = mode === 'dragging' ? 'Wurf im Gange' : 'Pool rollt …';
          dom.resultSub.textContent = mode === 'dragging'
            ? 'Kreis ihn für mehr Tempo – dann loslassen.'
            : 'Die Würfel prallen voneinander ab – die Physik entscheidet.';
          dom.poolResults.hidden = true;
          dom.poolResults.innerHTML = '';
          this.buildCustomMeter();
        } else {
          dom.resultTitle.textContent = mode === 'dragging' ? 'Wurf im Gange' : 'Der Würfel fliegt …';
          dom.resultSub.textContent = mode === 'dragging'
            ? 'Kreis ihn für mehr Tempo – dann loslassen.'
            : 'Die Physik entscheidet, wo er liegen bleibt.';
        }
        this.setMeter(0, 'rolling');
        dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      }
    }

    triggerStageFx(key) {
      const dom = this.dom;
      if (reducedMotion) return;
      dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      void dom.stageFrame.offsetWidth;
      if (key === 'crit') dom.stageFrame.classList.add('fx-crit');
      if (key === 'fail') dom.stageFrame.classList.add('fx-fail');
    }

    updateSoundButton() {
      const dom = this.dom;
      const on = this.store.state.soundOn;
      dom.soundBtn.setAttribute('aria-pressed', String(on));
      dom.soundLabel.textContent = on ? 'Klang an' : 'Klang aus';
    }
  }

  Arcana.MainView = MainView;
})(window);

/*
 * Arcana Dice Tray – host bridge: URL parameters, postMessage protocol and the
 * global ArcanaDice / ArcanaD20 APIs.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const Rules = Arcana.Rules;
  const { URL_PARAMS, EMBED, parsePoolSpec, parseBonusValue, parseTargetValue, sanitizeCheckLabel, normalizeEnableValue } = Rules;

  class EmbedBridge {
    constructor({ session, bus, dom }) {
      this.session = session;
      this.bus = bus;
      this.dom = dom;
    }

    applyUrlConfig() {
      const session = this.session;
      const store = session.store;
      const state = store.state;
      const checkConfig = store.checkConfig;
      const rollUi = store.rollUi;

      if (EMBED) {
        document.documentElement.classList.add('is-embed');
        document.body.classList.add('is-embed');
        if (URL_PARAMS.get('transparent') === '1' || URL_PARAMS.get('bg') === 'none') {
          document.documentElement.classList.add('is-transparent');
          document.body.classList.add('is-transparent');
        }
        // Embeds are deterministic: no localStorage, sound off unless sound=1.
        const s = (URL_PARAMS.get('sound') || '').toLowerCase();
        state.soundOn = s === '1' || s === 'on' || s === 'true';
      } else if (URL_PARAMS.has('sound')) {
        const s = (URL_PARAMS.get('sound') || '').toLowerCase();
        state.soundOn = s === '1' || s === 'on' || s === 'true';
      }

      const qDieRaw = URL_PARAMS.get('die');
      const qDie = qDieRaw ? Rules.normalizeDieType(qDieRaw) : null;
      if (qDie) state.dieType = qDie;

      const rawMode = (URL_PARAMS.get('mode') || '').toLowerCase();
      const explicitMode = rawMode === 'custom' || rawMode === 'pool' ? 'custom'
        : rawMode === 'single' || rawMode === 'solo' ? 'single'
          : rawMode === 'cup' || rawMode === 'becher' ? 'cup' : null;

      if (URL_PARAMS.has('rolls') && Arcana.CupState) {
        const parsedRolls = Arcana.CupState.validateRolls(URL_PARAMS.get('rolls'));
        if (parsedRolls !== null) state.cup.rolls = parsedRolls;
      }

      const hasPoolParam = URL_PARAMS.has('pool');
      const hasDiceParam = URL_PARAMS.has('dice');
      const specRaw = hasPoolParam ? URL_PARAMS.get('pool') : (hasDiceParam ? URL_PARAMS.get('dice') : null);
      const specParsed = specRaw !== null ? parsePoolSpec(specRaw) : null;
      let derivedDie = null;
      if (specParsed) {
        if (explicitMode === 'cup') {
          if (store.poolSize(specParsed) > 0) state.cup.pool = specParsed;
        } else {
          state.custom.pool = specParsed;
          store.resetCustomResults();
        }
        const specTypes = store.poolTypes(specParsed);
        if (specTypes.length === 1) derivedDie = specTypes[0];
      }

      if (explicitMode) {
        state.uiMode = explicitMode;
        if (explicitMode === 'single' && derivedDie && !qDie) state.dieType = derivedDie;
      } else if (specParsed) {
        // "dice/pool" with a single die → single mode; multiple dice → custom pool.
        if (derivedDie) {
          state.uiMode = 'single';
          if (!qDie) state.dieType = derivedDie;
        } else {
          state.uiMode = 'custom';
        }
      } else if (EMBED && !qDie) {
        // Bare embed (no valid dice/pool/die params) starts as a clean single W20.
        state.uiMode = 'single';
        state.dieType = 'd20';
      }

      // Optional D&D-style check config: bonus (may repeat), target/dc, label.
      const bonusParams = URL_PARAMS.getAll('bonus');
      if (bonusParams.length) {
        const parsedBonus = parseBonusValue(bonusParams);
        if (parsedBonus !== null) checkConfig.bonus = parsedBonus;
      }
      if (URL_PARAMS.has('target') || URL_PARAMS.has('dc')) {
        const rawTarget = URL_PARAMS.has('target') ? URL_PARAMS.get('target') : URL_PARAMS.get('dc');
        const lowered = String(rawTarget == null ? '' : rawTarget).trim().toLowerCase();
        if (lowered === '' || lowered === 'none' || lowered === 'null') {
          checkConfig.target = null;
        } else {
          const t = parseTargetValue(rawTarget);
          if (t !== null) checkConfig.target = t;
        }
      }
      if (URL_PARAMS.has('label')) checkConfig.label = sanitizeCheckLabel(URL_PARAMS.get('label'));
      if (URL_PARAMS.has('reroll')) rollUi.reroll = Rules.normalizeRerollValue(URL_PARAMS.get('reroll'));
      if (URL_PARAMS.has('export')) rollUi.exportButton = normalizeEnableValue(URL_PARAMS.get('export'));
    }

    exposeGlobals() {
      const session = this.session;
      const store = session.store;
      const state = store.state;
      const bus = this.bus;

      // Public scriptable API (also mirrored to window.ArcanaDice for embeds).
      const api = {
        version: '1.1',
        roll: (target) => session.apiRoll(target),
        setMode: (mode) => session.apiSetMode(mode),
        setPool: (pool) => session.apiSetPool(pool),
        setDie: (type) => session.setDieFromApi(type),
        addDie: (type) => session.apiAddDie(type),
        removeDie: (type) => session.removePoolDie(type),
        setCup: (options) => session.apiSetCup(options),
        toggleHold: (index) => session.apiToggleHold(index),
        setHeld: (spec) => session.apiSetHeld(spec),
        newTurn: () => session.apiNewTurn(),
        getCupState: () => session.getCupState(),
        setCheck: (patch) => session.setCheckConfig(patch),
        setReroll: (raw) => session.setRerollSetting(raw),
        setExportButton: (enabled) => session.setExportButtonSetting(enabled),
        exportImage: (options) => session.exportResultImage(options),
        setBonus: (bonus) => session.setCheckConfig({ bonus }),
        setTarget: (target) => session.setCheckConfig({ target }),
        clear: () => session.apiClear(),
        setSound(on) {
          state.soundOn = !!on;
          session.mainView.updateSoundButton();
          store.save();
          return state.soundOn;
        },
        getState: () => session.getPublicState(),
        on: (name, handler) => bus.add(bus.apiListeners, name, handler),
        off: (name, handler) => bus.remove(bus.apiListeners, name, handler)
      };
      global.ArcanaDice = api;

      // Debug / integration surface (kept compatible with earlier single-die tests).
      global.ArcanaD20 = {
        autoThrow: () => session.startPrimaryThrow(),
        rollAll: () => session.startPoolThrow(),
        selectDie: (type) => session.selectDie(type),
        setMode: (mode, options) => session.setUiMode(mode, options),
        setPool: (pool) => session.apiSetPool(pool),
        addDie: (type) => session.apiAddDie(type),
        removeDie: (type) => session.removePoolDie(type),
        setCup: (options) => session.apiSetCup(options),
        toggleHold: (index) => session.apiToggleHold(index),
        setHeld: (spec) => session.apiSetHeld(spec),
        newTurn: () => session.apiNewTurn(),
        getCupState: () => session.getCupState(),
        setCheck: (patch) => session.setCheckConfig(patch),
        setReroll: (raw) => session.setRerollSetting(raw),
        setExportButton: (enabled) => session.setExportButtonSetting(enabled),
        exportImage: (options) => session.exportResultImage(options),
        getState: () => session.getDebugState(),
        screenCenter: () => session.screenCenter()
      };
    }

    emitError(message, directTarget) {
      this.bus.emitError(message, directTarget);
    }

    handleIncomingMessage(event) {
      const session = this.session;
      const store = session.store;
      const state = store.state;
      const bus = this.bus;
      const data = event.data;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      if (data.source === 'arcana-dice') return;
      switch (data.type) {
        case 'arcana:roll': {
          const patch = {};
          let hasPatch = false;
          if ('bonus' in data) { patch.bonus = data.bonus; hasPatch = true; }
          if ('target' in data) { patch.target = data.target; hasPatch = true; }
          else if ('dc' in data) { patch.dc = data.dc; hasPatch = true; }
          if ('label' in data) { patch.label = data.label; hasPatch = true; }
          if (hasPatch && !session.setCheckConfig(patch)) {
            this.emitError('Ungültige Ziel-/Bonus-Angabe.', event.source);
            break;
          }
          const rollTarget = data.pool !== undefined ? data.pool : (data.die !== undefined ? data.die : (data.dice !== undefined ? data.dice : undefined));
          session.apiRoll(rollTarget).catch((err) => this.emitError(err.message, event.source));
          break;
        }
        case 'arcana:set-check': {
          const patch = data.check && typeof data.check === 'object' ? data.check : data;
          let hasAny = false;
          const clean = {};
          if ('bonus' in patch) { clean.bonus = patch.bonus; hasAny = true; }
          if ('target' in patch) { clean.target = patch.target; hasAny = true; }
          else if ('dc' in patch) { clean.dc = patch.dc; hasAny = true; }
          if ('label' in patch) { clean.label = patch.label; hasAny = true; }
          if (!hasAny || !session.setCheckConfig(clean)) this.emitError('Ziel/Bonus konnte nicht gesetzt werden.', event.source);
          break;
        }
        case 'arcana:set-pool':
          if (!session.apiSetPool(data.pool)) this.emitError('Ungültiger Pool: ' + String(data.pool), event.source);
          break;
        case 'arcana:set-mode':
          if (!session.apiSetMode(data.mode)) this.emitError('Modus konnte nicht gewechselt werden.', event.source);
          break;
        case 'arcana:set-cup': {
          const opts = {};
          if ('dice' in data) opts.dice = data.dice;
          else if ('pool' in data) opts.dice = data.pool;
          if ('rolls' in data) opts.rolls = data.rolls;
          if (!session.apiSetCup(opts)) this.emitError('Becher-Konfiguration konnte nicht gesetzt werden.', event.source);
          break;
        }
        case 'arcana:hold': {
          let ok = false;
          if (Array.isArray(data.held)) ok = session.apiSetHeld(data.held);
          else if (Array.isArray(data.indices)) ok = session.apiSetHeld(data.indices);
          else if ('index' in data) ok = session.apiToggleHold(data.index);
          if (!ok) this.emitError('Halten konnte nicht geändert werden.', event.source);
          break;
        }
        case 'arcana:new-turn':
          if (!session.apiNewTurn()) this.emitError('Neuer Zug konnte nicht gestartet werden.', event.source);
          break;
        case 'arcana:set-die':
          if (!session.setDieFromApi(data.die)) this.emitError('Würfel konnte nicht gewechselt werden.', event.source);
          break;
        case 'arcana:add-die':
          if (!session.apiAddDie(data.die)) this.emitError('Würfel konnte nicht hinzugefügt werden.', event.source);
          break;
        case 'arcana:remove-die':
          if (!session.removePoolDie(data.die)) this.emitError('Würfel konnte nicht entfernt werden.', event.source);
          break;
        case 'arcana:clear':
          session.clearCurrent();
          break;
        case 'arcana:set-sound':
          state.soundOn = !!data.on;
          session.mainView.updateSoundButton();
          store.save();
          break;
        case 'arcana:set-reroll':
          if (!('reroll' in data)) this.emitError('reroll fehlt.', event.source);
          else session.setRerollSetting(data.reroll);
          break;
        case 'arcana:set-export':
          session.setExportButtonSetting(normalizeEnableValue(data.enabled !== undefined ? data.enabled : data.export));
          break;
        case 'arcana:export-image': {
          const opts = Object.assign({}, data.options && typeof data.options === 'object' ? data.options : {});
          if (data.format !== undefined && opts.format === undefined) opts.format = data.format;
          if (data.size !== undefined && opts.size === undefined) opts.size = data.size;
          if (data.quality !== undefined && opts.quality === undefined) opts.quality = data.quality;
          if (data.filename !== undefined && opts.filename === undefined) opts.filename = data.filename;
          if (data.download !== undefined) opts.download = !!data.download;
          session.exportResultImage(opts, { emit: false })
            .then((res) => bus.emitEvent('image', {
              dataUrl: res.dataUrl,
              mime: res.mime,
              format: res.format,
              width: res.width,
              height: res.height,
              bytes: res.bytes,
              filename: res.filename,
              cols: res.cols,
              rows: res.rows,
              cellSize: res.cellSize,
              diceCount: res.diceCount,
              mode: state.uiMode
            }, event.source))
            .catch((err) => this.emitError(err.message || 'Bild-Export fehlgeschlagen.', event.source));
          break;
        }
        case 'arcana:get-state':
          bus.emitEvent('state', { state: session.getPublicState() }, event.source);
          break;
        default:
          break;
      }
    }

    scheduleReady() {
      const session = this.session;
      const store = session.store;
      const state = store.state;
      const api = global.ArcanaDice;
      global.setTimeout(() => {
        this.bus.emitEvent('ready', {
          version: api.version,
          mode: state.uiMode,
          poolExpr: state.uiMode === 'custom' ? store.poolExprFromCounts()
            : state.uiMode === 'cup' ? store.poolExprFromCounts(state.cup.pool) : '',
          die: state.dieType,
          check: Object.assign({}, store.checkConfig),
          reroll: store.rollUi.reroll,
          exportButton: store.rollUi.exportButton,
          formula: session.widget.formulaText(),
          cup: session.getCupState()
        });
        const auto = URL_PARAMS.get('autoroll') === '1' || URL_PARAMS.get('autostart') === '1';
        if (auto) global.setTimeout(() => { api.roll().catch(() => {}); }, 60);
      }, 0);
    }
  }

  Arcana.EmbedBridge = EmbedBridge;
})(window);

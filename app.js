(() => {
  'use strict';

  /* ============================================================
     Helpers, dice definitions & state
     ============================================================ */
  const TAU = Math.PI * 2;
  const UP = new THREE.Vector3(0, 1, 0);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DICE_ORDER = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
  const DICE = {
    d4:   { id: 'd4',   label: 'W4',   max: 4,   radius: 0.74, start: 4,  meta: '4 Flächen · echte Physik · 1–4' },
    d6:   { id: 'd6',   label: 'W6',   max: 6,   radius: 0.70, start: 6,  meta: '6 Flächen · echte Physik · 1–6' },
    d8:   { id: 'd8',   label: 'W8',   max: 8,   radius: 0.62, start: 8,  meta: '8 Flächen · echte Physik · 1–8' },
    d10:  { id: 'd10',  label: 'W10',  max: 10,  radius: 0.66, start: 10, meta: '10 Flächen · echte Physik · 1–10' },
    d12:  { id: 'd12',  label: 'W12',  max: 12,  radius: 0.58, start: 12, meta: '12 Flächen · echte Physik · 1–12' },
    d20:  { id: 'd20',  label: 'W20',  max: 20,  radius: 0.62, start: 20, meta: '20 Flächen · echte Physik · 1–20' },
    d100: { id: 'd100', label: 'W100', max: 100, radius: 0.72, start: 100, meta: '100 Flächen · echte Physik · 1–100' }
  };

  const STORAGE_KEY = 'arcana-dice-tray-v2';
  const MAX_POOL = 10;
  const POOL_PRESETS = [
    { id: 'marvel', label: 'Marvel · 3×W6', pool: { d6: 3 } },
    { id: 'duo', label: 'W20 + 2×W6', pool: { d20: 1, d6: 2 } },
    { id: 'tour', label: 'W4–W100', pool: { d4: 1, d6: 1, d8: 1, d10: 1, d12: 1, d20: 1, d100: 1 } }
  ];
  const URL_PARAMS = new URLSearchParams(window.location.search);
  const EMBED = URL_PARAMS.get('embed') === '1' || URL_PARAMS.get('embed') === 'true';

  const $ = (selector) => document.querySelector(selector);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  const dom = {
    app: $('.app'),
    modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
    widgetTitle: $('#widgetTitle'),
    widgetFormula: $('#widgetFormula'),
    widgetTarget: $('#widgetTarget'),
    widgetBottom: $('#widgetBottom'),
    widgetTotal: $('#widgetTotal'),
    widgetHeadline: $('#widgetHeadline'),
    widgetBreakdown: $('#widgetBreakdown'),
    widgetRollBtn: $('#widgetRollBtn'),
    widgetRollLabel: $('#widgetRollLabel'),
    widgetExportBtn: $('#widgetExportBtn'),
    resultExportBtn: $('#resultExportBtn'),
    panel: $('.panel'),
    resultCard: $('#resultCard'),
    resultBadge: $('#resultBadge'),
    resultNumber: $('#resultNumber'),
    resultTitle: $('#resultTitle'),
    resultSub: $('#resultSub'),
    resultMeter: $('#resultMeter'),
    poolResults: $('#poolResults'),
    poolPanel: $('#poolPanel'),
    poolCount: $('#poolCount'),
    poolChips: $('#poolChips'),
    poolPresets: $('#poolPresets'),
    rollBtn: $('#rollBtn'),
    rollBtnLabel: $('#rollBtnLabel'),
    statCount: $('#statCount'),
    statAvg: $('#statAvg'),
    statMax: $('#statMax'),
    statMin: $('#statMin'),
    statMaxLabel: $('#statMaxLabel'),
    statMinLabel: $('#statMinLabel'),
    historyList: $('#historyList'),
    clearBtn: $('#clearBtn'),
    soundBtn: $('#soundBtn'),
    soundLabel: $('#soundLabel'),
    dieBtns: Array.from(document.querySelectorAll('.die-btn')),
    stageFrame: $('#stageFrame'),
    stageShell: $('#stageShell'),
    stageView: $('#stageView'),
    stageFallback: $('#stageFallback'),
    stageHint: $('#stageHint'),
    stageHintText: $('#stageHintText'),
    stageMeta: $('#stageMeta'),
    spinFill: $('#spinFill'),
    spinMult: $('#spinMult'),
    canvas: $('#stage')
  };

  function blankStats() {
    const out = {};
    DICE_ORDER.forEach((t) => { out[t] = { rolls: 0, sum: 0, maxCount: 0, minCount: 0 }; });
    return out;
  }
  function blankHistory() {
    const out = {};
    DICE_ORDER.forEach((t) => { out[t] = []; });
    return out;
  }
  function blankLast() {
    const out = {};
    DICE_ORDER.forEach((t) => { out[t] = null; });
    return out;
  }
  function blankPool() {
    const out = {};
    DICE_ORDER.forEach((t) => { out[t] = 0; });
    return out;
  }
  function defaultCustom() {
    return {
      pool: Object.assign(blankPool(), { d6: 3 }),
      last: null,
      history: [],
      stats: { rolls: 0, sum: 0, best: 0 }
    };
  }
  function blankCustomStats() {
    return { rolls: 0, sum: 0, best: 0 };
  }

  const state = {
    dieType: 'd20',
    uiMode: 'single', // single | custom
    stats: blankStats(),
    history: blankHistory(),
    last: blankLast(),
    custom: defaultCustom(),
    soundOn: true,
    mode: 'idle' // idle | dragging | flying
  };

  // Per-roll D&D-style check configuration (optional): flat bonus, target/DC, label.
  const checkConfig = { bonus: 0, target: null, label: '' };

  // Compact widget roll button behaviour after a result.
  // 'label' = keep the normal "Würfeln" label (default, no "Nochmal"),
  // any string = show that label (e.g. "Nochmal"), false = hide the button after a roll.
  const rollUi = { reroll: 'label', exportButton: true };

  function normalizeEnableValue(raw) {
    if (raw === undefined) return true;
    if (typeof raw === 'boolean') return raw;
    const s = String(raw).trim().toLowerCase();
    return !(s === '0' || s === 'false' || s === 'off' || s === 'no' || s === 'none' || s === 'aus' || s === 'hide');
  }

  function normalizeRerollValue(raw) {
    if (raw === undefined) return 'label';
    if (raw === false || raw === null) return false;
    if (raw === true) return 'Nochmal';
    const s = String(raw).trim();
    const low = s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
    if (low === '' || low === 'label' || low === 'default' || low === 'wuerfeln' || low === 'wurfeln' || low === 'normal') return 'label';
    if (low === '0' || low === 'false' || low === 'off' || low === 'no' || low === 'none' || low === 'nie' || low === 'aus' || low === 'hide') return false;
    if (low === '1' || low === 'true' || low === 'on' || low === 'yes' || low === 'nochmal') return 'Nochmal';
    return s.slice(0, 20);
  }

  function parseBonusValue(raw) {
    if (raw == null || raw === '') return 0;
    if (Array.isArray(raw)) {
      let sum = 0;
      for (const item of raw) {
        const v = parseBonusValue(item);
        if (v === null) return null;
        sum += v;
      }
      return sum;
    }
    if (typeof raw === 'number') return Number.isFinite(raw) ? Math.trunc(raw) : null;
    let s = String(raw).trim().replace(/−/g, '-');
    if (!s) return 0;
    if (/\s/.test(s)) {
      // Unencoded '+' in a URL query turns into a space, so spaces between
      // terms count as '+', while spaces around explicit signs are ignored.
      s = s.replace(/\s*([+-])\s*/g, '$1').replace(/\s+/g, '+');
    }
    s = s.replace(/\++/g, '+').replace(/\+-/g, '-').replace(/-\+/g, '-');
    if (!/^[+-]?\d+(?:[+-]\d+)*$/.test(s)) return null;
    const parts = s.match(/[+-]?\d+/g);
    return parts ? parts.reduce((sum, part) => sum + parseInt(part, 10), 0) : 0;
  }

  function parseTargetValue(raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? Math.trunc(raw) : null;
    const s = String(raw).trim().replace(',', '.');
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }

  function sanitizeCheckLabel(raw) {
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 48);
  }

  function signedBonus(bonus) {
    return bonus > 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
  }

  function signedBonusSpaced(bonus) {
    return bonus > 0 ? `+ ${bonus}` : `− ${Math.abs(bonus)}`;
  }

  function evaluateCheck(raw, dice) {
    const bonus = checkConfig.bonus;
    const total = raw + bonus;
    const target = checkConfig.target;
    const success = target == null ? null : total >= target;
    const singleD20 = dice.length === 1 && dice[0].type === 'd20';
    return {
      bonus,
      total,
      target,
      success,
      natural20: singleD20 && dice[0].value === 20,
      natural1: singleD20 && dice[0].value === 1
    };
  }

  function poolTypes(pool) {
    const src = pool || state.custom.pool;
    const out = [];
    DICE_ORDER.forEach((t) => {
      const n = Math.max(0, Math.min(MAX_POOL, src[t] | 0));
      for (let i = 0; i < n; i++) out.push(t);
    });
    return out;
  }
  function poolSize(pool) {
    return poolTypes(pool).length;
  }
  function poolMaxTotal(pool) {
    return poolTypes(pool).reduce((sum, t) => sum + DICE[t].max, 0);
  }
  function poolMinTotal(pool) {
    return poolSize(pool);
  }
  function resetCustomResults() {
    state.custom.last = null;
    state.custom.history = [];
    state.custom.stats = blankCustomStats();
  }
  function parsePoolSpec(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      const pool = blankPool();
      let total = 0;
      for (const key of Object.keys(raw)) {
        const type = key === 'w100' ? 'd100' : key === 'w20' ? 'd20' : key === 'w12' ? 'd12' : key === 'w10' ? 'd10' : key === 'w8' ? 'd8' : key === 'w6' ? 'd6' : key === 'w4' ? 'd4' : key;
        if (!DICE[type]) return null;
        const n = Number(raw[key]);
        if (!Number.isInteger(n) || n < 0) return null;
        pool[type] += n;
        total += n;
      }
      return total <= MAX_POOL ? pool : null;
    }
    if (Array.isArray(raw)) {
      const pool = blankPool();
      if (raw.length > MAX_POOL) return null;
      for (const item of raw) {
        const type = String(item).toLowerCase().replace(/^w/, 'd');
        if (!DICE[type]) return null;
        pool[type] += 1;
      }
      return pool;
    }
    const text = String(raw).trim();
    if (!text) return blankPool();
    const pool = blankPool();
    let total = 0;
    // Parse one dice token such as "3d6", "d20", "3×W6" or "W6".
    function addToken(token) {
      const m = token.match(/^(\d+)?\s*[x×*]?\s*[dDwW]?\s*(4|6|8|10|12|20|100)$/);
      if (!m) return false;
      const count = m[1] === undefined ? 1 : parseInt(m[1], 10);
      const type = 'd' + m[2];
      if (!DICE[type] || !Number.isInteger(count) || count < 1) return false;
      pool[type] += count;
      total += count;
      return total <= MAX_POOL;
    }
    const rawTokens = text.split(/[+,;]+/).map((s) => s.trim()).filter(Boolean);
    for (const token of rawTokens) {
      // An unencoded '+' in a URL query is decoded as a space: "1d20 1d4".
      if (addToken(token)) continue;
      if (/\s/.test(token)) {
        const parts = token.split(/\s+/).filter(Boolean);
        let allOk = parts.length > 1;
        for (const part of parts) {
          if (!addToken(part)) { allOk = false; break; }
        }
        if (allOk) continue;
      }
      return null;
    }
    return total > 0 ? pool : null;
  }
  function poolMatchesSpec(counts, spec) {
    return DICE_ORDER.every((t) => ((counts && counts[t]) | 0) === ((spec && spec[t]) | 0));
  }
  function validPoolEntry(entry, expectedTypes) {
    if (!entry || typeof entry !== 'object' || !Array.isArray(entry.dice)) return null;
    if (entry.dice.length !== expectedTypes.length) return null;
    let total = 0;
    const dice = [];
    for (let i = 0; i < expectedTypes.length; i++) {
      const d = entry.dice[i];
      if (!d || d.type !== expectedTypes[i] || !DICE[d.type]) return null;
      const value = Number(d.value);
      if (!Number.isInteger(value) || value < 1 || value > DICE[d.type].max) return null;
      dice.push({ type: d.type, value });
      total += value;
    }
    return { total, dice };
  }

  function loadState() {
    if (EMBED) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;

      if (typeof saved.dieType === 'string' && DICE[saved.dieType]) state.dieType = saved.dieType;
      if (typeof saved.soundOn === 'boolean') state.soundOn = saved.soundOn;
      if (saved.uiMode === 'custom' || saved.uiMode === 'single') state.uiMode = saved.uiMode;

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
        const parsedPool = parsePoolSpec(sc.pool);
        if (parsedPool) state.custom.pool = parsedPool;
        const expected = poolTypes(state.custom.pool);
        const last = validPoolEntry(sc.last, expected);
        state.custom.last = last;
        if (Array.isArray(sc.history)) {
          const hist = [];
          for (const rawEntry of sc.history) {
            const entry = validPoolEntry(rawEntry, expected);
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
    } catch (_) { /* localStorage can be unavailable on file:// – that's fine */ }
  }

  function saveState() {
    if (EMBED) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        dieType: state.dieType,
        uiMode: state.uiMode,
        soundOn: state.soundOn,
        stats: state.stats,
        history: state.history,
        last: state.last,
        custom: state.custom
      }));
    } catch (_) { /* ignore */ }
  }

  /* Fair random helpers. */
  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      let value;
      do {
        window.crypto.getRandomValues(buf);
        value = buf[0];
      } while (value >= limit);
      return value % max;
    }
    return Math.floor(Math.random() * max);
  }

  function randFloat() {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] / 0x100000000;
    }
    return Math.random();
  }

  /* The 3D layer returns the final result directly (for W100: tens + units). */
  function resolveRawResult(type, raw) {
    return raw;
  }

  function anchorValueForResult(type, value) {
    return value;
  }

  function randomRawFor(type) {
    return randomInt(DICE[type].max) + 1;
  }

  /* ============================================================
     UI
     ============================================================ */
  let meterSegments = [];

  function fillMeter(segCount) {
    dom.resultMeter.innerHTML = '';
    meterSegments = [];
    for (let i = 0; i < segCount; i++) {
      const seg = document.createElement('i');
      dom.resultMeter.appendChild(seg);
      meterSegments.push(seg);
    }
  }

  function buildMeter(type) {
    const max = DICE[type].max;
    fillMeter(Math.min(max, 20));
  }

  function buildCustomMeter() {
    const max = poolMaxTotal();
    if (max <= 0) { fillMeter(0); return; }
    fillMeter(Math.min(max, 20));
  }

  function setMeter(value, stateKey, maxOverride) {
    const max = maxOverride || DICE[state.dieType].max;
    const segCount = meterSegments.length || 1;
    const active = value > 0 ? Math.max(1, Math.round((value / max) * segCount)) : 0;
    dom.resultMeter.dataset.state = stateKey || '';
    meterSegments.forEach((seg, i) => {
      seg.classList.toggle('is-on', i < active);
    });
  }

  function verdictFor(type, n) {
    const cfg = DICE[type];
    const max = cfg.max;

    if (type === 'd20') {
      if (n === 20) return { key: 'crit', title: 'Natürliche 20', sub: 'Kritischer Treffer! Das Schicksal meint es gut mit dir.' };
      if (n === 1) return { key: 'fail', title: 'Natürliche 1', sub: 'Patzer. Dieser Wurf geht hoffentlich als Anekdote in die Chroniken ein.' };
      if (n >= 18) return { key: 'good', title: 'Starker Wurf', sub: 'Fast an der Spitze. Das sitzt.' };
      if (n >= 15) return { key: 'good', title: 'Sicherer Wurf', sub: 'Deutlich über dem Durchschnitt.' };
      if (n >= 10) return { key: 'ok', title: 'Ordentlicher Wurf', sub: 'Verlässlich. Genau in der Mitte des Schicksals.' };
      if (n >= 6) return { key: 'low', title: 'Knapper Wurf', sub: 'Kein Glanzstück – aber auch kein Patzer.' };
      return { key: 'low', title: 'Schwacher Wurf', sub: 'Autsch. Vielleicht hilft ja ein Bonus.' };
    }

    if (type === 'd100') {
      if (n === 100) return { key: 'crit', title: 'Perfekter Hunderter', sub: 'Die 100 – das Maximum des W100.' };
      if (n === 1) return { key: 'fail', title: 'Patzer', sub: 'Die 1. Mehr geht kaum schief.' };
      if (n >= 75) return { key: 'good', title: 'Starker Wurf', sub: `${n} von 100 – das sitzt.` };
      if (n >= 35) return { key: 'ok', title: 'Ordentlicher Wurf', sub: `${n} von 100 – solide Mitte.` };
      return { key: 'low', title: 'Knapper Wurf', sub: `${n} von 100 – kein Glanzstück.` };
    }

    if (n === max) return { key: 'crit', title: 'Maximum', sub: `Die ${max} – höher geht es mit dem ${cfg.label} nicht.` };
    if (n === 1) return { key: 'fail', title: 'Patzer', sub: 'Die 1. Mehr geht kaum schief.' };
    const ratio = (n - 1) / (max - 1);
    if (ratio >= 0.72) return { key: 'good', title: 'Starker Wurf', sub: `${n} von ${max} – das sitzt.` };
    if (ratio >= 0.4) return { key: 'ok', title: 'Ordentlicher Wurf', sub: `${n} von ${max} – solide Mitte.` };
    return { key: 'low', title: 'Knapper Wurf', sub: `${n} von ${max} – kein Glanzstück.` };
  }

  function renderStats() {
    const type = state.dieType;
    const st = state.stats[type];
    dom.statCount.textContent = String(st.rolls);
    dom.statAvg.textContent = st.rolls > 0 ? (st.sum / st.rolls).toFixed(1).replace('.', ',') : '–';
    dom.statMax.textContent = String(st.maxCount);
    dom.statMin.textContent = String(st.minCount);
  }

  function renderHistory(animateNewest) {
    const type = state.dieType;
    const cfg = DICE[type];
    const list = state.history[type];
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

  function customVerdict(entry) {
    const dice = entry.dice || [];
    const n = dice.length;
    if (!n) return { key: 'ok', title: 'Leerer Pool', sub: 'Wähle Würfel für deinen Pool aus.' };
    if (n === 1) return verdictFor(dice[0].type, dice[0].value);
    let maxCount = 0;
    let ones = 0;
    let maxTotal = 0;
    dice.forEach((d) => {
      const cfg = DICE[d.type];
      if (d.value === cfg.max) maxCount += 1;
      if (d.value === 1) ones += 1;
      maxTotal += cfg.max;
    });
    const total = entry.total;
    const pureD6 = dice.every((d) => d.type === 'd6');
    if (maxCount === n) {
      return { key: 'crit', title: 'Perfekter Pool', sub: `${total} Punkte – alle ${n} Würfel zeigen ihr Maximum.` };
    }
    if (pureD6 && n >= 3 && maxCount >= 2) {
      return { key: 'crit', title: 'Fantastischer Wurf', sub: `${total} Punkte – mindestens zwei Sechsen im Pool.` };
    }
    if (ones === n) {
      return { key: 'fail', title: 'Totalausfall', sub: `${total} Punkte – jeder Würfel zeigt eine 1.` };
    }
    if (ones >= Math.ceil(n / 2)) {
      return { key: 'fail', title: 'Patzer-Pool', sub: `${total} Punkte – zu viele Einsen im Pool.` };
    }
    if (maxCount >= 2) {
      return { key: 'good', title: 'Starker Pool', sub: `${total} Punkte – ${maxCount}× Maximum dabei.` };
    }
    const ratio = maxTotal > n ? (total - n) / (maxTotal - n) : 1;
    if (ratio >= 0.68) return { key: 'good', title: 'Starker Pool', sub: `${total} Punkte – das sitzt.` };
    if (ratio >= 0.38) return { key: 'ok', title: 'Ordentlicher Pool', sub: `${total} Punkte – solide Mitte.` };
    return { key: 'low', title: 'Knapper Pool', sub: `${total} Punkte – kein Glanzstück, aber auch kein Patzer.` };
  }

  function poolEntryTitle(entry) {
    return entry.dice.map((d) => `${DICE[d.type].label} ${d.value}`).join(' · ') + ` = ${entry.total}`;
  }

  function renderCustomStats() {
    const st = state.custom.stats;
    dom.statCount.textContent = String(st.rolls);
    dom.statAvg.textContent = st.rolls > 0 ? (st.sum / st.rolls).toFixed(1).replace('.', ',') : '–';
    dom.statMax.textContent = st.rolls > 0 ? String(st.best) : '–';
    dom.statMin.textContent = String(poolSize());
  }

  function renderCustomHistory(animateNewest) {
    const list = state.custom.history;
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
      chip.title = poolEntryTitle(entry);
      dom.historyList.appendChild(chip);
    });
  }

  function renderPoolChips() {
    const pool = state.custom.pool;
    const size = poolSize();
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
    syncPoolControls();
  }

  function syncPoolControls() {
    const busy = state.mode !== 'idle';
    dom.poolPanel.querySelectorAll('button').forEach((btn) => {
      if (btn.classList.contains('pool-step')) {
        const inc = btn.dataset.poolInc;
        const dec = btn.dataset.poolDec;
        if (inc) btn.disabled = busy || poolSize() >= MAX_POOL;
        if (dec) btn.disabled = busy;
      } else if (btn.classList.contains('pool-preset')) {
        btn.disabled = busy;
      }
    });
  }

  function syncModeSwitch() {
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

  function syncPicker() {
    const busy = state.mode !== 'idle';
    const custom = state.uiMode === 'custom';
    const poolFull = custom && poolSize() >= MAX_POOL;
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

  /* ---------- Compact embed widget HUD (iframe mode) ---------- */
  let widgetHasResult = false;

  function formulaCoreText() {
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

  function formulaText() {
    const core = formulaCoreText();
    return checkConfig.bonus ? `${core} ${signedBonus(checkConfig.bonus)}` : core;
  }

  function widgetEmptyPool() {
    return state.uiMode === 'custom' && poolSize() === 0;
  }

  function syncWidgetHeader() {
    if (!dom.widgetTitle) return;
    const label = checkConfig.label;
    const formula = formulaText();
    dom.widgetTitle.textContent = label || formula;
    dom.widgetFormula.textContent = label ? formula : '';
    dom.widgetFormula.hidden = !label;
    if (checkConfig.target != null) {
      dom.widgetTarget.textContent = `Ziel ${checkConfig.target}`;
      dom.widgetTarget.hidden = false;
    } else {
      dom.widgetTarget.textContent = '';
      dom.widgetTarget.hidden = true;
    }
  }

  function widgetRerollLocked() {
    return EMBED && state.mode === 'idle' && widgetHasResult && rollUi.reroll === false;
  }

  function syncWidgetButton(mode) {
    if (!dom.widgetRollBtn) return;
    const busy = mode !== 'idle';
    const empty = widgetEmptyPool();
    const afterResult = !busy && widgetHasResult;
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
  }

  function syncResultExportButton() {
    if (!dom.resultExportBtn) return;
    const hasResult = state.uiMode === 'custom' ? !!state.custom.last : state.last[state.dieType] !== null;
    const show = rollUi.exportButton !== false && state.mode === 'idle' && hasResult;
    dom.resultExportBtn.hidden = !show;
    dom.resultExportBtn.disabled = !show;
  }

  function renderWidgetIdle() {
    if (!dom.widgetBottom) return;
    widgetHasResult = false;
    syncWidgetHeader();
    dom.widgetBottom.dataset.state = 'idle';
    dom.widgetTotal.textContent = '–';
    dom.widgetTotal.classList.remove('is-pop');
    const empty = widgetEmptyPool();
    dom.widgetHeadline.textContent = empty ? 'Pool ist leer' : 'Bereit';
    dom.widgetBreakdown.textContent = empty ? 'Keine Würfel konfiguriert.' : 'Würfeln für Ergebnis.';
    dom.widgetBreakdown.removeAttribute('title');
    syncWidgetButton(state.mode);
  }

  function renderWidgetBusy(mode) {
    if (!dom.widgetBottom) return;
    syncWidgetHeader();
    dom.widgetBottom.dataset.state = 'rolling';
    dom.widgetTotal.textContent = '…';
    dom.widgetTotal.classList.remove('is-pop');
    dom.widgetHeadline.textContent = mode === 'dragging' ? 'Wurf im Gange' : 'Würfelt …';
    dom.widgetBreakdown.textContent = mode === 'dragging' ? 'Loslassen zum Werfen.' : 'Die Physik entscheidet.';
    dom.widgetBreakdown.removeAttribute('title');
    syncWidgetButton(mode);
  }

  function breakdownForPayload(payload) {
    const dice = payload.dice || [];
    const parts = dice.map((d) => `${d.label || DICE[d.type].label} ${d.value}`);
    let text = parts.join(' · ');
    if (payload.bonus) text += ` ${signedBonusSpaced(payload.bonus)} = ${payload.total}`;
    return text;
  }

  function renderWidgetResult(payload) {
    if (!dom.widgetBottom) return;
    widgetHasResult = true;
    syncWidgetHeader();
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
    const breakdown = breakdownForPayload(payload);
    dom.widgetBottom.dataset.state = stateKey;
    dom.widgetTotal.textContent = String(payload.total);
    dom.widgetHeadline.textContent = headline;
    dom.widgetBreakdown.textContent = breakdown;
    dom.widgetBreakdown.title = target != null ? `${breakdown} · Ziel ${target}` : breakdown;
    syncWidgetButton('idle');
    dom.widgetTotal.classList.remove('is-pop');
    void dom.widgetTotal.offsetWidth;
    dom.widgetTotal.classList.add('is-pop');
  }

  function uiForDie() {
    const type = state.dieType;
    const cfg = DICE[type];
    dom.app.dataset.uiMode = 'single';
    dom.resultBadge.textContent = cfg.label;
    dom.stageMeta.textContent = cfg.meta;
    dom.statMaxLabel.textContent = type === 'd20' ? 'Nat 20' : 'Maximum';
    dom.statMinLabel.textContent = type === 'd20' ? 'Nat 1' : 'Patzer';
    dom.poolResults.hidden = true;
    dom.poolResults.innerHTML = '';
    syncModeSwitch();
    buildMeter(type);
    renderStats();
    renderHistory(false);
    syncPicker();
    renderWidgetIdle();
    syncResultExportButton();
  }

  function setResultIdle() {
    dom.resultCard.dataset.state = 'idle';
    dom.resultNumber.textContent = '?';
    dom.resultNumber.classList.remove('is-wide');
    dom.resultTitle.textContent = 'Bereit für den Wurf';
    dom.resultSub.textContent = 'Greif den Würfel, zieh ihn und lass los – oder starte einen Zufallswurf.';
    setMeter(0, 'idle');
  }

  function showResult(type, n, animate) {
    const verdict = verdictFor(type, n);
    dom.resultCard.dataset.state = verdict.key;
    dom.resultNumber.textContent = String(n);
    dom.resultNumber.classList.toggle('is-wide', String(n).length >= 3);
    dom.resultTitle.textContent = verdict.title;
    dom.resultSub.textContent = verdict.sub;
    setMeter(n, verdict.key);
    if (animate) {
      dom.resultNumber.classList.remove('is-pop');
      void dom.resultNumber.offsetWidth;
      dom.resultNumber.classList.add('is-pop');
    }
  }

  function setCustomResultIdle() {
    const size = poolSize();
    dom.resultCard.dataset.state = 'idle';
    dom.resultBadge.textContent = 'Custom';
    dom.resultNumber.textContent = '?';
    dom.resultNumber.classList.remove('is-wide');
    dom.poolResults.hidden = true;
    dom.poolResults.innerHTML = '';
    buildCustomMeter();
    setMeter(0, 'idle');
    if (!size) {
      dom.resultTitle.textContent = 'Pool ist leer';
      dom.resultSub.textContent = 'Tippe oben auf Würfel, um deinen Custom-Pool zusammenzustellen.';
    } else {
      dom.resultTitle.textContent = 'Pool bereit';
      dom.resultSub.textContent = 'Wirf alle zusammen – oder schleudere einen Würfel in die anderen.';
    }
  }

  function renderPoolResults(entry, animate) {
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

  function showCustomResult(entry, animate) {
    const verdict = customVerdict(entry);
    dom.resultCard.dataset.state = verdict.key;
    dom.resultBadge.textContent = 'Custom';
    dom.resultNumber.textContent = String(entry.total);
    dom.resultNumber.classList.toggle('is-wide', String(entry.total).length >= 3);
    dom.resultTitle.textContent = verdict.title;
    dom.resultSub.textContent = verdict.sub;
    buildCustomMeter();
    setMeter(entry.total, verdict.key, Math.max(1, poolMaxTotal()));
    renderPoolResults(entry, animate);
    if (animate) {
      dom.resultNumber.classList.remove('is-pop');
      void dom.resultNumber.offsetWidth;
      dom.resultNumber.classList.add('is-pop');
    }
  }

  function uiForCustom() {
    dom.app.dataset.uiMode = 'custom';
    dom.stageMeta.textContent = poolSize()
      ? `${poolSize()} Würfel · Hitbox-Kollisionen · Summe`
      : 'Custom-Pool · noch leer';
    dom.statMaxLabel.textContent = 'Bestwert';
    dom.statMinLabel.textContent = 'Würfel';
    syncModeSwitch();
    renderPoolChips();
    renderCustomStats();
    renderCustomHistory(false);
    syncPicker();
    dom.resultBadge.textContent = 'Custom';
    if (state.custom.last) showCustomResult(state.custom.last, false);
    else setCustomResultIdle();
    renderWidgetIdle();
    syncResultExportButton();
  }

  function uiForMode() {
    if (state.uiMode === 'custom') uiForCustom();
    else uiForDie();
  }

  function applyModeUI(mode) {
    state.mode = mode;
    const busy = mode !== 'idle';
    const custom = state.uiMode === 'custom';
    const emptyPool = custom && poolSize() === 0;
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

    syncPicker();
    syncModeSwitch();
    syncPoolControls();
    if (busy) renderWidgetBusy(mode);
    else syncWidgetButton('idle');
    syncResultExportButton();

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
        buildCustomMeter();
      } else {
        dom.resultTitle.textContent = mode === 'dragging' ? 'Wurf im Gange' : 'Der Würfel fliegt …';
        dom.resultSub.textContent = mode === 'dragging'
          ? 'Kreis ihn für mehr Tempo – dann loslassen.'
          : 'Die Physik entscheidet, wo er liegen bleibt.';
      }
      setMeter(0, 'rolling');
      dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    }
  }

  function triggerStageFx(key) {
    if (reducedMotion) return;
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    void dom.stageFrame.offsetWidth;
    if (key === 'crit') dom.stageFrame.classList.add('fx-crit');
    if (key === 'fail') dom.stageFrame.classList.add('fx-fail');
  }

  function updateSoundButton() {
    dom.soundBtn.setAttribute('aria-pressed', String(state.soundOn));
    dom.soundLabel.textContent = state.soundOn ? 'Klang an' : 'Klang aus';
  }

  /* ============================================================
     Audio – synthesized in the browser, no external files
     ============================================================ */
  let audioCtx = null;
  let audioMaster = null;
  let noiseBuffer = null;

  function ensureAudio() {
    if (!state.soundOn) return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      audioCtx = new Ctor();
      audioMaster = audioCtx.createGain();
      audioMaster.gain.value = 0.85;
      audioMaster.connect(audioCtx.destination);
      const length = Math.floor(audioCtx.sampleRate * 1.2);
      noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function scheduleNoise(ctx, when, opts) {
    const dur = opts.dur ?? 0.05;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type || 'bandpass';
    filter.frequency.value = opts.freq || 1700;
    filter.Q.value = opts.q ?? 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(opts.gain ?? 0.1, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioMaster);
    src.start(when, Math.random() * 0.7, dur + 0.03);
  }

  function scheduleThud(ctx, when, gain, startFreq, dur) {
    const d = dur || 0.2;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + d + 0.05);
    osc.connect(g);
    g.connect(audioMaster);
    osc.start(when);
    osc.stop(when + d + 0.08);
    scheduleNoise(ctx, when, { dur: d * 0.55, freq: 240, type: 'lowpass', q: 0.6, gain: gain * 0.55 });
  }

  function scheduleTone(ctx, when, freq, dur, gain, type, glideTo) {
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, when);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g);
    g.connect(audioMaster);
    osc.start(when);
    osc.stop(when + dur + 0.04);
  }

  function playPickupSound() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + 0.01;
    scheduleNoise(ctx, now, { dur: 0.03, freq: 2100, q: 1.6, gain: 0.04 });
    scheduleTone(ctx, now, 520, 0.07, 0.028, 'sine', 640);
  }

  function playWhooshSound(spinAmount) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const charge = clamp(spinAmount || 0, 0, 1);
    const now = ctx.currentTime + 0.01;
    const dur = 0.32 + charge * 0.11;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(420 + 160 * charge, now);
    filter.frequency.exponentialRampToValueAtTime(1250 + 950 * charge, now + 0.13);
    filter.frequency.exponentialRampToValueAtTime(380 + 190 * charge, now + dur - 0.02);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.075 + 0.05 * charge, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(audioMaster);
    src.start(now, Math.random() * 0.6, dur + 0.05);
  }

  function playImpactSound(strength, kind) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const isDie = kind === 'die';
    const now = ctx.currentTime + 0.004;
    const g = clamp(strength * (isDie ? 0.017 : 0.022) + 0.02, 0.03, isDie ? 0.15 : 0.19);
    const isWall = kind !== 'table' && !isDie;
    scheduleThud(ctx, now, g, isDie ? 150 + Math.random() * 48 : isWall ? 96 + Math.random() * 24 : 108 + Math.random() * 26, isDie ? 0.1 : isWall ? 0.12 : 0.16);
    scheduleNoise(ctx, now, {
      dur: isDie ? 0.024 + Math.random() * 0.012 : 0.032 + Math.random() * 0.015,
      freq: (isDie ? 2850 : isWall ? 2300 : 1500) + Math.random() * 1100,
      q: 1.5,
      gain: g * (isDie ? 0.95 : isWall ? 0.85 : 0.65)
    });
  }

  function playResultCue(kind) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const cue = ctx.currentTime + 0.03;
    if (kind === 'crit') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        scheduleTone(ctx, cue + i * 0.075, freq, 0.85, 0.052, i < 2 ? 'sine' : 'triangle');
        scheduleTone(ctx, cue + i * 0.075, freq * 2, 0.5, 0.014, 'sine');
      });
      scheduleNoise(ctx, cue + 0.28, { dur: 0.5, freq: 5200, type: 'highpass', q: 0.7, gain: 0.028 });
    } else if (kind === 'fail') {
      scheduleTone(ctx, cue, 196, 0.45, 0.075, 'triangle', 146.8);
      scheduleTone(ctx, cue + 0.13, 138.6, 0.6, 0.07, 'triangle', 110);
      scheduleTone(ctx, cue + 0.27, 103.8, 0.65, 0.065, 'sine', 82.4);
    } else {
      scheduleTone(ctx, cue, 659.25, 0.42, 0.034, 'sine');
      scheduleTone(ctx, cue + 0.055, 987.77, 0.36, 0.018, 'sine');
    }
  }

  /* ============================================================
     Polyhedral dice: geometry, numbering, textures
     ============================================================ */
  function createEnvTexture(renderer) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#16121f');
    grad.addColorStop(0.42, '#2a1820');
    grad.addColorStop(0.6, '#5e3521');
    grad.addColorStop(0.8, '#2a1716');
    grad.addColorStop(1, '#0a070c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    const blobs = [
      { x: 205, y: 150, r: 185, c: 'rgba(255, 228, 194, 0.96)' },
      { x: 780, y: 118, r: 155, c: 'rgba(152, 170, 255, 0.72)' },
      { x: 560, y: 350, r: 235, c: 'rgba(255, 148, 76, 0.46)' },
      { x: 955, y: 305, r: 140, c: 'rgba(255, 208, 152, 0.5)' },
      { x: 60, y: 330, r: 150, c: 'rgba(122, 72, 190, 0.34)' }
    ];
    blobs.forEach((b) => {
      const rg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      rg.addColorStop(0, b.c);
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(tex);
    tex.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  function createSparkTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* Turn a triangulated Three geometry into unique vertices + flat polygon groups. */
  function extractPolygons(rawGeometry) {
    const g = rawGeometry.index ? rawGeometry.toNonIndexed() : rawGeometry;
    const pos = g.attributes.position;
    const vertices = [];
    const vmap = new Map();
    const planes = [];
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), cen = new THREE.Vector3();

    const getId = (p) => {
      const key = `${Math.round(p.x * 1e4)}|${Math.round(p.y * 1e4)}|${Math.round(p.z * 1e4)}`;
      let id = vmap.get(key);
      if (id === undefined) {
        id = vertices.length;
        vertices.push(p.clone());
        vmap.set(key, id);
      }
      return id;
    };

    for (let t = 0; t < pos.count; t += 3) {
      p0.fromBufferAttribute(pos, t);
      p1.fromBufferAttribute(pos, t + 1);
      p2.fromBufferAttribute(pos, t + 2);
      e1.subVectors(p1, p0);
      e2.subVectors(p2, p0);
      n.crossVectors(e1, e2);
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      cen.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3);
      if (n.dot(cen) < 0) n.negate();
      const d = n.dot(p0);

      let grp = null;
      for (const q of planes) {
        if (q.n.dot(n) > 0.9995 && Math.abs(q.d - d) < 0.002) { grp = q; break; }
      }
      if (!grp) {
        grp = { n: n.clone(), d, ids: new Set() };
        planes.push(grp);
      }
      grp.ids.add(getId(p0));
      grp.ids.add(getId(p1));
      grp.ids.add(getId(p2));
    }

    if (rawGeometry.dispose) rawGeometry.dispose();
    return { vertices, rawPolygons: planes.map((pl) => Array.from(pl.ids)) };
  }

  /* Compute centroid, outward normal and a CCW vertex order for each polygon. */
  function finalizePolygons(vertices, rawPolygons) {
    return rawPolygons.map((rawIds) => {
      const ids = rawIds.slice();
      const centroid = new THREE.Vector3();
      ids.forEach((id) => centroid.add(vertices[id]));
      centroid.multiplyScalar(1 / ids.length);

      // Robust plane normal from the largest non-collinear triple (vertex order
      // is not known yet – merged triangles may arrive as a bow-tie order).
      const n = new THREE.Vector3();
      {
        const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), cand = new THREE.Vector3();
        let bestLen = 0;
        for (let i = 1; i < ids.length; i++) {
          t1.copy(vertices[ids[i]]).sub(vertices[ids[0]]);
          for (let j = i + 1; j < ids.length; j++) {
            t2.copy(vertices[ids[j]]).sub(vertices[ids[0]]);
            cand.crossVectors(t1, t2);
            const len = cand.lengthSq();
            if (len > bestLen) { bestLen = len; n.copy(cand); }
          }
        }
      }
      if (n.lengthSq() < 1e-12) throw new Error('Degenerate die face');
      n.normalize();
      if (n.dot(centroid) < 0) n.negate();

      const ex = vertices[ids[0]].clone().sub(centroid);
      ex.addScaledVector(n, -ex.dot(n));
      if (ex.lengthSq() < 1e-10) throw new Error('Degenerate die face');
      ex.normalize();
      const ey = new THREE.Vector3().crossVectors(n, ex).normalize();
      const tmp = new THREE.Vector3();
      ids.sort((a, b) => {
        tmp.copy(vertices[a]).sub(centroid);
        const aa = Math.atan2(tmp.dot(ey), tmp.dot(ex));
        tmp.copy(vertices[b]).sub(centroid);
        const bb = Math.atan2(tmp.dot(ey), tmp.dot(ex));
        return aa - bb;
      });

      return {
        ids,
        verts: ids.map((id) => vertices[id]),
        centroid,
        n,
        number: null,
        value: null,
        label: ''
      };
    });
  }

  /* Pentagonal trapezohedron (W10 / percentile W100), dual of a pentagonal antiprism. */
  function createTrapezohedron(R) {
    const h = 0.8, rr = 1, n = 5;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
    const dualOfPlane = (p0, p1, p2) => {
      let nn = norm(cross(sub(p1, p0), sub(p2, p0)));
      let d = dot(nn, p0);
      if (d < 0) { nn = nn.map((v) => -v); d = -d; }
      return nn.map((v) => v / d);
    };

    const U = [], L = [];
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      U.push([rr * Math.cos(a), h, rr * Math.sin(a)]);
      const b = a + Math.PI / n;
      L.push([rr * Math.cos(b), -h, rr * Math.sin(b)]);
    }

    const T = [0, 1 / h, 0], Bpole = [0, -1 / h, 0];
    const A = [], B = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      A.push(dualOfPlane(U[i], U[j], L[i]));
      B.push(dualOfPlane(L[i], L[j], U[j]));
    }

    const raw = [T, ...A, Bpole, ...B];
    const center = [0, 0, 0];
    raw.forEach((p) => { center[0] += p[0] / raw.length; center[1] += p[1] / raw.length; center[2] += p[2] / raw.length; });
    let maxR = 0;
    raw.forEach((p) => { maxR = Math.max(maxR, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])); });
    const scale = R / maxR;
    const vertices = raw.map((p) => new THREE.Vector3((p[0] - center[0]) * scale, (p[1] - center[1]) * scale, (p[2] - center[2]) * scale));

    const rawPolygons = [];
    for (let i = 0; i < n; i++) {
      const im = (i + 4) % 5;
      rawPolygons.push([0, 1 + i, 7 + im, 1 + im]);       // top-pole kites
    }
    for (let i = 0; i < n; i++) {
      const im = (i + 4) % 5;
      rawPolygons.push([6, 7 + i, 1 + i, 7 + im]);        // bottom-pole kites
    }
    return { vertices, rawPolygons };
  }

  /*
   * A true 100-sided convex die: take 52 well-spread points on a sphere,
   * build their convex hull (a simplicial polyhedron has 2·52 − 4 = 100
   * triangular faces) and number those 100 faces 1–100.
   */
  function createHundredSided(R) {
    const N = 52;
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y0 = 1 - ((i + 0.5) / N) * 2;
      let theta = i * golden;
      // Tiny deterministic perturbation: guarantees general position (no coplanar quadruples).
      const j1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
      const j2 = Math.sin(i * 78.233 + 1.732) * 24634.6345;
      theta += ((j1 - Math.floor(j1)) - 0.5) * 0.06;
      let y = y0 + ((j2 - Math.floor(j2)) - 0.5) * 0.02;
      y = clamp(y, -0.992, 0.992);
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      pts.push(new THREE.Vector3(Math.cos(theta) * rr * R, y * R, Math.sin(theta) * rr * R));
    }

    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
    const EPS = 1e-7 * R;
    const rawPolygons = [];
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        for (let k = j + 1; k < N; k++) {
          a.copy(pts[i]); b.copy(pts[j]); c.copy(pts[k]);
          ab.subVectors(b, a);
          ac.subVectors(c, a);
          n.crossVectors(ab, ac);
          const len = n.length();
          if (len < 1e-9) continue;
          n.multiplyScalar(1 / len);
          const d = n.dot(a);
          let pos = 0, neg = 0;
          for (let m = 0; m < N; m++) {
            if (m === i || m === j || m === k) continue;
            const side = n.dot(pts[m]) - d;
            if (side > EPS) pos++;
            else if (side < -EPS) { neg++; if (pos) break; }
          }
          if (pos && neg) continue;
          rawPolygons.push([i, j, k]);
        }
      }
    }
    if (rawPolygons.length !== 100) {
      console.warn(`W100 convex hull: expected 100 faces, got ${rawPolygons.length}`);
    }
    return { vertices: pts, rawPolygons };
  }

  /* Pair each W100 face with the face pointing most nearly opposite it. */
  function assignHundredNumbers(faces) {
    const F = faces.length;
    const used = new Array(F).fill(false);
    let low = 1;
    for (let i = 0; i < F; i++) {
      if (used[i]) continue;
      let best = -1;
      let bestDot = 2;
      for (let j = 0; j < F; j++) {
        if (i === j || used[j]) continue;
        const dd = faces[i].n.dot(faces[j].n);
        if (dd < bestDot) { bestDot = dd; best = j; }
      }
      used[i] = true;
      applyFaceNumber(faces[i], low, 'd100');
      if (best !== -1) {
        used[best] = true;
        applyFaceNumber(faces[best], F + 1 - low, 'd100');
      }
      low++;
    }
  }

  function assignFaceNumbers(faces, type) {
    const F = faces.length;
    const used = new Array(F).fill(false);
    let low = 1;
    for (let i = 0; i < F; i++) {
      if (used[i]) continue;
      let best = -1;
      let bestDot = 2;
      for (let j = 0; j < F; j++) {
        if (i === j || used[j]) continue;
        const dd = faces[i].n.dot(faces[j].n);
        if (dd < bestDot) { bestDot = dd; best = j; }
      }
      if (best === -1 || bestDot > -0.999) throw new Error(`No parallel opposite face for ${type}`);
      used[i] = true;
      used[best] = true;
      const high = F + 1 - low;
      applyFaceNumber(faces[i], low, type);
      applyFaceNumber(faces[best], high, type);
      low++;
    }
  }

  function applyFaceNumber(face, num, type) {
    face.number = num;
    face.value = num;
    face.label = String(num);
  }

  /* Which way should the number on this face point? */
  function pickFaceUp(type, face) {
    const c = face.centroid;
    const dirTo = (p) => {
      const u = p.clone().sub(c);
      u.addScaledVector(face.n, -u.dot(face.n));
      return u.lengthSq() > 1e-9 ? u.normalize() : null;
    };

    if (type === 'd6') {
      // Flat-top square: up toward the midpoint of an edge.
      const mid = face.verts[0].clone().add(face.verts[1]).multiplyScalar(0.5);
      const u = dirTo(mid);
      if (u) return u;
    }

    if (type === 'd10') {
      // Kite: up toward its pole vertex (largest |y| in canonical coordinates).
      let best = face.verts[0];
      let bestAbsY = Math.abs(best.y);
      for (const p of face.verts) {
        const ay = Math.abs(p.y);
        if (ay > bestAbsY) { bestAbsY = ay; best = p; }
      }
      const u = dirTo(best);
      if (u) return u;
    }

    // Triangles and pentagons: point one corner up.
    for (const p of face.verts) {
      const u = dirTo(p);
      if (u) return u;
    }
    const fallback = new THREE.Vector3(0, 1, 0).addScaledVector(face.n, -face.n.y);
    return fallback.lengthSq() > 1e-9 ? fallback.normalize() : new THREE.Vector3(0, 0, 1);
  }

  function drawDieLabel(ctx, text, x, y, fontSize, underline) {
    ctx.save();
    ctx.font = `700 ${Math.round(fontSize)}px "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    const numGrad = ctx.createLinearGradient(0, y - fontSize * 0.46, 0, y + fontSize * 0.46);
    numGrad.addColorStop(0, '#fff7e3');
    numGrad.addColorStop(0.48, '#f5dfb2');
    numGrad.addColorStop(1, '#d6a45f');

    ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = Math.max(4, fontSize * 0.1);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, fontSize * 0.05);
    ctx.fillStyle = numGrad;
    ctx.fillText(text, x, y + fontSize * 0.015);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    if (underline) {
      ctx.strokeStyle = 'rgba(245, 223, 178, 0.9)';
      ctx.lineWidth = Math.max(2.5, fontSize * 0.05);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - fontSize * 0.2, y + fontSize * 0.57);
      ctx.lineTo(x + fontSize * 0.2, y + fontSize * 0.57);
      ctx.stroke();
    }
    ctx.restore();
  }

  /*
   * Draws one atlas cell per face: gold bevel rim, deep wine gradient face,
   * cream/gold numbers. W4 carries corner numbers (read at the top vertex).
   */
  function buildDiceAtlas(renderer, type, faces, vertices, vertexLabels) {
    const dense = faces.length > 40;
    const CELL = dense ? 204.8 : 512; // 10 × 10 cells → a 2048² atlas for the W100
    const COLS = dense ? 10 : 4;
    const ROWS = Math.ceil(faces.length / COLS);
    const atlasW = CELL * COLS;
    const atlasH = CELL * ROWS;
    const fill = dense ? 0.88 : 0.86;
    const S = CELL / 512;

    let maxR = 0;
    faces.forEach((face) => {
      face.verts.forEach((v) => { maxR = Math.max(maxR, v.distanceTo(face.centroid)); });
    });
    const pxPerUnit = (CELL * fill * 0.5) / maxR;

    const atlas = document.createElement('canvas');
    atlas.width = atlasW;
    atlas.height = atlasH;
    const ctx = atlas.getContext('2d');
    ctx.fillStyle = '#1b080d';
    ctx.fillRect(0, 0, atlasW, atlasH);

    faces.forEach((face, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const cx = col * CELL + CELL / 2;
      const cy = row * CELL + CELL / 2;

      const pts = face.verts.map((v) => {
        const d = v.clone().sub(face.centroid);
        const lx = d.dot(face.right);
        const ly = d.dot(face.up);
        return {
          x: cx + lx * pxPerUnit,
          y: cy - ly * pxPerUnit,
          u: (cx + lx * pxPerUnit) / atlasW,
          v: 1 - (cy - ly * pxPerUnit) / atlasH,
          lx,
          ly
        };
      });
      face.uvs = pts.map((p) => ({ u: p.u, v: p.v, x: p.x, y: p.y }));

      // Bright bevel rim.
      const rimGrad = ctx.createLinearGradient(cx - 160 * S, cy - 180 * S, cx + 160 * S, cy + 180 * S);
      rimGrad.addColorStop(0, '#ffe7b8');
      rimGrad.addColorStop(0.34, '#d7a15a');
      rimGrad.addColorStop(0.68, '#8e5a2c');
      rimGrad.addColorStop(1, '#f1c887');
      ctx.beginPath();
      pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = rimGrad;
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(28, 10, 10, 0.5)';
      ctx.lineWidth = Math.max(3, 9 * S);
      ctx.stroke();

      // Inner wine face.
      const innerScale = type === 'd100' ? 0.91 : 0.925;
      const inner = pts.map((p) => ({
        x: cx + (p.x - cx) * innerScale,
        y: cy + (p.y - cy) * innerScale
      }));
      const faceGrad = ctx.createRadialGradient(cx, cy - 30 * S, 12 * S, cx, cy, 225 * S);
      faceGrad.addColorStop(0, '#6b1f2d');
      faceGrad.addColorStop(0.42, '#49131e');
      faceGrad.addColorStop(0.82, '#300c15');
      faceGrad.addColorStop(1, '#200810');
      ctx.beginPath();
      inner.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = faceGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.lineWidth = Math.max(3, 10 * S);
      ctx.stroke();

      const hl = ctx.createRadialGradient(cx - 62 * S, cy - 68 * S, 0, cx - 62 * S, cy - 68 * S, 160 * S);
      hl.addColorStop(0, 'rgba(255, 195, 150, 0.11)');
      hl.addColorStop(1, 'rgba(255, 195, 150, 0)');
      ctx.beginPath();
      inner.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = hl;
      ctx.fill();

      if (type === 'd4') {
        // Corner numbers: each vertex carries its own label on every adjacent face.
        face.ids.forEach((vertexId, k) => {
          const p = pts[k];
          const tx = cx + (p.x - cx) * 0.56;
          const ty = cy + (p.y - cy) * 0.56;
          drawDieLabel(ctx, String(vertexLabels[vertexId]), tx, ty, 102 * S, false);
        });
        return;
      }

      // Distance from center to the nearest edge, in cell pixels.
      let minEdge = Infinity;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % pts.length];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const len = Math.hypot(ex, ey);
        if (len < 1e-4) continue;
        const dist = Math.abs(ex * (cy - a.y) - ey * (cx - a.x)) / len;
        if (dist < minEdge) minEdge = dist;
      }
      if (!Number.isFinite(minEdge)) minEdge = 100;

      const label = face.label;
      let fontSize = clamp(minEdge * 1.22, 50, 144);
      if (label.length >= 3) fontSize *= 0.68;
      else if (label.length === 2) fontSize *= 0.86;
      fontSize = Math.max(dense ? 34 : 46, fontSize);
      const underline = label === '6' || label === '9';
      drawDieLabel(ctx, label, cx, cy, fontSize, underline);
    });

    const texture = new THREE.CanvasTexture(atlas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;

    return { texture, pxPerUnit, atlasW, atlasH };
  }

  function buildPolyGeometry(faces) {
    const positions = [];
    const normals = [];
    const uvs = [];
    faces.forEach((face) => {
      const count = face.uvs.length;
      for (let j = 1; j < count - 1; j++) {
        const tri = [0, j, j + 1];
        tri.forEach((k) => {
          const p = face.verts[k];
          const uv = face.uvs[k];
          positions.push(p.x, p.y, p.z);
          normals.push(face.n.x, face.n.y, face.n.z);
          uvs.push(uv.u, uv.v);
        });
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  function createDieAsset(cfg, renderer) {
    const type = cfg.id;
    const R = cfg.radius;
    let vertices, rawPolygons;

    if (type === 'd10') {
      ({ vertices, rawPolygons } = createTrapezohedron(R));
    } else if (type === 'd100') {
      ({ vertices, rawPolygons } = createHundredSided(R));
    } else {
      let raw;
      if (type === 'd4') raw = new THREE.TetrahedronGeometry(R, 0);
      else if (type === 'd6') {
        const side = (R * 2) / Math.sqrt(3);
        raw = new THREE.BoxGeometry(side, side, side);
      } else if (type === 'd8') raw = new THREE.OctahedronGeometry(R, 0);
      else if (type === 'd12') raw = new THREE.DodecahedronGeometry(R, 0);
      else raw = new THREE.IcosahedronGeometry(R, 0);
      ({ vertices, rawPolygons } = extractPolygons(raw));
    }

    const faces = finalizePolygons(vertices, rawPolygons);
    let anchors, byValue, vertexLabels = null;

    if (type === 'd4') {
      vertexLabels = [1, 4, 2, 3]; // opposite vertex pairs sum to 5
      anchors = vertices.map((v, i) => ({ dir: v.clone().normalize(), value: vertexLabels[i], face: null }));
      byValue = new Map(anchors.map((a) => [a.value, a]));
    } else if (type === 'd100') {
      assignHundredNumbers(faces);
    } else {
      assignFaceNumbers(faces, type);
    }

    faces.forEach((face) => {
      face.up = pickFaceUp(type, face);
      face.right = new THREE.Vector3().crossVectors(face.up, face.n).normalize();
    });

    if (type !== 'd4') {
      anchors = faces.map((face) => ({ dir: face.n.clone(), value: face.value, face }));
      byValue = new Map(anchors.map((a) => [a.value, a]));
    }

    const inradius = Math.abs(faces[0].centroid.dot(faces[0].n));
    const atlas = buildDiceAtlas(renderer, type, faces, vertices, vertexLabels);
    const geometry = buildPolyGeometry(faces);

    // Bounding-sphere hitbox for die-vs-die impacts: the typical horizontal
    // footprint of the die when resting on a face, trimmed slightly.
    let footSum = 0;
    const footV = new THREE.Vector3();
    anchors.forEach((anchor) => {
      const qa = quaternionForAnchor(anchor);
      let rMax = 0;
      for (let i = 0; i < vertices.length; i++) {
        footV.copy(vertices[i]).applyQuaternion(qa);
        rMax = Math.max(rMax, Math.hypot(footV.x, footV.z));
      }
      footSum += rMax;
    });
    const hitR = (footSum / anchors.length) * 0.94;

    return {
      type,
      cfg,
      radius: R,
      inradius,
      hitR,
      vertices,
      faces,
      anchors,
      byValue,
      geometry,
      texture: atlas.texture
    };
  }

  function createDiceCatalog(renderer) {
    const catalog = {};
    DICE_ORDER.forEach((type) => { catalog[type] = createDieAsset(DICE[type], renderer); });
    return catalog;
  }

  /* ============================================================
     Shared rigid-body helpers (single die + custom pool)
     ============================================================ */
  function quaternionForAnchor(anchor) {
    // Resting pose: the anchor points straight up, face numbers read toward screen-up (-Z).
    if (anchor.face) {
      const face = anchor.face;
      const up = new THREE.Vector3(0, 0, -1);
      const right = new THREE.Vector3().crossVectors(up, UP).normalize(); // +X
      const localBasis = new THREE.Matrix4().makeBasis(face.right, face.up, face.n);
      const worldBasis = new THREE.Matrix4().makeBasis(right, up, UP);
      const rotation = worldBasis.multiply(localBasis.transpose());
      return new THREE.Quaternion().setFromRotationMatrix(rotation).normalize();
    }
    return new THREE.Quaternion().setFromUnitVectors(anchor.dir, UP).normalize();
  }

  function topAnchorFor(anchors, q) {
    const n = new THREE.Vector3();
    let best = null;
    let bestY = -Infinity;
    for (let i = 0; i < anchors.length; i++) {
      n.copy(anchors[i].dir).applyQuaternion(q);
      if (n.y > bestY) {
        bestY = n.y;
        best = anchors[i];
      }
    }
    return { anchor: best, value: best ? best.value : null, topY: bestY };
  }

  function computeRestPose(body, anchors, vertices, bounds, force) {
    const _n = new THREE.Vector3();
    const _v = new THREE.Vector3();
    let bestAnchor = null;
    let bestY = -Infinity;
    let bestN = null;
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      _n.copy(anchor.dir).applyQuaternion(body.q);
      if (_n.y > bestY) {
        bestY = _n.y;
        bestAnchor = anchor;
        bestN = _n.clone();
      }
    }
    if (!bestAnchor || (!force && bestY < 0.93)) return null;

    let qTarget;
    if (bestAnchor.face) {
      // Align the top face with +Y, then spin gently around Y so the
      // number reads upright. The result never changes.
      const qAlign = new THREE.Quaternion().setFromUnitVectors(bestN, UP);
      const q1 = qAlign.multiply(body.q.clone()).normalize();
      const upVec = bestAnchor.face.up.clone().applyQuaternion(q1);
      const phi = Math.atan2(upVec.x, -upVec.z);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, phi);
      qTarget = qYaw.multiply(q1).normalize();
    } else {
      // W4: the top vertex points up.
      qTarget = new THREE.Quaternion().setFromUnitVectors(bestN, UP).multiply(body.q.clone()).normalize();
    }

    let minY = Infinity;
    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let i = 0; i < vertices.length; i++) {
      _v.copy(vertices[i]).applyQuaternion(qTarget);
      if (_v.y < minY) minY = _v.y;
      maxAbsX = Math.max(maxAbsX, Math.abs(_v.x));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(_v.z));
    }
    const limX = Math.max(0.1, bounds.x - maxAbsX - 0.012);
    const limZ = Math.max(0.1, bounds.z - maxAbsZ - 0.012);
    const pTarget = new THREE.Vector3(
      clamp(body.p.x, -limX, limX),
      -minY,
      clamp(body.p.z, -limZ, limZ)
    );

    return { result: bestAnchor.value, qTarget, pTarget, topY: bestY };
  }

  /* ============================================================
     Rigid-body physics for a convex die on a tabletop tray
     Works for any convex polyhedron using per-vertex face contacts
     and anchors (faces whose upward normal gives the result; vertices
     for the W4, where the top vertex is read).
     ============================================================ */
  function createPhysics({ vertices, anchors, R, inradius, onRest, onImpact, onSubstep }) {
    const invMass = 1;
    // A regular / isohedral die is close enough to isotropic inertia; R² scaling dominates.
    const invI = 1 / ((2 / 3) * R * R);
    const STEP = 1 / 240;
    const GRAV = -15.5;
    const REST_E = 0.4;
    // Bumper rails: soft contact is calm, hard hits rebound super-lively.
    // A charged rail (whirl charge on launch / previous hard hits + spin)
    // adds another restitution + spin boost ("Bande aufladen").
    const WALL_E_MIN = 0.68;
    const WALL_E_MAX = 1.10;
    const WALL_E_CHARGE = 0.12;
    const WALL_E_CAP = 1.2;
    const WALL_BOUNCE_MIN = 0.9;    // inward speed where rail restitution starts
    const WALL_BOUNCE_SPAN = 6.0;   // inward speed to reach full hard-hit bounce
    const FRICTION = 0.45;
    const WALL_FRICTION = 0.07;     // glancing rim bounces keep their speed
    const WALL_KICK = 0.5;          // extra spin on rail impacts
    const WALL_KICK_MAX = 8.0;
    const WALL_MAX_SPIN = 24;
    const WALL_CHARGE_DECAY = 0.14; // charge bleeds off slowly in flight
    const MAX_BOUNCE_H = 23;        // hard caps so charged rails never leak into orbit
    const MAX_BOUNCE_V = 11;
    // Many-faced dice (W100 hull) have tiny faces and lots of contacts: settle a bit earlier.
    const DENSE = anchors.length >= 90;
    const REST_SPEED = DENSE ? 0.16 : 0.1;
    const REST_SPIN = DENSE ? 0.52 : 0.36;
    const REST_HOLD = DENSE ? 0.15 : 0.22;

    const bounds = { x: 2.2, z: 2.1 };
    const body = {
      p: new THREE.Vector3(0, inradius, 0),
      q: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      w: new THREE.Vector3()
    };

    let mode = 'asleep'; // asleep | active
    let accumulator = 0;
    let restTime = 0;
    let flightTime = 0;
    let lastImpactAt = 0;
    let stepImpact = 0;
    let stepImpactKind = 'table';
    let stepWallKick = 0;
    let stepWallPreSpin = 0;
    let railCharge = 0;             // 0..1, charged by launch whirl / hard hits
    let lastTableCount = 0;
    let lastSpeed = 0;
    let lastSpin = 0;
    let lastTopY = 0;

    const _v = new THREE.Vector3();
    const _axis = new THREE.Vector3();
    const _dq = new THREE.Quaternion();
    const _n = new THREE.Vector3();
    const _tmpN = new THREE.Vector3();
    const _topN = new THREE.Vector3();
    const contacts = [];

    function pushContact(rx, ry, rz, nx, ny, nz, kind) {
      const v = body.v, w = body.w;
      const ux = v.x + w.y * rz - w.z * ry;
      const uy = v.y + w.z * rx - w.x * rz;
      const uz = v.z + w.x * ry - w.y * rx;
      const un = ux * nx + uy * ny + uz * nz;
      if (un < -1.0 && -un > stepImpact) {
        stepImpact = -un;
        stepImpactKind = kind;
      }
      let e = 0;
      if (kind === 'table') {
        if (un < -1.15) e = REST_E;
      } else if (-un > WALL_BOUNCE_MIN) {
        const hitSpeed = -un;
        if (hitSpeed > stepWallKick) stepWallKick = hitSpeed;
        if (w.length() > stepWallPreSpin) stepWallPreSpin = w.length();
        const hardness = clamp((hitSpeed - WALL_BOUNCE_MIN) / WALL_BOUNCE_SPAN, 0, 1);
        e = WALL_E_MIN + (WALL_E_MAX - WALL_E_MIN) * Math.pow(hardness, 0.85) + WALL_E_CHARGE * railCharge;
        if (e > WALL_E_CAP) e = WALL_E_CAP;
      }
      contacts.push({ rx, ry, rz, nx, ny, nz, e });
    }

    function substep(h) {
      if (mode !== 'active') return;

      body.v.y += GRAV * h;
      body.v.multiplyScalar(Math.exp(-0.05 * h));
      body.w.multiplyScalar(Math.exp(-0.16 * h));
      if (railCharge > 0) {
        railCharge *= Math.exp(-WALL_CHARGE_DECAY * h);
        if (railCharge < 0.002) railCharge = 0;
      }

      const wl = body.w.length();
      if (wl > 1e-6) {
        _axis.copy(body.w).multiplyScalar(1 / wl);
        _dq.setFromAxisAngle(_axis, wl * h);
        body.q.premultiply(_dq).normalize();
      }
      body.p.addScaledVector(body.v, h);
      flightTime += h;

      contacts.length = 0;
      stepImpact = 0;
      stepImpactKind = 'table';
      stepWallKick = 0;
      stepWallPreSpin = 0;
      let tableCount = 0;
      let penY = 0, penPX = 0, penNX = 0, penPZ = 0, penNZ = 0;
      const bx = bounds.x, bz = bounds.z;

      for (let i = 0; i < vertices.length; i++) {
        _v.copy(vertices[i]).applyQuaternion(body.q);
        const rx = _v.x, ry = _v.y, rz = _v.z;
        const x = body.p.x + rx;
        const y = body.p.y + ry;
        const z = body.p.z + rz;

        if (y < 0) {
          tableCount++;
          const d = -y;
          if (d > penY) penY = d;
          pushContact(rx, ry, rz, 0, 1, 0, 'table');
        }
        if (x > bx) {
          const d = x - bx;
          if (d > penPX) penPX = d;
          pushContact(rx, ry, rz, -1, 0, 0, 'wallE');
        }
        if (x < -bx) {
          const d = -bx - x;
          if (d > penNX) penNX = d;
          pushContact(rx, ry, rz, 1, 0, 0, 'wallW');
        }
        if (z > bz) {
          const d = z - bz;
          if (d > penPZ) penPZ = d;
          pushContact(rx, ry, rz, 0, 0, -1, 'wallS');
        }
        if (z < -bz) {
          const d = -bz - z;
          if (d > penNZ) penNZ = d;
          pushContact(rx, ry, rz, 0, 0, 1, 'wallN');
        }
      }

      // Positional correction.
      const CORR = 0.8;
      if (penY > 0) body.p.y += penY * CORR;
      if (penPX > 0) body.p.x -= penPX * CORR;
      if (penNX > 0) body.p.x += penNX * CORR;
      if (penPZ > 0) body.p.z -= penPZ * CORR;
      if (penNZ > 0) body.p.z += penNZ * CORR;

      // Sequential impulses with Coulomb friction.
      const v = body.v, w = body.w;
      for (let iter = 0; iter < 7; iter++) {
        for (let ci = 0; ci < contacts.length; ci++) {
          const c = contacts[ci];

          let ux = v.x + w.y * c.rz - w.z * c.ry;
          let uy = v.y + w.z * c.rx - w.x * c.rz;
          let uz = v.z + w.x * c.ry - w.y * c.rx;
          const un = ux * c.nx + uy * c.ny + uz * c.nz;
          if (un >= 0) continue;

          const rnx = c.ry * c.nz - c.rz * c.ny;
          const rny = c.rz * c.nx - c.rx * c.nz;
          const rnz = c.rx * c.ny - c.ry * c.nx;
          const denom = invMass + invI * (rnx * rnx + rny * rny + rnz * rnz);
          const jn = -(1 + c.e) * un / denom;
          if (jn <= 0) continue;

          const px = c.nx * jn, py = c.ny * jn, pz = c.nz * jn;
          v.x += px * invMass;
          v.y += py * invMass;
          v.z += pz * invMass;
          w.x += invI * (c.ry * pz - c.rz * py);
          w.y += invI * (c.rz * px - c.rx * pz);
          w.z += invI * (c.rx * py - c.ry * px);

          // Friction opposes tangential slip at this contact.
          ux = v.x + w.y * c.rz - w.z * c.ry;
          uy = v.y + w.z * c.rx - w.x * c.rz;
          uz = v.z + w.x * c.ry - w.y * c.rx;
          const un2 = ux * c.nx + uy * c.ny + uz * c.nz;
          let tx = ux - un2 * c.nx;
          let ty = uy - un2 * c.ny;
          let tz = uz - un2 * c.nz;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (tl > 1e-5) {
            tx /= tl; ty /= tl; tz /= tl;
            const rtx = c.ry * tz - c.rz * ty;
            const rty = c.rz * tx - c.rx * tz;
            const rtz = c.rx * ty - c.ry * tx;
            const denomT = invMass + invI * (rtx * rtx + rty * rty + rtz * rtz);
            let jt = tl / denomT;
            const mu = c.ny > 0.5 ? FRICTION : WALL_FRICTION;
            const maxF = mu * jn;
            if (jt > maxF) jt = maxF;
            if (jt > 0) {
              const fx = -tx * jt, fy = -ty * jt, fz = -tz * jt;
              v.x += fx * invMass;
              v.y += fy * invMass;
              v.z += fz * invMass;
              w.x += invI * (c.ry * fz - c.rz * fy);
              w.y += invI * (c.rz * fx - c.rx * fz);
              w.z += invI * (c.rx * fy - c.ry * fx);
            }
          }
        }
      }

      // Hard rim hits: speed-dependent chaotic spin (stronger when charged).
      if (stepWallKick > WALL_BOUNCE_MIN) {
        const charged = 1 + 0.85 * railCharge;
        const kick = Math.min(WALL_KICK_MAX, stepWallKick * WALL_KICK * charged);
        w.x += (Math.random() * 2 - 1) * kick;
        w.y += (Math.random() * 2 - 1) * kick * 1.6;
        w.z += (Math.random() * 2 - 1) * kick;
        // A hard hit + existing spin recharges the bumper for the next rail
        // contact, so energetic throws chain into even livelier rebounds.
        const hitEnergy = clamp((stepWallKick - WALL_BOUNCE_MIN) / 7.0, 0, 1);
        const spinEnergy = clamp(stepWallPreSpin / 16, 0, 1);
        const gain = clamp(hitEnergy * 0.7 + spinEnergy * 0.3, 0, 1);
        railCharge = clamp(Math.max(railCharge * 0.72 + gain * 0.55, gain * 0.9), 0, 1);
      }

      // Keep super-elastic rail bounces bounded.
      const hv = Math.hypot(v.x, v.z);
      if (hv > MAX_BOUNCE_H) {
        v.x *= MAX_BOUNCE_H / hv;
        v.z *= MAX_BOUNCE_H / hv;
      }
      if (v.y > MAX_BOUNCE_V) v.y = MAX_BOUNCE_V;
      if (v.y < -18) v.y = -18;
      if (w.length() > WALL_MAX_SPIN) w.setLength(WALL_MAX_SPIN);

      // External body-vs-body hitbox pass (custom pool). May wake peers and
      // change velocities before rest detection runs for this substep.
      if (onSubstep) onSubstep(h);

      // Which anchor is currently closest to pointing up?
      let topY = -Infinity;
      for (let fi = 0; fi < anchors.length; fi++) {
        _tmpN.copy(anchors[fi].dir).applyQuaternion(body.q);
        if (_tmpN.y > topY) {
          topY = _tmpN.y;
          _topN.copy(_tmpN);
        }
      }

      // Rolling resistance while touching the felt.
      if (tableCount > 0) {
        const gw = Math.exp(-(DENSE ? 1.15 : 0.82) * h);
        const gl = Math.exp(-(DENSE ? 0.24 : 0.16) * h);
        w.x *= gw; w.y *= gw; w.z *= gw;
        v.x *= gl; v.z *= gl;
      }

      // Impact sound hook (throttled).
      if (stepImpact > 1.0) {
        const nowMs = performance.now();
        if (nowMs - lastImpactAt > 55) {
          lastImpactAt = nowMs;
          onImpact(stepImpact, stepImpactKind);
        }
      }

      // Sleep when the die has been resting stably for a moment.
      const speed = v.length();
      const spin = w.length() * R;
      lastTableCount = tableCount;
      lastSpeed = speed;
      lastSpin = spin;
      lastTopY = topY;

      // If the die is stuck balancing on an edge, nudge it toward the nearest face.
      if (tableCount > 0 && topY < 0.93 && speed < 0.28 && spin < 0.7) {
        const nudge = 6.0 * h;
        w.x += -_topN.z * nudge;
        w.z += _topN.x * nudge;
      }

      if (tableCount >= 1 && topY >= 0.93 && speed < REST_SPEED && spin < REST_SPIN) restTime += h;
      else restTime = 0;

      if (flightTime > 4.8) {
        const k = Math.exp(-2.4 * h);
        w.multiplyScalar(k);
        v.x *= k;
        v.z *= k;
      }

      if (restTime > REST_HOLD || flightTime > 6.0) {
        const rest = computeRestPose(body, anchors, vertices, bounds, false);
        if (rest) {
          v.set(0, 0, 0);
          w.set(0, 0, 0);
          mode = 'asleep';
          restTime = 0;
          accumulator = 0;
          onRest(rest);
        } else if (flightTime > 6.4) {
          const forced = computeRestPose(body, anchors, vertices, bounds, true);
          v.set(0, 0, 0);
          w.set(0, 0, 0);
          mode = 'asleep';
          restTime = 0;
          accumulator = 0;
          if (forced) onRest(forced);
        }
      }
    }

    function update(dt) {
      if (mode !== 'active') return;
      accumulator += Math.min(dt, 0.05);
      let steps = 0;
      while (accumulator >= STEP && steps < 14) {
        substep(STEP);
        accumulator -= STEP;
        steps++;
        if (mode !== 'active') break;
      }
      if (steps >= 14) accumulator = 0;
    }

    return {
      body,
      bounds,
      update,
      setBounds(x, z) { bounds.x = x; bounds.z = z; },
      launch(p, q, v, w, charge) {
        body.p.copy(p);
        body.q.copy(q).normalize();
        body.v.copy(v);
        body.w.copy(w);
        railCharge = clamp(Number(charge) || 0, 0, 1);
        mode = 'active';
        accumulator = 0;
        restTime = 0;
        flightTime = 0;
      },
      holdAt(p, q) {
        body.p.copy(p);
        body.q.copy(q).normalize();
        body.v.set(0, 0, 0);
        body.w.set(0, 0, 0);
        railCharge = 0;
        mode = 'asleep';
        accumulator = 0;
        restTime = 0;
      },
      isActive() { return mode === 'active'; },
      wake() {
        if (mode === 'active') return;
        mode = 'active';
        accumulator = 0;
        restTime = 0;
        flightTime = 0;
        lastSpeed = 0;
        lastSpin = 0;
      },
      forceRest() {
        if (mode !== 'active') return false;
        const rest = computeRestPose(body, anchors, vertices, bounds, true);
        body.v.set(0, 0, 0);
        body.w.set(0, 0, 0);
        mode = 'asleep';
        restTime = 0;
        accumulator = 0;
        if (rest) {
          onRest(rest);
          return true;
        }
        return false;
      },
      getInternals() { return { mode, restTime, flightTime, tableCount: lastTableCount, speed: lastSpeed, spin: lastSpin, topY: lastTopY, charge: railCharge }; }
    };
  }

  /* ============================================================
     3D scene – top-down dice tray, drag input, physics loop
     ============================================================ */
  function initThree(hooks, initialType, initialValue, initialUiMode, initialPoolCounts, initialPoolValues) {
    if (!window.THREE) return null;

    const LIFT = 0.58;               // die hovers high above the felt before release
    const SPIN_BOOST = 2.2;          // whirl charge 0..1 multiplies throw speed by 1..3.2
    const MAX_LAUNCH_SPEED = 20.5;   // world units per second
    const MAX_SPIN = 22;             // angular speed cap in rad/s
    const TILT = THREE.MathUtils.degToRad(17);
    const COS_T = Math.cos(TILT);
    const SIN_T = Math.sin(TILT);
    const WALL_T = 0.24;
    const WALL_H = 0.62;
    const EDGE_MARGIN = 0.07;
    // Half of the projected wall height: used to center the raised gold frame
    // and the mat artwork on the same optical midpoint.
    const FRAME_LIFT = (WALL_H + 0.015) * SIN_T * 0.5;

    const renderer = new THREE.WebGLRenderer({
      canvas: dom.canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    scene.environment = createEnvTexture(renderer);

    // Orthographic camera, mostly top-down with a small tilt for depth.
    const CAMERA_DIST = 20;
    const camera = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 60);
    camera.position.set(0, COS_T * CAMERA_DIST, SIN_T * CAMERA_DIST);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // ----- Lights -----
    scene.add(new THREE.HemisphereLight(0xb6bcff, 0x30151b, 0.74));

    const keyLight = new THREE.DirectionalLight(0xffe2c0, 2.92);
    keyLight.position.set(-4.0, 9.8, -3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -6.2;
    keyLight.shadow.camera.right = 6.2;
    keyLight.shadow.camera.top = 6.2;
    keyLight.shadow.camera.bottom = -6.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    keyLight.shadow.radius = 5;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x8d9cff, 2.05);
    rimLight.position.set(5.4, 4.6, 5.6);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xff9356, 15, 16, 2);
    warmFill.position.set(0, 4.6, 1.2);
    scene.add(warmFill);

    // ----- Dice catalog -----
    const catalog = createDiceCatalog(renderer);

    let activeType = catalog[initialType] ? initialType : 'd20';
    let asset = catalog[activeType];
    let R = asset.radius;
    let inradius = asset.inradius;
    let vertices = asset.vertices;
    let anchors = asset.anchors;
    let uiMode = initialUiMode === 'custom' ? 'custom' : 'single';

    function tuneDieMaterial(mat, anchorList) {
      // Softer specular response on the 100-faced die so its tiny top face never washes out.
      const dense = anchorList.length >= 90;
      mat.roughness = dense ? 0.5 : 0.33;
      mat.metalness = dense ? 0.12 : 0.2;
      mat.clearcoat = dense ? 0.4 : 0.9;
      mat.clearcoatRoughness = dense ? 0.52 : 0.2;
      mat.envMapIntensity = dense ? 0.68 : 1.05;
      mat.needsUpdate = true;
    }

    const dieMaterial = new THREE.MeshPhysicalMaterial({
      map: asset.texture,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xffad63),
      sheenRoughness: 0.55
    });
    tuneDieMaterial(dieMaterial, anchors);

    const die = new THREE.Mesh(asset.geometry, dieMaterial);
    die.castShadow = true;
    die.receiveShadow = true;
    die.position.set(0, inradius, 0);
    die.renderOrder = 2;
    scene.add(die);

    // Custom pool dice live in their own group so solo mode stays untouched.
    const poolGroup = new THREE.Group();
    poolGroup.visible = false;
    scene.add(poolGroup);
    let poolDice = [];
    let poolRollActive = false;
    let poolHoverIndex = -1;
    let poolLastImpactAt = 0;
    let poolImpactCount = 0;
    let poolCollisionPairs = 0;
    let poolRollStart = 0;
    let poolHardStop = false;
    const POOL_ROLL_MAX = 6.5; // seconds before remaining stragglers are settled gracefully

    function makePoolDieMaterial(assetD) {
      const mat = new THREE.MeshPhysicalMaterial({
        map: assetD.texture,
        sheen: 0.3,
        sheenColor: new THREE.Color(0xffad63),
        sheenRoughness: 0.55
      });
      tuneDieMaterial(mat, assetD.anchors);
      return mat;
    }

    // ----- Tray: felt mat + walls + gold inlays -----
    const matMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.03 })
    );
    matMesh.rotation.x = -Math.PI / 2;
    matMesh.position.set(0, 0, 0);
    matMesh.receiveShadow = true;
    scene.add(matMesh);

    const wallMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x261716,
      roughness: 0.42,
      metalness: 0.44,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.9
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: 0xdfa95e,
      roughness: 0.3,
      metalness: 0.82,
      emissive: 0x4a2a0e,
      emissiveIntensity: 0.32,
      envMapIntensity: 1.0
    });
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const walls = {
      n: new THREE.Mesh(unitBox, wallMaterial),
      s: new THREE.Mesh(unitBox, wallMaterial),
      w: new THREE.Mesh(unitBox, wallMaterial),
      e: new THREE.Mesh(unitBox, wallMaterial)
    };
    const trims = {
      n: new THREE.Mesh(unitBox, trimMaterial),
      s: new THREE.Mesh(unitBox, trimMaterial),
      w: new THREE.Mesh(unitBox, trimMaterial),
      e: new THREE.Mesh(unitBox, trimMaterial)
    };
    Object.values(walls).forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    });
    Object.values(trims).forEach((m) => {
      m.receiveShadow = true;
      scene.add(m);
    });

    // ----- Ring under the die (grab affordance), scaled per die radius -----
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffcf8e,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(1.16, 1.205, 72), ringMaterial);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(0, 0.022, 0);
    ringMesh.renderOrder = 1;
    scene.add(ringMesh);

    // Thin halo around the whole pool while it is being moved as a group.
    const groupRingMaterial = new THREE.MeshBasicMaterial({
      color: 0xffcf8e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    const groupRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.982, 1.0, 96), groupRingMaterial);
    groupRingMesh.rotation.x = -Math.PI / 2;
    groupRingMesh.position.set(0, 0.024, 0);
    groupRingMesh.visible = false;
    groupRingMesh.renderOrder = 1;
    scene.add(groupRingMesh);

    // ----- Bumper rail glow (flashes when a die hits the rim) -----
    const railGlow = {};
    const railFlash = { N: 0, S: 0, W: 0, E: 0 };
    ['N', 'S', 'W', 'E'].forEach((side) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd18a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
      });
      const mesh = new THREE.Mesh(unitBox, mat);
      mesh.visible = false;
      mesh.renderOrder = 1;
      scene.add(mesh);
      railGlow[side] = { mesh, mat };
    });

    // ----- Drag aim arrow (points in the throw direction) -----
    const aimShape = new THREE.Shape();
    {
      const x0 = 1.28, x1 = 1.72, x2 = 2.2, hw = 0.06, hh = 0.17;
      aimShape.moveTo(x0, -hw);
      aimShape.lineTo(x1, -hw);
      aimShape.lineTo(x1, -hh);
      aimShape.lineTo(x2, 0);
      aimShape.lineTo(x1, hh);
      aimShape.lineTo(x1, hw);
      aimShape.lineTo(x0, hw);
      aimShape.closePath();
    }
    const aimMaterial = new THREE.MeshBasicMaterial({
      color: 0xffc97d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide
    });
    const aimMesh = new THREE.Mesh(new THREE.ShapeGeometry(aimShape), aimMaterial);
    aimMesh.rotation.x = -Math.PI / 2;
    const aimGroup = new THREE.Group();
    aimGroup.add(aimMesh);
    aimGroup.position.y = 0.03;
    aimGroup.visible = false;
    scene.add(aimGroup);

    // ----- Spark texture, floating motes, burst particles -----
    const sparkTex = createSparkTexture();
    const pixelRatio = renderer.getPixelRatio();

    const DUST_COUNT = 34;
    const dustGeometry = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustColors = new Float32Array(DUST_COUNT * 3);
    const dustSeeds = [];
    const colorA = new THREE.Color(0xffc47c);
    const colorB = new THREE.Color(0xa7a0ff);
    for (let i = 0; i < DUST_COUNT; i++) {
      const x = (randFloat() * 2 - 1) * 2.3;
      const y = 0.4 + randFloat() * 1.9;
      const z = (randFloat() * 2 - 1) * 2.2;
      dustPositions[i * 3] = x;
      dustPositions[i * 3 + 1] = y;
      dustPositions[i * 3 + 2] = z;
      const col = colorA.clone().lerp(colorB, randFloat() * 0.55);
      dustColors[i * 3] = col.r;
      dustColors[i * 3 + 1] = col.g;
      dustColors[i * 3 + 2] = col.b;
      dustSeeds.push({
        baseX: x,
        baseZ: z,
        speed: 0.025 + randFloat() * 0.055,
        sway: 0.05 + randFloat() * 0.14,
        phase: randFloat() * TAU
      });
    }
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
    const dustMaterial = new THREE.PointsMaterial({
      size: 3.4 * pixelRatio,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: false,
      toneMapped: false
    });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    dust.frustumCulled = false;
    scene.add(dust);

    const BURST_MAX = 110;
    const burstPositions = new Float32Array(BURST_MAX * 3);
    const burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
    burstGeometry.setDrawRange(0, 0);
    const burstMaterial = new THREE.PointsMaterial({
      size: 8.5 * pixelRatio,
      map: sparkTex,
      color: 0xffd07a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: false,
      toneMapped: false
    });
    const burstPoints = new THREE.Points(burstGeometry, burstMaterial);
    burstPoints.frustumCulled = false;
    scene.add(burstPoints);
    let burst = null;

    function triggerBurst(colorHex, count, speedScale, origin) {
      if (reducedMotion) return;
      const n = Math.min(count, BURST_MAX);
      let ox, oy, oz;
      if (origin) {
        ox = origin.x; oy = origin.y; oz = origin.z;
      } else if (uiMode === 'custom' && poolDice.length) {
        let sx = 0, sy = 0, sz = 0;
        poolDice.forEach((d) => { sx += d.mesh.position.x; sy += d.mesh.position.y; sz += d.mesh.position.z; });
        ox = sx / poolDice.length; oy = sy / poolDice.length + 0.35; oz = sz / poolDice.length;
      } else {
        ox = physics.body.p.x;
        oy = physics.body.p.y + 0.35 * R;
        oz = physics.body.p.z;
      }
      burst = { start: performance.now(), life: 1350, count: n, items: [] };
      burstMaterial.color.setHex(colorHex);
      for (let i = 0; i < n; i++) {
        const angle = randFloat() * TAU;
        const speed = (1.0 + randFloat() * 2.7) * speedScale;
        const p0 = new THREE.Vector3(
          ox + (randFloat() - 0.5) * 0.7,
          oy + (randFloat() - 0.5) * 0.4,
          oz + (randFloat() - 0.5) * 0.7
        );
        burst.items.push({
          p0,
          vx: Math.cos(angle) * speed,
          vy: 0.9 + randFloat() * 2.3 * speedScale,
          vz: Math.sin(angle) * speed
        });
        burstPositions[i * 3] = p0.x;
        burstPositions[i * 3 + 1] = p0.y;
        burstPositions[i * 3 + 2] = p0.z;
      }
      burstGeometry.setDrawRange(0, n);
      burstGeometry.attributes.position.needsUpdate = true;
    }

    // ----- Camera & bounds -----
    const bounds = { x: 2.2, z: 2.1 };

    function fitCameraToBounds() {
      // Compact embeds crop the outer margins so dice stay large and readable
      // inside a small iframe viewport.
      const compact = EMBED;
      const Hc = Math.max(compact ? 2.12 : 2.55, (compact ? 1.9 : 2.25) / camera.aspect);
      const halfW = Hc * camera.aspect;
      const Wx = Math.max(compact ? 2.2 : 1.78, halfW - WALL_T - 0.10);
      const Wz = Math.max(compact ? 1.8 : 1.9, (Hc - EDGE_MARGIN - WALL_H * SIN_T) / COS_T - WALL_T);
      return { Hc, halfW, Wx, Wz };
    }

    // ----- Physics management (one active die at a time) -----
    let settleAnim = null;
    let physics = null;
    let body = null;

    function handleImpact(strength, kind) {
      if (kind !== 'table') {
        const side = kind.slice(4); // wallE -> E, wallN -> N, ...
        if (railFlash[side] !== undefined) {
          railFlash[side] = Math.max(railFlash[side], clamp(strength / 7, 0.35, 1));
        }
      }
      hooks.onImpact(strength, kind);
    }

    function buildActivePhysics() {
      physics = createPhysics({
        vertices,
        anchors,
        R,
        inradius,
        onImpact: handleImpact,
        onRest: (rest) => {
          settleAnim = {
            start: performance.now(),
            duration: reducedMotion ? 140 : 380,
            qFrom: physics.body.q.clone(),
            qTo: rest.qTarget,
            pFrom: physics.body.p.clone(),
            pTo: rest.pTarget,
            result: rest.result
          };
          ringMesh.visible = false;
          aimGroup.visible = false;
        }
      });
      body = physics.body;
    }

    // ----- Custom pool: hitbox physics, layout, collisions -----
    const _pcN = new THREE.Vector3();
    const _pcRv = new THREE.Vector3();
    const _pcT = new THREE.Vector3();
    const _pcRa = new THREE.Vector3();
    const _pcRb = new THREE.Vector3();
    const _pcImp = new THREE.Vector3();
    const _pcWa = new THREE.Vector3();
    const _pcWb = new THREE.Vector3();
    const _pcMid = new THREE.Vector3();

    function clampVecLen(v, max) {
      const l = v.length();
      if (l > max && l > 1e-6) v.multiplyScalar(max / l);
    }

    function poolHomePositions(n, maxR) {
      if (!n) return [];
      const availX = Math.max(0.15, bounds.x - maxR * 0.92 - 0.10);
      const availZ = Math.max(0.15, bounds.z - maxR * 0.92 - 0.10);
      let best = null;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const sx = cols > 1 ? (2 * availX) / (cols - 1) : Infinity;
        const sz = rows > 1 ? (2 * availZ) / (rows - 1) : Infinity;
        const spacing = Math.min(sx, sz);
        const score = spacing - Math.abs(cols - rows) * 0.012;
        if (!best || score > best.score) best = { cols, rows, spacing, score };
      }
      const cols = best.cols;
      const rows = Math.ceil(n / cols);
      const sx = cols > 1 ? Math.min((2 * availX) / (cols - 1), 1.55) : 0;
      const sz = rows > 1 ? Math.min((2 * availZ) / (rows - 1), 1.55) : 0;
      const usedZ = (rows - 1) * sz;
      const out = [];
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const inRow = Math.min(cols, n - r * cols);
        const usedX = (inRow - 1) * sx;
        out.push(new THREE.Vector3(-usedX / 2 + c * sx, 0, -usedZ / 2 + r * sz));
      }
      return out;
    }

    function clearPoolDice() {
      if (drag.active && drag.kind === 'group') resetGroupDragState();
      else if (drag.active && drag.kind === 'pool') {
        drag.active = false;
        drag.pointerId = null;
        drag.kind = 'single';
        drag.dieIndex = -1;
      }
      poolDice.forEach((d) => {
        poolGroup.remove(d.mesh);
        if (d.mesh.material) d.mesh.material.dispose();
        d.settleAnim = null;
      });
      poolDice = [];
      while (poolGroup.children.length) poolGroup.remove(poolGroup.children[0]);
      poolRollActive = false;
      poolHardStop = false;
      poolRollStart = 0;
      poolHoverIndex = -1;
    }

    function onPoolDieRest(d, rest) {
      // Snap the simulated body to the aligned resting pose right away. The
      // mesh animates over a few frames; if another die hits it meanwhile the
      // animation is cancelled and the freshly woken body keeps rolling.
      d.physics.body.p.copy(rest.pTarget);
      d.physics.body.q.copy(rest.qTarget);
      d.settleAnim = {
        start: performance.now(),
        duration: reducedMotion ? 110 : 300,
        pFrom: d.mesh.position.clone(),
        pTo: rest.pTarget.clone(),
        qFrom: d.mesh.quaternion.clone(),
        qTo: rest.qTarget.clone()
      };
    }

    function resolvePoolPeers(self) {
      if (!poolRollActive || poolHardStop) return;
      const a = self.physics.body;
      for (let j = 0; j < poolDice.length; j++) {
        if (j === self.index) continue;
        const peer = poolDice[j];
        const peerActive = peer.physics.isActive();
        // If both bodies are awake, the lower index resolves the pair during
        // its substep. A sleeping/settling peer is handled by the awake die.
        if (self.index > j && peerActive) continue;
        const b = peer.physics.body;
        _pcN.subVectors(b.p, a.p);
        const dist = _pcN.length();
        const minDist = self.hitR + peer.hitR;
        if (dist >= minDist || dist < 1e-6) continue;
        _pcN.multiplyScalar(1 / dist);
        const overlap = minDist - dist;
        if (!peerActive) {
          if (peer.settleAnim) {
            peer.settleAnim = null;
            peer.mesh.position.copy(b.p);
            peer.mesh.quaternion.copy(b.q);
          }
          peer.physics.wake();
        }
        // Split the overlap so the hitboxes do not stay interpenetrated.
        const corr = overlap * 0.84 * 0.5;
        a.p.addScaledVector(_pcN, -corr);
        b.p.addScaledVector(_pcN, corr);

        // Relative velocity at the contact points (off-centre lever arms give
        // glancing blows some torque).
        _pcRa.copy(_pcN).multiplyScalar(self.hitR * 0.72);
        _pcRb.copy(_pcN).multiplyScalar(-peer.hitR * 0.72);
        _pcWa.crossVectors(a.w, _pcRa);
        _pcWb.crossVectors(b.w, _pcRb);
        _pcRv.copy(b.v).add(_pcWb).sub(a.v).sub(_pcWa);
        const vn = _pcRv.dot(_pcN);
        if (vn >= 0) continue;

        const invIa = 1 / ((2 / 3) * self.R * self.R);
        const invIb = 1 / ((2 / 3) * peer.R * peer.R);
        const e = vn < -1.15 ? 0.62 : 0;
        const jn = -(1 + e) * vn / 2; // equal unit masses, lever along normal
        if (jn <= 0) continue;
        _pcImp.copy(_pcN).multiplyScalar(jn);
        b.v.add(_pcImp);
        a.v.sub(_pcImp);

        // Tangential friction impulse: keeps glancing hits lively and adds spin.
        _pcT.copy(_pcRv).addScaledVector(_pcN, -vn);
        const tl = _pcT.length();
        if (tl > 1e-4) {
          _pcT.multiplyScalar(1 / tl);
          _pcWa.crossVectors(_pcRa, _pcT);
          _pcWb.crossVectors(_pcRb, _pcT);
          const denomT = 2 + invIa * _pcWa.lengthSq() + invIb * _pcWb.lengthSq();
          let jt = tl / denomT;
          const maxF = 0.16 * jn;
          if (jt > maxF) jt = maxF;
          if (jt > 0) {
            // Impulse on B is -jt * tangent; on A +jt * tangent.
            b.v.addScaledVector(_pcT, -jt);
            a.v.addScaledVector(_pcT, jt);
            b.w.addScaledVector(_pcWb, -jt * invIb);
            a.w.addScaledVector(_pcWa, jt * invIa);
          }
        }

        // Hard impacts inject chaotic spin so both dice tumble away vividly.
        if (vn < -1.05) {
          const strength = Math.min(6.8, -vn * 0.95);
          a.w.x += (randFloat() * 2 - 1) * strength * 0.7;
          a.w.y += (randFloat() * 2 - 1) * strength;
          a.w.z += (randFloat() * 2 - 1) * strength * 0.7;
          b.w.x += (randFloat() * 2 - 1) * strength;
          b.w.y += (randFloat() * 2 - 1) * strength * 1.15;
          b.w.z += (randFloat() * 2 - 1) * strength;
          clampVecLen(a.w, MAX_SPIN);
          clampVecLen(b.w, MAX_SPIN);
          const nowMs = performance.now();
          if (nowMs - poolLastImpactAt > 48) {
            poolLastImpactAt = nowMs;
            handleImpact(-vn, 'die');
            _pcMid.addVectors(a.p, b.p).multiplyScalar(0.5);
            triggerBurst(0xffe2ae, 12, 0.55, _pcMid);
          }
        }
        // Keep velocities bounded after an energetic pile-up.
        const maxLin = MAX_LAUNCH_SPEED + 2.5;
        if (a.v.lengthSq() > maxLin * maxLin) a.v.setLength(maxLin);
        if (b.v.lengthSq() > maxLin * maxLin) b.v.setLength(maxLin);
        if (a.v.y > 11) a.v.y = 11;
        if (b.v.y > 11) b.v.y = 11;
        poolCollisionPairs += 1;
        if (vn < -0.6) { self.hits += 1; peer.hits += 1; poolImpactCount += 1; }
      }
    }

    function createPoolDie(type, index, homePos, value) {
      const assetD = catalog[type];
      const mesh = new THREE.Mesh(assetD.geometry, makePoolDieMaterial(assetD));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      poolGroup.add(mesh);
      const d = {
        index,
        type,
        asset: assetD,
        mesh,
        R: assetD.radius,
        inradius: assetD.inradius,
        hitR: assetD.hitR,
        vertices: assetD.vertices,
        anchors: assetD.anchors,
        physics: null,
        settleAnim: null,
        hits: 0
      };
      d.physics = createPhysics({
        vertices: assetD.vertices,
        anchors: assetD.anchors,
        R: assetD.radius,
        inradius: assetD.inradius,
        onImpact: handleImpact,
        onRest: (rest) => onPoolDieRest(d, rest),
        onSubstep: () => resolvePoolPeers(d)
      });
      d.physics.setBounds(bounds.x, bounds.z);
      const anchor = assetD.byValue.get(value) || assetD.byValue.get(assetD.cfg.start) || assetD.anchors[0];
      const p = new THREE.Vector3(homePos.x, assetD.inradius, homePos.z);
      const q = quaternionForAnchor(anchor);
      d.physics.holdAt(p, q);
      mesh.position.copy(p);
      mesh.quaternion.copy(q);
      return d;
    }

    function syncPool(counts, values) {
      clearPoolDice();
      const types = poolTypes(counts);
      const homes = poolHomePositions(types.length, 0.72);
      types.forEach((type, i) => {
        const raw = values && values[i] != null ? values[i] : DICE[type].start;
        poolDice.push(createPoolDie(type, i, homes[i], raw));
      });
      poolGroup.visible = uiMode === 'custom';
      poolRollActive = false;
      poolHoverIndex = -1;
    }

    function setUiMode(mode, counts, values) {
      const next = mode === 'custom' ? 'custom' : 'single';
      if (drag.active && drag.kind === 'group') resetGroupDragState();
      uiMode = next;
      drag.active = false;
      drag.pointerId = null;
      drag.dieIndex = -1;
      drag.kind = 'single';
      drag.groupOffsets = [];
      hoveringDie = false;
      poolHoverIndex = -1;
      settleAnim = null;
      aimGroup.visible = false;
      aimMaterial.opacity = 0;
      groupRingMesh.visible = false;
      groupRingMaterial.opacity = 0;
      dom.canvas.style.cursor = 'default';
      if (next === 'single') {
        poolGroup.visible = false;
        die.visible = true;
        ringMesh.visible = true;
      } else {
        die.visible = false;
        poolGroup.visible = true;
        ringMesh.visible = false;
        syncPool(counts || {}, values || null);
      }
    }

    function autoThrowPool() {
      if (uiMode !== 'custom' || drag.active || poolRollActive || !poolDice.length) return false;
      if (poolDice.some((d) => d.physics.isActive() || d.settleAnim)) return false;
      // Aim every die toward a loose cluster around the tray centre so they
      // meet in mid-air / on the felt and knock each other around.
      const cx = (randFloat() - 0.5) * bounds.x * 0.34;
      const cz = (randFloat() - 0.5) * bounds.z * 0.34;
      poolDice.forEach((d, i) => {
        const start = d.physics.body.p.clone();
        let dx = cx + (randFloat() - 0.5) * bounds.x * 0.34 - start.x;
        let dz = cz + (randFloat() - 0.5) * bounds.z * 0.34 - start.z;
        let dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          const a = randFloat() * TAU;
          dx = Math.cos(a); dz = Math.sin(a); dist = 1;
        }
        const ux = dx / dist, uz = dz / dist;
        const speed = 5.0 + randFloat() * 2.4;
        const jitter = (randFloat() - 0.5) * 0.42;
        const cj = Math.cos(jitter), sj = Math.sin(jitter);
        const v = new THREE.Vector3(
          (ux * cj - uz * sj) * speed,
          4.0 + randFloat() * 1.25 + (i % 3) * 0.14,
          (ux * sj + uz * cj) * speed
        );
        const p = start.clone();
        p.y = Math.max(p.y, d.inradius + 0.10);
        const q = d.physics.body.q.clone();
        const spinBase = 2.7 + speed * 0.82;
        const w = new THREE.Vector3(
          (v.z / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
          (randFloat() * 2 - 1) * spinBase * 1.2,
          (-v.x / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
        );
        if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
        d.settleAnim = null;
        d.physics.launch(p, q, v, w);
      });
      poolRollActive = true;
      poolHardStop = false;
      poolRollStart = performance.now();
      poolHoverIndex = -1;
      hoveringDie = false;
      dom.canvas.style.cursor = 'default';
      return true;
    }

    function poolTopValue(d) {
      return topAnchorFor(d.anchors, d.physics.body.q).value;
    }

    function poolScreenCenter() {
      if (!poolDice.length) return screenCenter();
      const c = new THREE.Vector3();
      poolDice.forEach((d) => c.add(d.mesh.position));
      c.multiplyScalar(1 / poolDice.length);
      const v = c.project(camera);
      const rect = dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    function poolDieScreen(d) {
      const v = d.mesh.position.clone().project(camera);
      const rect = dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    function getPoolDebug() {
      const pxPerWorld = dom.canvas.getBoundingClientRect().width / (camera.right - camera.left);
      return {
        mode: 'custom',
        rolling: poolRollActive,
        hardStop: poolHardStop,
        heldSpin: drag.active && (drag.kind === 'pool' || drag.kind === 'group') ? drag.holdSpeed : 0,
        heldIndex: drag.active && drag.kind === 'pool' ? drag.dieIndex : -1,
        dragging: drag.active && drag.kind === 'group',
        dragOffset: drag.active && drag.kind === 'group' ? [drag.groupCurX - drag.groupStartX, drag.groupCurZ - drag.groupStartZ] : null,
        groupSpin: drag.active && drag.kind === 'group' ? drag.spin : 0,
        groupHeldSpin: drag.active && drag.kind === 'group'
          ? drag.groupOffsets.reduce((sum, o) => sum + (o.speed || 0), 0) / Math.max(1, drag.groupOffsets.length)
          : 0,
        bounds: { x: bounds.x, z: bounds.z },
        count: poolDice.length,
        collisions: poolImpactCount,
        pairContacts: poolCollisionPairs,
        dice: poolDice.map((d) => {
          const top = topAnchorFor(d.anchors, d.physics.body.q);
          return {
            index: d.index,
            type: d.type,
            value: top.value,
            topY: top.topY,
            position: d.physics.body.p.toArray(),
            quaternion: d.physics.body.q.toArray(),
            velocity: d.physics.body.v.toArray(),
            angular: d.physics.body.w.toArray(),
            charge: d.physics.getInternals().charge,
            radius: d.R,
            hitRadius: d.hitR,
            pickRadius: Math.max(32, d.R * 1.16 * pxPerWorld),
            screen: poolDieScreen(d),
            active: d.physics.isActive(),
            settling: !!d.settleAnim,
            hits: d.hits
          };
        })
      };
    }

    function setTopFace(value) {
      settleAnim = null;
      const anchor = asset.byValue.get(value) || asset.byValue.get(asset.cfg.start) || asset.anchors[0];
      const p = new THREE.Vector3(0, inradius, 0);
      const q = quaternionForAnchor(anchor);
      physics.holdAt(p, q);
      die.position.copy(p);
      die.quaternion.copy(q);
      ringMesh.visible = true;
      ringMesh.position.set(0, 0.022, 0);
      ringMesh.scale.setScalar(R);
      ringMaterial.opacity = 0.12;
      aimGroup.visible = false;
      aimMaterial.opacity = 0;
    }

    function activateDie(typeId, topValue) {
      const nextType = DICE[typeId] ? typeId : 'd20';
      const next = catalog[nextType];
      activeType = nextType;
      asset = next;
      R = asset.radius;
      inradius = asset.inradius;
      vertices = asset.vertices;
      anchors = asset.anchors;

      die.geometry = asset.geometry;
      dieMaterial.map = asset.texture;
      tuneDieMaterial(dieMaterial, anchors);

      buildActivePhysics();
      physics.setBounds(bounds.x, bounds.z);
      setTopFace(topValue);
      hoveringDie = false;
      dom.canvas.style.cursor = 'default';
    }

    // ----- Tray texture & layout -----
    function createMatTexture(Wx, Wz) {
      const maxDim = 1024;
      const W = Wx >= Wz ? maxDim : Math.round(maxDim * (Wx / Wz));
      const H = Wx >= Wz ? Math.round(maxDim * (Wz / Wx)) : maxDim;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      const cx = W / 2;
      // The walls rise toward the camera, so the gold frame optically sits a
      // little higher than the floor. Lift the mat artwork by the same amount
      // to keep ring and frame centered on each other.
      const liftPx = (FRAME_LIFT / COS_T) / (2 * Wz) * H;
      const cy = H * 0.5 - liftPx;

      const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(W, H) * 0.68);
      bg.addColorStop(0, '#401b26');
      bg.addColorStop(0.42, '#2b121b');
      bg.addColorStop(0.8, '#190d14');
      bg.addColorStop(1, '#0e090f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      let seed = 0x9e3779b9;
      const rnd = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const fibres = Math.round((W * H) / 380);
      for (let i = 0; i < fibres; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        const len = 1 + rnd() * 3.2;
        const a = rnd() * TAU;
        const light = rnd() < 0.45;
        ctx.strokeStyle = light
          ? `rgba(255, 216, 190, ${0.018 + rnd() * 0.032})`
          : `rgba(0, 0, 0, ${0.04 + rnd() * 0.06})`;
        ctx.lineWidth = 0.8 + rnd() * 0.9;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
      }

      const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.72, 'rgba(0,0,0,0.12)');
      vig.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      const inset = 15;
      const hasRoundRect = typeof ctx.roundRect === 'function';
      const strokeRect = (x, y, w, h, r, color, lw) => {
        ctx.beginPath();
        if (hasRoundRect) ctx.roundRect(x, y, w, h, r);
        else ctx.rect(x, y, w, h);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      strokeRect(inset, inset, W - inset * 2, H - inset * 2, 14, 'rgba(240, 198, 130, 0.26)', 2.4);
      strokeRect(inset + 11, inset + 11, W - (inset + 11) * 2, H - (inset + 11) * 2, 8, 'rgba(240, 198, 130, 0.08)', 1.3);

      [[inset + 30, inset + 30], [W - inset - 30, inset + 30], [inset + 30, H - inset - 30], [W - inset - 30, H - inset - 30]].forEach(([x, y]) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = 'rgba(255, 210, 146, 0.34)';
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      });

      const base = Math.min(W, H);
      const R0 = base * 0.385;

      const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, R0 * 1.22);
      glow.addColorStop(0, 'rgba(255, 168, 92, 0.17)');
      glow.addColorStop(0.55, 'rgba(215, 112, 62, 0.07)');
      glow.addColorStop(1, 'rgba(215, 112, 62, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R0 * 1.22, 0, TAU);
      ctx.fill();

      const ring = (radius, lw, alpha) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TAU);
        ctx.strokeStyle = `rgba(255, 208, 148, ${alpha})`;
        ctx.lineWidth = lw;
        ctx.stroke();
      };

      ring(R0 * 1.03, 1.5, 0.18);
      ring(R0 * 0.955, 2.2, 0.34);
      ring(R0 * 0.895, 1.4, 0.2);
      ring(R0 * 0.68, 1.4, 0.14);

      ctx.save();
      ctx.setLineDash([3, 10]);
      ctx.lineCap = 'round';
      ring(R0 * 0.985, 2, 0.28);
      ctx.restore();

      const polyR = R0 * 1.04;
      const rot = -Math.PI / 2 + Math.PI / 20;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = rot + (i / 20) * TAU;
        const x = cx + Math.cos(a) * polyR;
        const y = cy + Math.sin(a) * polyR;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255, 208, 148, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let i = 0; i < 20; i++) {
        const a = rot + (i / 20) * TAU;
        const x = cx + Math.cos(a) * polyR;
        const y = cy + Math.sin(a) * polyR;
        ctx.fillStyle = 'rgba(255, 216, 160, 0.42)';
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, TAU);
        ctx.fill();
      }

      for (let i = 0; i < 80; i++) {
        const major = i % 4 === 0;
        const a = (i / 80) * TAU;
        const r1 = R0 * 0.955;
        const r2 = major ? R0 * 1.02 : R0 * 0.99;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.strokeStyle = major ? 'rgba(255, 214, 158, 0.5)' : 'rgba(255, 208, 148, 0.2)';
        ctx.lineWidth = major ? 2.5 : 1.3;
        ctx.stroke();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    }

    let matTexture = null;

    function layout() {
      const w = dom.stageView.clientWidth;
      const h = dom.stageView.clientHeight;
      if (!w || !h) return;

      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const fit = fitCameraToBounds();
      const Hc = fit.Hc;
      const halfW = fit.halfW;
      const Wx = fit.Wx;
      const Wz = fit.Wz;

      camera.left = -halfW;
      camera.right = halfW;
      camera.top = Hc + FRAME_LIFT;
      camera.bottom = -Hc + FRAME_LIFT;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      bounds.x = Wx;
      bounds.z = Wz;
      if (physics) physics.setBounds(Wx, Wz);

      matMesh.scale.set(Wx * 2, Wz * 2, 1);
      const tex = createMatTexture(Wx, Wz);
      if (matTexture) matTexture.dispose();
      matTexture = tex;
      matMesh.material.map = tex;
      matMesh.material.needsUpdate = true;

      const lenNS = 2 * (Wx + WALL_T);
      walls.n.scale.set(lenNS, WALL_H, WALL_T);
      walls.n.position.set(0, WALL_H / 2, -(Wz + WALL_T / 2));
      walls.s.scale.set(lenNS, WALL_H, WALL_T);
      walls.s.position.set(0, WALL_H / 2, +(Wz + WALL_T / 2));
      walls.w.scale.set(WALL_T, WALL_H, 2 * Wz);
      walls.w.position.set(-(Wx + WALL_T / 2), WALL_H / 2, 0);
      walls.e.scale.set(WALL_T, WALL_H, 2 * Wz);
      walls.e.position.set(+(Wx + WALL_T / 2), WALL_H / 2, 0);

      trims.n.scale.set(Math.max(0.1, lenNS - 0.36), 0.03, 0.05);
      trims.n.position.set(0, WALL_H + 0.015, -(Wz + WALL_T / 2));
      trims.s.scale.set(Math.max(0.1, lenNS - 0.36), 0.03, 0.05);
      trims.s.position.set(0, WALL_H + 0.015, +(Wz + WALL_T / 2));
      trims.w.scale.set(0.05, 0.03, Math.max(0.1, 2 * Wz - 0.36));
      trims.w.position.set(-(Wx + WALL_T / 2), WALL_H + 0.015, 0);
      trims.e.scale.set(0.05, 0.03, Math.max(0.1, 2 * Wz - 0.36));
      trims.e.position.set(+(Wx + WALL_T / 2), WALL_H + 0.015, 0);

      // Glow strips flush with the inner bumper rails.
      railGlow.N.mesh.position.set(0, 0.018, -Wz + 0.05);
      railGlow.N.mesh.scale.set(Math.max(0.2, 2 * Wx - 0.12), 0.012, 0.09);
      railGlow.S.mesh.position.set(0, 0.018, Wz - 0.05);
      railGlow.S.mesh.scale.set(Math.max(0.2, 2 * Wx - 0.12), 0.012, 0.09);
      railGlow.W.mesh.position.set(-Wx + 0.05, 0.018, 0);
      railGlow.W.mesh.scale.set(0.09, 0.012, Math.max(0.2, 2 * Wz - 0.12));
      railGlow.E.mesh.position.set(Wx - 0.05, 0.018, 0);
      railGlow.E.mesh.scale.set(0.09, 0.012, Math.max(0.2, 2 * Wz - 0.12));

      if (physics && body && !(drag.active && drag.kind === 'pool')) {
        const limX = Math.max(0.2, Wx - R * 0.72);
        const limZ = Math.max(0.2, Wz - R * 0.72);
        if (!physics.isActive() && !settleAnim) {
          body.p.x = clamp(body.p.x, -limX, limX);
          body.p.z = clamp(body.p.z, -limZ, limZ);
          if (drag.active) {
            drag.target.x = clamp(drag.target.x, -limX, limX);
            drag.target.z = clamp(drag.target.z, -limZ, limZ);
          } else {
            die.position.x = body.p.x;
            die.position.z = body.p.z;
          }
        }
      }

      if (poolDice.length) {
        poolDice.forEach((d) => {
          d.physics.setBounds(Wx, Wz);
          const limX = Math.max(0.2, Wx - d.R * 0.72);
          const limZ = Math.max(0.2, Wz - d.R * 0.72);
          if (drag.active && drag.kind === 'pool' && drag.dieIndex === d.index) {
            drag.target.x = clamp(drag.target.x, -limX, limX);
            drag.target.z = clamp(drag.target.z, -limZ, limZ);
          } else if (!d.physics.isActive() && !d.settleAnim && !poolRollActive) {
            const nx = clamp(d.physics.body.p.x, -limX, limX);
            const nz = clamp(d.physics.body.p.z, -limZ, limZ);
            d.physics.body.p.x = nx;
            d.physics.body.p.z = nz;
            d.mesh.position.x = nx;
            d.mesh.position.z = nz;
          }
        });
      }
    }

    // ----- Raycasting & drag state -----
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    let hoveringDie = false;
    let lastSpinPct = -1;
    let lastSpinTenths = -1;
    const drag = {
      active: false,
      pointerId: null,
      kind: 'single', // single | pool
      dieIndex: -1,
      offsetX: 0,
      offsetZ: 0,
      target: new THREE.Vector3(),
      samples: [],
      lastDirX: 0,
      lastDirZ: 0,
      startX: 0,
      startZ: 0,
      speed: 0,
      speedSmoothed: 0,
      dirX: 0,
      dirZ: 0,
      spin: 0,
      spinDirX: 0,
      spinDirZ: 0,
      spinDirValid: false,
      lastMoveAt: 0,
      holdAxisX: 0,
      holdAxisY: 1,
      holdAxisZ: 0,
      holdBase: 4.6,
      holdSpeed: 4.6,
      groupCurX: 0,
      groupCurZ: 0,
      groupStartX: 0,
      groupStartZ: 0,
      groupMinX: -Infinity,
      groupMaxX: Infinity,
      groupMinZ: -Infinity,
      groupMaxZ: Infinity,
      groupPlaneY: 0.98,
      groupGatherAt: 0,
      groupOffsets: []
    };

    function setRay(clientX, clientY) {
      const rect = dom.canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
    }

    function pointerOnPlane(clientX, clientY, planeY, out) {
      setRay(clientX, clientY);
      dragPlane.constant = -planeY;
      return raycaster.ray.intersectPlane(dragPlane, out);
    }

    function pointerHitsDie(clientX, clientY) {
      setRay(clientX, clientY);
      if (raycaster.intersectObject(die, false).length > 0) return true;

      // Generous grab radius around the compact die, especially on touch.
      const v = die.position.clone().project(camera);
      const rect = dom.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      const pxPerWorld = rect.width / (camera.right - camera.left);
      const hitRadius = Math.max(34, R * 1.22 * pxPerWorld);
      return Math.hypot(clientX - sx, clientY - sy) <= hitRadius;
    }

    function pickPoolDie(clientX, clientY) {
      if (!poolDice.length) return null;
      setRay(clientX, clientY);
      const meshes = poolDice.map((d) => d.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length) {
        return poolDice.find((d) => d.mesh === hits[0].object) || null;
      }
      // Generous screen-space radius around each die (touch friendly).
      const rect = dom.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const pxPerWorld = rect.width / (camera.right - camera.left);
      let best = null;
      let bestDist = Infinity;
      const proj = new THREE.Vector3();
      for (const d of poolDice) {
        proj.copy(d.mesh.position).project(camera);
        const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
        const hitRadius = Math.max(32, d.R * 1.16 * pxPerWorld);
        const dist = Math.hypot(clientX - sx, clientY - sy);
        if (dist <= hitRadius && dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
      return best;
    }

    function beginDragState(mesh, physicsObj, event) {
      const curP = mesh.position.clone();
      const curQ = mesh.quaternion.clone();
      drag.active = true;
      drag.pointerId = event.pointerId;
      drag.offsetX = curP.x - hitPoint.x;
      drag.offsetZ = curP.z - hitPoint.z;
      drag.target.set(curP.x, hitPoint.y, curP.z);
      drag.startX = curP.x;
      drag.startZ = curP.z;
      const grabNow = performance.now();
      drag.samples.length = 0;
      drag.samples.push({ x: curP.x, z: curP.z, t: grabNow });
      drag.lastDirX = 0;
      drag.lastDirZ = 0;
      drag.speed = 0;
      drag.speedSmoothed = 0;
      drag.dirX = 0;
      drag.dirZ = 0;
      drag.spin = 0;
      drag.spinDirX = 0;
      drag.spinDirZ = 0;
      drag.spinDirValid = false;
      drag.lastMoveAt = grabNow;
      // Self-spin while held: a random tilted axis (vertical-heavy) + speed,
      // so the die immediately starts turning on its own in the hand.
      const ax = (randFloat() * 2 - 1) * 0.42;
      const az = (randFloat() * 2 - 1) * 0.42;
      const ay = 0.7 + randFloat() * 0.3;
      const al = Math.hypot(ax, ay, az) || 1;
      const dir = randFloat() < 0.5 ? -1 : 1;
      drag.holdAxisX = (ax / al) * dir;
      drag.holdAxisY = (ay / al) * dir;
      drag.holdAxisZ = (az / al) * dir;
      drag.holdBase = 4.1 + randFloat() * 1.2;
      drag.holdSpeed = drag.holdBase;
      lastSpinPct = -1;
      lastSpinTenths = -1;
      physicsObj.holdAt(curP, curQ);
      drag.target.y = hitPoint.y;
      return { curP, curQ };
    }

    function resetGroupDragState() {
      if (!(drag.active && drag.kind === 'group')) return;
      const pointerId = drag.pointerId;
      drag.active = false;
      drag.pointerId = null;
      drag.kind = 'single';
      drag.dieIndex = -1;
      drag.groupOffsets = [];
      try { dom.canvas.releasePointerCapture(pointerId); } catch (_) { /* ignore */ }
      hoveringDie = false;
      poolHoverIndex = -1;
      dom.canvas.style.cursor = 'default';
      groupRingMesh.visible = false;
      groupRingMaterial.opacity = 0;
      ringMesh.visible = false;
      ringMaterial.opacity = 0;
      aimGroup.visible = false;
      aimMaterial.opacity = 0;
    }

    // Tightest free packing for the pool hand: greedily place every die
    // tangent to the already placed cluster, always keeping it as compact as
    // possible. Returns center offsets for each pool die (~footprint radii).
    function layoutPoolCluster() {
      const items = poolDice.map((d, i) => ({ i, r: Math.max(0.12, d.hitR * 0.86) }));
      const order = items.slice().sort((a, b) => b.r - a.r || a.i - b.i);
      const placed = [];
      const gap = 0.012;
      for (const item of order) {
        if (!placed.length) {
          placed.push({ i: item.i, r: item.r, x: 0, z: 0 });
          continue;
        }
        let best = null;
        let bestScore = Infinity;
        for (const anchor of placed) {
          const ring = item.r + anchor.r + gap;
          const samples = 72;
          for (let s = 0; s < samples; s++) {
            const a = (s / samples) * TAU;
            const x = anchor.x + Math.cos(a) * ring;
            const z = anchor.z + Math.sin(a) * ring;
            let ok = true;
            for (const other of placed) {
              if (other === anchor) continue;
              const minD = item.r + other.r + gap;
              if (Math.hypot(x - other.x, z - other.z) < minD - 1e-4) { ok = false; break; }
            }
            if (!ok) continue;
            let mx = 0, mz = 0;
            for (const p of placed) { mx += p.x; mz += p.z; }
            mx = (mx + x) / (placed.length + 1);
            mz = (mz + z) / (placed.length + 1);
            let score = Math.hypot(x - mx, z - mz) + item.r;
            for (const p of placed) score = Math.max(score, Math.hypot(p.x - mx, p.z - mz) + p.r);
            if (score < bestScore) { bestScore = score; best = { x, z }; }
          }
        }
        if (!best) {
          let rad = 0.3;
          for (const p of placed) rad = Math.max(rad, Math.hypot(p.x, p.z) + p.r + item.r + gap);
          best = { x: rad, z: 0 };
        }
        placed.push({ i: item.i, r: item.r, x: best.x, z: best.z });
      }
      // Center the finished cluster on its bounding box (= the pointer anchor).
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of placed) {
        minX = Math.min(minX, p.x - p.r);
        maxX = Math.max(maxX, p.x + p.r);
        minZ = Math.min(minZ, p.z - p.r);
        maxZ = Math.max(maxZ, p.z + p.r);
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const out = new Array(poolDice.length);
      for (const p of placed) out[p.i] = { ox: p.x - cx, oz: p.z - cz };
      return out;
    }

    function startPoolGroupGrab(event) {
      if (drag.active || poolRollActive || uiMode !== 'custom' || !poolDice.length) return false;
      if (poolDice.some((d) => d.physics.isActive() || d.settleAnim)) return false;
      let avgIn = 0;
      for (const d of poolDice) avgIn += d.inradius;
      avgIn /= poolDice.length;
      const planeY = avgIn + LIFT;
      if (!pointerOnPlane(event.clientX, event.clientY, planeY, hitPoint)) return false;

      drag.active = true;
      drag.kind = 'group';
      drag.pointerId = event.pointerId;
      drag.dieIndex = -1;
      drag.groupPlaneY = planeY;
      const grabNow = performance.now();
      drag.groupGatherAt = grabNow;
      drag.samples.length = 0;
      drag.lastDirX = 0;
      drag.lastDirZ = 0;
      drag.speed = 0;
      drag.speedSmoothed = 0;
      drag.dirX = 0;
      drag.dirZ = 0;
      drag.spin = 0;
      drag.spinDirX = 0;
      drag.spinDirZ = 0;
      drag.spinDirValid = false;
      drag.lastMoveAt = grabNow;

      const compact = layoutPoolCluster();
      let minX = -Infinity, maxX = Infinity, minZ = -Infinity, maxZ = Infinity;
      drag.groupOffsets = poolDice.map((d, i) => {
        if (d.settleAnim) {
          d.settleAnim = null;
          d.mesh.position.copy(d.physics.body.p);
          d.mesh.quaternion.copy(d.physics.body.q);
        }
        d.physics.holdAt(d.mesh.position.clone(), d.mesh.quaternion.clone());
        const c = compact[i] || { ox: 0, oz: 0 };
        const margin = d.R * 0.58;
        minX = Math.max(minX, -(bounds.x - margin) - c.ox);
        maxX = Math.min(maxX, (bounds.x - margin) - c.ox);
        minZ = Math.max(minZ, -(bounds.z - margin) - c.oz);
        maxZ = Math.min(maxZ, (bounds.z - margin) - c.oz);
        const ax0 = (randFloat() * 2 - 1) * 0.42;
        const az0 = (randFloat() * 2 - 1) * 0.42;
        const ay0 = 0.7 + randFloat() * 0.3;
        const al = Math.hypot(ax0, ay0, az0) || 1;
        const spinDir = randFloat() < 0.5 ? -1 : 1;
        const base = 4.1 + randFloat() * 1.2;
        return {
          ox: c.ox,
          oz: c.oz,
          startOx: d.mesh.position.x - hitPoint.x,
          startOz: d.mesh.position.z - hitPoint.z,
          ax: (ax0 / al) * spinDir,
          ay: (ay0 / al) * spinDir,
          az: (az0 / al) * spinDir,
          base,
          speed: base,
          phase: randFloat() * TAU
        };
      });
      drag.holdSpeed = drag.groupOffsets.reduce((sum, o) => sum + o.base, 0) / drag.groupOffsets.length;
      if (minX > maxX) { const mid = (minX + maxX) * 0.5; minX = maxX = mid; }
      if (minZ > maxZ) { const mid = (minZ + maxZ) * 0.5; minZ = maxZ = mid; }
      drag.groupMinX = minX;
      drag.groupMaxX = maxX;
      drag.groupMinZ = minZ;
      drag.groupMaxZ = maxZ;

      // Anchor the compact cluster at the pointer, clamped so it fits the tray.
      const tx = clamp(hitPoint.x, minX, maxX);
      const tz = clamp(hitPoint.z, minZ, maxZ);
      drag.groupCurX = tx;
      drag.groupCurZ = tz;
      drag.groupStartX = tx;
      drag.groupStartZ = tz;
      drag.target.set(tx, planeY, tz);
      drag.startX = tx;
      drag.startZ = tz;
      drag.samples.push({ x: tx, z: tz, t: grabNow });

      hoveringDie = false;
      poolHoverIndex = -1;
      lastSpinPct = -1;
      lastSpinTenths = -1;
      try { dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      dom.canvas.style.cursor = 'grabbing';
      hooks.onDragStart('group');
      return true;
    }

    function grabDie(event) {
      if (drag.active || !physics) return false;
      if (!pointerHitsDie(event.clientX, event.clientY)) return false;
      const dragHeight = inradius + LIFT;
      if (!pointerOnPlane(event.clientX, event.clientY, dragHeight, hitPoint)) return false;

      drag.kind = 'single';
      drag.dieIndex = -1;
      const { curP, curQ } = beginDragState(die, physics, event);
      settleAnim = null;
      body.p.copy(curP);
      body.q.copy(curQ);

      hoveringDie = true;
      try { dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      dom.canvas.style.cursor = 'grabbing';
      hooks.onDragStart('single');
      return true;
    }

    function grabPoolDie(event) {
      if (drag.active || poolRollActive || !poolDice.length) return false;
      const d = pickPoolDie(event.clientX, event.clientY);
      if (!d) return false;
      const dragHeight = d.inradius + LIFT;
      if (!pointerOnPlane(event.clientX, event.clientY, dragHeight, hitPoint)) return false;

      drag.kind = 'pool';
      drag.dieIndex = d.index;
      const { curP, curQ } = beginDragState(d.mesh, d.physics, event);
      if (d.settleAnim) {
        d.settleAnim = null;
        d.mesh.position.copy(curP);
        d.mesh.quaternion.copy(curQ);
      }
      d.physics.body.p.copy(curP);
      d.physics.body.q.copy(curQ);

      hoveringDie = true;
      poolHoverIndex = d.index;
      try { dom.canvas.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      dom.canvas.style.cursor = 'grabbing';
      hooks.onDragStart('pool');
      return true;
    }

    function getDragActor() {
      if (drag.kind === 'pool') {
        const d = poolDice[drag.dieIndex];
        if (!d) return null;
        return { mesh: d.mesh, physics: d.physics, body: d.physics.body, R: d.R, inradius: d.inradius, die: d };
      }
      if (!physics || !body) return null;
      return { mesh: die, physics, body, R, inradius, die: null };
    }

    function pushDragSample(x, z, t) {
      const s = drag.samples;
      const last = s.length ? s[s.length - 1] : null;
      if (last) {
        const dx = x - last.x;
        const dz = z - last.z;
        const moved = Math.hypot(dx, dz);
        if (moved > 0.004) {
          drag.lastDirX = dx / moved;
          drag.lastDirZ = dz / moved;
          drag.lastMoveAt = t;
        }
        if (moved < 0.0005) {
          last.t = t;
          return;
        }
      }
      s.push({ x, z, t });
      if (s.length > 18) s.shift();
      while (s.length > 2 && t - s[0].t > 180) s.shift();
    }

    function computeDragVelocity(nowMs, windowMs) {
      const s = drag.samples;
      if (s.length < 2) return { vx: 0, vz: 0 };
      if (nowMs - s[s.length - 1].t > 95) return { vx: 0, vz: 0 };
      let i0 = s.length - 1;
      for (let i = 0; i < s.length; i++) {
        if (nowMs - s[i].t <= windowMs) { i0 = i; break; }
      }
      const a = s[i0];
      const b = s[s.length - 1];
      const dtS = (b.t - a.t) / 1000;
      if (dtS < 0.008) return { vx: 0, vz: 0 };
      return { vx: (b.x - a.x) / dtS, vz: (b.z - a.z) / dtS };
    }

    function releasePoolGroupThrow() {
      const nowMs = performance.now();
      const vel = computeDragVelocity(nowMs, 130);
      const rawSpeed = Math.hypot(vel.vx, vel.vz);
      const dragDist = Math.hypot(drag.groupCurX - drag.groupStartX, drag.groupCurZ - drag.groupStartZ);

      let dirX, dirZ, baseSpeed;
      if (rawSpeed >= 0.9) {
        dirX = vel.vx / rawSpeed;
        dirZ = vel.vz / rawSpeed;
        baseSpeed = clamp(rawSpeed * 1.04, 3.0, 11.5);
      } else if (dragDist > 0.3 && Math.hypot(drag.lastDirX, drag.lastDirZ) > 0.1) {
        dirX = drag.lastDirX;
        dirZ = drag.lastDirZ;
        baseSpeed = 3.3 + randFloat() * 0.6;
      } else {
        const a = randFloat() * TAU;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
        baseSpeed = 4.0 + randFloat() * 0.7;
      }

      const charge = drag.spin;
      const spinBonus = 1 + charge * SPIN_BOOST;
      let speed = clamp(baseSpeed * spinBonus, 2.8, MAX_LAUNCH_SPEED);
      const jitter = (randFloat() - 0.5) * 0.07;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const jx = dirX * cj - dirZ * sj;
      const jz = dirX * sj + dirZ * cj;
      speed = Math.min(speed * (0.975 + randFloat() * 0.05), MAX_LAUNCH_SPEED + 0.4);
      const upKick = 2.9 + randFloat() * 0.6 + Math.min(1, charge) * 0.7;
      const offsets = drag.groupOffsets;

      // Launch every pool die in the same instant, each with a slightly
      // different fan angle/speed so the group spreads and collides.
      for (let i = 0; i < poolDice.length; i++) {
        const d = poolDice[i];
        const off = offsets[i] || { ax: 0, ay: 1, az: 0, speed: 4.6, ox: 0, oz: 0 };
        const p = d.mesh.position.clone();
        p.y = Math.max(p.y, d.inradius + LIFT * 0.9);
        const q = d.mesh.quaternion.clone();
        const spread = (randFloat() - 0.5) * 0.26;
        const cs = Math.cos(spread), ss = Math.sin(spread);
        const sdx = jx * cs - jz * ss;
        const sdz = jx * ss + jz * cs;
        const sSpeed = Math.min(MAX_LAUNCH_SPEED + 0.4, speed * (0.94 + randFloat() * 0.12));
        const sVy = upKick * (0.92 + randFloat() * 0.16);
        const v = new THREE.Vector3(sdx * sSpeed, sVy, sdz * sSpeed);
        const spinBase = 2.3 + sSpeed * 0.86;
        const holdCarry = Math.min(14, (off.speed || 4.6) * 0.55);
        const w = new THREE.Vector3(
          off.ax * holdCarry + (v.z / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
          off.ay * holdCarry + (randFloat() * 2 - 1) * spinBase * 1.2,
          off.az * holdCarry + (-v.x / d.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
        );
        if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);
        d.settleAnim = null;
        d.physics.launch(p, q, v, w, charge);
      }
      poolRollActive = true;
      poolHardStop = false;
      poolRollStart = performance.now();
      poolHoverIndex = -1;
      hoveringDie = false;
      groupRingMesh.visible = false;
      groupRingMaterial.opacity = 0;
      ringMesh.visible = false;
      ringMaterial.opacity = 0;
      aimGroup.visible = false;
      aimMaterial.opacity = 0;
      drag.kind = 'single';
      drag.dieIndex = -1;
      drag.groupOffsets = [];
      dom.canvas.style.cursor = 'default';
      hooks.onRelease(charge);
    }

    function releaseDrag(event) {
      if (!drag.active) return;
      if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return;

      const pointerId = drag.pointerId;
      const kind = drag.kind;
      const actor = kind === 'group' ? null : getDragActor();
      drag.active = false;
      drag.pointerId = null;
      try { dom.canvas.releasePointerCapture(pointerId); } catch (_) { /* ignore */ }
      if (kind === 'group') {
        releasePoolGroupThrow();
        return;
      }
      if (!actor) {
        drag.kind = 'single';
        drag.dieIndex = -1;
        hoveringDie = false;
        dom.canvas.style.cursor = 'default';
        return;
      }

      const nowMs = performance.now();
      const vel = computeDragVelocity(nowMs, 130);
      const rawSpeed = Math.hypot(vel.vx, vel.vz);
      const dragDist = Math.hypot(actor.mesh.position.x - drag.startX, actor.mesh.position.z - drag.startZ);

      let dirX, dirZ, baseSpeed;
      if (rawSpeed >= 0.9) {
        dirX = vel.vx / rawSpeed;
        dirZ = vel.vz / rawSpeed;
        baseSpeed = clamp(rawSpeed * 1.04, 3.0, 11.5);
      } else if (dragDist > 0.3 && Math.hypot(drag.lastDirX, drag.lastDirZ) > 0.1) {
        dirX = drag.lastDirX;
        dirZ = drag.lastDirZ;
        baseSpeed = 3.3 + randFloat() * 0.6;
      } else {
        const a = randFloat() * TAU;
        dirX = Math.cos(a);
        dirZ = Math.sin(a);
        baseSpeed = 4.0 + randFloat() * 0.7;
      }

      // Whirl charge: the more the die was circled before release, the faster it launches.
      const spinBonus = 1 + drag.spin * SPIN_BOOST;
      let speed = clamp(baseSpeed * spinBonus, 2.8, MAX_LAUNCH_SPEED);

      const jitter = (randFloat() - 0.5) * 0.07;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const jx = dirX * cj - dirZ * sj;
      const jz = dirX * sj + dirZ * cj;
      speed = Math.min(speed * (0.975 + randFloat() * 0.05), MAX_LAUNCH_SPEED + 0.4);

      const p = actor.mesh.position.clone();
      p.y = Math.max(p.y, actor.inradius + LIFT * 0.9);
      const q = actor.mesh.quaternion.clone();
      // High arc: extra airtime lets the die tumble thoroughly before landing.
      const upKick = 2.9 + randFloat() * 0.6 + Math.min(1, drag.spin) * 0.7;
      const v = new THREE.Vector3(jx * speed, upKick, jz * speed);

      // The held self-spin carries over into the throw as angular momentum.
      const holdCarry = Math.min(14, drag.holdSpeed * 0.55);
      const spinBase = 2.3 + speed * 0.86;
      const w = new THREE.Vector3(
        drag.holdAxisX * holdCarry + (v.z / actor.R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
        drag.holdAxisY * holdCarry + (randFloat() * 2 - 1) * spinBase * 1.2,
        drag.holdAxisZ * holdCarry + (-v.x / actor.R) * 0.35 + (randFloat() * 2 - 1) * spinBase
      );
      if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);

      if (kind === 'pool') {
        poolRollActive = true;
        poolHardStop = false;
        poolRollStart = performance.now();
        poolHoverIndex = -1;
        if (actor.die) actor.die.settleAnim = null;
      }
      actor.physics.launch(p, q, v, w, drag.spin);
      hoveringDie = false;
      poolHoverIndex = -1;
      drag.kind = 'single';
      drag.dieIndex = -1;
      dom.canvas.style.cursor = 'default';
      hooks.onRelease(drag.spin);
    }

    dom.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (drag.active) return;
      if (widgetRerollLocked()) return;
      if (uiMode === 'custom') {
        if (grabPoolDie(event)) event.preventDefault();
        else if (startPoolGroupGrab(event)) event.preventDefault();
      } else if (grabDie(event)) {
        event.preventDefault();
      }
    });

    dom.canvas.addEventListener('pointermove', (event) => {
      if (drag.active) {
        if (event.pointerId !== drag.pointerId) return;
        event.preventDefault();
        if (drag.kind === 'group') {
          if (!pointerOnPlane(event.clientX, event.clientY, drag.groupPlaneY, hitPoint)) return;
          const nowMs = performance.now();
          const tx = clamp(hitPoint.x, drag.groupMinX, drag.groupMaxX);
          const tz = clamp(hitPoint.z, drag.groupMinZ, drag.groupMaxZ);
          drag.target.x = tx;
          drag.target.z = tz;
          drag.groupCurX = tx;
          drag.groupCurZ = tz;
          pushDragSample(tx, tz, nowMs);
          return;
        }
        const actor = getDragActor();
        if (!actor) return;
        if (!pointerOnPlane(event.clientX, event.clientY, actor.inradius + LIFT, hitPoint)) return;
        const nowMs = performance.now();
        const margin = actor.R * 0.58;
        const tx = clamp(hitPoint.x + drag.offsetX, -(bounds.x - margin), bounds.x - margin);
        const tz = clamp(hitPoint.z + drag.offsetZ, -(bounds.z - margin), bounds.z - margin);
        drag.target.x = tx;
        drag.target.z = tz;
        pushDragSample(tx, tz, nowMs);
        return;
      }
      const locked = widgetRerollLocked();
      if (uiMode === 'custom') {
        const d = !locked && !poolRollActive ? pickPoolDie(event.clientX, event.clientY) : null;
        poolHoverIndex = d ? d.index : -1;
        hoveringDie = !!d;
        const canGroupDrag = !d && !locked && !poolRollActive && poolDice.length > 0 &&
          poolDice.every((pd) => !pd.physics.isActive() && !pd.settleAnim);
        dom.canvas.style.cursor = (d || canGroupDrag) ? 'grab' : 'default';
        return;
      }
      if (locked) {
        hoveringDie = false;
        dom.canvas.style.cursor = 'default';
        return;
      }
      hoveringDie = pointerHitsDie(event.clientX, event.clientY);
      dom.canvas.style.cursor = hoveringDie ? 'grab' : 'default';
    });

    dom.canvas.addEventListener('pointerup', releaseDrag);
    dom.canvas.addEventListener('pointercancel', releaseDrag);
    dom.canvas.addEventListener('lostpointercapture', (event) => {
      if (drag.active) releaseDrag(event);
    });
    dom.canvas.addEventListener('pointerleave', () => {
      hoveringDie = false;
      poolHoverIndex = -1;
      if (!drag.active) dom.canvas.style.cursor = 'default';
    });

    // ----- Auto throw (randomized, uses the same physics) -----
    function autoThrow() {
      if (!physics || drag.active || physics.isActive() || settleAnim) return false;

      const margin = R * 1.0;
      const sx = body.p.x, sz = body.p.z;
      let dx = 0, dz = -1, dist = 0;
      for (let attempt = 0; attempt < 10; attempt++) {
        const tx = -bounds.x + margin + randFloat() * (2 * bounds.x - 2 * margin);
        const tz = -bounds.z + margin + randFloat() * (2 * bounds.z - 2 * margin);
        dx = tx - sx;
        dz = tz - sz;
        dist = Math.hypot(dx, dz);
        if (dist > Math.min(bounds.x, bounds.z) * 0.95) break;
      }
      if (dist < 0.3) {
        dx = 0;
        dz = sz > 0 ? -1 : 1;
        dist = Math.abs(dz);
      }

      const ux = dx / dist, uz = dz / dist;
      const jitter = (randFloat() - 0.5) * 0.08;
      const cj = Math.cos(jitter), sj = Math.sin(jitter);
      const speed = 4.2 + randFloat() * 1.6;
      const v = new THREE.Vector3(
        (ux * cj - uz * sj) * speed,
        3.2 + randFloat() * 0.7,
        (ux * sj + uz * cj) * speed
      );

      const p = body.p.clone();
      p.y = inradius + 0.12;
      const q = body.q.clone();

      const spinBase = 2.1 + speed * 0.82;
      const w = new THREE.Vector3(
        (v.z / R) * 0.35 + (randFloat() * 2 - 1) * spinBase,
        (randFloat() * 2 - 1) * spinBase * 1.2,
        (-v.x / R) * 0.35 + (randFloat() * 2 - 1) * spinBase
      );
      if (w.length() > MAX_SPIN) w.setLength(MAX_SPIN);

      physics.launch(p, q, v, w);
      return true;
    }

    // ----- Animation loop -----
    const clock = new THREE.Clock();
    const _dragSpinAxis = new THREE.Vector3();
    const _dragSpinQuat = new THREE.Quaternion();

    function tick() {
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const frameNow = performance.now();

      // Dust / embers drifting above the tray.
      const dp = dustGeometry.attributes.position.array;
      for (let i = 0; i < DUST_COUNT; i++) {
        const seed = dustSeeds[i];
        let y = dp[i * 3 + 1] + seed.speed * dt;
        if (y > 2.6) y = 0.35;
        dp[i * 3 + 1] = y;
        let x = seed.baseX + Math.sin(elapsed * 0.22 + seed.phase) * seed.sway;
        let z = seed.baseZ + Math.cos(elapsed * 0.17 + seed.phase) * seed.sway;
        const limX = Math.max(0.4, bounds.x - 0.18);
        const limZ = Math.max(0.4, bounds.z - 0.18);
        x = ((x + limX) % (2 * limX) + 2 * limX) % (2 * limX) - limX;
        z = ((z + limZ) % (2 * limZ) + 2 * limZ) % (2 * limZ) - limZ;
        dp[i * 3] = x;
        dp[i * 3 + 2] = z;
      }
      dustGeometry.attributes.position.needsUpdate = true;

      // Bumper rail glows fade out after rim impacts.
      ['N', 'S', 'W', 'E'].forEach((side) => {
        if (railFlash[side] > 0.002) {
          railFlash[side] *= Math.exp(-dt * 6.5);
          railGlow[side].mesh.visible = true;
          railGlow[side].mat.opacity = Math.min(1, railFlash[side]) * 0.95;
        } else if (railGlow[side].mesh.visible) {
          railFlash[side] = 0;
          railGlow[side].mesh.visible = false;
          railGlow[side].mat.opacity = 0;
        }
      });

      // Burst particles.
      if (burst) {
        const t = (frameNow - burst.start) / 1000;
        const lifeSec = burst.life / 1000;
        if (t >= lifeSec) {
          burst = null;
          burstMaterial.opacity = 0;
          burstGeometry.setDrawRange(0, 0);
        } else {
          const u = t / lifeSec;
          const gravity = 3.1;
          for (let i = 0; i < burst.count; i++) {
            const it = burst.items[i];
            burstPositions[i * 3] = it.p0.x + it.vx * t * (1 - 0.2 * t);
            burstPositions[i * 3 + 1] = it.p0.y + it.vy * t - 0.5 * gravity * t * t;
            burstPositions[i * 3 + 2] = it.p0.z + it.vz * t * (1 - 0.2 * t);
          }
          burstGeometry.attributes.position.needsUpdate = true;
          burstMaterial.opacity = Math.pow(1 - u, 1.45) * 0.95;
        }
      }

      if (drag.active && drag.kind === 'group') {
        // Whole pool held in the hand: every die follows the pointer with its
        // spacing intact, spins on its own axis and winds up together.
        const follow = 1 - Math.exp(-dt * 26);
        const vel = computeDragVelocity(frameNow, 110);
        const sp = Math.hypot(vel.vx, vel.vz);
        drag.speed = sp;
        drag.speedSmoothed += (sp - drag.speedSmoothed) * Math.min(1, dt * 12);
        if (sp > 0.55) {
          const ux = vel.vx / sp;
          const uz = vel.vz / sp;
          if (drag.spinDirValid) {
            const cross = drag.spinDirX * uz - drag.spinDirZ * ux;
            const dot = drag.spinDirX * ux + drag.spinDirZ * uz;
            const dTheta = Math.abs(Math.atan2(cross, dot));
            if (sp > 0.72) {
              const speedFactor = clamp(sp / 5.5, 0, 1);
              drag.spin = Math.min(1, drag.spin + (dTheta / TAU) * (0.3 + 0.5 * speedFactor));
            }
          }
          drag.spinDirX = ux;
          drag.spinDirZ = uz;
          drag.spinDirValid = true;
          drag.dirX = ux;
          drag.dirZ = uz;
        }
        if (frameNow - drag.lastMoveAt > 110) {
          drag.spin *= Math.exp(-dt * 1.25);
          if (drag.spin < 0.004) drag.spin = 0;
          drag.spinDirValid = false;
        }

        const boost = 1 + drag.spin * SPIN_BOOST;
        const heat = drag.spin;
        const gatherT = clamp((frameNow - drag.groupGatherAt) / 260, 0, 1);
        const gatherE = 1 - Math.pow(1 - gatherT, 3);
        let gx = 0, gz = 0, gr = 0, avgHold = 0;
        for (let i = 0; i < poolDice.length; i++) {
          const d = poolDice[i];
          const off = drag.groupOffsets[i];
          if (!off) continue;
          const hover = reducedMotion ? 0 : Math.sin(elapsed * 7.5 + off.phase) * 0.018;
          const ox = off.startOx + (off.ox - off.startOx) * gatherE;
          const oz = off.startOz + (off.oz - off.startOz) * gatherE;
          const tx = drag.target.x + ox;
          const tz = drag.target.z + oz;
          d.mesh.position.x += (tx - d.mesh.position.x) * follow;
          d.mesh.position.z += (tz - d.mesh.position.z) * follow;
          d.mesh.position.y += ((d.inradius + LIFT + hover) - d.mesh.position.y) * Math.min(1, 1 - Math.exp(-dt * 16));
          const holdSpeed = Math.min(24, (off.base + Math.min(4, drag.speedSmoothed) * 0.55) * (1 + heat * 1.9));
          off.speed = holdSpeed;
          avgHold += holdSpeed;
          _dragSpinAxis.set(off.ax, off.ay, off.az);
          _dragSpinQuat.setFromAxisAngle(_dragSpinAxis, holdSpeed * dt);
          d.mesh.quaternion.premultiply(_dragSpinQuat).normalize();
          d.physics.body.p.copy(d.mesh.position);
          d.physics.body.q.copy(d.mesh.quaternion);
          gx += d.mesh.position.x;
          gz += d.mesh.position.z;
        }
        if (poolDice.length) {
          gx /= poolDice.length;
          gz /= poolDice.length;
          drag.holdSpeed = avgHold / poolDice.length;
        }
        for (const d of poolDice) gr = Math.max(gr, Math.hypot(d.mesh.position.x - gx, d.mesh.position.z - gz) + d.R * 1.03);

        const spinPct = Math.round(drag.spin * 100);
        if (spinPct !== lastSpinPct) {
          dom.spinFill.style.width = spinPct + '%';
          lastSpinPct = spinPct;
        }
        const spinTenths = Math.round(boost * 10);
        if (spinTenths !== lastSpinTenths) {
          dom.spinMult.textContent = '×' + (spinTenths / 10).toFixed(1);
          lastSpinTenths = spinTenths;
        }

        ringMesh.visible = false;
        ringMaterial.opacity = 0;
        groupRingMesh.visible = true;
        groupRingMesh.position.set(gx, 0.024, gz);
        const rPulse = reducedMotion ? 1 : 1 + 0.018 * Math.sin(elapsed * 7);
        const rScale = (gr * 1.02 + heat * 0.08) * rPulse;
        groupRingMesh.scale.set(
          Math.min(rScale, bounds.x * 0.95),
          Math.min(rScale, bounds.z * 0.93),
          1
        );
        groupRingMaterial.opacity += ((0.17 + 0.3 * heat) - groupRingMaterial.opacity) * Math.min(1, dt * 14);
        groupRingMaterial.color.setRGB(1.0, 0.7 + 0.2 * heat, 0.38 + 0.28 * heat);

        const power = clamp((drag.speedSmoothed / 9.0) * 0.8 + heat * 0.62, 0, 1);
        if (drag.speedSmoothed > 0.8 || drag.spin > 0.025) {
          aimGroup.visible = true;
          aimGroup.position.set(gx, 0.03, gz);
          aimGroup.rotation.y = Math.atan2(-drag.dirZ, drag.dirX);
          aimMesh.scale.setScalar(Math.max(0.5, (gr + 0.42) / 2.2) * (1 + 0.1 * power));
          aimMaterial.opacity += ((0.3 + 0.6 * power) - aimMaterial.opacity) * Math.min(1, dt * 16);
          aimMaterial.color.setRGB(1.0, 0.79 + 0.13 * heat, 0.49 + 0.23 * heat);
        } else {
          aimMaterial.opacity += (0 - aimMaterial.opacity) * Math.min(1, dt * 14);
          if (aimMaterial.opacity < 0.012) aimGroup.visible = false;
        }
      } else if (drag.active) {
        const actor = getDragActor();
        if (actor) {
          const aMesh = actor.mesh;
          const aBody = actor.body;
          const aR = actor.R;
          const aIn = actor.inradius;
          const follow = 1 - Math.exp(-dt * 26);
          const hover = reducedMotion ? 0 : Math.sin(elapsed * 7.5) * 0.018;
          aMesh.position.x += (drag.target.x - aMesh.position.x) * follow;
          aMesh.position.z += (drag.target.z - aMesh.position.z) * follow;
          aMesh.position.y += ((aIn + LIFT + hover) - aMesh.position.y) * Math.min(1, 1 - Math.exp(-dt * 16));
          aBody.p.copy(aMesh.position);
          aBody.q.copy(aMesh.quaternion);

          // Smoothed velocity for the aim arrow and whirl charge.
          const vel = computeDragVelocity(frameNow, 110);
          const sp = Math.hypot(vel.vx, vel.vz);
          drag.speed = sp;
          drag.speedSmoothed += (sp - drag.speedSmoothed) * Math.min(1, dt * 12);
          if (sp > 0.55) {
            const ux = vel.vx / sp;
            const uz = vel.vz / sp;
            if (drag.spinDirValid) {
              const cross = drag.spinDirX * uz - drag.spinDirZ * ux;
              const dot = drag.spinDirX * ux + drag.spinDirZ * uz;
              const dTheta = Math.abs(Math.atan2(cross, dot));
              if (sp > 0.72) {
                const speedFactor = clamp(sp / 5.5, 0, 1);
                drag.spin = Math.min(1, drag.spin + (dTheta / TAU) * (0.3 + 0.5 * speedFactor));
              }
            }
            drag.spinDirX = ux;
            drag.spinDirZ = uz;
            drag.spinDirValid = true;
            drag.dirX = ux;
            drag.dirZ = uz;
          }
          if (frameNow - drag.lastMoveAt > 110) {
            drag.spin *= Math.exp(-dt * 1.25);
            if (drag.spin < 0.004) drag.spin = 0;
            drag.spinDirValid = false;
          }

          const boost = 1 + drag.spin * SPIN_BOOST;
          const heat = drag.spin;

          // Self-spin in the hand from the very first moment; circling/dragging
          // charges it up further. Rotation is copied to the physics body so
          // the release continues from the visible orientation + momentum.
          const holdSpeed = Math.min(24, (drag.holdBase + Math.min(4, drag.speedSmoothed) * 0.55) * (1 + heat * 1.9));
          drag.holdSpeed = holdSpeed;
          _dragSpinAxis.set(drag.holdAxisX, drag.holdAxisY, drag.holdAxisZ);
          _dragSpinQuat.setFromAxisAngle(_dragSpinAxis, holdSpeed * dt);
          aMesh.quaternion.premultiply(_dragSpinQuat).normalize();
          aBody.q.copy(aMesh.quaternion);

          const spinPct = Math.round(drag.spin * 100);
          if (spinPct !== lastSpinPct) {
            dom.spinFill.style.width = spinPct + '%';
            lastSpinPct = spinPct;
          }
          const spinTenths = Math.round(boost * 10);
          if (spinTenths !== lastSpinTenths) {
            dom.spinMult.textContent = '×' + (spinTenths / 10).toFixed(1);
            lastSpinTenths = spinTenths;
          }

          ringMesh.visible = true;
          ringMesh.position.set(aMesh.position.x, 0.022, aMesh.position.z);
          ringMesh.scale.setScalar(aR * (1.04 + heat * 0.05 + (reducedMotion ? 0 : 0.025 * Math.sin(elapsed * 8))));
          ringMaterial.opacity += ((0.66 + 0.27 * heat) - ringMaterial.opacity) * Math.min(1, dt * 14);

          const power = clamp((drag.speedSmoothed / 9.0) * 0.8 + heat * 0.62, 0, 1);
          if (drag.speedSmoothed > 0.8 || drag.spin > 0.025) {
            aimGroup.visible = true;
            aimGroup.position.set(aMesh.position.x, 0.03, aMesh.position.z);
            aimGroup.rotation.y = Math.atan2(-drag.dirZ, drag.dirX);
            aimMesh.scale.setScalar(aR * (0.95 + 0.9 * power + heat * 0.08));
            aimMaterial.opacity += ((0.36 + 0.58 * power) - aimMaterial.opacity) * Math.min(1, dt * 16);
            aimMaterial.color.setRGB(1.0, 0.79 + 0.13 * heat, 0.49 + 0.23 * heat);
          } else {
            aimMaterial.opacity += (0 - aimMaterial.opacity) * Math.min(1, dt * 14);
            if (aimMaterial.opacity < 0.012) aimGroup.visible = false;
          }
        }
      } else if (uiMode === 'custom') {
        // Custom pool: run every die, animate settle snaps, wait for all to rest.
        for (const d of poolDice) {
          if (d.settleAnim) {
            const a = d.settleAnim;
            const tt = clamp((frameNow - a.start) / a.duration, 0, 1);
            const e = easeOutCubic(tt);
            d.mesh.quaternion.slerpQuaternions(a.qFrom, a.qTo, e);
            d.mesh.position.lerpVectors(a.pFrom, a.pTo, e);
            if (tt >= 1) {
              d.mesh.quaternion.copy(a.qTo);
              d.mesh.position.copy(a.pTo);
              d.settleAnim = null;
            }
          } else {
            d.physics.update(dt);
            d.mesh.position.copy(d.physics.body.p);
            d.mesh.quaternion.copy(d.physics.body.q);
          }
        }

        if (aimGroup.visible) {
          aimMaterial.opacity += (0 - aimMaterial.opacity) * Math.min(1, dt * 16);
          if (aimMaterial.opacity < 0.012) aimGroup.visible = false;
        }

        if (poolRollActive) {
          ringMesh.visible = false;
          groupRingMesh.visible = false;
          groupRingMaterial.opacity = 0;
          if (!poolHardStop && frameNow - poolRollStart > POOL_ROLL_MAX * 1000) {
            // Graceful deadline: dice still tumbling after a long pile-up are
            // aligned to their current top anchor so a pool never drags on.
            poolHardStop = true;
            poolDice.forEach((d) => { if (d.physics.isActive()) d.physics.forceRest(); });
          }
          const allRest = poolDice.length > 0 && poolDice.every((d) => !d.physics.isActive() && !d.settleAnim);
          if (allRest) {
            poolRollActive = false;
            poolHardStop = false;
            poolHoverIndex = -1;
            const results = poolDice.map((d) => ({ type: d.type, value: poolTopValue(d) }));
            hooks.onPoolSettle(results);
          }
        } else {
          if (groupRingMesh.visible) {
            groupRingMaterial.opacity += (0 - groupRingMaterial.opacity) * Math.min(1, dt * 12);
            if (groupRingMaterial.opacity < 0.012) {
              groupRingMesh.visible = false;
              groupRingMaterial.opacity = 0;
            }
          }
          const hovered = poolHoverIndex >= 0 ? poolDice[poolHoverIndex] : null;
          if (hovered && hoveringDie) {
            ringMesh.visible = true;
            ringMesh.position.set(hovered.mesh.position.x, 0.022, hovered.mesh.position.z);
            const targetOp = reducedMotion ? 0.32 : 0.24 + 0.045 * Math.sin(elapsed * 5);
            ringMaterial.opacity += (targetOp - ringMaterial.opacity) * Math.min(1, dt * 12);
            const targetScale = hovered.R * (reducedMotion ? 1.02 : 1.035 + 0.012 * Math.sin(elapsed * 5));
            ringMesh.scale.setScalar(targetScale);
          } else if (ringMesh.visible) {
            ringMaterial.opacity += (0 - ringMaterial.opacity) * Math.min(1, dt * 12);
            if (ringMaterial.opacity < 0.012) {
              ringMesh.visible = false;
              ringMaterial.opacity = 0;
            }
          }
        }
      } else if (settleAnim) {
        ringMesh.visible = false;
        if (aimGroup.visible) {
          aimMaterial.opacity += (0 - aimMaterial.opacity) * Math.min(1, dt * 16);
          if (aimMaterial.opacity < 0.012) aimGroup.visible = false;
        }

        const a = settleAnim;
        const tt = clamp((frameNow - a.start) / a.duration, 0, 1);
        const e = easeOutCubic(tt);
        die.quaternion.slerpQuaternions(a.qFrom, a.qTo, e);
        die.position.lerpVectors(a.pFrom, a.pTo, e);

        if (tt >= 1) {
          body.q.copy(a.qTo);
          body.p.copy(a.pTo);
          die.quaternion.copy(a.qTo);
          die.position.copy(a.pTo);
          const result = a.result;
          settleAnim = null;
          hooks.onSettle(result);
        }
      } else {
        physics.update(dt);
        die.position.copy(body.p);
        die.quaternion.copy(body.q);

        if (physics.isActive()) {
          ringMesh.visible = false;
          if (aimGroup.visible) {
            aimMaterial.opacity += (0 - aimMaterial.opacity) * Math.min(1, dt * 16);
            if (aimMaterial.opacity < 0.012) aimGroup.visible = false;
          }
        } else {
          ringMesh.visible = true;
          ringMesh.position.set(body.p.x, 0.022, body.p.z);
          const hoverPulse = hoveringDie ? 0.48 + 0.06 * Math.sin(elapsed * 5) : 0.085 + 0.035 * Math.sin(elapsed * 2.1);
          const pulse = reducedMotion ? (hoveringDie ? 0.42 : 0.09) : hoverPulse;
          ringMaterial.opacity += (pulse - ringMaterial.opacity) * Math.min(1, dt * 10);
          ringMesh.scale.setScalar(R * (reducedMotion ? 1 : (hoveringDie ? 1.025 + 0.01 * Math.sin(elapsed * 5) : 1 + 0.01 * Math.sin(elapsed * 2.1))));
        }
      }

      renderer.render(scene, camera);
    }

    // ----- Initial die, resize observer, loop -----
    layout();
    activateDie(activeType, initialValue);
    if (uiMode === 'custom') setUiMode('custom', initialPoolCounts || {}, initialPoolValues || null);
    const resizeObserver = new ResizeObserver(() => layout());
    resizeObserver.observe(dom.stageView);
    renderer.setAnimationLoop(tick);

    function screenCenter() {
      const v = die.position.clone().project(camera);
      const rect = dom.canvas.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height
      };
    }

    const _dbgN = new THREE.Vector3();

    function getDebug() {
      let top = null;
      let topY = -Infinity;
      for (const anchor of anchors) {
        _dbgN.copy(anchor.dir).applyQuaternion(body.q);
        if (_dbgN.y > topY) { topY = _dbgN.y; top = anchor; }
      }
      return {
        dieType: activeType,
        mode: drag.active ? 'dragging' : physics.isActive() ? 'flying' : settleAnim ? 'settling' : 'asleep',
        topValue: top ? top.value : null,
        topY,
        radius: R,
        position: body.p.toArray(),
        quaternion: body.q.toArray(),
        velocity: body.v.toArray(),
        angular: body.w.toArray(),
        bounds: { x: bounds.x, z: bounds.z },
        dieScreen: screenCenter(),
        physicsAwake: physics.isActive(),
        rails: { N: railFlash.N, S: railFlash.S, W: railFlash.W, E: railFlash.E },
        internals: physics.getInternals(),
        aim: {
          visible: aimGroup.visible,
          opacity: aimMaterial.opacity,
          speed: drag.speedSmoothed,
          rotation: aimGroup.rotation.y,
          spin: drag.spin,
          boost: 1 + drag.spin * SPIN_BOOST,
          heldSpin: drag.active ? drag.holdSpeed : 0,
          heldAxis: drag.active ? [drag.holdAxisX, drag.holdAxisY, drag.holdAxisZ] : null
        }
      };
    }

    // ----- Result image export (only the die/dice, transparent, compact) -----
    let exportGroup = null;
    let exportMesh = null;
    let exportMaterial = null;
    let exportCamera = null;

    function getExportDice() {
      if (uiMode === 'custom') {
        return poolDice.map((d) => ({ asset: d.asset, q: d.physics.body.q.clone() }));
      }
      return [{ asset, q: physics.body.q.clone() }];
    }

    function captureResultImage(options) {
      const opts = options || {};
      const diceList = getExportDice();
      if (!diceList.length) return Promise.reject(new Error('Keine Würfel für den Bild-Export vorhanden.'));
      const rawSize = Number(opts.size);
      const size = Number.isFinite(rawSize) ? clamp(Math.round(rawSize), 96, 1536) : 512;
      const rawQuality = Number(opts.quality);
      const quality = Number.isFinite(rawQuality) ? clamp(rawQuality, 0.3, 1) : 0.86;
      const wantsWebp = String(opts.format || 'webp').toLowerCase() !== 'png';
      const mime = wantsWebp ? 'image/webp' : 'image/png';
      const n = diceList.length;
      let cols;
      if (n <= 1) cols = 1;
      else if (n === 2) cols = 2;
      else if (n <= 4) cols = 2;
      else if (n <= 9) cols = 3;
      else cols = 4;
      const rows = Math.ceil(n / cols);
      const minCell = size >= 512 ? 160 : size >= 384 ? 128 : 100;
      const cell = n === 1 ? size : clamp(Math.max(Math.floor(size / Math.max(cols, rows)), minCell), 96, 512);
      const outW = cell * cols;
      const outH = cell * rows;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d');
      outCtx.clearRect(0, 0, outW, outH);

      if (!exportGroup) {
        exportGroup = new THREE.Group();
        exportGroup.visible = false;
        exportMaterial = new THREE.MeshPhysicalMaterial({
          sheen: 0.3,
          sheenColor: new THREE.Color(0xffad63),
          sheenRoughness: 0.55
        });
        exportMesh = new THREE.Mesh(catalog.d20.geometry, exportMaterial);
        exportMesh.castShadow = false;
        exportMesh.receiveShadow = false;
        exportMesh.frustumCulled = false;
        exportGroup.add(exportMesh);
        scene.add(exportGroup);
        exportCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
        exportCamera.userData.tilt = THREE.MathUtils.degToRad(25);
      }
      const tilt = exportCamera.userData.tilt;
      const cT = Math.cos(tilt);
      const sT = Math.sin(tilt);
      const prevVis = scene.children.map((child) => child.visible);
      const prevDpr = renderer.getPixelRatio();
      const prevSize = renderer.getSize(new THREE.Vector2());
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevClearAlpha = renderer.getClearAlpha();
      const _v = new THREE.Vector3();
      const _center = new THREE.Vector3();
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(cell, cell, false);
        renderer.setClearColor(0x000000, 0);
        scene.children.forEach((child) => {
          child.visible = child === exportGroup || child.isLight === true || child === keyLight.target;
        });
        exportGroup.visible = true;
        for (let i = 0; i < diceList.length; i++) {
          const entry = diceList[i];
          exportMesh.geometry = entry.asset.geometry;
          exportMesh.quaternion.copy(entry.q).normalize();
          exportMesh.position.set(0, 0, 0);
          exportMesh.visible = true;
          exportMaterial.map = entry.asset.texture;
          tuneDieMaterial(exportMaterial, entry.asset.anchors);
          exportMaterial.needsUpdate = true;

          // Tight framing in camera space for a crisp, evenly padded tile.
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          const verts = entry.asset.vertices;
          for (let vi = 0; vi < verts.length; vi++) {
            _v.copy(verts[vi]).applyQuaternion(exportMesh.quaternion);
            const px = _v.x;
            const py = _v.y * sT - _v.z * cT;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          const cx = (minX + maxX) * 0.5;
          const cy = (minY + maxY) * 0.5;
          const half = Math.max(maxX - minX, maxY - minY) * 0.5 * 1.12;
          _center.set(cx, cy * sT, -cy * cT);
          exportCamera.left = -half;
          exportCamera.right = half;
          exportCamera.top = half;
          exportCamera.bottom = -half;
          exportCamera.position.set(_center.x, _center.y + cT * 20, _center.z + sT * 20);
          exportCamera.up.set(0, 1, 0);
          exportCamera.lookAt(_center);
          exportCamera.updateProjectionMatrix();
          exportCamera.updateMatrixWorld();
          renderer.render(scene, exportCamera);

          const col = i % cols;
          const row = Math.floor(i / cols);
          outCtx.drawImage(renderer.domElement, 0, 0, cell, cell, col * cell, row * cell, cell, cell);
        }
      } finally {
        scene.children.forEach((child, i) => { child.visible = prevVis[i]; });
        exportGroup.visible = false;
        renderer.setPixelRatio(prevDpr);
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.setClearColor(prevClear, prevClearAlpha);
        renderer.render(scene, camera);
      }

      return new Promise((resolve, reject) => {
        outCanvas.toBlob((blob) => {
          if (!blob) { reject(new Error('Bild konnte nicht erzeugt werden.')); return; }
          const mimeOut = blob.type || mime;
          const finalFormat = /webp/i.test(mimeOut) ? 'webp' : 'png';
          const finish = (dataUrl) => resolve({
            blob,
            dataUrl,
            width: outW,
            height: outH,
            mime: mimeOut,
            format: finalFormat,
            bytes: blob.size,
            cols,
            rows,
            cellSize: cell,
            diceCount: n
          });
          const reader = new FileReader();
          reader.onload = () => finish(String(reader.result || ''));
          reader.onerror = () => finish('');
          reader.readAsDataURL(blob);
        }, mime, wantsWebp ? quality : undefined);
      });
    }

    return {
      autoThrow,
      autoThrowPool,
      setUiMode,
      setDie: activateDie,
      layout,
      screenCenter,
      poolScreenCenter,
      getDebug,
      getPoolDebug,
      getUiMode() { return uiMode; },
      captureResultImage,
      burst: triggerBurst,
      cancelDragSafe() {
        if (drag.active) releaseDrag(null);
      }
    };
  }

  /* ============================================================
     Roll flow, hooks & UI wiring
     ============================================================ */
  let three = null;
  let pendingRoll = null;
  let lastResultPayload = null;
  const apiListeners = { ready: [], start: [], result: [], state: [], error: [], image: [] };

  function normalizeDieType(raw) {
    let s = String(raw == null ? '' : raw).toLowerCase().trim().replace(/^w/, 'd');
    if (/^\d+$/.test(s)) s = 'd' + s;
    return DICE[s] ? s : null;
  }

  function poolExprFromCounts(counts) {
    const src = counts || state.custom.pool;
    const parts = DICE_ORDER.filter((t) => (src[t] | 0) > 0).map((t) => `${src[t]}d${t.slice(1)}`);
    return parts.length ? parts.join('+') : '';
  }

  function addApiListener(name, handler) {
    const key = String(name || '').replace(/^arcana:/, '');
    if (!apiListeners[key] || typeof handler !== 'function') return () => {};
    apiListeners[key].push(handler);
    return () => removeApiListener(key, handler);
  }
  function removeApiListener(name, handler) {
    const key = String(name || '').replace(/^arcana:/, '');
    const list = apiListeners[key];
    if (!list) return;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }
  function postToWindow(target, payload) {
    if (!target || typeof target.postMessage !== 'function') return;
    try { target.postMessage(payload, '*'); } catch (_) { /* ignore */ }
  }
  function emitEvent(name, detail, directTarget) {
    const payload = Object.assign({ source: 'arcana-dice', type: 'arcana:' + name }, detail || {});
    if (directTarget) {
      postToWindow(directTarget, payload);
    } else if (window.parent && window.parent !== window) {
      postToWindow(window.parent, payload);
    }
    (apiListeners[name] || []).slice().forEach((fn) => {
      try { fn(payload); } catch (err) { console.error(err); }
    });
    try {
      window.dispatchEvent(new CustomEvent('arcana:' + name, { detail: payload }));
    } catch (_) { /* CustomEvent unavailable */ }
  }
  function emitStart() {
    const base = { check: Object.assign({}, checkConfig), formula: formulaText() };
    const detail = state.uiMode === 'custom'
      ? Object.assign({ mode: 'custom', pool: Object.assign({}, state.custom.pool), poolExpr: poolExprFromCounts(state.custom.pool) }, base)
      : Object.assign({ mode: 'single', die: state.dieType, label: DICE[state.dieType].label }, base);
    emitEvent('start', detail);
  }
  function resolvePendingRoll(payload) {
    const pending = pendingRoll;
    pendingRoll = null;
    if (pending) pending.resolve(payload);
  }
  function singleResultPayload(type, value) {
    const verdict = verdictFor(type, value);
    const dice = [{ type, label: DICE[type].label, value, max: DICE[type].max }];
    const chk = evaluateCheck(value, dice);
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
      checkLabel: checkConfig.label,
      dice,
      verdict: verdict.key,
      title: verdict.title
    };
  }
  function poolResultPayload(entry) {
    const verdict = customVerdict(entry);
    const dice = entry.dice.map((d) => ({ type: d.type, label: DICE[d.type].label, value: d.value, max: DICE[d.type].max }));
    const chk = evaluateCheck(entry.total, dice);
    return {
      mode: 'custom',
      raw: entry.total,
      bonus: chk.bonus,
      total: chk.total,
      target: chk.target,
      success: chk.success,
      natural20: chk.natural20,
      natural1: chk.natural1,
      checkLabel: checkConfig.label,
      dice,
      verdict: verdict.key,
      title: verdict.title,
      counts: Object.assign({}, state.custom.pool),
      poolExpr: poolExprFromCounts(state.custom.pool)
    };
  }

  function finishThrow(rawResult) {
    const type = state.dieType;
    const value = resolveRawResult(type, rawResult);
    state.last[type] = value;

    const hist = state.history[type];
    hist.unshift(value);
    if (hist.length > 12) hist.length = 12;

    const st = state.stats[type];
    st.rolls += 1;
    st.sum += value;
    if (value === DICE[type].max) st.maxCount += 1;
    if (value === 1) st.minCount += 1;

    saveState();
    renderStats();
    renderHistory(true);
    applyModeUI('idle');
    showResult(type, value, true);

    const verdict = verdictFor(type, value);
    const payload = singleResultPayload(type, value);
    const fxKey = payload.target != null ? (payload.success ? (payload.natural20 ? 'crit' : 'good') : 'fail') : verdict.key;
    triggerStageFx(fxKey);
    playResultCue(fxKey);
    if (three) {
      if (fxKey === 'crit') three.burst(0xffd07a, 100, 1.35);
      else if (fxKey === 'fail') three.burst(0xff5f57, 58, 0.95);
      else three.burst(0xf3d6aa, 28, 0.66);
    }
    renderWidgetResult(payload);
    lastResultPayload = payload;
    resolvePendingRoll(payload);
    emitEvent('result', payload);
    return payload;
  }

  function finishPoolThrow(results) {
    const expected = poolTypes(state.custom.pool);
    if (state.uiMode !== 'custom' || !expected.length || !Array.isArray(results) || results.length !== expected.length) return null;
    const dice = [];
    let total = 0;
    for (let i = 0; i < expected.length; i++) {
      const type = expected[i];
      const value = resolveRawResult(type, results[i].value);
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

    saveState();
    renderCustomStats();
    renderCustomHistory(true);
    applyModeUI('idle');
    showCustomResult(entry, true);

    const verdict = customVerdict(entry);
    const payload = poolResultPayload(entry);
    const fxKey = payload.target != null ? (payload.success ? (payload.natural20 ? 'crit' : 'good') : 'fail') : verdict.key;
    triggerStageFx(fxKey);
    playResultCue(fxKey);
    if (three) {
      if (fxKey === 'crit') three.burst(0xffd07a, 110, 1.35);
      else if (fxKey === 'fail') three.burst(0xff5f57, 64, 0.95);
      else three.burst(0xf3d6aa, 38, 0.72);
    }
    renderWidgetResult(payload);
    lastResultPayload = payload;
    resolvePendingRoll(payload);
    emitEvent('result', payload);
    return payload;
  }

  const hooks = {
    onDragStart(kind) {
      applyModeUI('dragging');
      if (kind === 'group') {
        dom.stageHintText.textContent = 'Pool kreisen · loslassen wirft';
        dom.resultSub.textContent = 'Kreis den ganzen Pool für mehr Tempo – dann loslassen.';
      }
      playPickupSound();
    },
    onRelease(whirlCharge) {
      applyModeUI('flying');
      emitStart();
      playWhooshSound(whirlCharge);
    },
    onImpact(strength, kind) {
      playImpactSound(strength, kind);
    },
    onSettle(rawResult) {
      finishThrow(rawResult);
    },
    onPoolSettle(results) {
      finishPoolThrow(results);
    }
  };

  function revealStage() {
    if (EMBED) return;
    const r = dom.stageShell.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (!vh || !r.height) return;
    const visible = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    if (visible < Math.min(r.height * 0.6, 320)) {
      const top = Math.max(0, window.scrollY + r.top - 10);
      try {
        window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
      } catch (_) {
        window.scrollTo(0, top);
      }
    }
  }

  function startAutoThrow() {
    if (state.mode !== 'idle' || state.uiMode !== 'single') return false;
    revealStage();
    if (!three) {
      state.mode = 'flying';
      applyModeUI('flying');
      emitStart();
      window.setTimeout(() => finishThrow(randomRawFor(state.dieType)), 700);
      return true;
    }
    state.mode = 'flying';
    applyModeUI('flying');
    if (!three.autoThrow()) {
      state.mode = 'idle';
      applyModeUI('idle');
      return false;
    }
    emitStart();
    playWhooshSound(0);
    return true;
  }

  function startPoolThrow() {
    if (state.mode !== 'idle' || state.uiMode !== 'custom') return false;
    const types = poolTypes(state.custom.pool);
    if (!types.length) return false;
    revealStage();
    if (!three) {
      state.mode = 'flying';
      applyModeUI('flying');
      emitStart();
      window.setTimeout(() => {
        finishPoolThrow(types.map((t) => ({ type: t, value: randomRawFor(t) })));
      }, 700);
      return true;
    }
    state.mode = 'flying';
    applyModeUI('flying');
    if (!three.autoThrowPool()) {
      state.mode = 'idle';
      applyModeUI('idle');
      return false;
    }
    emitStart();
    playWhooshSound(0);
    return true;
  }

  function startPrimaryThrow() {
    return state.uiMode === 'custom' ? startPoolThrow() : startAutoThrow();
  }

  function selectDie(type) {
    const t = normalizeDieType(type);
    if (!t || state.uiMode !== 'single' || t === state.dieType || state.mode !== 'idle') return;
    state.dieType = t;
    uiForDie();
    const last = state.last[t];
    if (last !== null) showResult(t, last, false);
    else setResultIdle();
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    if (three) {
      three.setDie(t, last !== null ? anchorValueForResult(t, last) : DICE[t].start);
    }
    saveState();
  }

  function setUiMode(nextMode, options) {
    const next = nextMode === 'custom' || nextMode === 'pool' ? 'custom'
      : nextMode === 'single' || nextMode === 'solo' ? 'single' : null;
    if (!next || next === state.uiMode || state.mode !== 'idle') return false;
    state.uiMode = next;
    if (next === 'custom') {
      const values = state.custom.last ? state.custom.last.dice.map((d) => d.value) : null;
      if (three) three.setUiMode('custom', state.custom.pool, values);
    } else {
      if (three) {
        three.setUiMode('single');
        const last = state.last[state.dieType];
        three.setDie(state.dieType, last !== null ? anchorValueForResult(state.dieType, last) : DICE[state.dieType].start);
      }
    }
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    dom.resultNumber.classList.remove('is-pop');
    uiForMode();
    if (next === 'single') {
      const last = state.last[state.dieType];
      if (last !== null) showResult(state.dieType, last, false);
      else setResultIdle();
    }
    applyModeUI('idle');
    if (!options || !options.silent) saveState();
    return true;
  }

  function showPoolLimitFeedback() {
    if (!dom.poolPanel) return;
    dom.poolPanel.classList.remove('is-limit');
    void dom.poolPanel.offsetWidth;
    dom.poolPanel.classList.add('is-limit');
    window.setTimeout(() => dom.poolPanel && dom.poolPanel.classList.remove('is-limit'), 380);
  }

  function addPoolDie(type) {
    const t = normalizeDieType(type);
    if (!t || state.mode !== 'idle' || state.uiMode !== 'custom') return false;
    if (poolSize() >= MAX_POOL) {
      showPoolLimitFeedback();
      return false;
    }
    state.custom.pool[t] += 1;
    onPoolChanged();
    return true;
  }

  function removePoolDie(type) {
    const t = normalizeDieType(type);
    if (!t || state.mode !== 'idle' || state.uiMode !== 'custom') return false;
    if (state.custom.pool[t] <= 0) return false;
    state.custom.pool[t] -= 1;
    onPoolChanged();
    return true;
  }

  function setPoolCounts(pool) {
    if (state.mode !== 'idle') return false;
    const counts = parsePoolSpec(pool);
    if (!counts) return false;
    state.uiMode = 'custom';
    state.custom.pool = counts;
    resetCustomResults();
    saveState();
    if (three) three.setUiMode('custom', state.custom.pool, null);
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    dom.resultNumber.classList.remove('is-pop');
    uiForMode();
    applyModeUI('idle');
    return true;
  }

  function applyPoolPreset(presetId) {
    if (state.mode !== 'idle') return false;
    const preset = POOL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    return setPoolCounts(preset.pool);
  }

  function onPoolChanged() {
    resetCustomResults();
    saveState();
    if (three) three.setUiMode('custom', state.custom.pool, null);
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    dom.resultNumber.classList.remove('is-pop');
    if (state.uiMode === 'custom') uiForCustom();
    else uiForDie();
    applyModeUI('idle');
  }

  function clearCurrent() {
    if (state.mode !== 'idle') return false;
    dom.resultNumber.classList.remove('is-pop');
    dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
    if (state.uiMode === 'custom') {
      resetCustomResults();
      saveState();
      if (three) three.setUiMode('custom', state.custom.pool, null);
      uiForCustom();
      applyModeUI('idle');
    } else {
      state.stats = blankStats();
      state.history = blankHistory();
      state.last = blankLast();
      saveState();
      uiForDie();
      setResultIdle();
      applyModeUI('idle');
      if (three) three.setDie(state.dieType, DICE[state.dieType].start);
    }
    return true;
  }

  function setDieFromApi(type) {
    const t = normalizeDieType(type);
    if (!t || state.mode !== 'idle') return false;
    if (state.uiMode !== 'single') {
      state.uiMode = 'single';
      state.dieType = t;
      saveState();
      if (three) {
        three.setUiMode('single');
        const last = state.last[t];
        three.setDie(t, last !== null ? anchorValueForResult(t, last) : DICE[t].start);
      }
      syncModeSwitch();
      uiForDie();
      if (state.last[t] !== null) showResult(t, state.last[t], false);
      else setResultIdle();
      applyModeUI('idle');
      dom.stageFrame.classList.remove('fx-crit', 'fx-fail');
      return true;
    }
    if (t === state.dieType) return true;
    selectDie(t);
    return state.dieType === t;
  }

  function getPublicState() {
    const base = {
      uiMode: state.uiMode,
      phase: state.mode,
      busy: state.mode !== 'idle',
      soundOn: state.soundOn,
      check: Object.assign({}, checkConfig),
      reroll: rollUi.reroll,
      exportButton: rollUi.exportButton,
      formula: formulaText(),
      lastResult: lastResultPayload
    };
    if (state.uiMode === 'custom') {
      base.pool = Object.assign({}, state.custom.pool);
      base.poolExpr = poolExprFromCounts();
      base.last = state.custom.last;
      base.history = state.custom.history.slice();
      base.stats = Object.assign({}, state.custom.stats);
      base.dice = three && three.getPoolDebug ? three.getPoolDebug() : null;
    } else {
      base.die = state.dieType;
      base.last = state.last[state.dieType];
      base.history = state.history[state.dieType].slice();
      base.stats = Object.assign({}, state.stats[state.dieType]);
      base.physics = three && three.getDebug ? three.getDebug() : null;
    }
    return base;
  }

  function apiRoll(target) {
    return new Promise((resolve, reject) => {
      if (state.mode !== 'idle') { reject(new Error('Die Würfel sind noch in Bewegung.')); return; }
      if (pendingRoll) { reject(new Error('Ein Wurf ist bereits aktiv.')); return; }
      if (target !== undefined && target !== null) {
        const isSingleName = typeof target === 'string' && /^(?:d|w)?(4|6|8|10|12|20|100)$/i.test(target.trim());
        if (isSingleName) {
          if (!setDieFromApi(target)) { reject(new Error('Dieser Würfel konnte nicht gewählt werden.')); return; }
        } else {
          if (!setPoolCounts(target)) { reject(new Error('Ungültiger Würfel-Pool: ' + String(target))); return; }
        }
      }
      pendingRoll = { resolve, reject };
      if (!startPrimaryThrow()) {
        pendingRoll = null;
        reject(new Error('Wurf konnte nicht gestartet werden.'));
      }
    });
  }

  function apiSetPool(pool) {
    const counts = parsePoolSpec(pool);
    if (!counts) return false;
    return setPoolCounts(counts);
  }

  function apiSetMode(mode) {
    const next = mode === 'custom' || mode === 'pool' ? 'custom'
      : mode === 'single' || mode === 'solo' ? 'single' : null;
    if (!next) return false;
    if (state.uiMode === next) return true;
    return setUiMode(next);
  }

  function setCheckConfig(patch) {
    if (!patch || typeof patch !== 'object') return false;
    const has = (key) => Object.prototype.hasOwnProperty.call(patch, key);
    let changed = false;
    let bonus = checkConfig.bonus;
    let target = checkConfig.target;
    let label = checkConfig.label;
    if (has('bonus')) {
      const b = parseBonusValue(patch.bonus);
      if (b === null) return false;
      bonus = b;
      changed = true;
    }
    if (has('target') || has('dc')) {
      const raw = has('target') ? patch.target : patch.dc;
      if (raw == null || raw === '') {
        target = null;
      } else {
        const t = parseTargetValue(raw);
        if (t === null) return false;
        target = t;
      }
      changed = true;
    }
    if (has('label')) {
      label = sanitizeCheckLabel(patch.label);
      changed = true;
    }
    if (!changed) return true;
    checkConfig.bonus = bonus;
    checkConfig.target = target;
    checkConfig.label = label;
    if (state.mode === 'idle') renderWidgetIdle();
    else syncWidgetHeader();
    return true;
  }

  function setRerollSetting(raw) {
    rollUi.reroll = normalizeRerollValue(raw);
    syncWidgetButton(state.mode);
    return rollUi.reroll;
  }

  function setExportButtonSetting(enabled) {
    rollUi.exportButton = !!enabled;
    syncWidgetButton(state.mode);
    syncResultExportButton();
    return rollUi.exportButton;
  }

  function triggerBlobDownload(blob, filename) {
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
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    } catch (_) {
      return false;
    }
  }

  function defaultExportFilename(img) {
    const payload = lastResultPayload;
    let tag = checkConfig.label;
    if (!tag) {
      if (state.uiMode === 'custom') tag = poolExprFromCounts() || 'pool';
      else tag = state.dieType || 'wurf';
    }
    tag = String(tag).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'wurf';
    const total = payload && Number.isFinite(payload.total) ? '-' + payload.total : '';
    const ext = img.format === 'webp' ? 'webp' : 'png';
    return `arcana-${tag}${total}.${ext}`;
  }

  async function exportResultImage(options, control) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!three || !three.captureResultImage) throw new Error('Bild-Export ist ohne 3D-Ansicht nicht verfügbar.');
    if (state.mode !== 'idle') throw new Error('Der Wurf ist noch nicht fertig.');
    const hasResult = state.uiMode === 'custom' ? !!state.custom.last : state.last[state.dieType] !== null;
    if (!hasResult) throw new Error('Noch kein Ergebnis zum Exportieren.');
    if (state.uiMode === 'custom' && poolSize() === 0) throw new Error('Keine Würfel im Pool.');
    const img = await three.captureResultImage({ format: opts.format, size: opts.size, quality: opts.quality });
    const filename = (typeof opts.filename === 'string' && opts.filename.trim()) ? opts.filename.trim() : defaultExportFilename(img);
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
    if (opts.download) triggerBlobDownload(img.blob, filename);
    if (!control || control.emit !== false) {
      emitEvent('image', {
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

  function apiAddDie(type) {
    const t = normalizeDieType(type);
    if (!t || state.mode !== 'idle') return false;
    if (state.uiMode !== 'custom') {
      const pool = Object.assign(blankPool(), state.custom.pool);
      pool[t] = (pool[t] | 0) + 1;
      if (poolSize(pool) > MAX_POOL) return false;
      return setPoolCounts(pool);
    }
    return addPoolDie(t);
  }

  function apiClear() {
    return clearCurrent();
  }

  function emitError(message, directTarget) {
    const payload = { source: 'arcana-dice', type: 'arcana:error', message: String(message || 'Unbekannter Fehler') };
    if (directTarget) postToWindow(directTarget, payload);
    else if (window.parent && window.parent !== window) postToWindow(window.parent, payload);
    (apiListeners.error || []).slice().forEach((fn) => {
      try { fn(payload); } catch (err) { console.error(err); }
    });
  }

  function handleIncomingMessage(event) {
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
        if (hasPatch && !setCheckConfig(patch)) {
          emitError('Ungültige Ziel-/Bonus-Angabe.', event.source);
          break;
        }
        const rollTarget = data.pool !== undefined ? data.pool : (data.die !== undefined ? data.die : (data.dice !== undefined ? data.dice : undefined));
        apiRoll(rollTarget).catch((err) => emitError(err.message, event.source));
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
        if (!hasAny || !setCheckConfig(clean)) emitError('Ziel/Bonus konnte nicht gesetzt werden.', event.source);
        break;
      }
      case 'arcana:set-pool':
        if (!apiSetPool(data.pool)) emitError('Ungültiger Pool: ' + String(data.pool), event.source);
        break;
      case 'arcana:set-mode':
        if (!apiSetMode(data.mode)) emitError('Modus konnte nicht gewechselt werden.', event.source);
        break;
      case 'arcana:set-die':
        if (!setDieFromApi(data.die)) emitError('Würfel konnte nicht gewechselt werden.', event.source);
        break;
      case 'arcana:add-die':
        if (!apiAddDie(data.die)) emitError('Würfel konnte nicht hinzugefügt werden.', event.source);
        break;
      case 'arcana:remove-die':
        if (!removePoolDie(data.die)) emitError('Würfel konnte nicht entfernt werden.', event.source);
        break;
      case 'arcana:clear':
        clearCurrent();
        break;
      case 'arcana:set-sound':
        state.soundOn = !!data.on;
        updateSoundButton();
        saveState();
        break;
      case 'arcana:set-reroll':
        if (!('reroll' in data)) emitError('reroll fehlt.', event.source);
        else setRerollSetting(data.reroll);
        break;
      case 'arcana:set-export':
        setExportButtonSetting(normalizeEnableValue(data.enabled !== undefined ? data.enabled : data.export));
        break;
      case 'arcana:export-image': {
        const opts = Object.assign({}, data.options && typeof data.options === 'object' ? data.options : {});
        if (data.format !== undefined && opts.format === undefined) opts.format = data.format;
        if (data.size !== undefined && opts.size === undefined) opts.size = data.size;
        if (data.quality !== undefined && opts.quality === undefined) opts.quality = data.quality;
        if (data.filename !== undefined && opts.filename === undefined) opts.filename = data.filename;
        if (data.download !== undefined) opts.download = !!data.download;
        exportResultImage(opts, { emit: false })
          .then((res) => emitEvent('image', {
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
          .catch((err) => emitError(err.message || 'Bild-Export fehlgeschlagen.', event.source));
        break;
      }
      case 'arcana:get-state':
        emitEvent('state', { state: getPublicState() }, event.source);
        break;
      default:
        break;
    }
  }

  function handleKeydown(event) {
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
    if (widgetRerollLocked()) return;
    event.preventDefault();
    startPrimaryThrow();
  }

  function applyUrlConfig() {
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
    const qDie = qDieRaw ? normalizeDieType(qDieRaw) : null;
    if (qDie) state.dieType = qDie;

    const rawMode = (URL_PARAMS.get('mode') || '').toLowerCase();
    const explicitMode = rawMode === 'custom' || rawMode === 'pool' ? 'custom'
      : rawMode === 'single' || rawMode === 'solo' ? 'single' : null;

    const hasPoolParam = URL_PARAMS.has('pool');
    const hasDiceParam = URL_PARAMS.has('dice');
    const specRaw = hasPoolParam ? URL_PARAMS.get('pool') : (hasDiceParam ? URL_PARAMS.get('dice') : null);
    const specParsed = specRaw !== null ? parsePoolSpec(specRaw) : null;
    let derivedDie = null;
    if (specParsed) {
      state.custom.pool = specParsed;
      resetCustomResults();
      const specTypes = poolTypes(specParsed);
      if (specTypes.length === 1) derivedDie = specTypes[0];
    }

    if (explicitMode) {
      state.uiMode = explicitMode;
      if (explicitMode === 'single' && derivedDie && !qDie) state.dieType = derivedDie;
    } else if (specParsed) {
      // "dice/ pool" with a single die → single mode; multiple dice → custom pool.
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
    if (URL_PARAMS.has('reroll')) rollUi.reroll = normalizeRerollValue(URL_PARAMS.get('reroll'));
    if (URL_PARAMS.has('export')) rollUi.exportButton = normalizeEnableValue(URL_PARAMS.get('export'));
  }

  function init() {
    loadState();
    applyUrlConfig();
    updateSoundButton();

    syncModeSwitch();
    uiForMode();
    if (state.uiMode === 'single') {
      if (state.last[state.dieType] !== null) showResult(state.dieType, state.last[state.dieType], false);
      else setResultIdle();
    }
    applyModeUI('idle');

    const initialType = state.dieType;
    const initialLast = state.last[initialType];
    const initialAnchor = initialLast !== null ? anchorValueForResult(initialType, initialLast) : DICE[initialType].start;
    const initialPoolValues = state.custom.last ? state.custom.last.dice.map((d) => d.value) : null;

    try {
      three = initThree(hooks, initialType, initialAnchor, state.uiMode, state.custom.pool, initialPoolValues);
    } catch (error) {
      console.error('3D initialization failed:', error);
      three = null;
    }

    if (!three) {
      dom.stageFallback.hidden = false;
    }

    dom.rollBtn.addEventListener('click', () => startPrimaryThrow());
    if (dom.widgetRollBtn) dom.widgetRollBtn.addEventListener('click', () => startPrimaryThrow());
    const onExportClick = () => { exportResultImage({ download: true }).catch(() => { /* no result yet / busy */ }); };
    if (dom.widgetExportBtn) dom.widgetExportBtn.addEventListener('click', onExportClick);
    if (dom.resultExportBtn) dom.resultExportBtn.addEventListener('click', onExportClick);

    dom.dieBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.die;
        if (state.uiMode === 'custom') addPoolDie(type);
        else selectDie(type);
      });
    });

    dom.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => setUiMode(btn.dataset.uiMode));
    });

    dom.poolPanel.addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.dataset.poolInc) addPoolDie(btn.dataset.poolInc);
      else if (btn.dataset.poolDec) removePoolDie(btn.dataset.poolDec);
      else if (btn.dataset.preset) applyPoolPreset(btn.dataset.preset);
    });

    dom.clearBtn.addEventListener('click', clearCurrent);

    dom.soundBtn.addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      updateSoundButton();
      saveState();
      if (state.soundOn) {
        const ctx = ensureAudio();
        if (ctx) scheduleTone(ctx, ctx.currentTime + 0.02, 783.99, 0.16, 0.035, 'sine');
      }
    });

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('message', handleIncomingMessage);
    window.addEventListener('blur', () => {
      if (three) three.cancelDragSafe();
    });

    // Public scriptable API (also mirrored to window.ArcanaDice for embeds).
    const api = {
      version: '1.1',
      roll: apiRoll,
      setMode: apiSetMode,
      setPool: apiSetPool,
      setDie: setDieFromApi,
      addDie: apiAddDie,
      removeDie: removePoolDie,
      setCheck: setCheckConfig,
      setReroll: setRerollSetting,
      setExportButton: setExportButtonSetting,
      exportImage(options) { return exportResultImage(options); },
      setBonus(bonus) { return setCheckConfig({ bonus }); },
      setTarget(target) { return setCheckConfig({ target }); },
      clear: apiClear,
      setSound(on) {
        state.soundOn = !!on;
        updateSoundButton();
        saveState();
        return state.soundOn;
      },
      getState: getPublicState,
      on: addApiListener,
      off: removeApiListener
    };
    window.ArcanaDice = api;

    // Debug / integration surface (kept compatible with earlier single-die tests).
    window.ArcanaD20 = {
      autoThrow: startPrimaryThrow,
      rollAll: startPoolThrow,
      selectDie,
      setMode: setUiMode,
      setPool: apiSetPool,
      addDie: apiAddDie,
      removeDie: removePoolDie,
      setCheck: setCheckConfig,
      setReroll: setRerollSetting,
      setExportButton: setExportButtonSetting,
      exportImage(options) { return exportResultImage(options); },
      getState() {
        const type = state.dieType;
        const single = state.uiMode === 'single';
        const physics = three && single ? three.getDebug() : null;
        return {
          mode: state.mode,
          uiMode: state.uiMode,
          dieType: type,
          last: state.last[type],
          history: state.history[type].slice(),
          stats: { ...state.stats[type] },
          allStats: JSON.parse(JSON.stringify(state.stats)),
          physics,
          custom: JSON.parse(JSON.stringify(state.custom)),
          poolDebug: three && !single ? three.getPoolDebug() : null,
          check: Object.assign({}, checkConfig)
        };
      },
      screenCenter() {
        if (!three) return null;
        return state.uiMode === 'custom' ? three.poolScreenCenter() : three.screenCenter();
      }
    };

    window.setTimeout(() => {
      emitEvent('ready', {
        version: api.version,
        mode: state.uiMode,
        poolExpr: state.uiMode === 'custom' ? poolExprFromCounts() : '',
        die: state.dieType,
        check: Object.assign({}, checkConfig),
        reroll: rollUi.reroll,
        exportButton: rollUi.exportButton,
        formula: formulaText()
      });
      const auto = URL_PARAMS.get('autoroll') === '1' || URL_PARAMS.get('autostart') === '1';
      if (auto) window.setTimeout(() => { apiRoll().catch(() => {}); }, 60);
    }, 0);
  }

  init();
})();

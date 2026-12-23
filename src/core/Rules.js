/*
 * Arcana Dice Tray – core rules, dice notation, checks and verdicts.
 * Classic script (no ES modules) so the page keeps working from file://.
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};

  const TAU = Math.PI * 2;
  const DICE_ORDER = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
  const DICE = {
    d4:   { id: 'd4',   label: 'W4',   max: 4,   radius: 0.74, start: 4,   meta: '4 Flächen · echte Physik · 1–4' },
    d6:   { id: 'd6',   label: 'W6',   max: 6,   radius: 0.70, start: 6,   meta: '6 Flächen · echte Physik · 1–6' },
    d8:   { id: 'd8',   label: 'W8',   max: 8,   radius: 0.62, start: 8,   meta: '8 Flächen · echte Physik · 1–8' },
    d10:  { id: 'd10',  label: 'W10',  max: 10,  radius: 0.66, start: 10,  meta: '10 Flächen · echte Physik · 1–10' },
    d12:  { id: 'd12',  label: 'W12',  max: 12,  radius: 0.58, start: 12,  meta: '12 Flächen · echte Physik · 1–12' },
    d20:  { id: 'd20',  label: 'W20',  max: 20,  radius: 0.62, start: 20,  meta: '20 Flächen · echte Physik · 1–20' },
    d100: { id: 'd100', label: 'W100', max: 100, radius: 0.72, start: 100, meta: '100 Flächen · echte Physik · 1–100' }
  };
  const MAX_POOL = 10;
  // Cup mode only: tray/pool dice (on the mat) are 25% smaller than the
  // regular single/custom dice. Physics geometry scales by the same factor.
  const CUP_TRAY_DIE_SCALE = 0.75;
  const POOL_PRESETS = [
    { id: 'marvel', label: 'Marvel · 3×W6', pool: { d6: 3 } },
    { id: 'duo', label: 'W20 + 2×W6', pool: { d20: 1, d6: 2 } },
    { id: 'tour', label: 'W4–W100', pool: { d4: 1, d6: 1, d8: 1, d10: 1, d12: 1, d20: 1, d100: 1 } }
  ];
  const URL_PARAMS = new URLSearchParams(global.location.search);
  const EMBED = URL_PARAMS.get('embed') === '1' || URL_PARAMS.get('embed') === 'true';

  class Rules {
    static TAU = TAU;
    static DICE_ORDER = DICE_ORDER;
    static DICE = DICE;
    static MAX_POOL = MAX_POOL;
    static CUP_TRAY_DIE_SCALE = CUP_TRAY_DIE_SCALE;
    static POOL_PRESETS = POOL_PRESETS;
    static URL_PARAMS = URL_PARAMS;
    static EMBED = EMBED;
    static reducedMotion = global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    static clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
    static easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

    static normalizeDieType(raw) {
      let s = String(raw == null ? '' : raw).toLowerCase().trim().replace(/^w/, 'd');
      if (/^\d+$/.test(s)) s = 'd' + s;
      return DICE[s] ? s : null;
    }

    static normalizeEnableValue(raw) {
      if (raw === undefined) return true;
      if (typeof raw === 'boolean') return raw;
      const s = String(raw).trim().toLowerCase();
      return !(s === '0' || s === 'false' || s === 'off' || s === 'no' || s === 'none' || s === 'aus' || s === 'hide');
    }

    static normalizeRerollValue(raw) {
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

    static parseBonusValue(raw) {
      if (raw == null || raw === '') return 0;
      if (Array.isArray(raw)) {
        let sum = 0;
        for (const item of raw) {
          const v = Rules.parseBonusValue(item);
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

    static parseTargetValue(raw) {
      if (raw == null || raw === '') return null;
      if (typeof raw === 'number') return Number.isFinite(raw) ? Math.trunc(raw) : null;
      const s = String(raw).trim().replace(',', '.');
      if (!/^[+-]?\d+(?:\.\d+)?$/.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? Math.trunc(n) : null;
    }

    static sanitizeCheckLabel(raw) {
      return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 48);
    }

    static signedBonus(bonus) {
      return bonus > 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
    }

    static signedBonusSpaced(bonus) {
      return bonus > 0 ? `+ ${bonus}` : `− ${Math.abs(bonus)}`;
    }

    static evaluateCheck(raw, dice, checkConfig) {
      const cfg = checkConfig || { bonus: 0, target: null, label: '' };
      const bonus = cfg.bonus;
      const total = raw + bonus;
      const target = cfg.target;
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

    static blankStats() {
      const out = {};
      DICE_ORDER.forEach((t) => { out[t] = { rolls: 0, sum: 0, maxCount: 0, minCount: 0 }; });
      return out;
    }

    static blankHistory() {
      const out = {};
      DICE_ORDER.forEach((t) => { out[t] = []; });
      return out;
    }

    static blankLast() {
      const out = {};
      DICE_ORDER.forEach((t) => { out[t] = null; });
      return out;
    }

    static blankPool() {
      const out = {};
      DICE_ORDER.forEach((t) => { out[t] = 0; });
      return out;
    }

    static defaultCustom() {
      return {
        pool: Object.assign(Rules.blankPool(), { d6: 3 }),
        last: null,
        history: [],
        stats: { rolls: 0, sum: 0, best: 0 }
      };
    }

    static parsePoolSpec(raw) {
      if (raw == null) return null;
      if (typeof raw === 'object' && !Array.isArray(raw)) {
        const pool = Rules.blankPool();
        let total = 0;
        for (const key of Object.keys(raw)) {
          const type = Rules.normalizeDieType(key);
          if (!type) return null;
          const n = Number(raw[key]);
          if (!Number.isInteger(n) || n < 0) return null;
          pool[type] += n;
          total += n;
        }
        return total <= MAX_POOL ? pool : null;
      }
      if (Array.isArray(raw)) {
        const pool = Rules.blankPool();
        if (raw.length > MAX_POOL) return null;
        for (const item of raw) {
          const type = Rules.normalizeDieType(item);
          if (!type) return null;
          pool[type] += 1;
        }
        return pool;
      }
      const text = String(raw).trim();
      if (!text) return Rules.blankPool();
      const pool = Rules.blankPool();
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

    static poolTypes(pool) {
      const src = pool || {};
      const out = [];
      DICE_ORDER.forEach((t) => {
        const n = Math.max(0, Math.min(MAX_POOL, src[t] | 0));
        for (let i = 0; i < n; i++) out.push(t);
      });
      return out;
    }

    static poolSize(pool) {
      return Rules.poolTypes(pool).length;
    }

    static poolMaxTotal(pool) {
      return Rules.poolTypes(pool).reduce((sum, t) => sum + DICE[t].max, 0);
    }

    static poolMinTotal(pool) {
      return Rules.poolSize(pool);
    }

    static poolExprFromCounts(counts) {
      const src = counts || {};
      const parts = DICE_ORDER.filter((t) => (src[t] | 0) > 0).map((t) => `${src[t]}d${t.slice(1)}`);
      return parts.length ? parts.join('+') : '';
    }

    static poolMatchesSpec(counts, spec) {
      return DICE_ORDER.every((t) => ((counts && counts[t]) | 0) === ((spec && spec[t]) | 0));
    }

    static validPoolEntry(entry, expectedTypes) {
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

    /* Fair random helpers. */
    static randomInt(max) {
      if (global.crypto && global.crypto.getRandomValues) {
        const limit = Math.floor(0x100000000 / max) * max;
        const buf = new Uint32Array(1);
        let value;
        do {
          global.crypto.getRandomValues(buf);
          value = buf[0];
        } while (value >= limit);
        return value % max;
      }
      return Math.floor(Math.random() * max);
    }

    static randFloat() {
      if (global.crypto && global.crypto.getRandomValues) {
        const buf = new Uint32Array(1);
        global.crypto.getRandomValues(buf);
        return buf[0] / 0x100000000;
      }
      return Math.random();
    }

    static randomRawFor(type) {
      return Rules.randomInt(DICE[type].max) + 1;
    }

    static verdictFor(type, n) {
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

    static customVerdict(entry) {
      const dice = entry.dice || [];
      const n = dice.length;
      if (!n) return { key: 'ok', title: 'Leerer Pool', sub: 'Wähle Würfel für deinen Pool aus.' };
      if (n === 1) return Rules.verdictFor(dice[0].type, dice[0].value);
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
  }

  Arcana.Rules = Rules;
})(window);

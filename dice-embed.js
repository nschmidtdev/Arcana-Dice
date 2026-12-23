/*
 * Arcana Dice Mechanic – compact embed helper (no dependencies, offline friendly)
 *
 * Usage on any D&D / Pen-&-Paper page:
 *   <div id="dice"></div>
 *   <script src="arcana-dice/dice-embed.js"></script>
 *   <script>
 *     const tray = ArcanaDiceEmbed.mount('#dice', {
 *       dice: '1d20', bonus: 5, target: 15, label: 'Angriff',
 *       width: '360px', height: '260px',
 *       // reroll: 'label' (Standard: Knopf bleibt „Würfeln“),
 *       // reroll: 'Nochmal' oder true (zeigt „Nochmal“), reroll: false (kein Knopf nach dem Wurf)
 *       onResult: (r) => console.log(r.raw, r.bonus, r.total, r.success)
 *     });
 *   </script>
 *
 * The widget renders its own roll button and (after a result) a small download button for the
 * result image (transparent WebP of only the dice). tray.exportImage({ size, format, quality, download }),
 * tray.roll(), tray.setCheck(...), tray.setReroll(...), tray.setExportButton(...), tray.setPool(...)
 * are optional host controls.
 */
(function (global) {
  'use strict';

  var scriptEl = document.currentScript;
  var scriptBase = scriptEl && scriptEl.src ? new URL('.', scriptEl.src).href : null;
  var ORDER = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

  function poolToExpr(pool) {
    if (pool == null) return '';
    if (typeof pool === 'string') return pool.trim();
    if (Array.isArray(pool)) {
      var counts = {};
      pool.forEach(function (t) {
        var key = String(t).toLowerCase().replace(/^w/, 'd');
        counts[key] = (counts[key] || 0) + 1;
      });
      pool = counts;
    }
    if (typeof pool === 'object') {
      var normalized = {};
      Object.keys(pool).forEach(function (k) {
        var key = String(k).toLowerCase().replace(/^w/, 'd');
        var n = Number(pool[k]);
        if (n > 0) normalized[key] = (normalized[key] || 0) + n;
      });
      var parts = [];
      ORDER.forEach(function (t) {
        var n = Number(normalized[t]);
        if (n > 0) parts.push(n + 'd' + t.slice(1));
      });
      return parts.join('+');
    }
    return '';
  }

  function buildSrc(options) {
    options = options || {};
    var base = options.src || (scriptBase ? scriptBase + 'index.html' : './index.html');
    var url = new URL(base, global.location.href);
    url.searchParams.set('embed', '1');
    if (options.mode) url.searchParams.set('mode', options.mode);
    if (options.dice != null) {
      var dexpr = poolToExpr(options.dice);
      if (dexpr) url.searchParams.set('dice', dexpr);
    } else if (options.pool != null) {
      var pexpr = poolToExpr(options.pool);
      if (pexpr) url.searchParams.set('pool', pexpr);
    }
    if (options.die) url.searchParams.set('die', options.die);
    if (options.rolls != null && options.rolls !== '') url.searchParams.set('rolls', String(options.rolls));
    if (options.bonus != null) {
      var bonus = Array.isArray(options.bonus) ? options.bonus.join('+') : String(options.bonus).trim();
      if (bonus !== '') url.searchParams.set('bonus', bonus);
    }
    var targetVal = options.target != null ? options.target : options.dc;
    if (targetVal != null && targetVal !== '') url.searchParams.set('target', String(targetVal));
    if (options.label) url.searchParams.set('label', String(options.label));
    if (options.reroll !== undefined && options.reroll !== null) {
      var reroll = options.reroll === true ? 'Nochmal' : options.reroll === false ? '0' : String(options.reroll);
      url.searchParams.set('reroll', reroll);
    }
    if (options.exportButton !== undefined && options.exportButton !== null) {
      url.searchParams.set('export', options.exportButton ? '1' : '0');
    }
    if (options.sound != null) url.searchParams.set('sound', options.sound ? '1' : '0');
    if (options.autoRoll) url.searchParams.set('autoroll', '1');
    if (options.transparent) url.searchParams.set('transparent', '1');
    if (options.params && typeof options.params === 'object') {
      Object.keys(options.params).forEach(function (key) {
        url.searchParams.set(key, options.params[key]);
      });
    }
    return url.href;
  }

  function mount(target, options) {
    options = options || {};
    var container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) throw new Error('ArcanaDiceEmbed: Container nicht gefunden.');

    var wrap = document.createElement('div');
    wrap.className = 'arcana-embed';
    wrap.style.cssText =
      'position:relative;width:' + (options.width || 'min(100%, 360px)') + ';height:' + (options.height || '260px') + ';' +
      'overflow:hidden;' + (options.borderRadius ? 'border-radius:' + options.borderRadius + ';' : '') + (options.style || '');

    var iframe = document.createElement('iframe');
    iframe.title = options.title || 'Arcana Dice Tray';
    iframe.setAttribute('allow', 'autoplay');
    iframe.style.cssText = 'display:block;width:100%;height:100%;border:0;border-radius:inherit;background:transparent;';
    if (options.className) iframe.className = options.className;
    iframe.src = buildSrc(options);
    wrap.appendChild(iframe);
    container.appendChild(wrap);

    var listeners = { ready: [], start: [], result: [], state: [], error: [], image: [] };
    var isReady = false;
    var queue = [];

    function flush() {
      while (queue.length && isReady) {
        try { iframe.contentWindow.postMessage(queue.shift(), '*'); } catch (_) { /* iframe gone */ }
      }
    }

    function onMessage(event) {
      if (event.source !== iframe.contentWindow) return;
      var data = event.data;
      if (!data || data.source !== 'arcana-dice' || typeof data.type !== 'string') return;
      var name = data.type.replace(/^arcana:/, '');
      if (name === 'ready') {
        isReady = true;
        flush();
      }
      var cb = options['on' + name.charAt(0).toUpperCase() + name.slice(1)];
      if (typeof cb === 'function') {
        try { cb(data); } catch (err) { console.error(err); }
      }
      (listeners[name] || []).slice().forEach(function (fn) {
        try { fn(data); } catch (err) { console.error(err); }
      });
    }

    global.addEventListener('message', onMessage);

    function send(message) {
      if (!isReady) { queue.push(message); return; }
      try { iframe.contentWindow.postMessage(message, '*'); } catch (_) { /* iframe gone */ }
    }

    function on(name, handler) {
      var key = String(name || '').replace(/^arcana:/, '');
      if (!listeners[key] || typeof handler !== 'function') return function () {};
      listeners[key].push(handler);
      return function () {
        var i = listeners[key].indexOf(handler);
        if (i >= 0) listeners[key].splice(i, 1);
      };
    }

    function sendCheck(check) {
      if (!check || typeof check !== 'object') return;
      var msg = { type: 'arcana:set-check' };
      if ('bonus' in check) msg.bonus = check.bonus;
      if ('target' in check) msg.target = check.target;
      else if ('dc' in check) msg.dc = check.dc;
      if ('label' in check) msg.label = check.label;
      send(msg);
    }

    // Resolves with { dataUrl, mime, format, width, height, bytes, filename, ... }.
    // Pass { download: true } to also save the file inside the iframe.
    function exportImage(options) {
      return new Promise(function (resolve, reject) {
        var timer = null;
        var offImg = on('image', function (ev) {
          clearTimeout(timer);
          offImg();
          offErr();
          resolve(ev);
        });
        var offErr = on('error', function (ev) {
          clearTimeout(timer);
          offImg();
          offErr();
          reject(new Error(ev && ev.message ? ev.message : 'Bild-Export fehlgeschlagen.'));
        });
        timer = setTimeout(function () {
          offImg();
          offErr();
          reject(new Error('Bild-Export: Zeitüberschreitung.'));
        }, 15000);
        send({ type: 'arcana:export-image', options: options || {} });
      });
    }

    function roll(target) {
      if (target && typeof target === 'object' && !Array.isArray(target)) {
        if ('bonus' in target || 'target' in target || 'dc' in target || 'label' in target) sendCheck(target);
        var msg = { type: 'arcana:roll' };
        if ('pool' in target || 'dice' in target) {
          var spec = target.pool != null ? target.pool : target.dice;
          msg.pool = typeof spec === 'string' ? spec.trim() : poolToExpr(spec);
        }
        send(msg);
        return;
      }
      var msg2 = { type: 'arcana:roll' };
      if (target !== undefined && target !== null) {
        if (typeof target === 'string' && /^(?:d|w)?(4|6|8|10|12|20|100)$/i.test(target.trim())) {
          msg2.die = target.trim();
        } else {
          msg2.pool = typeof target === 'string' ? target.trim() : poolToExpr(target);
        }
      }
      send(msg2);
    }

    return {
      iframe: iframe,
      el: wrap,
      isReady: function () { return isReady; },
      roll: roll,
      setMode: function (mode) { send({ type: 'arcana:set-mode', mode: mode }); },
      setDie: function (die) { send({ type: 'arcana:set-die', die: die }); },
      setPool: function (pool) {
        send({ type: 'arcana:set-pool', pool: typeof pool === 'string' ? pool.trim() : poolToExpr(pool) });
      },
      setCup: function (options) {
        var msg = { type: 'arcana:set-cup' };
        if (typeof options === 'string') {
          msg.dice = options.trim();
        } else if (options && typeof options === 'object') {
          var spec = 'dice' in options ? options.dice : ('pool' in options ? options.pool : undefined);
          if (spec !== undefined) msg.dice = typeof spec === 'string' ? spec.trim() : poolToExpr(spec);
          if ('rolls' in options) msg.rolls = options.rolls;
        }
        send(msg);
      },
      toggleHold: function (index) { send({ type: 'arcana:hold', index: index }); },
      setHeld: function (held) { send({ type: 'arcana:hold', held: held }); },
      newTurn: function () { send({ type: 'arcana:new-turn' }); },
      setCheck: sendCheck,
      setBonus: function (bonus) { send({ type: 'arcana:set-check', bonus: bonus }); },
      setTarget: function (target) { send({ type: 'arcana:set-check', target: target }); },
      setLabel: function (label) { send({ type: 'arcana:set-check', label: label }); },
      setReroll: function (reroll) { send({ type: 'arcana:set-reroll', reroll: reroll }); },
      setExportButton: function (enabled) { send({ type: 'arcana:set-export', enabled: !!enabled }); },
      exportImage: exportImage,
      addDie: function (die) { send({ type: 'arcana:add-die', die: die }); },
      removeDie: function (die) { send({ type: 'arcana:remove-die', die: die }); },
      clear: function () { send({ type: 'arcana:clear' }); },
      setSound: function (on) { send({ type: 'arcana:set-sound', on: !!on }); },
      getState: function () { send({ type: 'arcana:get-state' }); },
      on: on,
      destroy: function () {
        global.removeEventListener('message', onMessage);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
    };
  }

  global.ArcanaDiceEmbed = {
    version: '1.0',
    mount: mount,
    buildSrc: buildSrc,
    poolToExpr: poolToExpr
  };
})(window);

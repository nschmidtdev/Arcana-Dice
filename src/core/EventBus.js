/*
 * Arcana Dice Tray – host event bus (callbacks, DOM CustomEvents, postMessage).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};

  class EventBus {
    constructor() {
      this.apiListeners = { ready: [], start: [], result: [], state: [], error: [], image: [] };
    }

    static normalizeName(name) {
      return String(name || '').replace(/^arcana:/, '');
    }

    add(apiListeners, name, handler) {
      const key = EventBus.normalizeName(name);
      if (!apiListeners[key] || typeof handler !== 'function') return () => {};
      apiListeners[key].push(handler);
      return () => this.remove(apiListeners, key, handler);
    }

    remove(apiListeners, name, handler) {
      const key = EventBus.normalizeName(name);
      const list = apiListeners[key];
      if (!list) return;
      const i = list.indexOf(handler);
      if (i >= 0) list.splice(i, 1);
    }

    postToWindow(target, payload) {
      if (!target || typeof target.postMessage !== 'function') return;
      try { target.postMessage(payload, '*'); } catch (_) { /* ignore */ }
    }

    emitEvent(name, detail, directTarget) {
      const payload = Object.assign({ source: 'arcana-dice', type: 'arcana:' + name }, detail || {});
      if (directTarget) {
        this.postToWindow(directTarget, payload);
      } else if (global.parent && global.parent !== global) {
        this.postToWindow(global.parent, payload);
      }
      (this.apiListeners[name] || []).slice().forEach((fn) => {
        try { fn(payload); } catch (err) { console.error(err); }
      });
      try {
        global.dispatchEvent(new CustomEvent('arcana:' + name, { detail: payload }));
      } catch (_) { /* CustomEvent unavailable */ }
    }

    emitError(message, directTarget) {
      const payload = { source: 'arcana-dice', type: 'arcana:error', message: String(message || 'Unbekannter Fehler') };
      if (directTarget) this.postToWindow(directTarget, payload);
      else if (global.parent && global.parent !== global) this.postToWindow(global.parent, payload);
      (this.apiListeners.error || []).slice().forEach((fn) => {
        try { fn(payload); } catch (err) { console.error(err); }
      });
    }
  }

  Arcana.EventBus = EventBus;
})(window);

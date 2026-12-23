/*
 * Arcana Dice Tray – synthesized audio cues (Web Audio, no external files).
 */
(function (global) {
  'use strict';
  // @ts-check

  const Arcana = global.Arcana = global.Arcana || {};
  const { clamp } = Arcana.Rules;

  class AudioEngine {
    constructor(store) {
      this.store = store;
      this.audioCtx = null;
      this.audioMaster = null;
      this.noiseBuffer = null;
    }

    ensureAudio() {
      if (!this.store.state.soundOn) return null;
      const Ctor = global.AudioContext || global.webkitAudioContext;
      if (!Ctor) return null;
      if (!this.audioCtx) {
        this.audioCtx = new Ctor();
        this.audioMaster = this.audioCtx.createGain();
        this.audioMaster.gain.value = 0.85;
        this.audioMaster.connect(this.audioCtx.destination);
        const length = Math.floor(this.audioCtx.sampleRate * 1.2);
        this.noiseBuffer = this.audioCtx.createBuffer(1, length, this.audioCtx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      return this.audioCtx;
    }

    scheduleNoise(ctx, when, opts) {
      const dur = opts.dur ?? 0.05;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      gain.connect(this.audioMaster);
      src.start(when, Math.random() * 0.7, dur + 0.03);
    }

    scheduleThud(ctx, when, gain, startFreq, dur) {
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
      g.connect(this.audioMaster);
      osc.start(when);
      osc.stop(when + d + 0.08);
      this.scheduleNoise(ctx, when, { dur: d * 0.55, freq: 240, type: 'lowpass', q: 0.6, gain: gain * 0.55 });
    }

    scheduleTone(ctx, when, freq, dur, gain, type, glideTo) {
      const osc = ctx.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, when);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, when + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(gain, when + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g);
      g.connect(this.audioMaster);
      osc.start(when);
      osc.stop(when + dur + 0.04);
    }

    playPickupSound() {
      const ctx = this.ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime + 0.01;
      this.scheduleNoise(ctx, now, { dur: 0.03, freq: 2100, q: 1.6, gain: 0.04 });
      this.scheduleTone(ctx, now, 520, 0.07, 0.028, 'sine', 640);
    }

    playWhooshSound(spinAmount) {
      const ctx = this.ensureAudio();
      if (!ctx) return;
      const charge = clamp(spinAmount || 0, 0, 1);
      const now = ctx.currentTime + 0.01;
      const dur = 0.32 + charge * 0.11;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      g.connect(this.audioMaster);
      src.start(now, Math.random() * 0.6, dur + 0.05);
    }

    playCupRattle(intensity) {
      const ctx = this.ensureAudio();
      if (!ctx) return;
      const a = clamp(intensity || 0, 0, 1);
      const now = ctx.currentTime + 0.005;
      this.scheduleNoise(ctx, now, {
        dur: 0.035 + a * 0.02,
        freq: 850 + a * 850,
        q: 0.9,
        gain: 0.022 + a * 0.04
      });
      this.scheduleThud(ctx, now, 0.018 + a * 0.035, 118 + a * 42, 0.055);
    }

    playImpactSound(strength, kind) {
      const ctx = this.ensureAudio();
      if (!ctx) return;
      const isDie = kind === 'die';
      const now = ctx.currentTime + 0.004;
      const g = clamp(strength * (isDie ? 0.017 : 0.022) + 0.02, 0.03, isDie ? 0.15 : 0.19);
      const isWall = kind !== 'table' && !isDie;
      this.scheduleThud(ctx, now, g, isDie ? 150 + Math.random() * 48 : isWall ? 96 + Math.random() * 24 : 108 + Math.random() * 26, isDie ? 0.1 : isWall ? 0.12 : 0.16);
      this.scheduleNoise(ctx, now, {
        dur: isDie ? 0.024 + Math.random() * 0.012 : 0.032 + Math.random() * 0.015,
        freq: (isDie ? 2850 : isWall ? 2300 : 1500) + Math.random() * 1100,
        q: 1.5,
        gain: g * (isDie ? 0.95 : isWall ? 0.85 : 0.65)
      });
    }

    playResultCue(kind) {
      const ctx = this.ensureAudio();
      if (!ctx) return;
      const cue = ctx.currentTime + 0.03;
      if (kind === 'crit') {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        notes.forEach((freq, i) => {
          this.scheduleTone(ctx, cue + i * 0.075, freq, 0.85, 0.052, i < 2 ? 'sine' : 'triangle');
          this.scheduleTone(ctx, cue + i * 0.075, freq * 2, 0.5, 0.014, 'sine');
        });
        this.scheduleNoise(ctx, cue + 0.28, { dur: 0.5, freq: 5200, type: 'highpass', q: 0.7, gain: 0.028 });
      } else if (kind === 'fail') {
        this.scheduleTone(ctx, cue, 196, 0.45, 0.075, 'triangle', 146.8);
        this.scheduleTone(ctx, cue + 0.13, 138.6, 0.6, 0.07, 'triangle', 110);
        this.scheduleTone(ctx, cue + 0.27, 103.8, 0.65, 0.065, 'sine', 82.4);
      } else {
        this.scheduleTone(ctx, cue, 659.25, 0.42, 0.034, 'sine');
        this.scheduleTone(ctx, cue + 0.055, 987.77, 0.36, 0.018, 'sine');
      }
    }
  }

  Arcana.AudioEngine = AudioEngine;
})(window);

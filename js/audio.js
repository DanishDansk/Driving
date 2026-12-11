/*
 * Mini Golf — audio.js
 * Every sound is synthesised with the Web Audio API, so there are no audio
 * files to download. Browsers only allow audio after a user gesture, so the
 * game calls Sfx.unlock() from its pointer/keyboard handlers.
 */
'use strict';

const Sfx = (() => {
  let ctx = null, master = null, noise = null;
  let muted = false;
  let lastWall = 0;
  const VOLUME = 0.7;

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    const comp = ctx.createDynamicsCompressor(); // keeps overlapping hits from clipping
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function unlock() {
    if (!init()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  const ready = () => ctx && ctx.state === 'running' && !muted;

  function tone(freq, { type = 'sine', dur = 0.15, vol = 0.3, to = 0, delay = 0, attack = 0.004 } = {}) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function hiss({ dur = 0.2, vol = 0.3, type = 'bandpass', freq = 1200, q = 1, to = 0, delay = 0, attack = 0.005 } = {}) {
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(master);
    s.start(t, Math.random() * 0.8);
    s.stop(t + dur + 0.03);
  }

  return {
    unlock,
    get muted() { return muted; },
    setMuted(m) {
      muted = !!m;
      if (master) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ctx.currentTime, 0.02);
    },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); },
    resume() { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); },

    putt(power) {
      if (!ready()) return;
      const v = 0.12 + power * 0.35;
      tone(1100, { type: 'triangle', dur: 0.07, vol: v, to: 500 });
      hiss({ dur: 0.05, vol: v * 0.8, freq: 3000, q: 2 });
    },
    wall(impact) {
      if (!ready()) return;
      const now = ctx.currentTime;
      if (now - lastWall < 0.05) return;
      lastWall = now;
      const v = Math.min(0.45, impact / 320);   // impact speed in cm/s
      if (v < 0.025) return;
      tone(250 + Math.random() * 50, { type: 'square', dur: 0.06, vol: v * 0.35, to: 140 });
      hiss({ dur: 0.05, vol: v * 0.6, freq: 900, q: 1.5 });
    },
    bumper(impact) {
      if (!ready()) return;
      const v = Math.min(0.4, impact / 280);
      tone(820, { type: 'triangle', dur: 0.16, vol: v, to: 520 });
      tone(1640, { type: 'sine', dur: 0.08, vol: v * 0.3 });
    },
    mover(impact) {
      if (!ready()) return;
      const v = Math.min(0.4, impact / 200);
      tone(180, { type: 'square', dur: 0.09, vol: v * 0.3, to: 90 });
      hiss({ dur: 0.07, vol: v * 0.5, freq: 600, q: 1 });
    },
    lip(impact) {
      if (!ready()) return;
      const now = ctx.currentTime;
      if (now - lastWall < 0.03) return;
      lastWall = now;
      const v = Math.min(0.3, impact / 250);
      tone(1500 + Math.random() * 300, { type: 'triangle', dur: 0.05, vol: v, to: 1100 });
      hiss({ dur: 0.03, vol: v * 0.5, freq: 4000, q: 4 });
    },
    land(impact) {
      if (!ready()) return;
      tone(130, { type: 'sine', dur: 0.08, vol: Math.min(0.25, impact / 120), to: 80 });
    },
    sand() {
      if (!ready()) return;
      hiss({ dur: 0.25, vol: 0.2, type: 'lowpass', freq: 1400, to: 300, q: 0.5 });
    },
    splash() {
      if (!ready()) return;
      hiss({ dur: 0.6, vol: 0.4, type: 'lowpass', freq: 2500, to: 200, q: 0.7, attack: 0.01 });
      tone(500, { type: 'sine', dur: 0.25, vol: 0.12, to: 120, delay: 0.02 });
      hiss({ dur: 0.3, vol: 0.12, type: 'bandpass', freq: 3000, to: 1500, q: 3, delay: 0.12 });
    },
    portal() {
      if (!ready()) return;
      tone(300, { type: 'sine', dur: 0.35, vol: 0.2, to: 1400 });
      tone(450, { type: 'triangle', dur: 0.3, vol: 0.08, to: 1800, delay: 0.03 });
    },
    cup() {
      if (!ready()) return;
      tone(420, { type: 'triangle', dur: 0.12, vol: 0.3, to: 260 });
      [0.09, 0.16, 0.21].forEach((d, i) => tone(900 - i * 120, { type: 'square', dur: 0.04, vol: 0.06, delay: d }));
      tone(150, { type: 'sine', dur: 0.2, vol: 0.25, to: 80, delay: 0.22 });
    },
    cheer(diff, ace) {
      if (!ready()) return;
      const base = 523.25; // C5
      const steps = ace ? [0, 4, 7, 12, 16, 19, 24] : diff <= -1 ? [0, 4, 7, 12, 16] : diff === 0 ? [0, 4, 7, 12] : [0, 3, 7];
      steps.forEach((s, i) => tone(base * Math.pow(2, s / 12), { type: 'triangle', dur: 0.22, vol: 0.16, delay: 0.3 + i * 0.085 }));
    },
    click() {
      if (!ready()) return;
      tone(700, { type: 'triangle', dur: 0.04, vol: 0.08, to: 900 });
    },
  };
})();

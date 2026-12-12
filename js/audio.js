/*
 * Mini Golf, audio.js: effects, the rolling ball, and music and ambience for each course.
 *
 * Nothing plays until the first tap (browsers block sound before that).
 * Music plays as whole tracks with a quiet gap between them, so there is no
 * audible seam. Ambience loops with a long crossfade for the same reason.
 * Files that fail to load are skipped: the game never waits on sound.
 */
'use strict';

(() => {
  const MG = window.MG;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const BASE = 'audio/';

  // effect name -> file (without .mp3). Several files give natural variety.
  const SFX = {
    'putt-soft': 'sfx/putt-soft', 'putt-medium': 'sfx/putt-medium', 'putt-firm': 'sfx/putt-firm',
    'rail-soft': 'sfx/rail-soft', 'rail-hard': 'sfx/rail-hard', bumper: 'sfx/bumper', stone: 'sfx/stone-post',
    rim: 'sfx/rim-tick', lip: 'sfx/lip-out', 'cup-drop': 'sfx/cup-drop', 'cup-rattle': 'sfx/cup-rattle',
    splash: 'sfx/water-splash', 'sand-land': 'sfx/sand-land', 'sand-blast': 'sfx/sand-blast',
    applause: 'sfx/applause-birdie', 'ui-press': 'sfx/ui-press', 'ui-select': 'sfx/ui-select', 'ui-back': 'sfx/ui-back',
    'ui-open': 'sfx/ui-open', 'ui-complete': 'sfx/ui-complete', 'ui-notification': 'sfx/ui-notification', 'ui-connect': 'sfx/ui-connect',
    'curse-picked': 'sfx/goofy-curse-picked', 'curse-lag': 'sfx/goofy-lag-ball', 'curse-spiral': 'sfx/goofy-spiral',
    'curse-rocket': 'sfx/goofy-rocket-ball', 'curse-echo': 'sfx/goofy-echo-ball', 'curse-shy': 'sfx/goofy-shy-hole',
    'curse-hungry': 'sfx/goofy-hungry-hole', 'curse-decoy': 'sfx/goofy-decoy-spit', windmill: 'sfx/windmill-loop',
  };
  // per course: music tracks and one ambience loop
  const PACK_SOUND = {
    parkland: { music: ['music/parkland-1'], amb: 'amb/parkland' },
    seaside: { music: ['music/seaside-1'], amb: 'amb/seaside' },
    canyon: { music: ['music/canyon-1'], amb: 'amb/canyon' },
    alpine: { music: ['music/alpine-1'], amb: 'amb/alpine' },
    classic: { music: ['music/classic-1'], amb: 'amb/classic' },
  };
  MG.PACK_SOUND = PACK_SOUND;

  const A = {
    ctx: null, settings: { music: 0.7, ambience: 0.8, effects: 1, muted: false },
    bufs: new Map(), loading: new Map(), want: { pack: null, screen: 'menu' },
    cur: { pack: null }, music: null, amb: null, rollN: null, windmill: null, duckUntil: 0, screen: 'menu',

    init(settings) { this.settings = Object.assign(this.settings, settings || {}); },

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
        const c = this.ctx;
        this.master = c.createGain(); this.master.connect(c.destination);
        this.comp = c.createDynamicsCompressor();
        this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 3; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
        this.comp.connect(this.master);
        this.busMusic = c.createGain(); this.busAmb = c.createGain(); this.busSfx = c.createGain();
        this.busMusic.connect(this.comp); this.busAmb.connect(this.comp); this.busSfx.connect(this.comp);
        this._makeRoll();
        this.apply(this.settings);
        // the effects everyone hears in the first seconds
        ['putt-soft', 'putt-medium', 'putt-firm', 'rail-soft', 'rail-hard', 'cup-drop', 'ui-press', 'ui-select', 'ui-back', 'splash', 'rim'].forEach(k => this._load(SFX[k]));
        setTimeout(() => Object.values(SFX).forEach(f => this._load(f)), 1500);
        this._timer = setInterval(() => this._tick(), 500);
      }
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
      if (this.want.pack && this.cur.pack !== this.want.pack) this._switchPack(this.want.pack);
    },
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },

    apply(s) {
      Object.assign(this.settings, s || {});
      if (!this.ctx) return;
      const t = this.ctx.currentTime, S = this.settings;
      this.master.gain.setTargetAtTime(S.muted ? 0 : 1, t, 0.05);
      this.busAmb.gain.setTargetAtTime(0.75 * S.ambience, t, 0.3);
      this.busSfx.gain.setTargetAtTime(S.effects, t, 0.05);
      this._musicLevel();
    },
    _musicLevel() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime, S = this.settings;
      const screenK = this.screen === 'menu' ? 0.8 : 0.42;
      const duck = performance.now() < this.duckUntil ? 0.55 : 1;
      this.busMusic.gain.setTargetAtTime(S.music * screenK * duck, t, 0.6);
    },
    setScreen(s) { this.screen = s; this._musicLevel(); },
    duck() { this.duckUntil = performance.now() + 2600; this._musicLevel(); },

    setPack(theme, screen) {
      this.want.pack = PACK_SOUND[theme] ? theme : 'parkland';
      this.setScreen(screen || 'play');
      if (this.ctx && this.cur.pack !== this.want.pack) this._switchPack(this.want.pack);
    },

    setHole(L) {
      const blade = L && L.movers && L.movers.some(m => m.type === 'blade');
      if (!this.ctx) { this._wantWindmill = blade; return; }
      if (blade && !this.windmill) {
        this._load(SFX.windmill).then(b => {
          if (!b || this.windmill || !this._wantWindmill) return;
          const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
          const g = this.ctx.createGain(); g.gain.value = 0;
          src.connect(g); g.connect(this.busAmb); src.start();
          g.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.8);
          this.windmill = { src, g };
        });
      } else if (!blade && this.windmill) {
        const w = this.windmill; this.windmill = null;
        w.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
        setTimeout(() => { try { w.src.stop(); } catch (e) { /* ignore */ } }, 2000);
      }
      this._wantWindmill = blade;
    },

    /* ---------- loading ---------- */
    _load(file) {
      if (!this.ctx || !file) return Promise.resolve(null);
      if (this.bufs.has(file)) return Promise.resolve(this.bufs.get(file));
      if (this.loading.has(file)) return this.loading.get(file);
      const p = fetch(BASE + file + '.mp3').then(r => (r.ok ? r.arrayBuffer() : null))
        .then(ab => (ab ? new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)) : null))
        .then(b => { this.bufs.set(file, b); return b; })
        .catch(() => { this.bufs.set(file, null); return null; });
      this.loading.set(file, p);
      return p;
    },
    _play(name, o = {}) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const file = SFX[name] || name, b = this.bufs.get(file);
      if (!b) { if (!this.bufs.has(file)) this._load(file); return; }
      const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
      src.buffer = b;
      src.playbackRate.value = (o.rate || 1) * (1 + ((Math.random() - 0.5) * (o.vary ?? 0.05)));
      g.gain.value = o.gain ?? 1;
      let node = src;
      if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
      if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); node.connect(p); node = p; }
      node.connect(g); g.connect(o.bus || this.busSfx);
      src.start(c.currentTime + (o.delay || 0));
    },

    /* ---------- music and ambience ---------- */
    _switchPack(id) {
      const P = PACK_SOUND[id];
      this.cur.pack = id;
      const t = this.ctx.currentTime;
      // fade out what is playing
      for (const key of ['music', 'amb']) {
        const o = this[key];
        if (o) { o.dead = true; o.g.gain.setTargetAtTime(0, t, 0.9); setTimeout(() => o.stop(), 5000); }
        this[key] = null;
      }
      const mus = { pack: id, idx: Math.floor(Math.random() * P.music.length), g: this.ctx.createGain(), next: t + 1.2, src: null, dead: false };
      mus.g.connect(this.busMusic);
      mus.stop = () => { try { mus.src && mus.src.stop(); } catch (e) { /* ignore */ } mus.g.disconnect(); };
      this.music = mus;
      P.music.forEach(f => this._load(f));
      const amb = { pack: id, g: this.ctx.createGain(), next: t + 0.2, srcs: [], dead: false, file: P.amb };
      amb.g.connect(this.busAmb);
      amb.stop = () => { amb.srcs.forEach(s => { try { s.stop(); } catch (e) { /* ignore */ } }); amb.g.disconnect(); };
      this.amb = amb;
      this._load(P.amb);
    },

    _tick() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const c = this.ctx, t = c.currentTime;
      this._musicLevel();
      const m = this.music;
      if (m && !m.dead && !m.src && t >= m.next - 0.2) {
        const P = PACK_SOUND[m.pack], file = P.music[m.idx % P.music.length], b = this.bufs.get(file);
        if (b) {
          const src = c.createBufferSource(); src.buffer = b; src.connect(m.g);
          m.g.gain.setValueAtTime(1, t);
          const at = Math.max(t + 0.05, m.next);
          src.start(at);
          m.src = src;
          src.onended = () => {
            if (m.src !== src) return;
            m.src = null; m.idx += 1;
            m.next = c.currentTime + 8 + Math.random() * 7;   // a quiet gap, like a real playlist
          };
        }
      }
      const a = this.amb;
      if (a && !a.dead && t >= a.next - 0.3) {
        const b = this.bufs.get(a.file);
        if (b && b.duration > 8) {
          // overlapping copies with an equal-power crossfade: no seam, no gap
          const XF = Math.min(4, b.duration / 4), src = c.createBufferSource(), g = c.createGain();
          src.buffer = b; src.connect(g); g.connect(a.g);
          const at = Math.max(t + 0.05, a.next), n = 32, up = new Float32Array(n), dn = new Float32Array(n);
          for (let i = 0; i < n; i++) { up[i] = Math.sin((i / (n - 1)) * Math.PI / 2); dn[i] = Math.cos((i / (n - 1)) * Math.PI / 2); }
          const first = !a.srcs.length;
          if (first) { g.gain.setValueAtTime(0, at); g.gain.setValueCurveAtTime(up, at, 2.5); }
          else { g.gain.setValueAtTime(0, at); g.gain.setValueCurveAtTime(up, at, XF); }
          g.gain.setValueAtTime(1, at + b.duration - XF - 0.01);
          g.gain.setValueCurveAtTime(dn, at + b.duration - XF, XF - 0.02);
          src.start(at); src.stop(at + b.duration);
          a.srcs.push(src); if (a.srcs.length > 3) a.srcs.shift();
          a.next = at + b.duration - XF;
        } else if (b === null) a.dead = true;
      }
    },

    /* ---------- the rolling ball ---------- */
    _makeRoll() {
      // two seconds of soft noise, filtered so it loops without a seam
      const c = this.ctx, n = Math.floor(c.sampleRate * 2), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, seed = 12345;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {   // two passes so the filter state wraps round
        const w = rnd();
        b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
      }
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 0.5;
      const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 180; body.Q.value = 1.2; body.gain.value = 0;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 60;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(hp); hp.connect(lp); lp.connect(body); body.connect(g); g.connect(this.busSfx);
      src.start();
      this.rollN = { src, lp, body, hp, g, kind: '' };
    },

    roll(speed, kind, z) {
      const R = this.rollN;
      if (!R || !this.ctx) return;
      const t = this.ctx.currentTime;
      const air = z != null && z > 2.6;
      let gain = 0, f = 300, bodyG = 0, hpf = 60;
      if (speed > 2 && !air) {
        const v = clamp(speed / 300, 0, 1.4);
        const k = kind || 'green';
        if (k === 'sand') { gain = 0.25 * v; f = 1800 + v * 1500; hpf = 600; }
        else if (k === 'bridge' || k === 'plank') { gain = 0.75 * Math.pow(v, 0.8); f = 500 + v * 900; bodyG = 9; }
        else if (k === 'belt') { gain = 0.5 * v; f = 900 + v * 800; bodyG = 4; }
        else if (k === 'rock' || k === 'land') { gain = 0.55 * v; f = 1200 + v * 1600; hpf = 200; }
        else if (k === 'carpet') { gain = 0.42 * Math.pow(v, 0.85); f = 520 + v * 1100; bodyG = 2; }
        else if (k === 'rough' || k === 'collar') { gain = 0.3 * v; f = 340 + v * 600; }
        else { gain = 0.34 * Math.pow(v, 0.85); f = 380 + v * 900; }   // green: a soft, low rumble
      }
      R.g.gain.setTargetAtTime(gain, t, gain > R.g.gain.value ? 0.03 : 0.08);
      R.lp.frequency.setTargetAtTime(f, t, 0.06);
      R.body.gain.setTargetAtTime(bodyG, t, 0.1);
      R.hp.frequency.setTargetAtTime(hpf, t, 0.1);
    },

    /* ---------- events ---------- */
    putt(p) {
      const name = p < 0.22 ? 'putt-soft' : p < 0.6 ? 'putt-medium' : 'putt-firm';
      this._play(name, { gain: 0.55 + 0.45 * clamp(p * 1.4, 0, 1) });
    },
    hit(type, v) {
      const k = clamp((v || 0) / 300, 0.08, 1);
      switch (type) {
        case 'wood': case 'rail': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.75 * k }); break;
        case 'board': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.75 * k, rate: 1.12 }); break;
        case 'stone': this._play('stone', { gain: 0.25 + 0.7 * k }); break;
        case 'rock': this._play('stone', { gain: 0.3 + 0.7 * k, rate: 0.86, lp: 3500 }); break;
        case 'hedge': this._play('rail-soft', { gain: 0.2 + 0.4 * k, rate: 0.7, lp: 900 }); break;
        case 'post': this._play('bumper', { gain: 0.3 + 0.7 * k }); break;
        case 'rim': this._play(k > 0.35 ? 'lip' : 'rim', { gain: 0.35 + 0.65 * k }); break;
        case 'land': this._play('rail-soft', { gain: 0.15 + 0.4 * k, rate: 0.6, lp: 700 }); break;
        case 'ball': this._play('stone', { gain: 0.2 + 0.6 * k, rate: 1.6 }); break;
        default: this._play('rail-soft', { gain: 0.3 * k });
      }
    },
    cup() { this._play('cup-drop', { gain: 0.95 }); if (Math.random() < 0.5) this._play('cup-rattle', { gain: 0.45, delay: 0.12 }); },
    splash() { this._play('splash', { gain: 0.9 }); },
    sand() { this._play('sand-land', { gain: 0.8 }); },
    pipe() { this._play('rail-soft', { gain: 0.5, rate: 0.55, lp: 600 }); this._play('rail-soft', { gain: 0.35, rate: 0.5, lp: 500, delay: 0.35 }); },
    spit() { this._play('curse-decoy', { gain: 0.8 }); },
    curse(k) { this._play(k ? 'curse-' + k : 'ui-select', { gain: 0.8 }); if (k) this._play('curse-picked', { gain: 0.5 }); },
    holed(rel, ace) {
      if (ace || rel <= -1) this.applause(ace || rel <= -2 ? 'big' : 'small');
      else if (rel === 0) this._play('ui-complete', { gain: 0.6, delay: 0.5 });
    },
    applause(size) {
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this._play('applause', { gain: (size === 'big' ? 0.75 : 0.45) * (reduce ? 0.6 : 1), delay: 0.45, vary: 0.02 });
    },
    ui(name) { this._play('ui-' + name, { gain: 0.45 }); },
  };

  MG.audio = A;
})();

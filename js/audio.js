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
    // update 2: the new courses
    lava: 'sfx/lava-sizzle', steam: 'sfx/steam-hiss', 'snow-thud': 'sfx/snow-thud', bamboo: 'sfx/bamboo-knock', quack: 'sfx/duck-quack',
    // update 3
    fall: 'sfx/ball-fall', ghost: 'sfx/ghost-touch', metal: 'sfx/metal-clank', drone: 'sfx/drone-bump', crab: 'sfx/crab-click',
    palm: 'sfx/palm-thud', wave: 'sfx/wave-wash', 'dust-land': 'sfx/dust-land',
    // update 4
    gust: 'sfx/wind-gust', jet: 'sfx/water-jet', dragon: 'sfx/dragon-hiss', boulder: 'sfx/boulder-knock', canoe: 'sfx/canoe-knock',
    // update 5
    cannon: 'sfx/cannon-boom', spring: 'sfx/spring-boing', train: 'sfx/train-toot', leaves: 'sfx/leaf-crunch', jelly: 'sfx/jelly-bump',
  };
  // per course: music tracks and one ambience loop
  const PACK_SOUND = {
    parkland: { music: ['music/parkland-1'], amb: 'amb/parkland' },
    seaside: { music: ['music/seaside-1'], amb: 'amb/seaside' },
    canyon: { music: ['music/canyon-1'], amb: 'amb/canyon' },
    alpine: { music: ['music/alpine-1'], amb: 'amb/alpine' },
    classic: { music: ['music/classic-1'], amb: 'amb/classic' },
    bali: { music: ['music/bali-1'], amb: 'amb/bali' },
    kyoto: { music: ['music/kyoto-1'], amb: 'amb/kyoto' },
    winter: { music: ['music/winter-1'], amb: 'amb/winter' },
    volcano: { music: ['music/volcano-1'], amb: 'amb/volcano' },
    city: { music: ['music/city-1'], amb: 'amb/city' },
    manor: { music: ['music/manor-1'], amb: 'amb/manor' },
    moon: { music: ['music/moon-1'], amb: 'amb/moon' },
    tropical: { music: ['music/tropical-1'], amb: 'amb/tropical' },
    komodo: { music: ['music/komodo-1'], amb: 'amb/komodo' },
    rajaampat: { music: ['music/rajaampat-1'], amb: 'amb/rajaampat' },
    sky: { music: ['music/sky-1'], amb: 'amb/sky' },
    jungle: { music: ['music/jungle-1'], amb: 'amb/jungle' },
    pirate: { music: ['music/pirate-1'], amb: 'amb/pirate' },
    toyroom: { music: ['music/toyroom-1'], amb: 'amb/toyroom' },
    autumn: { music: ['music/autumn-1'], amb: 'amb/autumn' },
    reef: { music: ['music/reef-1'], amb: 'amb/reef' },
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
        else if (k === 'gravel' || k === 'crust') { gain = 0.5 * v; f = 1500 + v * 1900; hpf = 320; }   // raked gravel, cooled lava: gritty
        else if (k === 'snow') { gain = 0.2 * v; f = 620 + v * 520; hpf = 140; }                          // soft and muffled
        else if (k === 'ash' || k === 'moss') { gain = 0.2 * v; f = 420 + v * 420; }
        else if (k === 'ice' || k === 'obsidian') { gain = 0.24 * v; f = 2000 + v * 1800; hpf = 800; }    // glassy hiss
        else if (k === 'flow') { gain = 0.34 * v; f = 1300 + v * 900; hpf = 420; bodyG = -4; }
        // update 3
        else if (k === 'roof') { gain = 0.5 * v; f = 1100 + v * 1500; hpf = 180; }                         // tar and grit
        else if (k === 'metal') { gain = 0.55 * Math.pow(v, 0.8); f = 900 + v * 1400; bodyG = 6; hpf = 160; } // a hollow drum
        else if (k === 'glass') { gain = 0.26 * v; f = 2400 + v * 2200; hpf = 900; }
        else if (k === 'floor') { gain = 0.7 * Math.pow(v, 0.8); f = 480 + v * 950; bodyG = 8; }            // old boards
        else if (k === 'rug') { gain = 0.2 * v; f = 360 + v * 420; }
        else if (k === 'regolith' || k === 'wetsand') { gain = 0.36 * v; f = 900 + v * 1100; hpf = 220; }
        else if (k === 'dust') { gain = 0.16 * v; f = 520 + v * 500; hpf = 160; }
        else if (k === 'puddle' || k === 'surf') { gain = 0.32 * v; f = 1500 + v * 1000; hpf = 480; bodyG = -4; }
        // update 4
        else if (k === 'temple') { gain = 0.46 * v; f = 950 + v * 1400; hpf = 170; }                        // worn temple stone, a little grit
        else if (k === 'savanna') { gain = 0.26 * v; f = 330 + v * 600; hpf = 110; }                       // dry grass brushing the ball
        else if (k === 'cloud') { gain = 0.12 * v; f = 380 + v * 360; hpf = 140; }                         // a cloud: soft and muffled
        // update 5
        else if (k === 'deck') { gain = 0.72 * Math.pow(v, 0.8); f = 460 + v * 950; bodyG = 8; }            // ship's planks, hollow underneath
        else if (k === 'playmat') { gain = 0.3 * v; f = 600 + v * 700; bodyG = 3; }                        // foam tiles
        else if (k === 'leaves') { gain = 0.42 * v; f = 2200 + v * 2400; hpf = 900; bodyG = -4; }          // dry leaves: a crisp rustle
        else if (k === 'wetleaves') { gain = 0.24 * v; f = 700 + v * 800; hpf = 180; }                    // wet leaves: a soft slither
        else if (k === 'seabed' || k === 'seagrass') { gain = 0.16 * v; f = 300 + v * 380; hpf = 90; }    // under water: muffled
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
        case 'bamboo': this._play('bamboo', { gain: 0.25 + 0.75 * k, vary: 0.1 }); break;
        case 'snowwood': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.2 + 0.65 * k, lp: 2200 }); break;
        case 'basalt': this._play('stone', { gain: 0.3 + 0.7 * k, rate: 0.8, lp: 3000 }); break;
        case 'shrine': this._play('stone', { gain: 0.25 + 0.7 * k, rate: 0.93 }); break;
        case 'ice': this._play('stone', { gain: 0.2 + 0.6 * k, rate: 1.35 }); break;
        case 'snow': this._play('snow-thud', { gain: 0.3 + 0.6 * k }); break;
        case 'paper': this._play('rail-soft', { gain: 0.2 + 0.5 * k, rate: 1.3, lp: 1800 }); break;
        case 'carousel': this._play('rail-hard', { gain: 0.25 + 0.65 * k, rate: 0.92 }); break;
        case 'duck': this._play('quack', { gain: 0.5 + 0.4 * k, vary: 0.12 }); this._play('rail-soft', { gain: 0.2 + 0.3 * k, rate: 0.8, lp: 1200 }); break;
        // update 3
        case 'metal': case 'ac': this._play('metal', { gain: 0.25 + 0.7 * k, vary: 0.08 }); break;
        case 'module': this._play('metal', { gain: 0.25 + 0.65 * k, rate: 1.18, vary: 0.06 }); break;
        case 'brick': this._play('stone', { gain: 0.25 + 0.7 * k, rate: 0.9, lp: 3200 }); break;
        case 'bookcase': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.7 * k, rate: 0.84, lp: 2400 }); break;
        case 'crate': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.7 * k, rate: 0.78, lp: 2000 }); break;
        case 'ghost': this._play('ghost', { gain: 0.35 + 0.5 * k, vary: 0.1 }); break;
        case 'drone': this._play('drone', { gain: 0.35 + 0.6 * k, vary: 0.08 }); break;
        case 'crab': this._play('crab', { gain: 0.45 + 0.5 * k, vary: 0.12 }); this._play('rail-soft', { gain: 0.15 + 0.3 * k, rate: 1.5, lp: 2500 }); break;
        case 'palm': this._play('palm', { gain: 0.3 + 0.7 * k, vary: 0.08 }); break;
        case 'dust': this._play('dust-land', { gain: 0.35 + 0.6 * k, vary: 0.1 }); break;
        // update 4
        case 'dragon': this._play('dragon', { gain: 0.4 + 0.5 * k, vary: 0.12 }); this._play('rail-soft', { gain: 0.2 + 0.4 * k, rate: 0.6, lp: 900 }); break;
        case 'boulder': this._play('boulder', { gain: 0.35 + 0.65 * k, vary: 0.08 }); break;
        case 'canoe': this._play('canoe', { gain: 0.3 + 0.7 * k, vary: 0.1 }); break;
        // update 5
        case 'ship': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.75 * k, rate: 0.9 }); break;
        case 'toy': this._play(k > 0.45 ? 'rail-hard' : 'rail-soft', { gain: 0.25 + 0.7 * k, rate: 1.25, lp: 3500 }); break;
        case 'coral': this._play('stone', { gain: 0.25 + 0.65 * k, rate: 0.9, lp: 2800 }); break;
        case 'train': this._play('train', { gain: 0.5 + 0.4 * k, vary: 0.06 }); this._play('metal', { gain: 0.2 + 0.4 * k, rate: 1.3 }); break;
        case 'jelly': this._play('jelly', { gain: 0.4 + 0.5 * k, vary: 0.12 }); break;
        default: this._play('rail-soft', { gain: 0.3 * k });
      }
    },
    cup() { this._play('cup-drop', { gain: 0.95 }); if (Math.random() < 0.5) this._play('cup-rattle', { gain: 0.45, delay: 0.12 }); },
    splash() { this._play('splash', { gain: 0.9 }); },
    lava() { this._play('lava', { gain: 0.9 }); },
    fall() { this._play('fall', { gain: 0.85 }); },
    wave(g = 0.5, pan = 0) { this._play('wave', { gain: g, pan, vary: 0.08 }); },
    steam(g = 0.6, pan = 0) { this._play('steam', { gain: g, pan, vary: 0.12 }); },
    gust(kind = 'wind', g = 0.5, pan = 0) { this._play(kind === 'jet' ? 'jet' : 'gust', { gain: g, pan, vary: 0.1 }); },
    soft(kind) { this._play('snow-thud', { gain: kind === 'ash' ? 0.3 : 0.45, rate: kind === 'ash' ? 0.8 : 1, vary: 0.1 }); },
    plip() { this._play('splash', { gain: 0.18, rate: 1.8, lp: 2600, vary: 0.15 }); },
    sand() { this._play('sand-land', { gain: 0.8 }); },
    cannon() { this._play('cannon', { gain: 0.85, vary: 0.05 }); },
    spring(v) { this._play('spring', { gain: 0.35 + 0.6 * clamp((v || 0) / 250, 0, 1), vary: 0.1 }); },
    leaves() { this._play('leaves', { gain: 0.6, vary: 0.12 }); },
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

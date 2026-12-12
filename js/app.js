/*
 * Mini Golf, app.js: screens, rounds, scoring and saving.
 */
'use strict';

(() => {
  const MG = window.MG;
  const { html, raw, IC, esc } = MG;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('mg2.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mg2.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem('mg2.' + k); } catch (e) { /* ignore */ } },
  };
  MG.LS = LS;

  const COLORS = ['#ffffff', '#5fb0ff', '#c49dff', '#ffcf4a', '#ff7aa8', '#5ee0b4', '#ff9a3c', '#b6e35a'];
  const COLOR_NAMES = ['White', 'Blue', 'Violet', 'Yellow', 'Pink', 'Mint', 'Orange', 'Lime'];
  MG.COLORS = COLORS; MG.COLOR_NAMES = COLOR_NAMES;
  const SPEEDS = [{ ft: 7, cm: 213 }, { ft: 8, cm: 244 }, { ft: 10, cm: 305 }, { ft: 11, cm: 335 }, { ft: 13, cm: 396 }];
  MG.SPEEDS = SPEEDS;
  const CURSE_ORDER = ['lag', 'spiral', 'rocket', 'echo', 'shy', 'wander', 'hungry', 'decoy'];
  const NASTY = { spiral: 2, shy: 2, wander: 2 };

  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  MG.hashStr = hashStr;
  function seeded(seed) { return MG.art.rng(seed | 0); }

  const DEFAULTS = {
    name: '', color: 0, music: 0.7, ambience: 0.8, effects: 1, muted: false, reducedMotion: null,
    aimGuide: true, ghosts: 'all', tipsSeen: false, device: null,
  };

  class App {
    constructor() {
      this.settings = Object.assign({}, DEFAULTS, LS.get('settings', {}));
      this.renderer = new MG.Renderer(document.getElementById('cv'));
      this.audio = MG.audio;
      this.audio.init(this.settings);
      this.ui = MG.ui;
      this.session = null;
      this.round = null;
      this.screen = 'home';
      this.packIdx = Math.max(0, this.packs().findIndex(p => p.id === LS.get('lastPack', 'parkland')));
      this.mode = LS.get('lastMode', 'normal');
      this.clockBase = performance.now();
      this.clockOffset = 0;
      this.layout();
      window.addEventListener('resize', () => { this.layout(); this.renderer.resize(); if (this.screen === 'home') this.home(); else if (this.session) this.playUI(this.session); });
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.audio.suspend(); else this.audio.resume(); });
      let last = performance.now();
      const loop = now => {
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (this.session && !this.session.done) this.session.update(dt, now);
        else if (this.screen === 'home') this._homeFrame(dt, now);
        if (this.net) this.net.tick(now);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    get reducedMotion() {
      if (this.settings.reducedMotion != null) return this.settings.reducedMotion;
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    layout() {
      const w = window.innerWidth, h = window.innerHeight;
      this.wide = w >= 980 && w > h * 1.15;
      this.sideW = this.wide ? 330 : 0;
      document.documentElement.style.setProperty('--side', this.sideW + 'px');
      const cs = getComputedStyle(document.documentElement);
      this.safeTop = parseFloat(cs.getPropertyValue('--safe-t')) || 0;
      this.safeBottom = parseFloat(cs.getPropertyValue('--safe-b')) || 0;
    }
    saveSettings() { LS.set('settings', this.settings); }
    packs() { return MG.PACKS.filter(p => !p.hidden); }
    device() { return (this.settings.device) || (matchMedia('(pointer: coarse)').matches ? 'phone' : 'laptop'); }

    // course clock: seconds since the round began (rooms override this with the server's clock)
    clock() { return (performance.now() - this.clockBase) / 1000 + this.clockOffset; }

    /* =================== home: the course map =================== */
    home() {
      this.screen = 'home';
      if (this.session) { this.session.leave(); this.session = null; }
      this.renderer.L = null;
      const packs = this.packs(), P = packs[this.packIdx] || packs[0];
      this.audio.setPack(P.theme, 'menu');
      const save = LS.get('solo', null);
      const savedRoom = MG.Room && MG.net && MG.net.configured() ? MG.Room.saved() : null;
      const best = LS.get('best', {})[P.id];
      const par = P.holes.reduce((s, h) => s + h.par, 0);
      const len = Math.round(P.holes.reduce((s, h, i) => s + MG.hole(P.id, i).length, 0) / 100);
      this.ui.clear();
      const root = this.ui.add(html`<div class="home">
        <div class="mtop"><div class="wordmark">MINI GOLF</div><div class="ibs">
          <button class="ib snd" aria-label="Sound">${raw(this.settings.muted ? IC.mute : IC.sound)}</button>
          <button class="ib set" aria-label="Settings">${raw(IC.sliders)}</button></div></div>
        <div class="map" style="margin-top:calc(56px + var(--safe-t))"><canvas aria-label="Map of the nine holes"></canvas></div>
        <div class="panel">
          <div class="course"><div class="sel">
            <button class="ib prev" aria-label="Previous course">${raw(IC.left)}</button>
            <div class="name"><span class="kicker">${P.difficulty}, ${P.kindLabel}</span><b>${P.name}</b></div>
            <button class="ib next" aria-label="Next course">${raw(IC.right)}</button></div>
            <div class="dots">${raw(packs.map((p, i) => `<i class="${i === this.packIdx ? 'on' : ''}"></i>`).join(''))}</div>
          </div>
          <div class="stats"><div><span>HOLES</span><b>${P.holes.length}</b></div><div><span>PAR</span><b>${par}</b></div><div><span>LENGTH</span><b>${len} m</b></div><div><span>YOUR BEST</span><b>${best ? best.total + ' (' + MG.relPar(best.total - par) + ')' : 'None'}</b></div></div>
          <div class="seg modes" role="tablist">${raw(['normal', 'goofy', 'custom'].map(m => `<button role="tab" data-m="${m}" class="${this.mode === m ? 'on' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join(''))}</div>
          <div class="modehint">${this.mode === 'normal' ? 'Real putting, scored against par.' : this.mode === 'goofy' ? 'Cursed balls and holes. Hole out cursed and win strokes back.' : 'Pick every setting yourself.'}</div>
          <div class="mact">
            ${save ? html`<button class="rowbtn primary resume">${raw(IC.play)}<span class="t"><b>Resume round</b><small>${save.title}, hole ${save.idx + 1} of ${save.holes.length}</small></span>${raw(IC.chevR)}</button>` : ''}
            <button class="rowbtn ${save ? '' : 'primary'} solo">${raw(IC.person)}<span class="t"><b>${this.mode === 'custom' ? 'Set up a custom round' : 'Play solo'}</b><small>${this.mode === 'custom' ? 'Holes, green speed, rules, curses' : P.name + ', ' + P.holes.length + ' holes'}</small></span>${raw(IC.chevR)}</button>
            <button class="rowbtn friends">${raw(IC.people)}<span class="t"><b>Play with friends</b><small>${savedRoom ? 'Room ' + savedRoom.code + ' is still open' : 'Start a room or join one with a code'}</small></span>${raw(IC.chevR)}</button>
            <div class="two">
              <button class="rowbtn random">${raw(IC.dice)}<span class="t"><b>Random 9</b><small>From every course</small></span></button>
              <button class="rowbtn endless">${raw(IC.infinity)}<span class="t"><b>Endless</b><small>New holes forever</small></span></button>
            </div>
          </div>
        </div></div>`);
      const cv = root.querySelector('.map canvas');
      requestAnimationFrame(() => MG.drawMap(cv, P));
      root.querySelector('.prev').onclick = () => { this.packIdx = (this.packIdx - 1 + packs.length) % packs.length; LS.set('lastPack', this.packs()[this.packIdx].id); this.audio.ui('select'); this.home(); };
      root.querySelector('.next').onclick = () => { this.packIdx = (this.packIdx + 1) % packs.length; LS.set('lastPack', this.packs()[this.packIdx].id); this.audio.ui('select'); this.home(); };
      root.querySelectorAll('.modes button').forEach(b => b.onclick = () => { this.mode = b.dataset.m; LS.set('lastMode', this.mode); this.audio.ui('select'); this.home(); });
      root.querySelector('.snd').onclick = () => { this.audio.unlock(); this.settings.muted = !this.settings.muted; this.saveSettings(); this.audio.apply(this.settings); this.home(); };
      root.querySelector('.set').onclick = () => this.settingsScreen();
      if (save) root.querySelector('.resume').onclick = () => { this.audio.unlock(); this.resumeSolo(save); };
      root.querySelector('.solo').onclick = () => {
        this.audio.unlock(); this.audio.ui('press');
        if (this.mode === 'custom') return this.customScreen({ kind: 'pack', pack: P.id });
        this.startSolo(this._config({ kind: 'pack', pack: P.id, mode: this.mode }));
      };
      root.querySelector('.friends').onclick = () => { this.audio.unlock(); this.friendsMenu(P); };
      root.querySelector('.random').onclick = () => {
        this.audio.unlock();
        if (this.mode === 'custom') return this.customScreen({ kind: 'random' });
        this.startSolo(this._config({ kind: 'random', mode: this.mode }));
      };
      root.querySelector('.endless').onclick = () => {
        this.audio.unlock();
        if (this.mode === 'custom') return this.customScreen({ kind: 'endless', pack: P.id });
        this.startSolo(this._config({ kind: 'endless', pack: P.id, mode: this.mode }));
      };
      // swipe between courses on the map
      let sx = null;
      cv.parentElement.addEventListener('pointerdown', e => { sx = e.clientX; });
      cv.parentElement.addEventListener('pointerup', e => { if (sx != null && Math.abs(e.clientX - sx) > 50) root.querySelector(e.clientX < sx ? '.next' : '.prev').click(); sx = null; });
    }
    _homeFrame() { /* the map is static; nothing to animate */ }

    friendsMenu(P) {
      if (MG.net && MG.net.secretKey && MG.net.secretKey()) {
        return this.ui.menu('Play with friends', [
          { icon: 'help', title: 'Rooms are switched off for safety', sub: 'config.js holds a secret server key. Replace it with the publishable key, as the setup guide shows.', chev: false, on: () => {} },
        ]);
      }
      if (!MG.net || !MG.net.configured()) {
        return this.ui.menu('Play with friends', [
          { icon: 'help', title: 'Rooms are not switched on yet', sub: 'Whoever runs this site needs to add the free Supabase server. The setup guide says how.', chev: false, on: () => {} },
        ]);
      }
      const saved = MG.Room.saved();
      const rows = [];
      if (saved) rows.push({ icon: 'play', title: 'Back to room ' + saved.code, sub: 'Pick up where you left off', primary: true, on: () => MG.Room.resume(this, saved.code) });
      rows.push({ icon: 'flag', title: 'Start a room', sub: 'You pick the course and settings, friends join with a code', primary: !saved, on: () => this.roomCreate(P) });
      rows.push({ icon: 'qr', title: 'Join with a code', sub: 'Four letters from the host\'s screen', on: () => this.joinScreen() });
      this.ui.menu('Play with friends', rows);
    }

    /* =================== round setup =================== */
    _config(o) {
      const s = this.settings;
      const c = Object.assign({
        kind: 'pack', pack: 'parkland', packs: this.packs().map(p => p.id), mode: 'normal', holesN: 9, seed: (Math.random() * 1e9) | 0,
        stimp: 244, limit: 4, water: 'replay', gimme: 0, mulligans: 0, aimGuide: s.aimGuide, timing: true,
        goofy: { holes: 'all', who: 'pick', allowed: CURSE_ORDER.slice(), bonus: true, friend: true },
        diff: 'medium', length: 'medium', slopes: 'medium', kinds: 'both', shotClock: 0, pace: 'together', scoring: 'stroke', mechanics: true,
      }, o);
      if (c.mode === 'goofy') c.goofy = Object.assign({ holes: 'all', who: 'pick', allowed: CURSE_ORDER.slice(), bonus: true, friend: true }, o.goofy || {});
      if (c.mode === 'normal') c.goofy = Object.assign({}, c.goofy, { holes: 'off' });
      return c;
    }

    // Which holes a round plays, as references: { pack, index } or { gen: seed }.
    _dealHoles(c) {
      const R = seeded(c.seed);
      if (c.kind === 'pack') {
        const P = MG.packById(c.pack);
        const all = P.holes.map((_, i) => ({ pack: P.id, index: i }));
        return c.holesN >= all.length ? all : all.slice(0, c.holesN);
      }
      if (c.kind === 'endless') {
        const out = [];
        for (let i = 0; i < c.holesN; i++) out.push({ gen: (c.seed + i * 7919) >>> 0, pack: c.pack, slot: i % 9, diff: c.diff, length: c.length, slopes: c.slopes, kinds: c.kinds, mechanics: c.mechanics });
        return out;
      }
      // random: one hole per slot from the ticked packs, no repeats, avoiding recent holes when solo
      const packs = (c.packs && c.packs.length ? c.packs : this.packs().map(p => p.id)).map(MG.packById).filter(Boolean);
      const recent = new Set(c.room || c.seedTyped ? [] : LS.get('recent', []));
      const out = [];
      for (let i = 0; i < c.holesN; i++) {
        const slot = i % 9;
        let opts = packs.filter(p => p.holes[slot]).map(p => ({ pack: p.id, index: slot }));
        const fresh = opts.filter(o => !recent.has(o.pack + ':' + o.index) && !out.some(q => q.pack === o.pack && q.index === o.index));
        if (fresh.length) opts = fresh;
        out.push(opts[Math.floor(R() * opts.length)]);
      }
      return out;
    }

    holeFor(ref) {
      if (ref.gen != null) return MG.gen.hole(ref);
      return MG.hole(ref.pack, ref.index);
    }
    themeFor(ref) { const P = MG.packById(ref.pack); return P ? P.theme : 'parkland'; }

    _cursesFit(L) {
      const out = [];
      for (const k of CURSE_ORDER) {
        if (k === 'lag' && !L.movesParts) continue;
        if (k === 'shy' && !L.groove) continue;
        if (k === 'wander' && !(L.wander && L.wander.r >= 30)) continue;
        if (k === 'echo' && L.length < 300) continue;
        if (k === 'decoy' && !L.decoys) continue;
        out.push(k);
      }
      return out;
    }
    curseBonus(L, k) {
      const t = MG.CURSE_BONUS && MG.CURSE_BONUS[L.id];
      if (t && t[k] != null) return t[k];
      return NASTY[k] || 1;
    }

    startSolo(c) {
      c.holes = c.holes || this._dealHoles(c);
      const title = c.kind === 'pack' ? MG.packById(c.pack).name : c.kind === 'endless' ? 'Endless' : 'Random 9';
      this.round = { c, title, idx: 0, scores: [], curses: [], mulligans: c.mulligans, stats: { longest: 0, putts: 0 }, solo: true };
      if (!this.settings.tipsSeen) return this.practice(true);
      this._saveSolo();
      this.playHole();
    }
    resumeSolo(save) {
      this.round = { c: save.c, title: save.title, idx: save.idx, scores: save.scores, curses: save.curses || [], mulligans: save.mulligans ?? save.c.mulligans, stats: save.stats || { longest: 0, putts: 0 }, solo: true, resume: save.cur };
      this.clockOffset = save.clock || 0; this.clockBase = performance.now();
      this.playHole();
    }
    _saveSolo(cur) {
      const r = this.round;
      if (!r || !r.solo) return;
      LS.set('solo', { v: 1, c: r.c, holes: r.c.holes, title: r.title, idx: r.idx, scores: r.scores, curses: r.curses, mulligans: r.mulligans, stats: r.stats, cur: cur || null, clock: this.clock() });
    }

    /* =================== a hole =================== */
    async playHole() {
      const r = this.round, c = r.c, ref = c.holes[r.idx];
      const L = this.holeFor(ref);
      // Goofy: who gets which curse
      let curse = r.curses[r.idx];
      if (curse === undefined && c.goofy && c.goofy.holes !== 'off') {
        const fit = this._cursesFit(L).filter(k => c.goofy.allowed.includes(k));
        const R = seeded((c.seed ^ 0x5bd1e995) + r.idx * 101);
        const on = c.goofy.holes === 'all' || R() < 0.5;
        if (!on || !fit.length) curse = null;
        else if (c.goofy.who === 'random' || (c.goofy.who === 'hole' && !L.def.curse)) curse = fit[Math.floor(R() * fit.length)];
        else if (c.goofy.who === 'hole') curse = L.def.curse;
        else if (!r.resume) return this.goofyPick(L, fit);
        else curse = null;
      }
      if (this.room && this.room.curseFor) { const k = this.room.curseFor(r.idx); if (k !== undefined) curse = k; }
      r.curses[r.idx] = curse || null;
      this._startSession(L, ref, curse || null);
    }

    _startSession(L, ref, curse) {
      const r = this.round, c = r.c;
      if (this.session) this.session.leave();
      this.screen = 'play';
      const resume = r.resume; r.resume = null;
      const nextRef = c.holes[r.idx + 1];
      const theme = this.themeFor(ref);
      this.audio.setHole(L);
      const S = new MG.HoleSession(this, {
        L, theme, packTheme: theme, holeNo: r.idx + 1, holeCount: c.holes.length, par: L.par,
        stimp: c.stimp, curse, seed: c.seed + r.idx, spiralDir: (c.seed + r.idx) % 2 ? 1 : -1,
        curseBonus: curse && c.goofy.bonus !== false ? this.curseBonus(L, curse) : 0,
        railSound: (MG.THEMES[theme] || MG.THEMES.parkland).rail,
        strokeLimit: c.limit ? L.par + c.limit : 0, waterRule: c.water, gimme: c.gimme, aimGuide: c.aimGuide,
        timingStrip: c.timing && c.diff !== 'hard', shotClock: this.room ? c.shotClock : 0,
        start: resume || null, skipRead: !!resume,
        prefetch: nextRef ? () => { try { this.renderer.prefetch(this.holeFor(nextRef), this.themeFor(nextRef)); } catch (e) { /* ignore */ } } : null,
        onPutt: (shot, snap) => this._onPutt(shot, snap),
        onRest: snap => { if (r.solo) this._saveSolo(snap); if (this.room) this.room.rest(snap); },
        onStrike: shot => { this.audio.duck(); if (this.room) this.room.strike(shot); },
        onDone: (res, sess) => this._holeDone(res, sess),
        ghosts: this.room ? () => this.room.ghosts() : null,
        labels: this.room ? () => this.room.labels() : null,
        friendCups: this.room ? () => this.room.friendCups() : null,
      });
      this.session = S;
      S.enter();
    }

    _onPutt(shot, snap) {
      const r = this.round;
      if (!shot.nudge) r.stats.putts += 1;
      if (r.solo) this._saveSolo(shot.res === 'cup' ? null : snap);
      if (this.room) this.room.putt(shot, snap);
    }

    _holeDone(res, sess) {
      const r = this.round, L = sess.L;
      const rec = { strokes: res.strokes, par: L.par, bonus: res.picked ? 0 : res.bonus || 0, picked: !!res.picked, curse: sess.cfg.curse || null, id: L.id, name: L.name };
      r.scores[r.idx] = rec;
      if (res.longest) r.stats.longest = Math.max(r.stats.longest, res.longest);
      if (r.solo && r.c.kind === 'random') { const rec2 = LS.get('recent', []); const ref = r.c.holes[r.idx]; rec2.unshift(ref.pack + ':' + ref.index); LS.set('recent', rec2.slice(0, 18)); }
      if (this.room) { this.room.holeDone(r.idx, rec); return; }
      this.nextHole();
    }

    nextHole() {
      const r = this.round;
      r.idx += 1;
      if (r.c.kind === 'endless' && !r.room && r.idx >= r.c.holes.length) {
        const more = this._dealHoles(Object.assign({}, r.c, { seed: (r.c.seed + r.idx * 31337) >>> 0 }));
        r.c.holes.push(...more);
      }
      if (r.idx >= r.c.holes.length) return this.endRound();
      if (r.solo) this._saveSolo();
      this.playHole();
    }

    endRound() {
      const r = this.round;
      if (this.room) return this.room.showFinal();
      if (r.solo) {
        LS.del('solo');
        if (r.c.kind === 'pack' && r.scores.length === MG.packById(r.c.pack).holes.length && r.c.mode === 'normal') {
          const best = LS.get('best', {}), tot = r.scores.reduce((s, x) => s + x.strokes - x.bonus, 0);
          if (!best[r.c.pack] || tot < best[r.c.pack].total) { best[r.c.pack] = { total: tot, at: Date.now() }; LS.set('best', best); r.newBest = true; }
        }
      }
      this.scorecard();
    }

    quitRound() {
      if (this.session) { this.session.leave(); this.session = null; }
      if (this.room) { this.room.leave(); return; }
      this.home();
    }

    /* =================== Goofy: pick a curse =================== */
    goofyPick(L, fit) {
      const r = this.round, c = r.c;
      if (this.session) { this.session.leave(); this.session = null; }
      this.screen = 'pick';
      let sel = fit[0] || null;
      const draw = () => {
        this.ui.clear();
        const info = sel === 'surprise' ? { name: 'Surprise me', kind: 'Either', text: 'The round\'s seed picks a curse for you. In a room everyone gets the same surprise.' } : sel ? MG.CURSES[sel] : { name: 'No curse', kind: 'Straight', text: 'Play this hole as it is. No curse, no bonus.' };
        const bonus = sel && sel !== 'surprise' && c.goofy.bonus !== false ? this.curseBonus(L, sel) : 0;
        const tiles = [...CURSE_ORDER.map(k => ({ k, n: MG.CURSES[k].name, ic: IC[k], ok: fit.includes(k) })), { k: 'surprise', n: 'Surprise me', ic: IC.dice, ok: fit.length > 0 }, { k: null, n: 'No curse', ic: IC.minus, ok: true }];
        const root = this.ui.add(html`<div class="screen gpick">
          <div class="tbar"><button class="ib back" aria-label="Quit round">${raw(IC.back)}</button><h2>Hole ${r.idx + 1}: ${L.name}</h2><span class="r">Par ${L.par}</span></div>
          <div class="scroll"><div class="wrap">
            <div class="kicker">Pick your curse for this hole</div>
            <div class="gdesc" style="margin-top:12px"><div class="nm"><b>${info.name}</b><span class="pill curse">${info.kind.toUpperCase()}</span></div><p>${info.text}</p>
            ${bonus ? html`<div class="bonus">${raw(IC.check)}Hole out with it and the hole counts ${bonus} stroke${bonus > 1 ? 's' : ''} less.</div>` : ''}</div>
            <div class="grid8">${raw(tiles.map(t => `<button class="tile${t.k === sel ? ' on' : ''}" data-k="${t.k}" ${t.ok ? '' : 'disabled'}>${t.ic}${esc(t.n)}</button>`).join(''))}</div>
            <p class="note">Faded tiles do not fit this hole. Curses only go where they can be beaten.</p>
          </div></div>
          <div class="botbar"><button class="btn primary go">${raw(IC.play)}Play the hole</button></div></div>`);
        root.querySelectorAll('.tile').forEach(b => b.onclick = () => { sel = b.dataset.k === 'null' ? null : b.dataset.k; this.audio.ui('select'); draw(); });
        root.querySelector('.back').onclick = () => this.pauseMenu();
        root.querySelector('.go').onclick = () => {
          let k = sel;
          if (k === 'surprise') { const R = seeded(c.seed * 13 + r.idx); k = fit[Math.floor(R() * fit.length)]; this.ui.toast('Your surprise: ' + MG.CURSES[k].name); }
          this.audio.curse(k);
          r.curses[r.idx] = k || null;
          if (this.room) this.room.pickCurse(r.idx, k || null);
          this._startSession(L, c.holes[r.idx], k || null);
        };
      };
      draw();
    }

    /* =================== play UI around a hole =================== */
    playUI(S) {
      if (this.session !== S) return;
      const r = this.round, c = r.c, L = S.L, ph = S.phase;
      this.ui.clear();
      const holeOf = html`${r.idx + 1}<small>/${c.holes.length}</small>`;
      const curse = S.cfg.curse ? MG.CURSES[S.cfg.curse] : null;
      if (this.wide) this._side(S);
      if (ph === 'loading') {
        this.ui.add(html`<div class="center"><div class="card"><div class="kicker">Hole ${r.idx + 1} of ${c.holes.length}</div><h3>${L.name}</h3><p>Getting the green ready.</p></div></div>`);
        this.ui.add('<div class="loadbar pass"><i></i></div>');
        return;
      }
      if (ph === 'read') {
        const maxG = this._maxGrade(L);
        const head = this.ui.add(html`<div class="readhead"><div class="grow"><div class="kicker">Hole ${r.idx + 1} of ${c.holes.length}${curse ? ', ' + curse.name : ''}</div><h2>${L.name}</h2>
          <div class="facts"><div><span>PAR</span><b>${L.par}</b></div><div><span>LENGTH</span><b>${MG.fmtM(L.length)}</b></div><div><span>GREEN</span><b>${Math.round(c.stimp / 30.48)} ft</b></div><div><span>STEEPEST</span><b>${maxG}%</b></div></div></div>
          <button class="ib pz" aria-label="Menu">${raw(IC.pause)}</button></div>`);
        head.querySelector('.pz').onclick = () => this.pauseMenu();
        const sheet = this.ui.add(html`<div class="sheetb"><div class="kicker">Caddie</div><p>${L.hint || 'Read the slope, then pick your line.'}${curse ? ' ' + curse.text : ''}</p>
          <div class="legend"><span>${raw(IC.contour)}Lines every 1 cm of height</span><span>${raw(IC.arrowDown)}Arrows point downhill</span></div>
          <div class="acts"><button class="btn primary go">${raw(IC.play)}Play the hole</button></div></div>`);
        sheet.querySelector('.go').onclick = () => { this.audio.unlock(); this.audio.ui('press'); S.toAim(); };
        return;
      }
      // HUD
      const hud = this.ui.add(html`<div class="hud"><button class="ib pz" aria-label="Menu">${raw(IC.pause)}</button>
        <div class="st"><span>HOLE</span><b>${holeOf}</b></div><div class="st"><span>PAR</span><b>${L.par}</b></div>
        <div class="st"><span>STROKES</span><b class="strokes">${S.strokes}</b></div>
        ${S.shotClock ? html`<div class="st"><span>CLOCK</span><b class="clockv">${Math.ceil(S.shotLeft)}</b></div>` : ''}
        <div class="st to"><span>TO THE HOLE</span><b class="dist">${MG.fmtM(S.distToCup())}</b></div>
        <div class="tools"><button class="ib rd" aria-label="Read the green" aria-pressed="${!!S.showRead}" style="color:${S.showRead ? 'var(--accent)' : 'var(--text)'}">${raw(IC.contour)}</button></div></div>`);
      hud.querySelector('.pz').onclick = () => this.pauseMenu();
      hud.querySelector('.rd').onclick = () => { S.showRead = !S.showRead; this.audio.ui('select'); this.playUI(S); };
      const chips = [];
      if (curse) chips.push(html`<div class="chip curse">${raw(IC[S.cfg.curse])}${curse.name}${S.cfg.curseBonus ? html`<small>-${S.cfg.curseBonus}</small>` : ''}</div>`);
      if (this.room && !this.wide) chips.push(...this.room.chips());
      if (chips.length) this.ui.add(html`<div class="chips pass">${chips}</div>`);
      if (ph === 'aim' || ph === 'lagwait') {
        const P = 0;
        const pw = this.ui.add(html`<div class="power"><div class="row"><b class="pv">${Math.round(P * 100)}%</b><span class="flat">${this._flatText(S, P)}</span>
          <span class="last">${S.lastPower != null ? 'Last putt ' + Math.round(S.lastPower * 100) + '%' : ''}</span></div>
          <div class="gauge"><div class="fill" style="width:${P * 100}%"></div>${S.lastPower != null ? html`<div class="lastmark" style="left:${S.lastPower * 100}%"></div>` : ''}</div>
          ${S.cfg.timingStrip && L.movers.length ? html`<div class="trow"><span class="tl">Timing</span><span class="tval">Aim to see the gap</span></div><div class="timing"></div>` : ''}
          <div class="hint">${raw(ph === 'lagwait' ? IC.lag : IC.hand)}<span>${ph === 'lagwait' ? 'Lag ball: leaving half a second late' : this.device() === 'phone' ? 'Drag back from anywhere, let go to putt. Slide back to cancel.' : 'Drag back and let go to putt. Arrow keys and Space work too.'}</span>
          ${r.mulligans > 0 && S.before && !this.room ? html`<button class="btn mull" style="height:32px;margin-left:auto;font-size:14px;padding:0 10px">${raw(IC.undo)}Take it back (${r.mulligans})</button>` : ''}</div></div>`);
        const mb = pw.querySelector('.mull');
        if (mb) mb.onclick = () => { if (S.mulligan()) { r.mulligans -= 1; this.audio.ui('back'); this.playUI(S); } };
        this._powerEls = { v: pw.querySelector('.pv'), fill: pw.querySelector('.fill'), flat: pw.querySelector('.flat'), tv: pw.querySelector('.tval'), strip: pw.querySelector('.timing') };
      } else this._powerEls = null;
      if (ph === 'roll') this.ui.add(html`<div class="lowbar status pass"><span>${S.shot && S.shot.nudge ? 'Knocked by a moving part' : 'Rolling'}</span><span>Putt <b>${S.strokes}</b></span></div>`);
      if (ph === 'water') {
        const wname = /creek|stream|river/i.test(L.def.waterName || L.hint) ? 'creek' : 'water';
        this.ui.add(html`<div class="center"><div class="card"><div class="kicker">${raw(IC.splash)}</div><div class="pen" style="font-size:28px;font-weight:700;margin-top:4px">In the ${wname}</div>
          <p>One stroke added. ${c.water === 'drop' ? 'You drop by where it went in.' : 'You play again from where you hit. That spot is marked.'}</p></div></div>`);
      }
      if (ph === 'picked') this.ui.add(html`<div class="center"><div class="card"><div class="kicker">Stroke limit</div><h3>Picked up</h3><p>The hole counts as ${S.cfg.strokeLimit}. On to the next.</p></div></div>`);
      if (ph === 'holed') this._holedUI(S);
    }

    _flatText(S, p) {
      if (p <= 0.005) return '';
      const d = flatRoll(p, S.world.stimp);
      return 'rolls ' + MG.fmtM(d) + ' on the flat';
    }

    powerUI(S, p) {
      const E = this._powerEls;
      if (!E) return;
      E.v.textContent = Math.round(p * 100) + '%';
      E.fill.style.width = (p * 100) + '%';
      E.flat.textContent = this._flatText(S, p);
      if (E.strip) {
        const a = S.aim && S.aim.active ? (S.aim.shown || S.aim) : S.keyAim;
        const T = p > 0.02 ? S.timing(a.angle, p) : null;
        if (!T) { E.tv.textContent = p > 0.02 ? 'Does not reach the moving part' : 'Aim to see the gap'; E.strip.innerHTML = ''; }
        else {
          E.tv.textContent = 'Gets there in ' + T.arrive.toFixed(1) + ' s, ' + (T.gap ? 'gap open' : 'blocked');
          E.strip.innerHTML = T.wins.map(([a, b]) => `<i class="win" style="left:${a * 100}%;width:${(b - a) * 100}%"></i>`).join('') + `<i class="arr" style="left:${T.at * 100}%"></i>`;
        }
      }
    }

    hudTick(S) {
      const now = performance.now();
      if (this._lastTick && now - this._lastTick < 120) return;
      this._lastTick = now;
      const d = document.querySelector('.hud .dist'); if (d) d.textContent = MG.fmtM(S.distToCup());
      const st = document.querySelector('.hud .strokes'); if (st) st.textContent = S.strokes;
      const ck = document.querySelector('.hud .clockv'); if (ck) ck.textContent = Math.max(0, Math.ceil(S.shotLeft));
      if (S.phase === 'aim' && S.keyAim.on) this.powerUI(S, S.keyAim.power);
      if (this.room && this.wide) this.room.sideTick && this.room.sideTick();
    }

    _maxGrade(L) {
      const H = L.height, W = new World(L);
      let m = 0;
      for (let j = 0; j < H.ny; j += 3) for (let i = 0; i < H.nx; i += 3) {
        const x = H.x0 + i * H.step, y = H.y0 + j * H.step;
        if (!pointInPoly(x, y, L.boundary)) continue;
        const k = j * H.nx + i, g = Math.hypot(H.gx[k], H.gy[k]);
        if (g > m && !W.isWater(x, y)) m = g;
      }
      return Math.round(m * 100);
    }

    _holedUI(S) {
      const r = this.round, L = S.L, pace = S.pace, picked = false;
      const strokes = S.strokes, bonus = S.cfg.curse && S.cfg.curseBonus ? S.cfg.curseBonus : 0;
      const name = S.cfg.practice ? 'In the hole' : MG.scoreName(strokes, L.par);
      if (pace && !S.cfg.practice) {
        const v = pace.speed / 100, cap = 1.6;
        const pct = clamp(v / 2.4, 0, 1) * 100;
        const verdict = v < 0.35 ? 'Died in at the front edge.' : v < 0.9 ? 'Perfect pace. Would have stopped just past the hole.' : v < 1.3 ? 'Firm. It hit the back of the cup and dropped.' : 'Very firm. Any further off centre and it lips out.';
        this.ui.add(html`<div class="pace"><div class="kicker">${raw(IC.target)}Pace at the hole</div><div class="big"><b>${v.toFixed(2)}<small>m/s</small></b><em>${name}${bonus ? ', -' + bonus + ' curse' : ''}</em></div>
          <div class="scale"><div class="bar"><i style="width:15%;background:#3f5a42"></i><i style="width:38%;background:#6f9a62"></i><i style="width:13%;background:#a7a35a"></i><i style="width:34%;background:#7a4434"></i></div>
          <div class="mk" style="left:${pct}%"></div><span class="tk" style="left:15%">0.35</span><span class="tk" style="left:53%">1.3</span><span class="tk" style="left:${cap / 2.4 * 100}%">${cap} m/s</span></div><p>${verdict}</p></div>`);
      } else {
        this.ui.add(html`<div class="center"><div class="card"><div class="kicker">Hole ${r.idx + 1}</div><h3>${name}</h3><p>${strokes} stroke${strokes > 1 ? 's' : ''} on a par ${L.par}${bonus ? ', minus ' + bonus + ' for the curse' : ''}.</p></div></div>`);
      }
      this.audio.holed(strokes - bonus - L.par, strokes === 1);
      if (pace) S.marks.push({ type: 'rim', angle: pace.angle, cx: pace.cx, cy: pace.cy });
    }

    _side(S) {
      const r = this.round, c = r.c, L = S.L;
      const tot = r.scores.reduce((s, x) => s + (x ? x.strokes - x.bonus : 0), 0), par = r.scores.reduce((s, x) => s + (x ? x.par : 0), 0);
      const side = this.ui.add(html`<div class="side"><div class="kicker">${r.title}</div>
        <div class="minihead"><b>Hole ${r.idx + 1}: ${L.name}</b><span class="kicker">PAR ${L.par}</span></div>
        <p class="note" style="margin-top:6px">${L.hint}</p>
        <div class="minihead"><b>${this.room ? 'Players' : 'Your round'}</b><span class="kicker">${r.scores.filter(Boolean).length} of ${c.holes.length} holes</span></div>
        <div class="plist"></div>
        <div class="keys">Drag back to putt. Arrow keys aim and set power, Space putts. R shows the slopes, C recentres, Esc opens the menu. Two fingers or the mouse wheel look around.</div></div>`);
      const list = side.querySelector('.plist');
      if (this.room) this.room.sideList(list);
      else list.innerHTML = String(html`<div class="prow"><i class="dot" style="background:#fff"></i><span class="t"><b>${this.settings.name || 'You'}</b><small>Strokes this hole: ${S.strokes}</small></span><span class="sc">${par ? MG.relPar(tot - par) : 'E'}</span></div>`);
    }

    pauseMenu() {
      const S = this.session, r = this.round;
      const rows = [
        { icon: 'play', title: 'Back to the hole', primary: true, on: () => {} },
      ];
      if (S && S.phase !== 'read') rows.push({ icon: 'contour', title: 'Read the hole', sub: 'Contours, slopes and the caddie note', on: () => S.toRead() });
      rows.push({ icon: this.settings.muted ? 'mute' : 'sound', title: this.settings.muted ? 'Sound is off' : 'Sound is on', sub: 'Tap to switch', keep: true, chev: false, on: b => { this.settings.muted = !this.settings.muted; this.saveSettings(); this.audio.apply(this.settings); b.querySelector('b').textContent = this.settings.muted ? 'Sound is off' : 'Sound is on'; } });
      rows.push({ icon: 'help', title: 'How to play', on: () => this.howTo() });
      rows.push({ icon: 'sliders', title: 'Settings', on: () => this.settingsScreen(true) });
      if (this.room) {
        rows.push(...this.room.menuRows());
      } else if (r) {
        rows.push({ icon: 'door', title: 'Save and quit', sub: 'Pick it up later from the course map', on: () => { if (S && S.phase === 'aim') this._saveSolo(S.snapshot()); this.quitRound(); } });
      }
      this.ui.menu('Paused', rows);
    }

    howTo() {
      this.ui.menu('How to play', [
        { icon: 'hand', title: 'Drag back, let go', sub: 'Pull back from anywhere on the screen. The further you pull, the harder the putt. Slide back to where you started to cancel.', chev: false, on: () => {} },
        { icon: 'contour', title: 'Read the slope', sub: 'Each line is 1 cm of height. Arrows point downhill. The ball curls towards them and slows going up.', chev: false, on: () => {} },
        { icon: 'target', title: 'Pace matters', sub: 'A ball dies in under about 1.3 m/s. Faster, it lips out or jumps the hole.', chev: false, on: () => {} },
        { icon: 'splash', title: 'Water costs a stroke', sub: 'Then you play again from where you hit.', chev: false, on: () => {} },
        { icon: 'flag', title: 'Stroke limit', sub: 'You pick up at par plus four, so no hole drags on.', chev: false, on: () => {} },
      ]);
    }

    /* =================== practice green, first time =================== */
    practice(thenRound) {
      const L = MG.hole('practice', 0);
      if (this.session) this.session.leave();
      this.screen = 'play';
      const tips = [
        ['Drag back to putt', 'Put a finger anywhere, pull back away from the hole and let go. The further you pull, the harder the putt.'],
        ['Slide back to cancel', 'Changed your mind? Slide back to where you started before you let go.'],
        ['Two fingers to look', 'Pinch and drag with two fingers to look around the green. On a laptop, use the mouse wheel.'],
      ];
      let tip = 0;
      const keep = this.round;
      this.round = { c: this._config({ kind: 'practice', holes: [{ pack: 'practice', index: 0 }] }), title: 'Practice green', idx: 0, scores: [], curses: [], mulligans: 0, stats: { longest: 0, putts: 0 }, solo: false, practice: true };
      const finish = () => {
        this.settings.tipsSeen = true; this.saveSettings();
        if (this.session) this.session.leave();
        this.session = null;
        this.round = keep;
        if (thenRound && keep) { this._saveSolo(); this.playHole(); } else this.home();
      };
      const S = new MG.HoleSession(this, {
        L, theme: 'parkland', packTheme: 'parkland', holeNo: 1, holeCount: 1, par: L.par, stimp: 244, practice: true, aimGuide: true, skipRead: true,
        onPutt: () => {}, onRest: () => {},
        onDone: () => {},
      });
      this.session = S;
      const origUI = this.playUI.bind(this);
      this.playUI = (sess) => {
        origUI(sess);
        if (sess !== this.session || !sess.cfg.practice) return;
        const t = tips[tip];
        const el = this.ui.add(html`<div class="tip"><span class="n">${tip + 1}</span><div><b>${t[0]}</b><p>${t[1]}</p>
          <div style="display:flex;gap:8px;margin-top:10px"><button class="btn nx" style="height:38px;font-size:15px">${tip < 2 ? 'Next tip' : 'Start the round'}</button><button class="btn sk" style="height:38px;font-size:15px">Skip</button></div></div></div>`);
        el.querySelector('.nx').onclick = () => { if (tip < 2) { tip++; this.playUI(sess); } else { this.playUI = origUI; finish(); } };
        el.querySelector('.sk').onclick = () => { this.playUI = origUI; finish(); };
      };
      S.enter();
    }

    /* =================== scorecard =================== */
    scorecard(roomData) {
      if (this.session) { this.session.leave(); this.session = null; }
      this.screen = 'score';
      const r = this.round, c = r.c;
      const players = roomData ? roomData.players : [{ name: this.settings.name || 'You', color: '#ffffff', scores: r.scores, me: true }];
      const pars = c.holes.map((ref, i) => (r.scores[i] ? r.scores[i].par : this.holeFor(ref).par));
      const tot = p => p.scores.reduce((s, x) => s + (x ? x.strokes - (x.bonus || 0) : 0), 0);
      const played = p => p.scores.filter(Boolean).length;
      const parPlayed = p => p.scores.reduce((s, x, i) => s + (x ? pars[i] : 0), 0);
      const ranked = players.slice().sort((a, b) => (tot(a) - parPlayed(a)) - (tot(b) - parPlayed(b)));
      const n = c.holes.length, show = Math.min(n, 9);
      const chunks = [];
      for (let s = 0; s < n; s += 9) chunks.push([s, Math.min(n, s + 9)]);
      const cell = (x, par) => !x ? '<span class="s x">-</span>' : `<span class="s${x.strokes - x.bonus < par ? ' u' : x.strokes - x.bonus > par ? ' o' : ''}">${x.picked ? x.strokes + '*' : x.strokes - x.bonus}</span>`;
      const tables = chunks.map(([a, b]) => `<table class="card"><tr><th class="nm">HOLE</th>${pars.slice(a, b).map((_, i) => `<th>${a + i + 1}</th>`).join('')}<th class="tt">TOT</th></tr>
        <tr class="par"><td class="nm">Par</td>${pars.slice(a, b).map(p => `<td>${p}</td>`).join('')}<td class="tt">${pars.slice(a, b).reduce((s, x) => s + x, 0)}</td></tr>
        ${ranked.map(p => `<tr class="pl"><td class="nm" style="color:${p.color}">${esc(p.name)}</td>${pars.slice(a, b).map((par, i) => `<td>${cell(p.scores[a + i], par)}</td>`).join('')}<td class="tt">${p.scores.slice(a, b).reduce((s, x) => s + (x ? x.strokes - (x.bonus || 0) : 0), 0)}</td></tr>`).join('')}</table>`).join('');
      const me = players.find(p => p.me) || players[0];
      const best = me.scores.reduce((bi, x, i) => (x && (bi < 0 || (x.strokes - x.bonus - pars[i]) < (me.scores[bi].strokes - me.scores[bi].bonus - pars[bi])) ? i : bi), -1);
      this.ui.clear();
      const root = this.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back tohome" aria-label="Course map">${raw(IC.back)}</button><h2>${r.title}</h2><span class="r">${roomData ? 'Room ' + roomData.code : r.newBest ? 'New best' : ''}</span></div>
        <div class="scroll"><div class="wrap">
          <div class="kicker">${roomData && roomData.still && roomData.still.length ? 'Still playing: ' + roomData.still.join(', ') : 'End of the round'}</div>
          ${raw(ranked.map((p, i) => `<div class="rank"><span class="n">${i + 1}</span><i class="dot" style="background:${p.color}"></i><b>${esc(p.name)}${p.me && p.name.toLowerCase() !== 'you' ? ' <small>you</small>' : ''}${played(p) < n ? ` <small>${played(p)} of ${n} holes</small>` : ''}</b><span class="tot">${tot(p)}</span><span class="rel">${MG.relPar(tot(p) - parPlayed(p))}</span></div>`).join(''))}
          <div class="cardwrap">${raw(tables)}</div>
          <div class="cardkey"><span><i class="c"></i>Under par</span><span><i class="q"></i>Over par</span><span>* picked up</span></div>
          <div class="stats3"><div><b>${r.stats.putts}</b><small>putts</small></div><div><b>${MG.fmtM(r.stats.longest || 0)}</b><small>longest putt holed</small></div><div><b>${best >= 0 ? best + 1 : '-'}</b><small>best hole${best >= 0 ? ', ' + esc(me.scores[best].name) : ''}</small></div></div>
        </div></div>
        <div class="botbar"><button class="btn home2">Course map</button><button class="btn primary again">${raw(IC.again)}${roomData ? 'Rematch' : 'Play again'}</button></div></div>`);
      root.querySelector('.tohome').onclick = () => (this.room ? this.room.leave() : this.home());
      root.querySelector('.home2').onclick = () => (this.room ? this.room.leave() : this.home());
      root.querySelector('.again').onclick = () => {
        this.audio.ui('press');
        if (this.room) return this.room.rematch();
        const c2 = Object.assign({}, c, { holes: c.holes.slice() });
        this.startSolo(c2);
      };
      this.audio.setScreen('menu');
      if (!roomData || !roomData.quiet) this.audio.applause(me && tot(me) - parPlayed(me) < 0 ? 'big' : 'small');
    }

    /* =================== settings =================== */
    settingsScreen(fromGame) {
      const s = this.settings;
      const prevScreen = this.screen;
      this.ui.clear();
      const seg = (key, opts) => `<div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      const vol = [[0, 'Off'], [0.35, 'Low'], [0.7, 'Mid'], [1, 'High']];
      const root = this.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Back">${raw(IC.back)}</button><h2>Settings</h2></div>
        <div class="scroll"><div class="wrap">
          <div class="kicker grp">You</div>
          <div class="set"><span>Name<small>What friends see in rooms</small></span><input class="field nm" maxlength="16" placeholder="Your name" value="${s.name}"></div>
          <div class="kicker grp">Sound</div>
          <div class="set"><span>Music<small>Each course has its own</small></span>${raw(seg('music', vol))}</div>
          <div class="set"><span>Ambience<small>Birds, waves, wind, water</small></span>${raw(seg('ambience', vol))}</div>
          <div class="set"><span>Effects<small>Putts, rails, the cup</small></span>${raw(seg('effects', vol))}</div>
          <div class="kicker grp">Play</div>
          <div class="set"><span>Aim guide<small>Dotted line through the first bounce</small></span><button class="tog ag ${s.aimGuide ? 'on' : ''}" aria-pressed="${s.aimGuide}" aria-label="Aim guide"></button></div>
          <div class="set"><span>Friends' ghosts<small>In rooms</small></span>${raw(seg('ghosts', [['all', 'All'], ['leader', 'Leader'], ['none', 'None']]))}</div>
          <div class="set"><span>Reduced motion<small>No slow motion at the cup, calmer camera</small></span><button class="tog rm ${this.reducedMotion ? 'on' : ''}" aria-pressed="${this.reducedMotion}" aria-label="Reduced motion"></button></div>
          <div class="set"><span>Practice green<small>The three tips again</small></span><button class="btn pr" style="height:36px;font-size:15px">Open</button></div>
          <p class="note">Mini Golf keeps your name, settings and saved round on this device only. Rooms send your name, colour and putts to the room's server so friends can see them.</p>
        </div></div></div>`);
      root.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => {
        const k = g.dataset.k, v = b.dataset.v;
        s[k] = isNaN(+v) ? v : +v; this.saveSettings(); this.audio.apply(s); this.audio.ui('select');
        g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      }));
      root.querySelector('.ag').onclick = e => { s.aimGuide = !s.aimGuide; this.saveSettings(); e.currentTarget.classList.toggle('on', s.aimGuide); if (this.round) this.round.c.aimGuide = s.aimGuide; if (this.session) this.session.cfg.aimGuide = s.aimGuide; };
      root.querySelector('.rm').onclick = e => { s.reducedMotion = !this.reducedMotion; this.saveSettings(); e.currentTarget.classList.toggle('on', s.reducedMotion); };
      const nm = root.querySelector('.nm');
      nm.onchange = () => { s.name = MG.cleanName(nm.value); nm.value = s.name; this.saveSettings(); if (this.room) this.room.rename(s.name); };
      root.querySelector('.pr').onclick = () => { if (this.session) { this.session.leave(); this.session = null; } this.round = null; this.practice(false); };
      root.querySelector('.back').onclick = () => {
        if (fromGame && this.session) { this.session.phase === 'loading' ? this.session.enter() : this.playUI(this.session); }
        else if (this.screen === 'lobby' && this.room) this.room.lobby();
        else this.home();
      };
    }

    /* =================== custom round =================== */
    customScreen(base, forRoom) {
      const c = this._config(Object.assign({ mode: 'normal' }, LS.get('custom', {}), base));
      if (base.kind) c.kind = base.kind;
      if (base.pack) c.pack = base.pack;
      const packs = this.packs();
      this.ui.clear();
      const draw = () => {
        const segv = (key, opts, val, sub) => `<div class="set"><span>${sub[0]}${sub[1] ? `<small>${sub[1]}</small>` : ''}</span><div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
        const g = c.goofy;
        this.ui.clear();
        const root = this.ui.add(html`<div class="screen"><div class="tbar"><button class="ib back" aria-label="Back">${raw(IC.back)}</button><h2>${forRoom ? 'Room settings' : 'Custom round'}</h2></div>
          <div class="scroll"><div class="wrap">
            <div class="kicker grp">Holes</div>
            ${raw(segv('kind', [['pack', 'One course'], ['random', 'Random'], ['endless', 'Endless']], c.kind, ['Holes from']))}
            ${raw(c.kind === 'pack' ? segv('pack', packs.map(p => [p.id, p.name.split(' ')[0]]), c.pack, ['Course']) : '')}
            ${raw(c.kind === 'random' ? `<div class="set"><span>Courses to deal from<small>Random deals one hole per slot</small></span></div><div class="packticks">${packs.map(p => `<button data-p="${p.id}" class="${c.packs.includes(p.id) ? 'on' : ''}">${esc(p.name)}</button>`).join('')}</div>` : '')}
            ${raw(c.kind !== 'pack' ? segv('holesN', [[3, '3'], [6, '6'], [9, '9'], [18, '18']], c.holesN, ['Number of holes']) : '')}
            ${raw(c.kind === 'endless' ? segv('diff', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], c.diff, ['Difficulty']) + segv('length', [['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']], c.length, ['Hole length']) + segv('slopes', [['gentle', 'Gentle'], ['medium', 'Medium'], ['wild', 'Wild']], c.slopes, ['Slopes']) + segv('kinds', [['mini', 'Mini golf'], ['green', 'Greens'], ['both', 'Both']], c.kinds, ['Hole type']) + segv('mechanics', [[true, 'On'], [false, 'Off']], c.mechanics, ['Moving parts']) : '')}
            ${raw(c.kind !== 'pack' ? `<div class="set"><span>Seed<small>Same seed, same holes. Leave empty for new ones.</small></span><input class="field seed" inputmode="numeric" maxlength="9" placeholder="Any number" value="${c.seedTyped ? c.seed : ''}"></div>` : '')}
            <div class="kicker grp">Rules</div>
            ${raw(segv('stimp', SPEEDS.map(x => [x.cm, x.ft + ' ft']), c.stimp, ['Green speed', 'Higher is faster']))}
            ${raw(segv('limit', [[2, 'Par +2'], [4, 'Par +4'], [0, 'None']], c.limit, ['Stroke limit', 'Pick up when you reach it']))}
            ${raw(segv('water', [['replay', 'Replay'], ['drop', 'Drop']], c.water, ['Water', 'Always one stroke. Replay from where you hit, or drop where it went in.']))}
            ${raw(segv('gimme', [[0, 'Off'], [30, '30 cm'], [60, '60 cm']], c.gimme, ['Gimme', 'Short ones count as holed, plus one stroke']))}
            ${raw(!forRoom ? segv('mulligans', [[0, '0'], [1, '1'], [2, '2'], [3, '3']], c.mulligans, ['Take-backs per round']) : '')}
            ${raw(segv('aimGuide', [[true, 'On'], [false, 'Off']], c.aimGuide, ['Aim guide']))}
            ${raw(forRoom ? segv('shotClock', [[0, 'Off'], [30, '30 s'], [15, '15 s']], c.shotClock, ['Shot clock', 'Running out adds a stroke']) + segv('pace', [['together', 'Together'], ['free', 'Free']], c.pace, ['Pace', 'Together waits for everyone on each hole']) : '')}
            <div class="kicker grp">Goofy</div>
            ${raw(segv('gholes', [['off', 'Off'], ['some', 'Some holes'], ['all', 'Every hole']], g.holes, ['Curses']))}
            ${raw(g.holes !== 'off' ? segv('gwho', [['pick', 'You pick'], ['random', 'Random'], ['hole', 'The hole']], g.who, ['Who hands them out']) + `<div class="packticks">${CURSE_ORDER.map(k => `<button data-cu="${k}" class="${g.allowed.includes(k) ? 'on' : ''}">${MG.CURSES[k].name}</button>`).join('')}</div>` + segv('gbonus', [[true, 'On'], [false, 'Off']], g.bonus, ['Curse bonus', 'Hole out cursed, win strokes back']) : '')}
          </div></div>
          <div class="botbar"><button class="btn primary go">${raw(forRoom ? IC.check : IC.play)}${forRoom ? 'Use these settings' : 'Start the round'}</button></div></div>`);
        root.querySelectorAll('.seg').forEach(gr => gr.querySelectorAll('button').forEach(b => b.onclick = () => {
          const k = gr.dataset.k; let v = b.dataset.v;
          v = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
          if (k === 'gholes') c.goofy.holes = v; else if (k === 'gwho') c.goofy.who = v; else if (k === 'gbonus') c.goofy.bonus = v; else c[k] = v;
          this.audio.ui('select'); draw();
        }));
        root.querySelectorAll('.packticks button[data-p]').forEach(b => b.onclick = () => {
          const id = b.dataset.p; c.packs = c.packs.includes(id) ? c.packs.filter(x => x !== id) : [...c.packs, id];
          if (!c.packs.length) c.packs = [id];
          draw();
        });
        root.querySelectorAll('.packticks button[data-cu]').forEach(b => b.onclick = () => {
          const id = b.dataset.cu; c.goofy.allowed = c.goofy.allowed.includes(id) ? c.goofy.allowed.filter(x => x !== id) : [...c.goofy.allowed, id];
          if (!c.goofy.allowed.length) c.goofy.allowed = [id];
          draw();
        });
        const sd = root.querySelector('.seed');
        if (sd) sd.onchange = () => { const v = parseInt(sd.value.replace(/\D/g, ''), 10); if (v >= 0) { c.seed = v; c.seedTyped = true; } else { c.seedTyped = false; } };
        root.querySelector('.back').onclick = () => (forRoom ? forRoom(null) : this.home());
        root.querySelector('.go').onclick = () => {
          this.audio.unlock(); this.audio.ui('press');
          c.mode = c.goofy.holes === 'off' ? 'normal' : 'goofy';
          if (!c.seedTyped) c.seed = (Math.random() * 1e9) | 0;
          LS.set('custom', { kind: c.kind, packs: c.packs, holesN: c.holesN, diff: c.diff, length: c.length, slopes: c.slopes, kinds: c.kinds, mechanics: c.mechanics, stimp: c.stimp, limit: c.limit, water: c.water, gimme: c.gimme, mulligans: c.mulligans, aimGuide: c.aimGuide, goofy: c.goofy, shotClock: c.shotClock, pace: c.pace });
          if (forRoom) return forRoom(c);
          this.startSolo(c);
        };
      };
      draw();
    }

    /* =================== rooms (see net.js) =================== */
    roomCreate(P) { MG.Room.create(this, P); }
    joinScreen(code) { MG.Room.joinScreen(this, code); }
  }

  MG.cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  MG.App = App;
})();

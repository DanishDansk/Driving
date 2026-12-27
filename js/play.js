/*
 * Mini Golf, play.js: one hole being played.
 *
 * Phases: read (look at the hole) -> aim (drag back, let go) -> roll -> aim ... -> holed.
 * The physics runs at a fixed step on the course clock, so a putt comes out the same
 * on every device. Slow motion at the cup only changes how fast we show it.
 */
'use strict';

(() => {
  const MG = window.MG;
  const { html, raw, IC } = MG;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const DT = PHYS.DT;
  // what a moving part sounds like when it hits the ball, by its look
  const MOVER_SND = { ducks: 'duck', shoji: 'paper', sled: 'wood', bamboo: 'bamboo', carousel: 'carousel',
    ghost: 'ghost', drone: 'drone', rover: 'metal', airlock: 'metal', fan: 'metal', crab: 'crab', cart: 'metal',
    dragon: 'dragon', canoe: 'canoe', boulder: 'boulder', stonedoor: 'stone', skyrock: 'rock', train: 'train', jelly: 'jelly' };

  const CURSES = {
    lag: { name: 'Lag ball', kind: 'Ball', text: 'Always a beat behind you. The aim line trails your finger by half a second, and the putt goes where the line is when you let go.' },
    spiral: { name: 'Spiral ball', kind: 'Ball', text: 'Curls harder as it slows down, so every putt ends in a spiral. Aim wide and let it curl back.' },
    rocket: { name: 'Rocket ball', kind: 'Ball', text: 'Slopes push it three times harder. Downhill putts run away, uphill ones come back to you.' },
    echo: { name: 'Echo ball', kind: 'Ball', text: 'From your second putt on, your last putt replays as a solid echo when you hit. It can knock your ball away, or in.' },
    shy: { name: 'Shy hole', kind: 'Hole', text: 'When a ball comes within 40 cm, the cup slides away along its groove, then creeps back once the ball stops.' },
    wander: { name: 'Wandering hole', kind: 'Hole', text: 'The cup wanders the green by itself, pausing and turning. Putt to where it will be.' },
    hungry: { name: 'Hungry hole', kind: 'Hole', text: 'Only eats fast balls. Anything reaching the rim under 1 m/s gets spat back out. Slam it in.' },
    decoy: { name: 'Decoy holes', kind: 'Hole', text: 'Three cups, one real. A fake spits the ball back out at the speed it came in.' },
  };
  MG.CURSES = CURSES;

  class HoleSession {
    constructor(app, cfg) {
      this.app = app;
      this.cfg = cfg;
      this.R = app.renderer;
      this.L = cfg.L;
      this.world = new World(this.L, { stimp: cfg.stimp, curse: cfg.curse, seed: cfg.seed, spiralDir: cfg.spiralDir });
      const st = cfg.start || {};
      this.ball = this.world.makeBall(st.x ?? this.L.tee[0], st.y ?? this.L.tee[1]);
      this.world.watch = [this.ball];
      this.strokes = st.strokes || 0;
      this.putts = st.putts ? st.putts.slice() : [];       // this hole: { from, angle, power, t0, res, to }
      this.phase = 'loading';
      this.trail = null;
      this.lastPower = st.lastPower ?? null;
      this.aim = null;
      this.keyAim = { angle: this._angleToCup(), power: 0.4, on: false };
      this.pointers = new Map();
      this.manualCam = false;
      this.marks = [];
      this.slow = 0; this.slowUsed = false;
      this.history = [];
      this.clockStart = performance.now();
      this.shotClock = cfg.shotClock || 0;
      this.shotLeft = this.shotClock;
      this.done = false;
      this.stats = { longestHoled: 0 };
    }

    /* ---------- lifecycle ---------- */
    async enter() {
      const R = this.R;
      this.app.audio.setPack(this.cfg.packTheme);
      this.phase = 'loading';
      this._ui();
      R.L = this.L; R.layer = null;
      R.fitHole(this._pads(true), true);
      const job = R.setHole(this.L, this.cfg.theme);
      if (this.cfg.prefetch) setTimeout(() => this.cfg.prefetch(), 1200);
      try { await job; } catch (e) { console.error(e); }
      if (this.done) return;
      if (this.cfg.skipRead) this.toAim(); else this.toRead();
    }
    leave() { this.done = true; this._unbind(); this.app.audio.roll(0); }

    _pads(read) {
      const app = this.app, wide = app.wide;
      if (app.land) return { top: (read ? 110 : 52) + app.safeTop, bottom: (read ? 96 : 14) + app.safeBottom, side: 16, right: read ? 0 : app.landW };
      return { top: (read ? 150 : 66) + app.safeTop, bottom: (read ? 190 : 140) + app.safeBottom, side: 16, right: wide ? app.sideW : 0 };
    }

    toRead() {
      this.phase = 'read';
      this.readAlpha = 1;
      this.R.fitHole(this._pads(true));
      this._ui();
    }

    toAim() {
      this.phase = 'aim';
      this.manualCam = false;
      this.shotLeft = this.shotClock;
      this._frameAim();
      this._ui();
      this._bind();
    }

    /* ---------- the clock ---------- */
    clock() { return this.app.clock(); }

    /* ---------- per frame ---------- */
    update(dt, now) {
      const w = this.world;
      if (this.phase === 'roll') this._roll(dt);
      else {
        // between putts the course keeps moving
        const t = this.clock();
        const step = clamp(t - w.t, 0, 0.25);
        if (step > 0) {
          const n = Math.ceil(step / DT);
          for (let i = 0; i < n; i++) {
            w.advance(step / n);
            if ((this.phase === 'aim' || this.phase === 'lagwait') && w.idle(this.ball, step / n, null)) { this._knocked(); break; }
          }
        }
        if (Math.abs(t - w.t) > 1) w.t = t;
      }
      this._spin(dt);
      if (this.phase === 'aim' && this.shotClock) this._shotClock(dt);
      if (this.lagPending && performance.now() >= this.lagPending.at) { const p = this.lagPending; this.lagPending = null; this._launch(p.angle, p.power); }
      if (this.phase === 'aim') this._updateAimLag(now);
      this._vents();
      this._waves();
      this._gusts();
      this.R.step(dt, this.phase === 'roll' ? 4.5 : 5);
      this.R.draw(this._scene(now));
      this._hudTick();
    }

    // each puff of a steam vent hisses: you can time it by ear
    _vents() {
      const w = this.world, b = this.ball;
      if (!w.vents || !w.vents.length) return;
      for (const z of w.vents) {
        const on = World.ventPower(z, w.t) > 0;
        if (on && !z._hiss) {
          const c = z.circle, d = Math.hypot(c.x - b.x, c.y - b.y);
          this.app.audio.steam(clamp(0.85 - d / 1100, 0.2, 0.7), clamp((c.x - b.x) / 500, -0.7, 0.7));
        }
        z._hiss = on;
      }
    }

    // each gust of wind, or each spurt of a temple water jet, can be heard as it starts
    _gusts() {
      const w = this.world, b = this.ball;
      if (!w.gusts || !w.gusts.length) return;
      for (const z of w.gusts) {
        const on = World.gustPower(z, w.t) > 0;
        if (on && !z._blow) {
          const c = z.mid || (z.mid = { x: (z.bbox.minx + z.bbox.maxx) / 2, y: (z.bbox.miny + z.bbox.maxy) / 2 });
          const d = Math.hypot(c.x - b.x, c.y - b.y);
          this.app.audio.gust(z.look === 'jet' ? 'jet' : 'wind', clamp(0.75 - d / 1300, 0.15, 0.6), clamp((c.x - b.x) / 600, -0.7, 0.7));
        }
        z._blow = on;
      }
    }

    // each wave on the beach can be heard rolling in, nearer ones louder
    _waves() {
      const w = this.world, b = this.ball;
      if (!w.surfs || !w.surfs.length) return;
      for (const z of w.surfs) {
        const up = World.surfState(z, w.t).f > 0;
        if (up && !z._wash) {
          const c = z.mid || (z.mid = { x: (z.bbox.minx + z.bbox.maxx) / 2, y: (z.bbox.miny + z.bbox.maxy) / 2 });
          const d = Math.hypot(c.x - b.x, c.y - b.y);
          this.app.audio.wave(clamp(0.6 - d / 1600, 0.12, 0.5), clamp((c.x - b.x) / 600, -0.7, 0.7));
        }
        z._wash = up;
      }
    }

    // The ball's printed mark and dimples turn with its real spin (w is the rim speed, so angle = w * dt / radius).
    _spin(dt) {
      const b = this.ball, m = this.rot || (this.rot = [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const sp = Math.hypot(b.wx, b.wy);
      if (sp < 0.5 || !(dt > 0)) return;
      const a = Math.min(sp * dt / 2.1335, 1.2), ax = -b.wy / sp, ay = b.wx / sp;   // axis lies flat, square to the roll
      const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
      const r = [t * ax * ax + c, t * ax * ay, s * ay, t * ax * ay, t * ay * ay + c, -s * ax, -s * ay, s * ax, c];
      this.rot = [
        r[0] * m[0] + r[1] * m[3] + r[2] * m[6], r[0] * m[1] + r[1] * m[4] + r[2] * m[7], r[0] * m[2] + r[1] * m[5] + r[2] * m[8],
        r[3] * m[0] + r[4] * m[3] + r[5] * m[6], r[3] * m[1] + r[4] * m[4] + r[5] * m[7], r[3] * m[2] + r[4] * m[5] + r[5] * m[8],
        r[6] * m[0] + r[7] * m[3] + r[8] * m[6], r[6] * m[1] + r[7] * m[4] + r[8] * m[7], r[6] * m[2] + r[7] * m[5] + r[8] * m[8],
      ];
    }

    _scene(now) {
      const w = this.world, A = this._aimState();
      const S = {
        world: w, now, holeNo: this.cfg.holeNo,
        balls: [], ghosts: this.cfg.ghosts ? this.cfg.ghosts() : [],
        trails: [], marks: this.marks.slice(),
        read: this.phase === 'read' || this.showRead, readAlpha: this.phase === 'read' ? 1 : 0.85,
        slopeMul: w.slopeMul, showWander: true,
        gradeAt: this.phase === 'read' ? this._gradeSpots() : null,
        friendCups: this.cfg.friendCups ? this.cfg.friendCups() : null,
        labels: this.cfg.labels ? this.cfg.labels() : null,
      };
      if (this.trail && this.trail.length > 1) S.trails.push({ pts: this.trail, color: '#ffffff', alpha: 0.35 });
      if (this.echo) S.balls.push({ x: this.echo.x, y: this.echo.y, z: this.echo.z, alpha: 0.6 });
      if (this.phase !== 'holed' || this.ball.z > -8) S.balls.push({ x: this.ball.x, y: this.ball.y, z: this.ball.z, ring: '#ffffff', rot: this.rot });
      if (A) S.aim = A;
      if (this.phase === 'aim' && this.cfg.curse === 'echo' && this.putts.length) {
        const p = this.putts[this.putts.length - 1];
        S.marks.push({ type: 'echo', x: p.from[0], y: p.from[1] });
      }
      if (this.phase === 'aim' || this.phase === 'roll') {
        const cup = w.cup;
        S.edgeMarker = { x: cup.x, y: cup.y, top: 66 + this.app.safeTop, bottom: 150 + this.app.safeBottom, label: MG.fmtM(Math.hypot(cup.x - this.ball.x, cup.y - this.ball.y)) };
      }
      return S;
    }

    _gradeSpots() {
      if (this._gs) return this._gs;
      const L = this.L, out = [];
      // the grade near the cup, halfway, and near the tee
      const pts = [[L.cup[0], L.cup[1] + 18], [(L.cup[0] + L.tee[0]) / 2, (L.cup[1] + L.tee[1]) / 2], [L.tee[0], L.tee[1] - 40]];
      for (const p of pts) if (this.world.isOpen(p[0], p[1])) out.push(p);
      this._gs = out;
      return out;
    }

    /* ---------- aiming ---------- */
    _angleToCup() { return Math.atan2(this.L.cup[1] - (this.ball ? this.ball.y : this.L.tee[1]), this.L.cup[0] - (this.ball ? this.ball.x : this.L.tee[0])); }

    _aimState() {
      if (this.phase !== 'aim' && this.phase !== 'lagwait') return null;
      let angle, power, drag = null, cancel = false;
      if (this.aim && this.aim.active) {
        ({ angle, power } = this.aim.shown || this.aim);
        drag = this.aim.cur; cancel = this.aim.cancel;
      } else if (this.keyAim.on) { angle = this.keyAim.angle; power = this.keyAim.power; }
      else if (this.lagPending) { angle = this.lagPending.angle; power = this.lagPending.power; }
      else return null;
      const A = { x: this.ball.x, y: this.ball.y, angle, power, drag, cancel };
      if (this.cfg.curse === 'lag' && this.aim && this.aim.active) A.ghostAngle = this.aim.angle;
      if (this.cfg.aimGuide && power > 0.02) {
        const key = angle.toFixed(4) + power.toFixed(3) + this.ball.x.toFixed(1);
        if (key !== this._gkey) {
          this._gkey = key;
          const len = Math.min(flatRoll(power, this.world.stimp, 1, this.world.g), 900);
          this._guide = this.world.preview(this.ball.x, this.ball.y, angle, shotSpeed(power), len, 1).pts;
        }
        A.guide = this._guide;
      }
      return A;
    }

    _updateAimLag(now) {
      if (!this.aim || !this.aim.active) return;
      if (this.cfg.curse !== 'lag') { this.aim.shown = null; return; }
      this.history.push({ t: now, angle: this.aim.angle, power: this.aim.power });
      while (this.history.length > 2 && this.history[1].t <= now - 500) this.history.shift();
      const h = this.history[0];
      this.aim.shown = (h && h.t <= now - 500) ? { angle: h.angle, power: h.power } : { angle: this.history[0].angle, power: 0 };
    }

    _bind() {
      if (this._bound) return;
      this._bound = true;
      const cv = this.R.cv;
      this._pd = e => this._down(e); this._pm = e => this._move(e); this._pu = e => this._up(e);
      this._wh = e => this._wheel(e); this._kd = e => this._key(e);
      cv.addEventListener('pointerdown', this._pd);
      window.addEventListener('pointermove', this._pm);
      window.addEventListener('pointerup', this._pu);
      window.addEventListener('pointercancel', this._pu);
      cv.addEventListener('wheel', this._wh, { passive: false });
      window.addEventListener('keydown', this._kd);
    }
    _unbind() {
      if (!this._bound) return;
      this._bound = false;
      const cv = this.R.cv;
      cv.removeEventListener('pointerdown', this._pd);
      window.removeEventListener('pointermove', this._pm);
      window.removeEventListener('pointerup', this._pu);
      window.removeEventListener('pointercancel', this._pu);
      cv.removeEventListener('wheel', this._wh);
      window.removeEventListener('keydown', this._kd);
    }

    _fullDrag() { return 0.6 * Math.min(this.R.w - (this.app.wide ? this.app.sideW : 0), this.R.h); }

    _down(e) {
      this.app.audio.unlock();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._tap = this.pointers.size === 1 ? { t: performance.now(), x: e.clientX, y: e.clientY, moved: false } : null;
      if (this.pointers.size >= 2) {
        // two fingers: look around
        if (this.aim) this.aim.active = false;
        this.aim = null;
        this._pinch = this._pinchState();
        this._setManual(true);
        return;
      }
      if (e.button === 1 || e.button === 2) { this._pan = { x: e.clientX, y: e.clientY }; this._setManual(true); return; }
      if (this.phase !== 'aim' || this.lagPending) return;
      try { this.R.cv.setPointerCapture(e.pointerId); } catch (_) {}
      this.keyAim.on = false;
      this.aim = { active: true, sx: e.clientX, sy: e.clientY, cur: [e.clientX, e.clientY], angle: this._angleToCup(), power: 0, cancel: true, moved: false };
      this.history = [];
    }

    _move(e) {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._tap && Math.hypot(e.clientX - this._tap.x, e.clientY - this._tap.y) > 12) this._tap.moved = true;
      if (this._pinch && this.pointers.size >= 2) {
        const p = this._pinchState(), q = this._pinch, R = this.R;
        const k = p.d / q.d;
        const [wx, wy] = R.s2w(q.x, q.y);
        R.cam.s = clamp(R.cam.s * k, 0.25, 8);
        const [nx, ny] = R.s2w(p.x, p.y);
        R.cam.x += wx - nx; R.cam.y += wy - ny;
        R.goal = { ...R.cam };
        this._pinch = p;
        return;
      }
      if (this._pan) {
        const R = this.R;
        R.cam.x -= (e.clientX - this._pan.x) / R.cam.s; R.cam.y -= (e.clientY - this._pan.y) / R.cam.s;
        R.goal = { ...R.cam }; this._pan = { x: e.clientX, y: e.clientY };
        return;
      }
      const a = this.aim;
      if (!a || !a.active) return;
      const dx = e.clientX - a.sx, dy = e.clientY - a.sy, d = Math.hypot(dx, dy);
      a.cur = [this.R.w2s(this.ball.x, this.ball.y)[0] + dx, this.R.w2s(this.ball.x, this.ball.y)[1] + dy];
      if (d > 10) { a.moved = true; a.angle = Math.atan2(-dy, -dx); }
      a.power = clamp((d - 10) / (this._fullDrag() - 10), 0, 1);
      a.cancel = d < 14;
      this._powerUI(a.shown ? a.shown.power : a.power);
    }

    _up(e) {
      this.pointers.delete(e.pointerId);
      const tap = this._tap; this._tap = null;
      if (tap && !tap.moved && e.type === 'pointerup' && performance.now() - tap.t < 300) this._tapped(e.clientX, e.clientY);
      if (this._pinch) { if (this.pointers.size < 2) this._pinch = null; return; }
      if (this._pan) { this._pan = null; return; }
      const a = this.aim;
      if (!a || !a.active) return;
      a.active = false;
      this.aim = null;
      if (a.cancel || !a.moved) { this._powerUI(this.lastPower ?? 0); return; }
      let angle = a.angle, power = a.power;
      if (this.cfg.curse === 'lag' && a.shown) { angle = a.shown.angle; power = a.shown.power; }
      if (power < 0.01) return;
      this.strike(angle, power);
    }

    _pinchState() {
      const ps = [...this.pointers.values()];
      const a = ps[0], b = ps[1] || ps[0];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    _wheel(e) {
      e.preventDefault();
      const R = this.R, k = Math.exp(-e.deltaY * 0.0015);
      const [wx, wy] = R.s2w(e.clientX, e.clientY);
      R.cam.s = clamp(R.cam.s * k, 0.25, 8);
      const [nx, ny] = R.s2w(e.clientX, e.clientY);
      R.cam.x += wx - nx; R.cam.y += wy - ny;
      R.goal = { ...R.cam };
      this._setManual(true);
    }

    _key(e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (document.querySelector('.menuwrap')) return;
      const k = e.key;
      if (k === 'r' || k === 'R') { this.showRead = !this.showRead; this._ui(); return; }
      if (k === 'Escape') { this.app.pauseMenu(); return; }
      if (k === 'c' || k === 'C') { this.backToBall(); return; }
      if (k === '+' || k === '=') { this.zoomBy(1.4); return; }
      if (k === '-' || k === '_') { this.zoomBy(1 / 1.4); return; }
      if (k === 'f' || k === 'F') { this.wholeHole(); return; }
      if (this.phase !== 'aim' || this.lagPending) return;
      const fine = e.shiftKey ? 0.25 : 1.5;
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        if (!this.keyAim.on) { this.keyAim = { angle: this._angleToCup(), power: this.lastPower ?? 0.4, on: true }; }
        this.keyAim.angle += (k === 'ArrowLeft' ? -1 : 1) * fine * Math.PI / 180;
        e.preventDefault();
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        if (!this.keyAim.on) { this.keyAim = { angle: this._angleToCup(), power: this.lastPower ?? 0.4, on: true }; }
        this.keyAim.power = clamp(this.keyAim.power + (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 0.002 : 0.01), 0.01, 1);
        e.preventDefault();
      } else if ((k === ' ' || k === 'Enter') && this.keyAim.on) {
        e.preventDefault();
        this.keyAim.on = false;
        this.strike(this.keyAim.angle, this.keyAim.power);
        return;
      } else return;
      this._powerUI(this.keyAim.power);
    }

    /* ---------- the putt ---------- */
    strike(angle, power) {
      if (this.phase !== 'aim') return;
      this.app.audio.unlock();
      if (this.cfg.curse === 'lag' && this.L.movesParts) {
        this.phase = 'lagwait';
        this.lagPending = { angle, power, at: performance.now() + 500 };
        this._ui();
        return;
      }
      this._launch(angle, power);
    }

    _launch(angle, power) {
      const w = this.world;
      this.before = { x: this.ball.x, y: this.ball.y, strokes: this.strokes, putts: this.putts.length };
      const t0 = this.clock();
      w.t = t0;
      this.strokes += 1;
      this.shot = { from: [this.ball.x, this.ball.y], angle, power, t0, stroke: this.strokes, curse: this.cfg.curse || null };
      this.lastPower = power;
      // start every putt from a fresh ball state, so friends' devices replay it exactly
      Object.assign(this.ball, w.makeBall(this.ball.x, this.ball.y));
      w.launch(this.ball, angle, shotSpeed(power));
      this.ball.inZone = false; this.ball.air = false;
      // echo: last putt replays as a solid ball
      this.echo = null;
      if (this.cfg.curse === 'echo' && this.putts.length) {
        const p = this.putts[this.putts.length - 1];
        this.echo = w.makeBall(p.from[0], p.from[1]);
        w.launch(this.echo, p.angle, shotSpeed(p.power));
        this.echoDone = false;
      }
      this.trail = [[this.ball.x, this.ball.y]];
      this.path = [[Math.round(this.ball.x * 2), Math.round(this.ball.y * 2)]];
      this.simT = 0; this.acc = 0; this.slow = 0; this.slowUsed = false; this.pace = null;
      this.phase = 'roll';
      this._setManual(false);
      this.app.audio.putt(power);
      this.R.addFx('tap', this.ball.x, this.ball.y, { dur: 500 });
      this._ui();
      if (this.cfg.onStrike) this.cfg.onStrike(this.shot);
    }

    _roll(dt) {
      const w = this.world, b = this.ball;
      let rate = 1;
      if (this.slow > 0) { rate = 0.32; this.slow -= dt; }
      this.acc += dt * rate;
      let res = null, steps = 0;
      const emit = (ev, v, x) => this._event(ev, v, x);
      while (this.acc >= DT && steps < 60) {
        this.acc -= DT; steps++;
        w.advance(DT);
        res = w.stepBall(b, DT, emit);
        if (this.echo && !this.echoDone) {
          const r2 = w.stepBall(this.echo, DT, null);
          const hit = collideBalls(b, this.echo);
          if (hit > 6) this.app.audio.hit('ball', hit);
          if (r2 === 'cup' || r2 === 'water' || r2 === 'stop') { this.echoDone = true; if (r2 !== 'stop') this.echo = null; }
        }
        this.simT += DT;
        if (Math.round(this.simT / DT) % 8 === 0) this.path.push([Math.round(b.x * 2), Math.round(b.y * 2)]);
        // the moment at the cup: slow it down so you can see it
        const dx = b.x - w.cup.x, dy = b.y - w.cup.y, d2 = dx * dx + dy * dy, sp = Math.hypot(b.vx, b.vy);
        if (!this.pace && d2 < (PHYS.CUP_R + PHYS.BALL_R + 0.5) ** 2 && w.cup.real) {
          this.pace = { speed: b.inZone ? b.entry : sp, angle: Math.atan2(dy, dx), cx: w.cup.x, cy: w.cup.y };
        }
        if (!this.slowUsed && !this.app.reducedMotion && d2 < 30 * 30 && sp < 240 && sp > 20) { this.slow = 0.55; this.slowUsed = true; }
        if (res) break;
      }
      if (this.trail) {
        const last = this.trail[this.trail.length - 1];
        if (Math.hypot(b.x - last[0], b.y - last[1]) > 3) this.trail.push([b.x, b.y]);
      }
      this.app.audio.roll(res ? 0 : Math.hypot(b.vx, b.vy), b.kind, b.z);
      this._followCam(dt);
      if (res) this._resolve(res);
    }

    _event(ev, v, x) {
      const A = this.app.audio, b = this.ball;
      switch (ev) {
        case 'wall': A.hit(x || this.cfg.railSound || 'rail', v); break;
        case 'bumper': A.hit('post', v); break;
        case 'rock': A.hit(x || 'rock', v); break;
        case 'mover': A.hit(MOVER_SND[x] || 'wood', v); break;
        case 'lava': this.hazard = 'lava'; A.lava(); this.R.addFx('lava', b.x, b.y, { dur: 1300 }); break;
        case 'gap': this.hazard = 'gap'; A.fall(); this.R.addFx('fall', b.x, b.y, { dur: 1100 }); break;
        case 'vent': A.steam(0.8); break;
        case 'lip': A.hit('rim', v); if (this.pace && !this.pace.rim) this.pace.rim = true; break;
        case 'cup': A.cup(); break;
        case 'water': this.hazard = 'water'; A.splash(); this.R.addFx('splash', b.x, b.y, { dur: 1100 }); break;
        case 'surface':
          if (v === 'sand') { A.sand(); this.R.addFx('puff', b.x, b.y, { dur: 700 }); }
          else if (v === 'snow' || v === 'ash') A.soft(v);
          else if (v === 'dust') { A.soft('ash'); this.R.addFx('puff', b.x, b.y, { dur: 700, dust: true }); }
          else if (v === 'flow' || v === 'puddle' || v === 'surf') A.plip();
          else if (v === 'leaves') A.leaves();
          break;
        case 'land': A.hit(this.world.g < PHYS.G * 0.6 ? 'dust' : 'land', v); break;
        case 'portal': A.pipe(); break;
        case 'cannon': A.cannon(); break;
        case 'spring': A.spring(v); break;
        case 'spit': A.spit(); this.R.addFx('spit', b.x, b.y, { dur: 700 }); break;
      }
    }

    _knocked() {
      // a moving part shoved the resting ball: it rolls without a stroke
      this.before = null;
      this.shot = { from: [this.ball.x, this.ball.y], angle: Math.atan2(this.ball.vy, this.ball.vx), power: 0, t0: this.world.t, stroke: this.strokes, nudge: true, by: this.world.knock || 'mover' };
      this.trail = [[this.ball.x, this.ball.y]];
      this.path = [[Math.round(this.ball.x * 2), Math.round(this.ball.y * 2)]];
      this.simT = 0; this.acc = 0; this.slowUsed = true; this.pace = null; this.echo = null;
      this.phase = 'roll';
      if (this.shot.by === 'wave') this.app.audio.wave(0.7);
      this._ui();
    }

    _resolve(res) {
      const b = this.ball, w = this.world, cfg = this.cfg;
      this.path.push([Math.round(b.x * 2), Math.round(b.y * 2)]);
      this.app.audio.roll(0);
      const shot = this.shot;
      shot.res = res; shot.to = [b.x, b.y]; shot.path = this.path;
      if (!shot.nudge) this.putts.push({ from: shot.from, angle: shot.angle, power: shot.power, t0: shot.t0 });
      if (res === 'cup') return this._holed(shot);
      if (res === 'water') {
        this.strokes += 1;   // penalty
        const back = cfg.waterRule === 'drop' ? this._dropSpot(b.lastDry, shot.from) : shot.from;
        shot.penalty = 1; shot.rest = back;
        this.phase = 'water';
        this.marks = [{ type: 'replay', x: back[0], y: back[1] }];
        this._ui();
        this._report(shot);
        setTimeout(() => {
          if (this.done) return;
          b.x = back[0]; b.y = back[1]; b.z = PHYS.BALL_R; b.vx = b.vy = b.wx = b.wy = 0; b.kind = '';
          this.marks = [];
          this._afterStop();
        }, this.app.reducedMotion ? 1600 : 2200);
        return;
      }
      // stopped
      shot.rest = [b.x, b.y];
      const dCup = Math.hypot(b.x - w.cup.x, b.y - w.cup.y);
      if (cfg.gimme && dCup <= cfg.gimme && w.cup.real && !this.world.curse) {
        this.strokes += 1;
        shot.gimme = true;
        this._report(shot);
        this.app.ui.toast('Gimme, that one counts as holed');
        return this._holed(shot, true);
      }
      this._report(shot);
      this._afterStop();
    }

    _dropSpot(lastDry, from) {
      const w = this.world;
      // step back from where it went in until the ball sits on dry, open ground
      const [x, y] = lastDry, dx = from[0] - x, dy = from[1] - y, l = Math.hypot(dx, dy) || 1;
      for (let k = 4; k < 200; k += 4) {
        const px = x + dx / l * k, py = y + dy / l * k;
        if (w.isOpen(px, py, 3) && !w.isWater(px, py)) return [px, py];
      }
      return from;
    }

    _afterStop() {
      const cfg = this.cfg;
      if (cfg.strokeLimit && this.strokes >= cfg.strokeLimit) {
        this.phase = 'picked';
        this._ui();
        this.app.audio.ui('back');
        this.pending = { strokes: cfg.strokeLimit, picked: true, bonus: 0 };
        setTimeout(() => !this.done && this._finish(this.pending), 1800);
        return;
      }
      this.phase = 'aim';
      this._setManual(false);
      this.shotLeft = this.shotClock;
      this._frameAim();
      this._ui();
      if (cfg.onRest) cfg.onRest(this.snapshot());
    }

    _report(shot) { if (this.cfg.onPutt) this.cfg.onPutt(shot, this.snapshot()); }

    snapshot() {
      return { x: this.ball.x, y: this.ball.y, strokes: this.strokes, putts: this.putts, lastPower: this.lastPower };
    }

    _holed(shot, gimme) {
      const cfg = this.cfg, b = this.ball;
      this.phase = 'holed';
      if (!gimme) { shot.rest = [this.world.cup.x, this.world.cup.y]; this._report(shot); }
      const dist = Math.hypot(shot.from[0] - this.world.cup.x, shot.from[1] - this.world.cup.y);
      if (!gimme) this.stats.longestHoled = Math.max(this.stats.longestHoled, dist);
      this._ui();
      const bonus = cfg.curse && cfg.curseBonus ? cfg.curseBonus : 0;
      const wait = this.app.reducedMotion ? 1500 : 2300;
      if (cfg.practice) {
        setTimeout(() => {
          if (this.done) return;
          b.x = this.L.tee[0]; b.y = this.L.tee[1]; b.z = PHYS.BALL_R; b.vx = b.vy = b.wx = b.wy = 0; b.air = false; b.cupRef = null; b.inZone = false;
          this.strokes = 0; this.putts = []; this.trail = null;
          this.phase = 'aim'; this._frameAim(); this._ui();
        }, wait);
        return;
      }
      this.pending = { strokes: this.strokes, picked: false, bonus, longest: dist };   // counts even if the player quits during the card
      setTimeout(() => !this.done && this._finish(this.pending), wait);
    }

    _finish(r) {
      if (this.done || !r) return;
      this._unbind();
      this.phase = 'done';
      this.pending = null;
      if (this.cfg.onDone) this.cfg.onDone(r, this);
    }

    mulligan() {
      if (!this.before || this.phase !== 'aim') return false;
      const b = this.ball;
      b.x = this.before.x; b.y = this.before.y; b.z = PHYS.BALL_R; b.vx = b.vy = b.wx = b.wy = 0;
      this.strokes = this.before.strokes;
      this.putts.length = this.before.putts;
      this.before = null; this.trail = null;
      this._frameAim(); this._ui();
      if (this.cfg.onRest) this.cfg.onRest(this.snapshot(), true);
      return true;
    }

    _shotClock(dt) {
      if (this.aim && this.aim.active) return;
      this.shotLeft -= dt;
      if (this.shotLeft <= 0) {
        this.strokes += 1;
        this.shotLeft = this.shotClock;
        this.app.ui.toast('Shot clock ran out: one stroke added');
        this.app.audio.ui('back');
        if (this.cfg.onRest) this.cfg.onRest(this.snapshot());
        if (this.cfg.strokeLimit && this.strokes >= this.cfg.strokeLimit) this._afterStop();
        this._ui();
      }
    }

    /* ---------- camera ---------- */
    _view() {
      const app = this.app, R = this.R;
      const top = (app.land ? 44 : 56) + app.safeTop, bottom = (app.land ? 0 : 130) + app.safeBottom;
      const right = app.wide ? app.sideW : app.land ? app.landW : 0;
      return { top, bottom, right, w: R.w - right, h: R.h - top - bottom };
    }

    /* ---------- zoom: buttons, double-tap, keys ---------- */
    _zoomLimits() { return [Math.min(0.25, this.R.fitScale(this._pads(false)) * 0.9), 8]; }
    _setManual(on) {
      if (this.manualCam === on) return;
      this.manualCam = on;
      if (this.app.camUI) this.app.camUI(this);
    }
    zoomBy(k, sx, sy) {
      const R = this.R, V = this._view(), g = R.goal || R.cam;
      if (sx == null) { sx = (R.w - V.right) / 2; sy = V.top + V.h / 2; }
      const [lo, hi] = this._zoomLimits(), s = clamp(g.s * k, lo, hi);
      const wx = (sx - R.w / 2) / g.s + g.x, wy = (sy - R.h / 2) / g.s + g.y;
      R.goal = { x: wx - (sx - R.w / 2) / s, y: wy - (sy - R.h / 2) / s, s };
      this._setManual(true);
    }
    wholeHole() {
      this.R.fitHole(this._pads(false));
      this._setManual(true);
    }
    backToBall() {
      this._setManual(false);
      if (this.phase === 'aim' || this.phase === 'lagwait') this._frameAim();
      else if (this.phase === 'read') this.R.fitHole(this._pads(true));
    }
    _tapped(x, y) {
      const now = performance.now(), last = this._lastTap;
      if (last && now - last.t < 330 && Math.hypot(x - last.x, y - last.y) < 36) {
        this._lastTap = null;
        if (this.manualCam) this.backToBall(); else this.zoomBy(2, x, y);
        return;
      }
      this._lastTap = { t: now, x, y };
    }
    _frameAim(instant) {
      if (this.manualCam) return;
      const R = this.R, V = this._view(), b = this.ball, c = this.world.cup;
      const dx = Math.abs(c.x - b.x) + 60, dy = Math.abs(c.y - b.y) + 60;
      const smin = Math.min(R.w, R.h) < 600 ? 0.9 : 0.75;
      let s = Math.min(V.w / dx, V.h / dy);
      let cx = (b.x + c.x) / 2, cy = (b.y + c.y) / 2;
      if (s < smin) {
        s = smin;
        const d = Math.hypot(c.x - b.x, c.y - b.y) || 1;
        const reach = Math.min(V.w, V.h) * 0.36 / s;
        cx = b.x + (c.x - b.x) / d * reach; cy = b.y + (c.y - b.y) / d * reach;
      }
      s = Math.min(s, 3.4);
      // centre of the view, not of the screen
      const offX = -V.right / 2, offY = (V.top - (R.h - V.h - V.top)) / 2;
      R.goal = { x: cx - offX / s, y: cy - offY / s, s };
      if (instant) Object.assign(R.cam, R.goal);
    }
    _followCam(dt) {
      if (this.manualCam) return;
      const R = this.R, V = this._view(), b = this.ball, c = this.world.cup;
      const smin = Math.min(R.w, R.h) < 600 ? 0.9 : 0.75;
      const lx = b.x + b.vx * 0.45, ly = b.y + b.vy * 0.45;
      const near = Math.hypot(b.x - c.x, b.y - c.y);
      let s = Math.max(smin, Math.min(R.goal.s, 2.2));
      if (near < 60 && this.slow > 0) s = Math.min(4.2, Math.max(s, 3.4));
      const offX = -V.right / 2, offY = (V.top - (R.h - V.h - V.top)) / 2;
      R.goal = { x: lx - offX / s, y: ly - offY / s, s };
    }

    /* ---------- UI ---------- */
    _ui() { this.app.playUI(this); }
    _powerUI(p) { this.app.powerUI(this, p); }
    _hudTick() { this.app.hudTick(this); }

    distToCup() { return Math.hypot(this.world.cup.x - this.ball.x, this.world.cup.y - this.ball.y); }

    // Timing strip: when would the ball reach the moving part (or the wind, or a serpent's jet) at this power, and is there a gap then?
    timing(angle, power) {
      const w = this.world, L = this.L, gusts = [...(w.gusts || []), ...w.zones.filter(z => z.sway)];
      if ((!L.movers.length && !gusts.length) || !this.cfg.timingStrip) return null;
      const key = angle.toFixed(3) + power.toFixed(3);
      if (this._tkey === key) return this._tval;
      this._tkey = key;
      const saveT = w.t, movers = w.movers, cup = { x: w.cup.x, y: w.cup.y };
      w.movers = [];
      for (const z of gusts) { if (z.gust) { z._push = z.gust.push; z.gust.push = 0; } else { z._push = z.sway.grade; z.sway.grade = 0; } }     // follow the line the ball takes in the calm, on a level deck
      const ball = w.makeBall(this.ball.x, this.ball.y);
      w.launch(ball, angle, shotSpeed(power));
      let hit = null;
      // where each moving part can ever be: the ball is "there" once it rolls into that space
      const BR = PHYS.BALL_R;
      const near = movers.map(m => {
        if (m.type === 'spinner' || m.type === 'blade') { const r = (m.type === 'spinner' ? m.len : m.mouth / 2 + 6) + 4; return (x, y) => Math.hypot(x - m.x, y - m.y) < r; }
        if (m.type === 'drift') {
          const pts = []; for (let k = 0; k < 48; k++) { const q = World.driftState(m, k / 48 * m.period); pts.push([q.x, q.y]); }
          const r = m.r + BR + 2; return (x, y) => pts.some(([px, py]) => Math.hypot(x - px, y - py) < r);
        }
        if (m.type === 'train') {
          const pts = []; for (let k = 0; k < 64; k++) { const a = k / 64 * 2 * Math.PI; pts.push([m.x + m.rx * Math.cos(a), m.y + m.ry * Math.sin(a)]); }
          const r = m.r * 1.6 + BR + 2; return (x, y) => pts.some(([px, py]) => Math.hypot(x - px, y - py) < r);
        }
        return (x, y) => Math.abs(x - m.x) < m.w / 2 + Math.abs(m.dx) + BR + 1 && Math.abs(y - m.y) < m.h / 2 + Math.abs(m.dy) + BR + 1;
      });
      const inG = gusts.map(() => null);
      let done = false;
      for (let i = 0, t = 0; i < 240 * 10 && !done; i++, t += DT) {
        const r = w.step(ball, DT, null);
        if (!hit) { for (let k = 0; k < movers.length; k++) if (near[k](ball.x, ball.y)) { hit = { m: movers[k], k, t, x: ball.x, y: ball.y, path: [] }; break; } }
        if (hit && hit.inside !== false) {
          if (near[hit.k](ball.x, ball.y)) { if (i % 3 === 0) hit.path.push([t - hit.t, ball.x, ball.y]); } else hit.inside = false;
        }
        gusts.forEach((z, k) => { if (World.inZone(z, ball.x, ball.y, t)) { if (!inG[k]) inG[k] = { z, t0: t, t1: t }; else inG[k].t1 = t; } });
        if (r || (hit && hit.inside === false && !inG.some(g => g && g.t1 >= t - DT))) done = true;
      }
      for (const z of gusts) { if (z.gust) z.gust.push = z._push; else z.sway.grade = z._push; }
      w.movers = movers; w.t = saveT; w.cup.x = cup.x; w.cup.y = cup.y;
      // the first thing in the way: a moving part, or a gust the ball rolls through
      const g = inG.filter(Boolean).sort((a, b) => a.t0 - b.t0)[0];
      if (!hit && !g) { this._tval = null; return null; }
      const now = this.clock();
      let period, open, arrive, kind = 'part';
      if (g && (!hit || g.t0 < hit.t)) {
        const z = g.z, cross = g.t1 - g.t0;
        arrive = g.t0;
        if (z.sway) {
          // a rocking deck: "open" while it is nearly level for the whole crossing
          period = z.sway.period; kind = 'deck';
          open = tt => Math.abs(World.swayTilt(z, tt)) < 0.4 && Math.abs(World.swayTilt(z, tt + cross * 0.5)) < 0.4;
          var lean = tt => World.swayTilt(z, tt + cross * 0.3), dz = z;
        } else {
          period = z.gust.period; kind = z.look === 'jet' ? 'jet' : 'gust';
          open = tt => World.gustPower(z, tt) < 0.05 && World.gustPower(z, tt + cross * 0.5) < 0.05 && World.gustPower(z, tt + cross) < 0.05;
        }
      } else {
        const m = hit.m;
        arrive = hit.t;
        period = m.type === 'spinner' ? 2 * Math.PI / (m.arms * Math.abs(m.speed)) : m.type === 'blade' ? 2 * Math.PI / (m.arms * Math.abs(m.speed)) : m.period;
        open = tt => {
          if (m.type === 'spinner') {
            const a0 = World.spinnerAngle(m, tt), pa = Math.atan2(hit.y - m.y, hit.x - m.x);
            for (let k = 0; k < m.arms; k++) { let d = (a0 + k * 2 * Math.PI / m.arms - pa) % (2 * Math.PI); if (d < -Math.PI) d += 2 * Math.PI; if (d > Math.PI) d -= 2 * Math.PI; if (Math.abs(d) < 0.42) return false; }
            return true;
          }
          if (m.type === 'blade') return !World.bladeState(m, tt).on;
          // the whole way through: clear of the part at every step
          const P = hit.path.length ? hit.path : [[0, hit.x, hit.y]];
          for (const [dt, x, y] of P) {
            if (m.type === 'drift') { const q = World.driftState(m, tt + dt); if (q.solid && Math.hypot(x - q.x, y - q.y) < m.r + BR + 2) return false; }
            else if (m.type === 'train') { for (const c of World.trainCars(m, tt + dt)) if (Math.hypot(x - c.x, y - c.y) < m.r * 1.6 + BR + 2) return false; }
            else { const q = World.sliderState(m, tt + dt); if (Math.abs(x - q.x) < m.w / 2 + BR + 1.5 && Math.abs(y - q.y) < m.h / 2 + BR + 1.5) return false; }
          }
          return true;
        };
      }
      const N = 48, wins = [];
      let startOpen = null;
      for (let i = 0; i <= N; i++) {
        const o = open(now + period * i / N);
        if (o && startOpen === null) startOpen = i;
        if ((!o || i === N) && startOpen !== null) { wins.push([startOpen / N, i / N]); startOpen = null; }
      }
      const at = (arrive % period) / period;
      this._tval = { wins, at, arrive, gap: open(now + arrive), period, kind };
      if (kind === 'deck') {
        // which way the deck will tip the ball when it gets there
        const k = lean(now + arrive), px = dz.dx * k, py = dz.dy * k;
        this._tval.tip = Math.abs(k) < 0.4 ? 'level' : Math.abs(px) >= Math.abs(py) ? (px < 0 ? 'left' : 'right') : (py < 0 ? 'up' : 'down');
      }
      return this._tval;
    }
  }

  MG.HoleSession = HoleSession;
})();

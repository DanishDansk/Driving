/*
 * Mini Golf — game.js
 * Game flow, input, HUD and menus. Uses COURSES, PHYS, World, Sfx and Renderer.
 *
 * Controls
 *   Touch / mouse: press anywhere, drag back (like a slingshot), release to putt.
 *                  Drag back to where you started to cancel.
 *   Keyboard:      ← → aim (hold Shift for fine aim), ↑ ↓ power, Space/Enter putt,
 *                  Esc/P pause, M mute.
 */
'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const renderer = new Renderer(canvas);
  const DEAD_ZONE = 14;                     // px of drag before a shot counts
  const maxStrokes = par => par + 4;        // pick-up rule
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;

  const store = {
    get(k, d) {
      try { const v = localStorage.getItem('minigolf:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) { try { localStorage.setItem('minigolf:' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem('minigolf:' + k); } catch (e) { /* ignore */ } },
  };

  const G = {
    mode: 'title',            // title | play | hole | card
    paused: false,
    practice: false,          // started from ?course=..&hole=..: nothing is saved
    course: 0,
    hole: 0,
    scores: [],
    strokes: 0,
    world: null,
    ball: null,
    phase: 'rest',            // rest | rolling | sinking | sunk | splash
    phaseT: 0,
    sinkFrom: null,
    lie: { x: 0, y: 0 },
    aim: { active: false, valid: false, angle: -Math.PI / 2, power: 0.5, source: null },
    trail: [],
    particles: [],
    time: 0,
    resultShown: false,
    pickedUp: false,
  };

  const drag = { id: null, sx: 0, sy: 0, x: 0, y: 0, maxed: false };
  const keys = new Set();

  /* ---------------- helpers ---------------- */

  const course = () => COURSES[G.course];
  const holes = () => course().holes;
  const level = () => holes()[G.hole];
  const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fmtDiff = d => (d === 0 ? 'E' : d > 0 ? `+${d}` : `−${-d}`);
  const coursePar = c => c.holes.reduce((s, L) => s + L.par, 0);
  const key = (name, c = course()) => `${name}:${c.id}`;

  function scoreName(strokes, par) {
    if (strokes === 1) return 'Hole in one!';
    const d = strokes - par;
    if (d <= -3) return 'Albatross!';
    if (d === -2) return 'Eagle!';
    if (d === -1) return 'Birdie!';
    if (d === 0) return 'Par';
    if (d === 1) return 'Bogey';
    if (d === 2) return 'Double bogey';
    if (d === 3) return 'Triple bogey';
    return `+${d}`;
  }

  function totals() {
    let strokes = 0, par = 0, played = 0;
    G.scores.forEach((s, i) => {
      if (s == null) return;
      strokes += s; par += holes()[i].par; played++;
    });
    return { strokes, par, played, diff: strokes - par };
  }

  function haptic(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* unsupported */ }
  }

  let toastTimer = 0;
  function toast(title, sub, ms = 2400) {
    const el = $('toast');
    el.replaceChildren();
    const b = document.createElement('b');
    b.textContent = title;
    el.append(b);
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      el.append(s);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  function showScreen(name) {
    for (const id of ['screen-title', 'screen-pause', 'screen-hole', 'screen-card']) {
      $(id).hidden = id !== 'screen-' + name;
    }
    if (name) {
      const btn = $('screen-' + name).querySelector('.btn.primary:not([hidden])');
      if (btn && !coarse) setTimeout(() => btn.focus({ preventScroll: true }), 50);
      $('screen-' + name).scrollTop = 0;
    } else if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
  }

  /* ---------------- layout ---------------- */

  function insets() {
    const cs = getComputedStyle($('safe-probe'));
    return {
      top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0,
    };
  }

  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const dpr = clampN(window.devicePixelRatio || 1, 1, 2);
    const ins = insets();
    const hud = $('hud');
    const top = (!hud.hidden ? hud.getBoundingClientRect().bottom : ins.top) + 8;
    renderer.resize(vw, vh, dpr, {
      x: ins.left + 8,
      y: top,
      w: Math.max(50, vw - ins.left - ins.right - 16),
      h: Math.max(50, vh - top - ins.bottom - 10),
    });
    cancelAim();
  }

  let layoutQueued = false;
  function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(() => { layoutQueued = false; layout(); });
  }

  /* ---------------- holes & rounds ---------------- */

  function loadHole(i) {
    G.hole = i;
    G.world = new World(level());
    G.ball = G.world.makeBall(G.world.tee.x, G.world.tee.y);
    G.lie = { x: G.ball.x, y: G.ball.y };
    G.strokes = 0;
    G.phase = 'rest';
    G.phaseT = 0;
    G.trail.length = 0;
    G.resultShown = false;
    G.pickedUp = false;
    G.aim.active = false;
    G.aim.valid = false;
    G.aim.source = null;
    G.aim.angle = Math.atan2(G.world.cup.y - G.ball.y, G.world.cup.x - G.ball.x);
    G.aim.power = 0.5;
    renderer.setWorld(G.world, i);
    updateHud();
  }

  function startRound(courseIndex, resume, atHole) {
    G.course = courseIndex;
    G.scores = [];
    let start = 0;
    G.practice = atHole != null;
    if (G.practice) start = atHole;
    else if (resume) {
      const saved = store.get(key('round'), null);
      if (saved && saved.hole > 0 && saved.hole < holes().length) {
        start = saved.hole;
        G.scores = saved.scores.slice(0, start);
      }
    } else {
      store.del(key('round'));
    }
    G.mode = 'play';
    G.paused = false;
    showScreen(null);
    $('hud').hidden = false;
    loadHole(start);
    layout();
    introHole();
    showHint();
  }

  function introHole() {
    const L = level();
    toast(`${course().name} · Hole ${G.hole + 1} · Par ${L.par}`, `${L.name}${L.hint ? ' — ' + L.hint : ''}`, 3000);
  }

  function showHint() {
    const el = $('hint');
    if (store.get('tutorialDone', false) || G.hole !== 0) { el.hidden = true; return; }
    el.textContent = coarse
      ? 'Drag anywhere — pull back to aim, let go to putt'
      : 'Click and drag anywhere — or use ← → ↑ ↓ and Space';
    el.hidden = false;
  }

  function hideHint() {
    if (!$('hint').hidden) {
      $('hint').hidden = true;
      store.set('tutorialDone', true);
    }
  }

  function updateHud() {
    const L = level();
    $('hud-hole').textContent = `${G.hole + 1}/${holes().length}`;
    $('hud-par').textContent = L.par;
    $('hud-strokes').textContent = G.strokes;
    const t = totals();
    $('hud-total').textContent = t.played ? fmtDiff(t.diff) : '–';
    $('hud-total').className = t.played ? (t.diff < 0 ? 'good' : t.diff > 0 ? 'bad' : '') : '';
  }

  /* ---------------- shooting ---------------- */

  const canAim = () => G.mode === 'play' && !G.paused && G.phase === 'rest';

  function cancelAim() {
    G.aim.active = false;
    G.aim.valid = false;
    drag.id = null;
  }

  function shoot() {
    const a = G.aim;
    if (!canAim() || !a.valid) return;
    G.world.launch(G.ball, a.angle, shotSpeed(a.power));
    G.lie = { x: G.ball.x, y: G.ball.y };
    G.strokes++;
    G.phase = 'rolling';
    a.active = false;
    a.valid = false;
    Sfx.putt(a.power);
    haptic(12);
    hideHint();
    updateHud();
  }

  function onPhysicsEvent(type, v) {
    switch (type) {
      case 'wall': Sfx.wall(v); if (v > 120) haptic(8); break;
      case 'bumper': Sfx.bumper(v); haptic(10); break;
      case 'mover': Sfx.mover(v); haptic(14); break;
      case 'lip': Sfx.lip(v); haptic(6); break;
      case 'land': Sfx.land(v); break;
      case 'sand': Sfx.sand(); puff(G.ball.x, G.ball.y, '#e6cf8f', 10); break;
      case 'portal': Sfx.portal(); haptic([8, 30, 8]); sparkle(); break;
      case 'cup': Sfx.cup(); haptic([18, 40, 26]); break;
      default: break;
    }
  }

  function physicsStep(dt) {
    const w = G.world;
    if (!w) return;
    if (G.mode !== 'play') { w.t += dt; return; }   // menus, result card: obstacles keep moving, nothing scores
    if (G.phase === 'rolling') {
      const r = w.step(G.ball, dt, onPhysicsEvent);
      if (r === 'cup') {
        G.phase = 'sinking';
        G.phaseT = 0;
        G.sinkFrom = { x: G.ball.x, y: G.ball.y, z: G.ball.z };
      } else if (r === 'water') {
        splash();
      } else if (r === 'stop') {
        G.phase = 'rest';
        afterShot();
      }
    } else if (G.phase === 'rest') {
      if (w.idle(G.ball, dt, onPhysicsEvent)) {   // knocked by a moving obstacle
        cancelAim();
        G.phase = 'rolling';
      }
    } else {
      w.t += dt;
    }
  }

  function resetBall(x, y) {
    const b = G.ball;
    Object.assign(b, G.world.makeBall(x, y));
  }

  function splash() {
    G.phase = 'splash';
    G.phaseT = 0;
    G.strokes++;
    const [X, Y] = renderer.w2s(G.ball.x, G.ball.y);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 140;
      G.particles.push({ kind: 'dot', x: X, y: Y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, g: 500, age: 0, life: 0.6 + Math.random() * 0.3, size: 2 + Math.random() * 2.5, color: '#bfe6ff' });
    }
    G.particles.push({ kind: 'ring', x: X, y: Y, r: 6, grow: 60, age: 0, life: 0.8, color: 'rgba(220,240,255,0.9)', vx: 0, vy: 0, g: 0 });
    Sfx.splash();
    haptic(40);
    toast('Splash!', '+1 stroke penalty', 1500);
    updateHud();
  }

  function afterShot() {
    if (G.strokes >= maxStrokes(level().par)) {
      G.pickedUp = true;
      finishHole();
    }
  }

  function finishHole() {
    const L = level();
    const strokes = Math.min(G.strokes, maxStrokes(L.par));
    G.scores[G.hole] = strokes;
    G.mode = 'hole';
    G.phaseT = 0;
    G.resultShown = false;
    cancelAim();
    if (!G.practice) {
      store.set(key('round'), { hole: G.hole + 1, scores: G.scores });
      const bests = store.get(key('bestHoles'), []);
      if (!G.pickedUp && (bests[G.hole] == null || strokes < bests[G.hole])) {
        bests[G.hole] = strokes;
        store.set(key('bestHoles'), bests);
      }
    }
    const d = strokes - L.par;
    if (!G.pickedUp) {
      Sfx.cheer(d, strokes === 1);
      if (d <= 0) confetti(strokes === 1 ? 140 : d < 0 ? 90 : 45);
    }
    updateHud();
  }

  function showResult() {
    G.resultShown = true;
    const L = level();
    const s = G.scores[G.hole];
    const d = s - L.par;
    const label = $('result-label');
    label.textContent = G.pickedUp ? 'Picked up' : scoreName(s, L.par);
    label.className = 'result-label ' + (G.pickedUp ? 'bad' : s === 1 ? 'ace' : d < 0 ? 'good' : d === 0 ? '' : 'bad');
    $('result-sub').textContent = G.pickedUp
      ? `Stroke limit reached · scored ${s}`
      : `${s} stroke${s === 1 ? '' : 's'} · Par ${L.par}`;
    const t = totals();
    $('result-total').textContent = `Round: ${t.strokes} (${fmtDiff(t.diff)}) after ${t.played} hole${t.played === 1 ? '' : 's'}`;
    $('btn-next').textContent = G.hole + 1 < holes().length ? 'Next hole →' : 'See scorecard';
    showScreen('hole');
  }

  function nextHole() {
    if (G.mode !== 'hole') return;
    Sfx.click();
    if (G.hole + 1 >= holes().length) { showScorecard(); return; }
    showScreen(null);
    G.mode = 'play';
    loadHole(G.hole + 1);
    introHole();
  }

  function shareText() {
    const t = totals();
    const marks = holes().map((L, i) => {
      const s = G.scores[i];
      if (s == null) return '▫️';
      if (s === 1) return '⭐';
      const d = s - L.par;
      return d < 0 ? '🟩' : d === 0 ? '⬜' : d === 1 ? '🟨' : '🟥';
    }).join('');
    return `⛳ Mini Golf · ${course().name}: ${t.strokes} (${fmtDiff(t.diff)})\n${marks}`;
  }

  function showScorecard() {
    G.mode = 'card';
    const t = totals();
    const complete = t.played === holes().length;
    let newBest = false;
    if (!G.practice && complete) {
      const best = store.get(key('best'), null);
      if (best === null || t.strokes < best) {
        store.set(key('best'), t.strokes);
        newBest = true;
      }
      store.del(key('round'));
    }
    $('card-title').textContent = `${course().name} · Scorecard`;
    const body = $('card-body');
    body.replaceChildren();
    holes().forEach((L, i) => {
      const tr = document.createElement('tr');
      const s = G.scores[i];
      for (const txt of [String(i + 1), L.name, String(L.par)]) {
        const td = document.createElement('td');
        td.textContent = txt;
        tr.append(td);
      }
      const td = document.createElement('td');
      const mark = document.createElement('span');
      mark.className = 'mark';
      if (s == null) mark.textContent = '–';
      else {
        mark.textContent = s;
        const d = s - L.par;
        mark.classList.add(s === 1 ? 'ace' : d < 0 ? 'under' : d > 0 ? (d === 1 ? 'over' : 'over2') : 'even');
      }
      td.append(mark);
      tr.append(td);
      body.append(tr);
    });
    $('card-par').textContent = coursePar(course());
    $('card-total').textContent = t.played ? `${t.strokes} (${fmtDiff(t.diff)})` : '–';
    $('new-best').hidden = !newBest;
    const nextCourse = COURSES[G.course + 1];
    $('btn-next-course').hidden = !nextCourse;
    if (nextCourse) $('btn-next-course').textContent = `Next: ${nextCourse.name} (${nextCourse.difficulty}) →`;
    showScreen('card');
  }

  async function share() {
    const text = shareText();
    const url = location.href.split(/[?#]/)[0];
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Mini Golf', text, url });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('Copied!', 'Paste it anywhere to share', 1800);
    } catch (e) {
      toast('Could not share', '', 1500);
    }
  }

  /* ---------------- main menu ---------------- */

  function buildCourseList() {
    const list = $('course-list');
    list.replaceChildren();
    COURSES.forEach((c, i) => {
      const card = document.createElement('div');
      card.className = `course-card diff-${c.difficulty.toLowerCase()}`;

      const top = document.createElement('div');
      top.className = 'course-top';
      const name = document.createElement('h3');
      name.textContent = c.name;
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = c.difficulty;
      top.append(name, badge);

      const blurb = document.createElement('p');
      blurb.className = 'course-blurb';
      blurb.textContent = c.blurb;

      const meta = document.createElement('p');
      meta.className = 'course-meta';
      const best = store.get(key('best', c), null);
      const par = coursePar(c);
      meta.textContent = `${c.holes.length} holes · par ${par}` + (best !== null ? ` · best ${best} (${fmtDiff(best - par)})` : '');

      const row = document.createElement('div');
      row.className = 'course-actions';
      const saved = store.get(key('round', c), null);
      const canResume = saved && saved.hole > 0 && saved.hole < c.holes.length;
      if (canResume) {
        const cont = document.createElement('button');
        cont.className = 'btn primary';
        cont.textContent = `Continue · hole ${saved.hole + 1}`;
        cont.addEventListener('click', () => { Sfx.unlock(); Sfx.click(); startRound(i, true); });
        row.append(cont);
      }
      const play = document.createElement('button');
      play.className = canResume ? 'btn' : 'btn primary';
      play.textContent = canResume ? 'Restart' : 'Play';
      play.setAttribute('aria-label', `${canResume ? 'Restart' : 'Play'} ${c.name}`);
      play.addEventListener('click', () => { Sfx.unlock(); Sfx.click(); startRound(i, false); });
      row.append(play);

      card.append(top, blurb, meta, row);
      list.append(card);
    });
  }

  function showTitle() {
    G.mode = 'title';
    G.paused = false;
    clearTimeout(toastTimer);
    $('toast').classList.remove('show');
    $('hud').hidden = true;
    $('hint').hidden = true;
    buildCourseList();
    G.course = clampN(G.course, 0, COURSES.length - 1);
    loadHole(0);
    layout();
    showScreen('title');
  }

  function setPaused(p) {
    if (G.mode !== 'play' && G.mode !== 'hole') return;
    if (p === G.paused) return;
    G.paused = p;
    cancelAim();
    keys.clear();
    if (p) {
      $('pause-where').textContent = `${course().name} · Hole ${G.hole + 1}: ${level().name}`;
      showScreen('pause');
    } else {
      showScreen(G.mode === 'hole' && G.resultShown ? 'hole' : null);
    }
  }

  function syncSoundLabels() {
    const label = `Sound: ${Sfx.muted ? 'Off' : 'On'}`;
    $('btn-sound').textContent = label;
    $('btn-sound-title').textContent = label;
  }

  function toggleMute() {
    Sfx.setMuted(!Sfx.muted);
    store.set('muted', Sfx.muted);
    syncSoundLabels();
  }

  /* ---------------- effects ---------------- */

  function confetti(n) {
    const [X, Y] = renderer.w2s(G.world.cup.x, G.world.cup.y);
    const colors = ['#ffd34d', '#ff5d73', '#5ee28a', '#59c3ff', '#c792ff', '#ffffff'];
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (let i = 0; i < (reduce ? n / 4 : n); i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9, s = 280 + Math.random() * 420;
      G.particles.push({
        kind: 'confetti', x: X, y: Y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 820, drag: 1.6,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, age: 0, life: 1.6 + Math.random() * 0.9,
        size: 7 + Math.random() * 5, color: colors[(Math.random() * colors.length) | 0],
      });
    }
  }

  function puff(x, y, color, n) {
    const [X, Y] = renderer.w2s(x, y);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 70;
      G.particles.push({ kind: 'dot', x: X, y: Y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 0, drag: 3, age: 0, life: 0.5 + Math.random() * 0.3, size: 1.5 + Math.random() * 2, color });
    }
  }

  function sparkle() {
    for (const p of G.world.portals) {
      for (const e of [p.a, p.b]) puff(e.x, e.y, '#e2ccff', 12);
    }
  }

  function updateParticles(dt) {
    const list = G.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) { list.splice(i, 1); continue; }
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      p.vy += (p.g || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
    }
  }

  /* ---------------- per-frame update ---------------- */

  function update(dt) {
    G.time += dt;

    if (G.phase === 'sinking') {
      G.phaseT += dt;
      if (G.phaseT >= 0.3) {
        G.phase = 'sunk';
        finishHole();
      }
    } else if (G.phase === 'splash') {
      G.phaseT += dt;
      if (G.phaseT >= 1.0) {
        resetBall(G.lie.x, G.lie.y);
        G.phase = 'rest';
        afterShot();
      }
    }

    if (G.mode === 'hole' && !G.resultShown) {
      G.phaseT += dt;
      if (G.phaseT >= (G.pickedUp ? 0.4 : 1.1)) showResult();
    }

    // keyboard aiming
    if (canAim() && G.aim.source === 'keys' && G.aim.active) {
      const fine = keys.has('shift') ? 0.15 : 1;
      if (keys.has('arrowleft') || keys.has('a')) G.aim.angle -= 1.5 * fine * dt;
      if (keys.has('arrowright') || keys.has('d')) G.aim.angle += 1.5 * fine * dt;
      if (keys.has('arrowup') || keys.has('w')) G.aim.power = clampN(G.aim.power + 0.5 * fine * dt, 0.01, 1);
      if (keys.has('arrowdown') || keys.has('s')) G.aim.power = clampN(G.aim.power - 0.5 * fine * dt, 0.01, 1);
    }

    // motion trail
    const b = G.ball;
    if (b && G.phase === 'rolling' && Math.hypot(b.vx, b.vy) > 90) {
      G.trail.push([b.x, b.y]);
      if (G.trail.length > 8) G.trail.shift();
    } else if (G.trail.length) {
      G.trail.shift();
    }

    updateParticles(dt);
  }

  let last = performance.now(), acc = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    if (!G.paused) {
      acc += dt;
      let steps = 0;
      while (acc >= PHYS.DT && steps < 60) { physicsStep(PHYS.DT); acc -= PHYS.DT; steps++; }
      update(dt);
    }
    renderer.draw(G, drag);
    requestAnimationFrame(frame);
  }

  /* ---------------- input: pointer ---------------- */

  function dragRange() {
    return clampN(Math.min(window.innerWidth, window.innerHeight) * 0.42, 130, 300);
  }

  function aimFromDrag() {
    const a = G.aim;
    const dX = drag.sx - drag.x, dY = drag.sy - drag.y;   // pull back = shoot forward
    const len = Math.hypot(dX, dY);
    if (len < DEAD_ZONE) { a.valid = false; drag.maxed = false; return; }
    const [wx, wy] = renderer.vecToWorld(dX, dY);
    a.angle = Math.atan2(wy, wx);
    a.power = clampN((len - DEAD_ZONE) / (dragRange() - DEAD_ZONE), 0.01, 1);
    a.valid = true;
    if (a.power >= 1 && !drag.maxed) { drag.maxed = true; haptic(6); }
    else if (a.power < 0.97) drag.maxed = false;
  }

  canvas.addEventListener('pointerdown', e => {
    Sfx.unlock();
    if (!canAim() || drag.id !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    drag.id = e.pointerId;
    drag.sx = drag.x = e.clientX;
    drag.sy = drag.y = e.clientY;
    drag.maxed = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    G.aim.active = true;
    G.aim.valid = false;
    G.aim.source = 'pointer';
  });

  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    aimFromDrag();
  });

  function endDrag(e, cancelled) {
    if (e.pointerId !== drag.id) return;
    if (!cancelled) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      aimFromDrag();
    }
    drag.id = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (!cancelled && G.aim.valid && canAim()) shoot();
    else cancelAim();
  }
  canvas.addEventListener('pointerup', e => endDrag(e, false));
  canvas.addEventListener('pointercancel', e => endDrag(e, true));
  canvas.addEventListener('lostpointercapture', e => endDrag(e, true));
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // iOS: stop pinch-zoom and double-tap zoom from hijacking the game
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());

  /* ---------------- input: keyboard ---------------- */

  const AIM_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's']);

  window.addEventListener('keydown', e => {
    Sfx.unlock();
    const k = e.key.toLowerCase();
    if (k === 'escape' || k === 'p') {
      if (G.mode === 'play' || G.mode === 'hole') { setPaused(!G.paused); e.preventDefault(); }
      return;
    }
    if (k === 'm') { toggleMute(); return; }
    if (k === 'shift') { keys.add('shift'); return; }
    if (G.mode === 'hole' && G.resultShown && !G.paused && (k === 'enter' || k === ' ')) {
      e.preventDefault();
      nextHole();
      return;
    }
    if (!canAim()) return;
    if (AIM_KEYS.has(k)) {
      e.preventDefault();
      if (G.aim.source !== 'keys' || !G.aim.active) {
        G.aim.source = 'keys';
        if (!G.aim.valid) G.aim.angle = Math.atan2(G.world.cup.y - G.ball.y, G.world.cup.x - G.ball.x);
      }
      G.aim.active = true;
      G.aim.valid = true;
      keys.add(k);
      hideHint();
    } else if ((k === ' ' || k === 'enter') && G.aim.source === 'keys' && G.aim.active) {
      e.preventDefault();
      shoot();
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  /* ---------------- buttons ---------------- */

  const on = (id, fn) => $(id).addEventListener('click', e => { Sfx.unlock(); fn(e); });
  on('btn-pause', () => setPaused(true));
  on('btn-resume', () => { Sfx.click(); setPaused(false); });
  on('btn-restart', () => { Sfx.click(); startRound(G.course, false, G.practice ? G.hole : undefined); });
  on('btn-menu', () => { Sfx.click(); showTitle(); });
  on('btn-card-menu', () => { Sfx.click(); showTitle(); });
  on('btn-sound', toggleMute);
  on('btn-sound-title', toggleMute);
  on('btn-next', nextHole);
  on('btn-again', () => { Sfx.click(); startRound(G.course, false); });
  on('btn-next-course', () => { Sfx.click(); startRound(G.course + 1, false); });
  on('btn-share', share);
  $('screen-hole').addEventListener('click', e => { if (e.target === $('screen-hole')) nextHole(); });

  /* ---------------- lifecycle ---------------- */

  window.addEventListener('resize', queueLayout);
  window.addEventListener('orientationchange', queueLayout);
  if (window.visualViewport) visualViewport.addEventListener('resize', queueLayout);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      Sfx.suspend();
      if (G.mode === 'play') setPaused(true);
    } else {
      Sfx.resume();
    }
  });

  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  Sfx.setMuted(store.get('muted', false));
  syncSoundLabels();

  // ?course=lakeside&hole=3 jumps straight to a hole (practice: nothing is saved)
  const params = new URLSearchParams(location.search);
  const ci = Math.max(0, COURSES.findIndex(c => c.id === params.get('course')));
  const jump = parseInt(params.get('hole'), 10);
  if (jump >= 1 && jump <= COURSES[ci].holes.length) startRound(ci, false, jump - 1);
  else showTitle();
  requestAnimationFrame(t => { last = t; frame(t); });

  // Small debug handle for the console and automated tests.
  window.MiniGolf = {
    state: G,
    renderer,
    shoot(angleDeg, power) {
      if (!canAim()) return false;
      G.aim.angle = angleDeg * Math.PI / 180;
      G.aim.power = power;
      G.aim.valid = true;
      shoot();
      return true;
    },
    sinkNow() {
      if (G.mode !== 'play' || G.phase === 'sinking' || G.phase === 'sunk') return false;
      if (G.strokes === 0) G.strokes = 1;
      G.sinkFrom = { x: G.ball.x, y: G.ball.y, z: G.ball.z };
      G.phase = 'sinking';
      G.phaseT = 0;
      return true;
    },
  };
})();

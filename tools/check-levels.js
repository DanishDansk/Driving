#!/usr/bin/env node
/*
 * Mini Golf level checker. No dependencies; runs the game's own physics.
 *
 *   node tools/check-levels.js                  every hole of every course
 *   node tools/check-levels.js lakeside         one course
 *   node tools/check-levels.js lakeside 3       one hole
 *   node tools/check-levels.js --par            also simulate a practised player to suggest par (slow)
 *   node tools/check-levels.js --par --casual   ...or a first-timer
 *
 * For each hole it:
 *   1. checks the tee and cup sit on open ground
 *   2. fires thousands of random shots from random spots: the ball must never
 *      escape the course, end up inside a wall, or roll forever
 *   3. searches for the fewest strokes it can find (often a lucky bank shot)
 *   4. with --par: a simulated player picks safe shots and hits them with
 *      human-sized errors; its average is a good guide for par
 * Exits with code 1 if anything is broken.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');
const { fork } = require('child_process');

const root = path.join(__dirname, '..');
const src = ['js/levels.js', 'js/physics.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n;\n');
const { COURSES, PHYS, World, shotSpeed } =
  vm.runInNewContext(src + '\n;({ COURSES, PHYS, World, shotSpeed });', { console });

const args = process.argv.slice(2);
const PAR = args.includes('--par');
const CASUAL = args.includes('--casual');
const SIGMA_ANGLE = (CASUAL ? 3.5 : 1.8) * Math.PI / 180;  // aim error
const SIGMA_POWER = CASUAL ? 0.1 : 0.045;                 // power error, share of full power
const SIGMA_TIME = CASUAL ? 0.25 : 0.12;                  // timing error against moving obstacles (s)

const HOLES = COURSES.flatMap((c, ci) => c.holes.map((level, hi) => ({ ci, hi, course: c, level })));

function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const clamp01 = v => (v < 0.01 ? 0.01 : v > 1 ? 1 : v);

function simulate(world, x, y, angle, power, t0, check) {
  world.t = t0;
  const ball = world.makeBall(x, y);
  world.launch(ball, angle, shotSpeed(power));
  const max = Math.ceil((PHYS.MAX_ROLL_TIME + 1) / PHYS.DT);
  for (let i = 0; i < max; i++) {
    const r = world.step(ball, PHYS.DT, null);
    if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y)) return { bad: 'NaN position' };
    if (check && i % 8 === 0 && ball.z > -0.5 && !world.isOpen(ball.x, ball.y)) {
      return { bad: `escaped at (${ball.x.toFixed(1)}, ${ball.y.toFixed(1)})` };
    }
    if (r === 'cup') return { sunk: true };
    if (r === 'water') return { water: true, x, y };
    if (r === 'stop') return { x: ball.x, y: ball.y, long: ball.time > PHYS.MAX_ROLL_TIME };
  }
  return { timeout: true, x: ball.x, y: ball.y };
}

// Walking distance to the cup around walls (grid Dijkstra), used to rank resting spots.
function distanceField(world, cell = 2) {
  const { minx, miny, maxx, maxy } = world.bbox;
  const W = Math.ceil((maxx - minx) / cell) + 1, H = Math.ceil((maxy - miny) / cell) + 1;
  const open = new Uint8Array(W * H);
  const dist = new Float64Array(W * H).fill(Infinity);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = minx + i * cell, y = miny + j * cell;
      open[j * W + i] = world.isOpen(x, y, PHYS.BALL_R) && !world.isWater(x, y) ? 1 : 0;
    }
  }
  const ci = Math.round((world.cup.x - minx) / cell), cj = Math.round((world.cup.y - miny) / cell);
  const start = cj * W + ci;
  dist[start] = 0;
  const heap = [[0, start]];
  const push = (d, n) => {
    heap.push([d, n]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist[n]) continue;
    const i = n % W, j = (n / W) | 0;
    for (const [di, dj, c] of nb) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
      const m = jj * W + ii;
      if (!open[m] && m !== start) continue;
      const nd = d + c * cell;
      if (nd < dist[m]) { dist[m] = nd; push(nd, m); }
    }
  }
  return (x, y) => {
    const i = Math.round((x - minx) / cell), j = Math.round((y - miny) / cell);
    let best = Infinity;
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < W && jj < H) best = Math.min(best, dist[jj * W + ii]);
      }
    }
    return best;
  };
}

function checkGeometry(world) {
  const issues = [];
  if (!world.isOpen(world.tee.x, world.tee.y, PHYS.BALL_R)) issues.push('tee is too close to a wall or outside the course');
  if (world.isWater(world.tee.x, world.tee.y)) issues.push('tee is in water');
  if (!world.isOpen(world.cup.x, world.cup.y, PHYS.CUP_R)) issues.push('cup overlaps a wall or post, or is outside the course');
  if (world.isWater(world.cup.x, world.cup.y)) issues.push('cup is in water');
  return issues;
}

function fuzz(world, n) {
  const r = rng(1234), issues = [];
  const { minx, miny, maxx, maxy } = world.bbox;
  for (let i = 0; i < n && issues.length < 5; i++) {
    let x, y, tries = 0;
    do {
      x = minx + r() * (maxx - minx);
      y = miny + r() * (maxy - miny);
    } while ((!world.isOpen(x, y, PHYS.BALL_R + 0.2) || world.isWater(x, y)) && ++tries < 1000);
    const res = simulate(world, x, y, r() * Math.PI * 2, 0.05 + r() * 0.95, r() * 6, true);
    if (res.bad) issues.push(res.bad + ` (shot from ${x.toFixed(0)},${y.toFixed(0)})`);
    else if (res.timeout || res.long) issues.push(`ball never stopped (from ${x.toFixed(0)},${y.toFixed(0)})`);
  }
  return issues;
}

function outcomeScore(res, field, here) {
  if (res.sunk) return 0;
  if (res.water) return here + 120;
  if (res.timeout || res.bad) return 1e4;
  return Math.min(field(res.x, res.y), 2000) + 6;
}

// Best "safe" shot from (x, y): coarse grid over every direction, then refine the most promising.
function planShot(world, field, x, y) {
  const here = field(x, y);
  const t0s = world.movers.length ? [0, 0.7, 1.4] : [0];
  const smooth = (S, nA, nP, wrap) => {
    const out = new Float64Array(nA * nP);
    for (let i = 0; i < nA; i++) {
      for (let j = 0; j < nP; j++) {
        let sum = 0, wsum = 0;
        for (let di = -1; di <= 1; di++) {
          for (let dj = -1; dj <= 1; dj++) {
            let ii = i + di;
            const jj = j + dj;
            if (jj < 0 || jj >= nP) continue;
            if (wrap) ii = (ii + nA) % nA; else if (ii < 0 || ii >= nA) continue;
            const w = di === 0 && dj === 0 ? 2 : 1;
            sum += S[ii * nP + jj] * w; wsum += w;
          }
        }
        out[i * nP + j] = sum / wsum;
      }
    }
    return out;
  };
  const coarse = [];
  const cA = 4, nA = 360 / cA, nP = 18;
  for (const t0 of t0s) {
    const S = new Float64Array(nA * nP);
    for (let i = 0; i < nA; i++) {
      for (let j = 0; j < nP; j++) {
        S[i * nP + j] = outcomeScore(simulate(world, x, y, i * cA * Math.PI / 180, (j + 1) / nP, t0, false), field, here);
      }
    }
    const Sm = smooth(S, nA, nP, true);
    for (let i = 0; i < nA; i++) for (let j = 0; j < nP; j++) coarse.push({ s: Sm[i * nP + j], a: i * cA, p: (j + 1) / nP, t0 });
  }
  coarse.sort((u, v) => u.s - v.s);
  const seeds = [];
  for (const c of coarse) {
    if (seeds.every(s => s.t0 !== c.t0 || Math.abs(((s.a - c.a + 540) % 360) - 180) > 6 || Math.abs(s.p - c.p) > 0.1)) seeds.push(c);
    if (seeds.length >= 5) break;
  }
  let best = null;
  for (const sd of seeds) {
    const fA = 9, fP = 9, aStep = 1, pStep = 0.02;
    const S = new Float64Array(fA * fP);
    for (let i = 0; i < fA; i++) {
      for (let j = 0; j < fP; j++) {
        const a = sd.a + (i - 4) * aStep, p = clamp01(sd.p + (j - 4) * pStep);
        S[i * fP + j] = outcomeScore(simulate(world, x, y, a * Math.PI / 180, p, sd.t0, false), field, here);
      }
    }
    const Sm = smooth(S, fA, fP, false);
    for (let i = 1; i < fA - 1; i++) {
      for (let j = 1; j < fP - 1; j++) {
        const s = Sm[i * fP + j];
        if (!best || s < best.s) best = { s, angle: (sd.a + (i - 4) * aStep) * Math.PI / 180, power: clamp01(sd.p + (j - 4) * pStep), t0: sd.t0 };
      }
    }
  }
  return best;
}

function estimatePar(world, trials) {
  const field = distanceField(world);
  const r = rng(99);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
  const firstPlan = planShot(world, field, world.tee.x, world.tee.y);
  const scores = [];
  for (let k = 0; k < trials; k++) {
    let x = world.tee.x, y = world.tee.y, strokes = 0;
    while (strokes < 10) {
      const plan = strokes === 0 ? firstPlan : planShot(world, field, x, y);
      const res = simulate(world, x, y, plan.angle + gauss() * SIGMA_ANGLE, clamp01(plan.power + gauss() * SIGMA_POWER),
        Math.max(0, plan.t0 + gauss() * SIGMA_TIME), false);
      strokes++;
      if (res.sunk) break;
      if (res.water) strokes++;
      else if (!res.timeout && !res.bad) { x = res.x; y = res.y; }
    }
    scores.push(Math.min(strokes, 10));
  }
  scores.sort((a, b) => a - b);
  return { mean: scores.reduce((a, b) => a + b, 0) / scores.length, scores };
}

// Fewest strokes found by a beam search over aim and power.
function solve(world) {
  const field = distanceField(world);
  const t0s = world.movers.length ? [0, 0.5, 1, 1.5, 2] : [0];
  let frontier = [{ x: world.tee.x, y: world.tee.y }];
  for (let depth = 1; depth <= 5; depth++) {
    const cands = [];
    for (const node of frontier) {
      for (const t0 of t0s) {
        for (let a = 0; a < 360; a += depth === 1 ? 1 : 3) {
          for (let k = 1; k <= 30; k++) {
            const res = simulate(world, node.x, node.y, a * Math.PI / 180, k / 30, t0, false);
            if (res.sunk) return { strokes: depth, angle: a, power: k / 30 };
            if (res.water || res.timeout || res.bad) continue;
            const d = field(res.x, res.y);
            if (Number.isFinite(d)) cands.push({ x: res.x, y: res.y, d });
          }
        }
      }
    }
    cands.sort((u, v) => u.d - v.d);
    frontier = [];
    for (const c of cands) {
      if (frontier.every(f => Math.hypot(f.x - c.x, f.y - c.y) > 8)) frontier.push(c);
      if (frontier.length >= 6) break;
    }
    if (!frontier.length) break;
  }
  return null;
}

function checkHole(idx) {
  const { course, hi, level } = HOLES[idx];
  const world = new World(level);
  const t = Date.now();
  const geometry = checkGeometry(world);
  const robustness = fuzz(world, 2500);
  // with --par the simulated player doubles as the solvability check
  const best = geometry.length || PAR ? null : solve(world);
  const human = PAR && !geometry.length ? estimatePar(world, 8) : null;
  return {
    course: course.name, hole: hi + 1, name: level.name, par: level.par,
    geometry, robustness, best, human, seconds: (Date.now() - t) / 1000,
  };
}

function report(r) {
  const solved = r.best || (r.human && r.human.scores.some(s => s < 10));
  const ok = !r.geometry.length && !r.robustness.length && solved;
  const bestTxt = r.best ? `${r.best.strokes} stroke${r.best.strokes > 1 ? 's' : ''}` : r.human ? (solved ? 'holed by sim' : 'NOT SOLVED') : 'NOT SOLVED';
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${r.course} #${r.hole} ${r.name.padEnd(16)} par ${r.par}  best found: ${bestTxt.padEnd(10)} (${r.seconds.toFixed(0)}s)`);
  for (const g of r.geometry) console.log('       geometry: ' + g);
  for (const g of r.robustness) console.log('       physics:  ' + g);
  if (r.human) console.log(`       simulated ${CASUAL ? 'first-timer' : 'practised player'}: avg ${r.human.mean.toFixed(2)}  [${r.human.scores.join(' ')}]`);
  return ok;
}

module.exports = { COURSES, PHYS, World, simulate, solve, fuzz, estimatePar, distanceField, planShot };

function main() {
  const words = args.filter(a => !a.startsWith('--'));
  let list = HOLES.map((_, i) => i);
  if (words[0]) list = list.filter(i => HOLES[i].course.id === words[0]);
  if (words[1]) list = list.filter(i => HOLES[i].hi === +words[1] - 1);
  if (!list.length) { console.error('No matching holes. Courses: ' + COURSES.map(c => c.id).join(', ')); process.exit(2); }
  const queue = [...list], results = [];
  let running = 0, allOk = true;
  const next = () => {
    if (!queue.length) {
      if (running === 0) {
        results.sort((a, b) => a.idx - b.idx).forEach(r => { allOk = report(r) && allOk; });
        console.log(allOk ? '\nAll holes OK.' : '\nSome holes need attention.');
        process.exit(allOk ? 0 : 1);
      }
      return;
    }
    const i = queue.shift();
    running++;
    const child = fork(__filename, ['--worker', String(i), ...args.filter(a => a.startsWith('--'))]);
    child.on('message', r => results.push({ ...r, idx: i }));
    child.on('exit', () => { running--; next(); });
  };
  console.log(`Checking ${list.length} hole(s)...`);
  for (let k = 0; k < Math.max(1, Math.min(os.cpus().length, list.length)); k++) next();
}

if (require.main === module) {
  if (args[0] === '--worker') {
    process.send(checkHole(+args[1]));
    process.exit(0);
  } else {
    main();
  }
}

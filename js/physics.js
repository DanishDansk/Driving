/*
 * Mini Golf, physics.js
 *
 * Real-world putting physics in centimetres and seconds. No DOM access, so the
 * same code runs in the browser, in Node (tools/check-holes.js) and in tests.
 * Coordinates: x to the right, y down the screen (canvas convention), z = height.
 *
 * What is modelled:
 *  - Regulation ball (42.67 mm) and hole (108 mm wide, 102 mm deep).
 *  - The putt starts as a skid. Sliding friction slows the ball and spins it up
 *    until it rolls without slipping at 5/7 of its launch speed (solid sphere).
 *  - Rolling resistance is a constant deceleration taken from the Stimpmeter:
 *    a ball released at 1.83 m/s that rolls STIMP cm gives a = v^2 / 2d.
 *    8 ft (244 cm) is the default green speed; rounds can pick 7 to 13 ft.
 *  - Ground height comes from a height map (terrain features baked into a grid).
 *    A rolling ball feels 5/7 of g times the grade. It can only rest where the
 *    grade is below the rolling resistance (about 10% on an 8 ft green).
 *  - Rails bounce with a restitution of 0.72 and scrub topspin, so a ball that
 *    hits a rail head-on skids before it rolls again.
 *  - The hole is simulated in 3D: pivot over the lip, free fall, the far lip as a
 *    "rolling ball meets a step" (angular momentum about the edge is kept), the
 *    liner and the bottom. Lip-outs and rattles come out of that, nothing is scripted.
 *  - Moving parts (turnstiles, windmill sails, gates, belts, tides) run on the
 *    course clock `t`, never at random, so replays and the level checker agree.
 *  - Goofy curses change the rules in plain, visible ways (see World options).
 */
'use strict';

const PHYS = (() => {
  const P = {
    G: 981,                // gravity (cm/s^2)
    BALL_R: 2.1335,        // ball radius (cm)
    CUP_R: 5.4,            // hole radius (cm)
    CUP_DEPTH: 10.2,       // hole depth (cm)
    STIMP: 244,            // default green speed: Stimpmeter roll in cm (8 ft)
    STIMP_SPEED: 183,      // Stimpmeter release speed (cm/s)
    MU_SLIDE: 0.25,        // ball on grass, sliding friction during the skid
    RAIL_E: 0.72,          // rails
    RAIL_MU: 0.15,
    POST_E: 0.75,          // round rubber posts
    ROCK_E: 0.55,          // rocks and logs are deader
    MOVER_E: 0.7,          // moving parts
    CUP_E: 0.35,           // plastic cup liner
    GROUND_E: 0.3,         // landing after a hop
    BALL_E: 0.93,          // ball on ball (echo ball)

    DT: 1 / 240,           // physics step (s)
    CUP_SUBSTEPS: 4,       // finer steps while the ball is at the hole
    MAX_SPEED: 500,        // launch speed at 100% power (cm/s): about 11.6 m on a flat 8 ft green
    MIN_SPEED: 8,
    STOP_SPEED: 0.8,
    REST_TIME: 0.4,
    MAX_ROLL_TIME: 45,
    PORTAL_R: 6.5,
    CELL: 20,              // broad-phase grid for rails (cm)

    // per surface: multipliers on rolling resistance and on sliding friction
    SURFACE: {
      green:  { roll: 1,    slide: 1 },
      carpet: { roll: 1.08, slide: 1 },
      collar: { roll: 1.75, slide: 1.25 },
      rough:  { roll: 5.2,  slide: 2.3 },
      sand:   { roll: 9,    slide: 2.4 },
      mud:    { roll: 3.4,  slide: 1.9 },
      bridge: { roll: 1.15, slide: 1 },
      belt:   { roll: 1.1,  slide: 1.15 },
      rock:   { roll: 1.25, slide: 1.05 },
      ice:    { roll: 0.12, slide: 0.15 },
    },
  };
  P.ROLL_DECEL = P.STIMP_SPEED * P.STIMP_SPEED / (2 * P.STIMP);   // about 69 cm/s^2
  return P;
})();

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// Launch speed for a given power (0 to 1). Linear, like a pendulum stroke.
function shotSpeed(power) {
  return PHYS.MIN_SPEED + (PHYS.MAX_SPEED - PHYS.MIN_SPEED) * clamp(power, 0, 1);
}

// How far a putt rolls on a flat green at this power and green speed (cm). Skid, then roll.
function flatRoll(power, stimp = PHYS.STIMP, roll = 1) {
  const v0 = shotSpeed(power), v1 = v0 * 5 / 7;
  const skid = (v0 * v0 - v1 * v1) / (2 * PHYS.MU_SLIDE * PHYS.G);
  const decel = PHYS.STIMP_SPEED * PHYS.STIMP_SPEED / (2 * stimp) * roll;
  return skid + v1 * v1 / (2 * decel);
}

// Power needed to roll `dist` cm on a flat green (inverse of flatRoll).
function powerFor(dist, stimp = PHYS.STIMP) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (flatRoll(m, stimp) < dist) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polyBBox(pts) {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const [x, y] of pts) {
    if (x < minx) minx = x;
    if (x > maxx) maxx = x;
    if (y < miny) miny = y;
    if (y > maxy) maxy = y;
  }
  return { minx, miny, maxx, maxy };
}

function rectPoly(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }

// Small deterministic hash, used by curses that must agree on every device.
function hash01(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ---------------- ball on the grass ----------------
 * v = (vx, vy) is the velocity of the centre. w = (wx, wy) is the velocity the
 * spin alone would roll it at. v != w means it is skidding.
 * S.ax/S.ay: downhill pull (cm/s^2); S.roll: rolling resistance (cm/s^2); S.slide: friction multiplier.
 */
function rollDynamics(ball, S, dt) {
  const roll = S.roll;
  const muG = PHYS.MU_SLIDE * S.slide * PHYS.G;
  const sx = ball.vx - ball.wx, sy = ball.vy - ball.wy;
  const slip = Math.hypot(sx, sy);

  if (slip > 0.05) {
    const ux = sx / slip, uy = sy / slip;
    const dvx = (S.ax - muG * ux) * dt, dvy = (S.ay - muG * uy) * dt;
    const dwx = 2.5 * muG * ux * dt, dwy = 2.5 * muG * uy * dt;
    const nsx = sx + dvx - dwx, nsy = sy + dvy - dwy;
    if (nsx * sx + nsy * sy <= 0) {
      const rx = (5 * ball.vx + 2 * ball.wx) / 7, ry = (5 * ball.vy + 2 * ball.wy) / 7;
      ball.vx = ball.wx = rx;
      ball.vy = ball.wy = ry;
    } else {
      ball.vx += dvx; ball.vy += dvy;
      ball.wx += dwx; ball.wy += dwy;
    }
    return;
  }

  const px = S.ax * 5 / 7, py = S.ay * 5 / 7;
  const push = Math.hypot(px, py);
  const sp = Math.hypot(ball.vx, ball.vy);
  let ax, ay;
  if (sp > 1e-6) {
    ax = px - roll * ball.vx / sp;
    ay = py - roll * ball.vy / sp;
  } else if (push > roll) {
    ax = px * (push - roll) / push;
    ay = py * (push - roll) / push;
  } else {
    ball.vx = ball.vy = ball.wx = ball.wy = 0;
    return;
  }
  let nvx = ball.vx + ax * dt, nvy = ball.vy + ay * dt;
  if (sp > 1e-6 && nvx * ball.vx + nvy * ball.vy < 0 && push <= roll) { nvx = 0; nvy = 0; }
  ball.vx = ball.wx = nvx;
  ball.vy = ball.wy = nvy;
}

/* ---------------- collisions ----------------
 * n points away from the obstacle. (cvx, cvy) is the obstacle's own velocity.
 * Returns the impact speed (0 if the ball was not moving into it).
 */
function contact(ball, nx, ny, pen, cvx, cvy, e, mu) {
  ball.x += nx * pen;
  ball.y += ny * pen;
  const rvx = ball.vx - cvx, rvy = ball.vy - cvy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  const J = -(1 + e) * vn;
  const tx = -ny, ty = nx;
  const vt = rvx * tx + rvy * ty;
  const dvt = -Math.sign(vt) * Math.min(Math.abs(vt) * 2 / 7, mu * J);
  ball.vx += nx * J + tx * dvt;
  ball.vy += ny * J + ty * dvt;
  const wn = ball.wx * nx + ball.wy * ny;
  if (wn < 0) {
    const cut = Math.min(-wn, 2.5 * mu * J);
    ball.wx += nx * cut;
    ball.wy += ny * cut;
  }
  return -vn;
}

function hitSeg(ball, s) {
  if (ball.x < s.minx || ball.x > s.maxx || ball.y < s.miny || ball.y > s.maxy) return 0;
  const abx = s.bx - s.ax, aby = s.by - s.ay;
  const len2 = abx * abx + aby * aby;
  let t = ((ball.x - s.ax) * abx + (ball.y - s.ay) * aby) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = ball.x - (s.ax + abx * t), dy = ball.y - (s.ay + aby * t);
  const d2 = dx * dx + dy * dy, R = PHYS.BALL_R;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  let nx, ny;
  if (d > 1e-7) { nx = dx / d; ny = dy / d; } else { const l = Math.sqrt(len2); nx = -aby / l; ny = abx / l; }
  return contact(ball, nx, ny, R - d, 0, 0, s.e, PHYS.RAIL_MU);
}

function hitCircle(ball, cx, cy, r, e) {
  const dx = ball.x - cx, dy = ball.y - cy, R = r + PHYS.BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  if (d < 1e-7) return contact(ball, 0, -1, R, 0, 0, e, PHYS.RAIL_MU);
  return contact(ball, dx / d, dy / d, R - d, 0, 0, e, PHYS.RAIL_MU);
}

// Capsule from (px,py) to (tx,ty), radius rad. If omega is set it spins about (px,py).
function hitCapsule(ball, px, py, tx, ty, rad, omega, e) {
  const abx = tx - px, aby = ty - py, len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? clamp(((ball.x - px) * abx + (ball.y - py) * aby) / len2, 0, 1) : 0;
  const cx = px + abx * t, cy = py + aby * t;
  const dx = ball.x - cx, dy = ball.y - cy, R = PHYS.BALL_R + rad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  let nx, ny;
  if (d > 1e-7) { nx = dx / d; ny = dy / d; } else { const l = Math.sqrt(len2) || 1; nx = -aby / l; ny = abx / l; }
  const qx = cx + nx * rad - px, qy = cy + ny * rad - py;
  return contact(ball, nx, ny, R - d, -omega * qy, omega * qx, e, PHYS.RAIL_MU);
}

// Axis-aligned box centred at (cx,cy), half sizes hw/hh, moving at (cvx,cvy).
function hitBox(ball, cx, cy, hw, hh, cvx, cvy, e = PHYS.MOVER_E) {
  const R = PHYS.BALL_R;
  const qx = clamp(ball.x, cx - hw, cx + hw), qy = clamp(ball.y, cy - hh, cy + hh);
  const dx = ball.x - qx, dy = ball.y - qy, d2 = dx * dx + dy * dy;
  if (d2 > 1e-12) {
    if (d2 >= R * R) return 0;
    const d = Math.sqrt(d2);
    return contact(ball, dx / d, dy / d, R - d, cvx, cvy, e, PHYS.RAIL_MU);
  }
  const ox = hw - Math.abs(ball.x - cx), oy = hh - Math.abs(ball.y - cy);
  if (ox < oy) return contact(ball, Math.sign(ball.x - cx) || 1, 0, ox + R, cvx, cvy, e, PHYS.RAIL_MU);
  return contact(ball, 0, Math.sign(ball.y - cy) || 1, oy + R, cvx, cvy, e, PHYS.RAIL_MU);
}

// Two balls on the ground (the echo ball). Equal masses, nearly elastic. Returns impact speed.
function collideBalls(a, b) {
  if (a.z > PHYS.BALL_R + 0.5 || b.z > PHYS.BALL_R + 0.5 || a.z < PHYS.BALL_R - 0.5 || b.z < PHYS.BALL_R - 0.5) return 0;
  const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, D = 2 * PHYS.BALL_R;
  if (d2 >= D * D || d2 < 1e-12) return 0;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = D - d;
  a.x -= nx * pen / 2; a.y -= ny * pen / 2;
  b.x += nx * pen / 2; b.y += ny * pen / 2;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return 0;
  const J = -(1 + PHYS.BALL_E) * vn / 2;
  a.vx -= nx * J; a.vy -= ny * J;
  b.vx += nx * J; b.vy += ny * J;
  a.rest = b.rest = 0;
  return -vn;
}

/* ---------------- height map ----------------
 * { x0, y0, step, nx, ny, h, gx, gy }: heights in cm on a grid, gradients as grade (rise/run).
 */
function heightAt(H, x, y) { return H ? bilerp(H, H.h, x, y) : 0; }
function bilerp(H, A, x, y) {
  let fx = (x - H.x0) / H.step, fy = (y - H.y0) / H.step;
  if (fx < 0) fx = 0; else if (fx > H.nx - 1.001) fx = H.nx - 1.001;
  if (fy < 0) fy = 0; else if (fy > H.ny - 1.001) fy = H.ny - 1.001;
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, n = H.nx, k = j * n + i;
  const a = A[k], b = A[k + 1], c = A[k + n], d = A[k + n + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/* ---------------- world ---------------- */

class World {
  /*
   * level: built by holes.js (boundary, walls, logs, bumpers, rocks, zones, height, movers, pipes, cups).
   * opts: { stimp, curse, seed }
   *   curse 'spiral': the ball curls harder as it slows (opts.spiralDir +1 or -1)
   *   curse 'rocket': slopes push three times harder
   *   curse 'hungry': only balls reaching the rim at 1 m/s or more drop, slower ones are spat out
   *   curse 'decoy':  level.decoys are extra cups; only cups[real] is real, the rest spit the ball out
   *   curse 'shy':    the cup slides away along its groove when a ball comes close
   *   curse 'wander': the cup wanders the green on the course clock
   */
  constructor(level, opts = {}) {
    this.level = level;
    this.opts = opts;
    this.t = 0;
    this.stimp = opts.stimp || PHYS.STIMP;
    this.decel = PHYS.STIMP_SPEED * PHYS.STIMP_SPEED / (2 * this.stimp);
    this.curse = opts.curse || null;
    this.slopeMul = this.curse === 'rocket' ? 3 : 1;
    this.spiral = this.curse === 'spiral' ? (opts.spiralDir || 1) * 26 : 0;   // sideways pull (cm/s^2)
    this.hungry = this.curse === 'hungry';
    this.base = level.base || 'green';

    this.boundary = level.boundary;
    this.walls = level.walls || [];
    this.tee = { x: level.tee[0], y: level.tee[1] };
    this.bbox = polyBBox(this.boundary);

    // cups: the real one first, then decoys
    const home = { x: level.cup[0], y: level.cup[1] };
    this.home = home;
    this.cups = [{ x: home.x, y: home.y, real: true, vx: 0, vy: 0 }];
    if (this.curse === 'decoy' && level.decoys) {
      const all = [[home.x, home.y], ...level.decoys];
      const realIdx = Math.floor(hash01(opts.seed | 0, 77) * all.length);
      this.cups = all.map(([x, y], i) => ({ x, y, real: i === realIdx, vx: 0, vy: 0 }));
    }
    this.cup = this.cups.find(c => c.real);
    this.cupZone = PHYS.CUP_R + PHYS.BALL_R + 0.5;
    this.shy = null;
    if (this.curse === 'shy' && level.groove) {
      const g = level.groove, l = Math.hypot(g.dir[0], g.dir[1]) || 1;
      this.shy = { dx: g.dir[0] / l, dy: g.dir[1] / l, range: g.range, u: 0 };
    }
    this.wander = this.curse === 'wander' && level.wander ? { r: level.wander.r, seed: (opts.seed | 0) + 13 } : null;
    this.watch = [];   // balls the shy hole keeps an eye on

    // rails, walls and logs go into a broad-phase grid
    this.segs = [];
    this._addPoly(this.boundary, PHYS.RAIL_E);
    for (const w of this.walls) this._addPoly(w.pts || w, w.e || PHYS.RAIL_E);
    this.caps = (level.logs || []).map(c => ({ ax: c.a[0], ay: c.a[1], bx: c.b[0], by: c.b[1], r: c.r, e: c.e || PHYS.ROCK_E }));
    this.bumpers = (level.bumpers || []).map(b => ({ x: b[0], y: b[1], r: b[2], e: b[3] || PHYS.POST_E }));
    this._buildGrid();

    this.zones = (level.zones || []).map(World._zone);
    this.H = level.height || null;
    this.movers = (level.movers || []).map(World._mover);
    this.portals = (level.pipes || level.portals || []).map(p => ({
      a: { x: p.a[0], y: p.a[1] }, b: { x: p.b[0], y: p.b[1] },
      dir: p.dir == null ? null : p.dir * Math.PI / 180, keep: p.keep ?? 0.85, oneWay: p.dir != null,
    }));
    this._s = {};
  }

  _addPoly(pts, e) {
    const m = PHYS.BALL_R + 1;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if (Math.abs(ax - bx) < 1e-9 && Math.abs(ay - by) < 1e-9) continue;
      this.segs.push({
        ax, ay, bx, by, e,
        minx: Math.min(ax, bx) - m, maxx: Math.max(ax, bx) + m,
        miny: Math.min(ay, by) - m, maxy: Math.max(ay, by) + m,
      });
    }
  }

  _buildGrid() {
    const C = PHYS.CELL, b = this.bbox, pad = 40;
    const x0 = b.minx - pad, y0 = b.miny - pad;
    const nx = Math.ceil((b.maxx - b.minx + 2 * pad) / C) + 1, ny = Math.ceil((b.maxy - b.miny + 2 * pad) / C) + 1;
    const cells = new Array(nx * ny);
    const add = (minx, miny, maxx, maxy, item) => {
      const i0 = clamp(Math.floor((minx - x0) / C), 0, nx - 1), i1 = clamp(Math.floor((maxx - x0) / C), 0, nx - 1);
      const j0 = clamp(Math.floor((miny - y0) / C), 0, ny - 1), j1 = clamp(Math.floor((maxy - y0) / C), 0, ny - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        (cells[k] || (cells[k] = { segs: [], caps: [], bumps: [] }))[item[0]].push(item[1]);
      }
    };
    const m = PHYS.BALL_R + 1;
    for (const s of this.segs) add(s.minx, s.miny, s.maxx, s.maxy, ['segs', s]);
    for (const c of this.caps) add(Math.min(c.ax, c.bx) - c.r - m, Math.min(c.ay, c.by) - c.r - m, Math.max(c.ax, c.bx) + c.r + m, Math.max(c.ay, c.by) + c.r + m, ['caps', c]);
    for (const p of this.bumpers) add(p.x - p.r - m, p.y - p.r - m, p.x + p.r + m, p.y + p.r + m, ['bumps', p]);
    this.grid = { x0, y0, nx, ny, cells };
  }

  _cell(x, y) {
    const G = this.grid, i = Math.floor((x - G.x0) / PHYS.CELL), j = Math.floor((y - G.y0) / PHYS.CELL);
    if (i < 0 || j < 0 || i >= G.nx || j >= G.ny) return null;
    return G.cells[j * G.nx + i] || null;
  }

  static _zone(z) {
    const zone = { type: z.type, kind: z.kind, grade: z.grade ?? 0 };
    if (z.circle) {
      const [x, y, r] = z.circle;
      zone.circle = { x, y, r };
      zone.bbox = { minx: x - r, miny: y - r, maxx: x + r, maxy: y + r };
    } else if (z.band) {
      zone.band = z.band;     // tide: { x0, x1, y, wmax, amp, k, period, phase }
      const b = z.band;
      zone.bbox = { minx: b.x0, maxx: b.x1, miny: b.y - b.wmax / 2 - b.amp, maxy: b.y + b.wmax / 2 + b.amp };
    } else {
      zone.poly = z.poly || rectPoly(...z.rect);
      zone.bbox = polyBBox(zone.poly);
    }
    if (z.dir) {
      const l = Math.hypot(z.dir[0], z.dir[1]) || 1;
      zone.dx = z.dir[0] / l;
      zone.dy = z.dir[1] / l;
    }
    if (z.type === 'belt') { zone.vx = z.v[0]; zone.vy = z.v[1]; }
    if (z.type === 'plank') {      // seesaw plank: pushes the ball away from its pivot along its axis
      zone.px = z.pivot[0]; zone.py = z.pivot[1];
      const l = Math.hypot(z.axis[0], z.axis[1]) || 1;
      zone.ux = z.axis[0] / l; zone.uy = z.axis[1] / l;
    }
    return zone;
  }

  static _mover(m) {
    if (m.type === 'spinner' || m.type === 'turnstile') {
      const width = m.width || 4;
      return {
        type: 'spinner', look: m.look || m.type, x: m.x, y: m.y, len: m.len || 25, width,
        arms: m.arms || 4, speed: m.speed ?? 1.2, phase: m.phase || 0, hub: m.hub || width * 1.3,
      };
    }
    if (m.type === 'slider' || m.type === 'gate') {
      return {
        type: 'slider', look: m.look || m.type, x: m.x, y: m.y, w: m.w || 24, h: m.h || 7,
        dx: m.dx || 0, dy: m.dy || 0, period: m.period || 3, phase: m.phase || 0, hold: m.hold || 0,
      };
    }
    if (m.type === 'blade') {   // windmill sails turning in a vertical plane across a tunnel mouth
      return {
        type: 'blade', look: 'windmill', x: m.x, y: m.y, len: m.len || 40, mouth: m.mouth || 16,
        arms: m.arms || 4, speed: m.speed ?? 1.1, phase: m.phase || 0, thick: m.thick || 5, roof: m.roof,
      };
    }
    throw new Error('Unknown mover type: ' + m.type);
  }

  static inZone(z, x, y, t) {
    const b = z.bbox;
    if (x < b.minx || x > b.maxx || y < b.miny || y > b.maxy) return false;
    if (z.circle) {
      const dx = x - z.circle.x, dy = y - z.circle.y;
      return dx * dx + dy * dy <= z.circle.r * z.circle.r;
    }
    if (z.band) return true;
    return pointInPoly(x, y, z.poly);
  }

  // Tide: half-width of the water at time t (0 when the tide is out).
  static tideHalf(b, t) {
    const c = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / b.period + (b.phase || 0));
    return b.wmax / 2 * clamp((c - 0.18) / 0.82, 0, 1);
  }
  static tideY(b, x) { return b.y + b.amp * Math.sin(x * (b.k || 0.02) + (b.seed || 0)); }

  static spinnerAngle(m, t) { return m.phase + m.speed * t; }

  // Gates can hold open and shut: 'hold' flattens the sine into a square-ish wave.
  static sliderState(m, t) {
    const w = 2 * Math.PI / m.period, a = w * t + m.phase;
    if (!m.hold) {
      const s = Math.sin(a), c = Math.cos(a) * w;
      return { x: m.x + m.dx * s, y: m.y + m.dy * s, vx: m.dx * c, vy: m.dy * c };
    }
    const k = 1 + m.hold * 6, s0 = Math.sin(a), c0 = Math.cos(a);
    const s = Math.tanh(k * s0) / Math.tanh(k), ds = k * c0 * w * (1 - Math.tanh(k * s0) ** 2) / Math.tanh(k);
    return { x: m.x + m.dx * s, y: m.y + m.dy * s, vx: m.dx * ds, vy: m.dy * ds };
  }

  // Windmill: which sail is down, where its tip is along the mouth, and how fast it moves.
  static bladeState(m, t) {
    const a0 = m.phase + m.speed * t;
    for (let k = 0; k < m.arms; k++) {
      let a = (a0 + k * 2 * Math.PI / m.arms) % (2 * Math.PI);
      if (a < 0) a += 2 * Math.PI;
      const d = a - Math.PI / 2;           // pointing straight down when d = 0
      if (Math.abs(d) < 0.9) {
        const off = m.len * Math.sin(d);
        if (Math.abs(off) < m.mouth / 2 + m.thick) return { on: true, x: m.x + off, vx: m.len * Math.cos(d) * m.speed };
      }
    }
    return { on: false, x: 0, vx: 0 };
  }

  // Course clock moves on. Moving holes move with it.
  advance(dt) {
    this.t += dt;
    if (this.wander) this._wanderAt(this.t, this.cup);
    if (this.shy) this._shyStep(dt);
  }

  _wanderAt(t, out) {
    // Pick a new spot every 5 s, glide there in the first 3 s, then wait.
    const T = 5, k = Math.floor(t / T), f = (t - k * T) / 3;
    const p0 = this._wanderSpot(k), p1 = this._wanderSpot(k + 1);
    const s = f >= 1 ? 1 : f * f * (3 - 2 * f);
    out.x = p0[0] + (p1[0] - p0[0]) * s;
    out.y = p0[1] + (p1[1] - p0[1]) * s;
    out.next = p1;
    return out;
  }

  _wanderSpot(k) {
    const W = this.wander;
    W.cache = W.cache || new Map();
    if (W.cache.has(k)) return W.cache.get(k);
    let p = [this.home.x, this.home.y];
    for (let i = 0; i < 12; i++) {
      const a = hash01(W.seed + k, i * 3 + 1) * Math.PI * 2, r = W.r * Math.sqrt(hash01(W.seed + k, i * 3 + 2));
      const x = this.home.x + Math.cos(a) * r, y = this.home.y + Math.sin(a) * r;
      if (this.isOpen(x, y, 16) && !this._surfaceKind(x, y, 'sand') && !this.isWater(x, y)) { p = [x, y]; break; }
    }
    if (W.cache.size > 64) W.cache.clear();
    W.cache.set(k, p);
    return p;
  }

  _shyStep(dt) {
    const S = this.shy;
    let target = null;
    for (const b of this.watch) {
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 2 || b.z < PHYS.BALL_R - 0.5) continue;
      const dx = b.x - this.cup.x, dy = b.y - this.cup.y;
      if (dx * dx + dy * dy > 40 * 40) continue;
      const side = dx * S.dx + dy * S.dy;
      target = side > 0 ? -S.range : S.range;
    }
    const sp = target === null ? 10 : 60;
    const goal = target === null ? 0 : target;
    const du = clamp(goal - S.u, -sp * dt, sp * dt);
    S.u += du;
    this.cup.vx = S.dx * du / dt; this.cup.vy = S.dy * du / dt;
    this.cup.x = this.home.x + S.dx * S.u;
    this.cup.y = this.home.y + S.dy * S.u;
  }

  _surfaceKind(x, y, kind) { return this.surfaceAt(x, y, this._s).kind === kind; }

  // Ground under (x, y). Later zones override earlier ones; slopes add up.
  surfaceAt(x, y, out = {}) {
    out.kind = this.base; out.ax = 0; out.ay = 0; out.water = false; out.gvx = 0; out.gvy = 0; out.plank = null;
    if (this.H) {
      const gx = bilerp(this.H, this.H.gx, x, y), gy = bilerp(this.H, this.H.gy, x, y);
      out.ax = -PHYS.G * gx; out.ay = -PHYS.G * gy;
    }
    for (const z of this.zones) {
      if (!World.inZone(z, x, y, this.t)) continue;
      switch (z.type) {
        case 'water': out.water = true; break;
        case 'bridge': out.water = false; out.kind = 'bridge'; break;
        case 'land': out.water = false; out.kind = z.kind || 'green'; break;
        case 'surface': out.kind = z.kind; if (z.kind !== 'sand') out.water = false; break;
        case 'sand': case 'ice': case 'rough': case 'collar': case 'green': case 'carpet': case 'mud': case 'rock': out.kind = z.type; break;
        case 'slope': {
          const a = PHYS.G * z.grade / 100;
          out.ax += z.dx * a; out.ay += z.dy * a;
          break;
        }
        case 'funnel': {
          const dx = z.circle.x - x, dy = z.circle.y - y, d = Math.hypot(dx, dy);
          if (d > 1e-6) {
            const a = PHYS.G * z.grade / 100 * clamp(d / 6, 0, 1);
            out.ax += dx / d * a; out.ay += dy / d * a;
          }
          break;
        }
        case 'belt': out.kind = 'belt'; out.gvx = z.vx; out.gvy = z.vy; out.water = false; break;
        case 'plank': {
          const s = (x - z.px) * z.ux + (y - z.py) * z.uy;
          const k = clamp(s / 3, -1, 1), a = PHYS.G * z.grade / 100 * k;
          out.ax += z.ux * a; out.ay += z.uy * a;
          out.kind = 'bridge'; out.water = false; out.plank = z;
          break;
        }
        case 'tide': {
          const b = z.band;
          if (x < b.x0 || x > b.x1) break;
          const dy = Math.abs(y - World.tideY(b, x));
          if (dy < World.tideHalf(b, this.t)) out.water = true;
          else if (dy < b.wmax / 2) out.kind = 'mud';
          break;
        }
        default: break;
      }
    }
    out.ax *= this.slopeMul; out.ay *= this.slopeMul;
    const s = PHYS.SURFACE[out.kind] || PHYS.SURFACE.green;
    out.roll = this.decel * s.roll;
    out.slide = s.slide;
    return out;
  }

  isWater(x, y) { return this.surfaceAt(x, y, {}).water; }

  // Legal resting spot? (inside the rails, outside walls, logs and posts, and not in water)
  isOpen(x, y, margin = 0) {
    if (!pointInPoly(x, y, this.boundary)) return false;
    for (const w of this.walls) if (pointInPoly(x, y, w.pts || w)) return false;
    for (const b of this.bumpers) if (Math.hypot(x - b.x, y - b.y) < b.r + margin + PHYS.BALL_R * 0.5) return false;
    for (const c of this.caps) {
      const abx = c.bx - c.ax, aby = c.by - c.ay, l2 = abx * abx + aby * aby || 1;
      const t = clamp(((x - c.ax) * abx + (y - c.ay) * aby) / l2, 0, 1);
      if (Math.hypot(x - c.ax - abx * t, y - c.ay - aby * t) < c.r + margin) return false;
    }
    if (margin > 0) {
      for (const s of this.segs) {
        if (x < s.minx - margin || x > s.maxx + margin || y < s.miny - margin || y > s.maxy + margin) continue;
        const abx = s.bx - s.ax, aby = s.by - s.ay;
        const t = clamp(((x - s.ax) * abx + (y - s.ay) * aby) / (abx * abx + aby * aby), 0, 1);
        if (Math.hypot(x - s.ax - abx * t, y - s.ay - aby * t) < margin) return false;
      }
    }
    return true;
  }

  makeBall(x, y) {
    return { x, y, z: PHYS.BALL_R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, kind: '', rest: 0, time: 0, lock: null, air: false, cupRef: null, inZone: false, entry: 0, ex: 0, ey: 0, spit: 0, lastDry: [x, y] };
  }

  launch(ball, angle, speed) {
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.vz = 0;
    ball.wx = ball.wy = 0;
    ball.rest = 0;
    ball.time = 0;
    ball.lastDry = [ball.x, ball.y];
  }

  collideMovers(ball, emit) {
    let impact = 0;
    for (const m of this.movers) {
      if (m.type === 'spinner') {
        const a0 = World.spinnerAngle(m, this.t);
        for (let k = 0; k < m.arms; k++) {
          const a = a0 + k * 2 * Math.PI / m.arms;
          const tx = m.x + Math.cos(a) * m.len, ty = m.y + Math.sin(a) * m.len;
          impact = Math.max(impact, hitCapsule(ball, m.x, m.y, tx, ty, m.width / 2, m.speed, PHYS.MOVER_E));
        }
        impact = Math.max(impact, hitCircle(ball, m.x, m.y, m.hub, PHYS.RAIL_E));
      } else if (m.type === 'slider') {
        const s = World.sliderState(m, this.t);
        impact = Math.max(impact, hitBox(ball, s.x, s.y, m.w / 2, m.h / 2, s.vx, s.vy));
      } else if (m.type === 'blade') {
        const s = World.bladeState(m, this.t);
        if (s.on) impact = Math.max(impact, hitBox(ball, s.x, m.y, m.thick / 2, m.thick / 2, s.vx, 0));
      }
    }
    if (emit && impact > 8) emit('mover', impact);
    return impact;
  }

  _collideStatic(ball, emit) {
    if (this.movers.length) this.collideMovers(ball, emit);
    const c = this._cell(ball.x, ball.y);
    if (!c) return;
    let bump = 0, wall = 0, rock = 0;
    for (const b of c.bumps) {
      const v = hitCircle(ball, b.x, b.y, b.r, b.e);
      if (b.e < 0.7) rock = Math.max(rock, v); else bump = Math.max(bump, v);
    }
    for (const k of c.caps) rock = Math.max(rock, hitCapsule(ball, k.ax, k.ay, k.bx, k.by, k.r, 0, k.e));
    for (const s of c.segs) wall = Math.max(wall, hitSeg(ball, s));
    if (emit) {
      if (bump > 8) emit('bumper', bump);
      if (rock > 8) emit('rock', rock);
      if (wall > 8) emit('wall', wall);
    }
  }

  // Cup the ball is at, if any.
  _nearCup(ball) {
    const z = this.cupZone * this.cupZone;
    for (const c of this.cups) {
      const dx = ball.x - c.x, dy = ball.y - c.y;
      if (dx * dx + dy * dy < z) return c;
    }
    return null;
  }

  /*
   * One physics step of a moving ball. Returns null, 'stop', 'cup' or 'water'.
   * step() also moves the course clock on; stepBall() does not (use it for two balls).
   */
  step(ball, dt, emit) {
    this.advance(dt);
    return this.stepBall(ball, dt, emit);
  }

  stepBall(ball, dt, emit) {
    ball.time += dt;
    if (ball.spit > 0) ball.spit -= dt;
    const near = ball.spit > 0 ? null : this._nearCup(ball);
    if (near && !ball.inZone) {
      ball.inZone = true;
      ball.entry = Math.hypot(ball.vx, ball.vy);
      ball.ex = ball.vx; ball.ey = ball.vy;
    } else if (!near && !ball.air) ball.inZone = false;
    if (ball.air || near) {
      const cup = near || ball.cupRef || this.cup;
      ball.cupRef = cup;
      this.cup3 = cup;
      if (this.hungry && cup.real && ball.entry >= 100) {
        const dx = ball.x - cup.x, dy = ball.y - cup.y;
        if (dx * dx + dy * dy < (PHYS.CUP_R - 0.8) ** 2) { if (emit) emit('cup', ball.entry); return 'cup'; }
      }
      const n = PHYS.CUP_SUBSTEPS, h = dt / n;
      for (let i = 0; i < n; i++) {
        const r = this._step3D(ball, h, emit, cup);
        if (r === 'cup') {
          if (!cup.real || (this.hungry && ball.entry < 100)) { this._spitOut(ball, cup, emit); return null; }
          if (emit) emit('cup', ball.entry);
          return 'cup';
        }
        if (r) return r;
      }
      return null;
    }
    return this._step2D(ball, dt, emit);
  }

  // A decoy, or the hungry hole, throws the ball back the way it came.
  _spitOut(ball, cup, emit) {
    const l = Math.hypot(ball.ex, ball.ey) || 1;
    const ux = -ball.ex / l, uy = -ball.ey / l;
    const sp = Math.max(25, this.hungry && cup.real ? 60 + ball.entry : ball.entry);
    ball.x = cup.x + ux * (PHYS.CUP_R + PHYS.BALL_R + 0.8);
    ball.y = cup.y + uy * (PHYS.CUP_R + PHYS.BALL_R + 0.8);
    ball.z = PHYS.BALL_R; ball.vz = 0; ball.air = false; ball.cupRef = null; ball.inZone = false;
    ball.vx = ball.wx = ux * sp; ball.vy = ball.wy = uy * sp;
    ball.spit = 0.35; ball.rest = 0;
    if (emit) emit('spit', sp);
  }

  _step2D(ball, dt, emit) {
    const S = this.surfaceAt(ball.x, ball.y, this._s);
    if (S.water) { if (emit) emit('water'); return 'water'; }
    if (S.kind !== ball.kind) {
      if (emit && ball.kind && S.kind !== ball.kind) emit('surface', S.kind);
      ball.kind = S.kind;
    }
    if (!S.water && S.kind !== 'sand') { ball.lastDry[0] = ball.x; ball.lastDry[1] = ball.y; }
    const belt = S.gvx !== 0 || S.gvy !== 0;
    if (belt) { ball.vx -= S.gvx; ball.vy -= S.gvy; }
    rollDynamics(ball, S, dt);
    if (belt) { ball.vx += S.gvx; ball.vy += S.gvy; }
    if (this.spiral) {
      const sp = Math.hypot(ball.vx, ball.vy), slip = Math.hypot(ball.vx - ball.wx, ball.vy - ball.wy);
      if (sp > 1.5 && slip < 0.5) {
        const om = clamp(this.spiral / sp, -6, 6) * dt, c = Math.cos(om), s = Math.sin(om);
        const vx = ball.vx * c - ball.vy * s, vy = ball.vx * s + ball.vy * c;
        ball.vx = ball.wx = vx; ball.vy = ball.wy = vy;
      }
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    this._collideStatic(ball, emit);
    if (this.portals.length) this._portals(ball, emit);
    if (belt) {
      ball.rest = 0;
      return ball.time > PHYS.MAX_ROLL_TIME ? this._restCheck(ball, S, dt) : null;
    }
    return this._restCheck(ball, S, dt);
  }

  // Rim contact: the lip is a circle of radius CUP_R at ground level (z = 0).
  _rim(ball, cup) {
    const dx = ball.x - cup.x, dy = ball.y - cup.y, d = Math.hypot(dx, dy);
    if (d < 1e-9) return null;
    const hr = d - PHYS.CUP_R, hz = ball.z;
    const dist = Math.hypot(hr, hz);
    if (dist >= PHYS.BALL_R) return null;
    const ex = dx / d, ey = dy / d, kr = hr / dist, kz = hz / dist;
    return { ex, ey, kr, kz, nx: ex * kr, ny: ey * kr, nz: kz, pen: PHYS.BALL_R - dist };
  }

  _step3D(ball, h, emit, cup) {
    const R = PHYS.CUP_R, r = PHYS.BALL_R, g = PHYS.G;
    let dx = ball.x - cup.x, dy = ball.y - cup.y, d = Math.hypot(dx, dy);
    const S = this.surfaceAt(ball.x, ball.y, this._s);
    const onGround = d >= R && ball.z <= r + 1e-4 && ball.vz <= 1e-6;

    if (onGround) {
      if (S.water) { if (emit) emit('water'); return 'water'; }
      ball.z = r;
      ball.vz = 0;
      rollDynamics(ball, S, h);
    } else {
      const lip = this._rim(ball, cup);
      if (lip && lip.nz > 0) {
        const gn = -g * lip.nz;
        ball.vx += (-gn * lip.nx) * (5 / 7) * h;
        ball.vy += (-gn * lip.ny) * (5 / 7) * h;
        ball.vz += (-g - gn * lip.nz) * (5 / 7) * h;
        const vt = (ball.vx * lip.ex + ball.vy * lip.ey) * lip.kz - ball.vz * lip.kr;
        const wb = -ball.wx * lip.ey + ball.wy * lip.ex;
        ball.wx = vt * lip.ex - wb * lip.ey;
        ball.wy = vt * lip.ey + wb * lip.ex;
      } else {
        ball.vz -= g * h;
      }
    }

    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;
    // a moving cup carries a ball that is inside it
    if (ball.z < r - 0.5 && (cup.vx || cup.vy)) { ball.x += cup.vx * h; ball.y += cup.vy * h; }

    dx = ball.x - cup.x; dy = ball.y - cup.y; d = Math.hypot(dx, dy);
    if (d >= R && ball.z < r) {
      ball.z = r;
      if (ball.vz < 0) {
        ball.vz = -ball.vz * PHYS.GROUND_E;
        if (ball.vz < 6) ball.vz = 0;
        else if (emit) emit('land', ball.vz);
      }
    }
    const lip = this._rim(ball, cup);
    if (lip) {
      ball.x += lip.nx * lip.pen;
      ball.y += lip.ny * lip.pen;
      ball.z += lip.nz * lip.pen;
      const vn = ball.vx * lip.nx + ball.vy * lip.ny + ball.vz * lip.nz;
      if (vn < 0) {
        const { ex, ey, kr, kz } = lip;
        const tx = kz * ex, ty = kz * ey, tz = -kr;
        const bx = -ey, by = ex;
        const vt = ball.vx * tx + ball.vy * ty + ball.vz * tz;
        const vb = ball.vx * bx + ball.vy * by;
        const wr = ball.wx * ex + ball.wy * ey, wb = ball.wx * bx + ball.wy * by;
        const vt2 = (5 * vt + 2 * wr) / 7;
        ball.vx = vt2 * tx + vb * bx;
        ball.vy = vt2 * ty + vb * by;
        ball.vz = vt2 * tz;
        ball.wx = vt2 * ex + wb * bx;
        ball.wy = vt2 * ey + wb * by;
        if (emit && -vn > 10) emit('lip', -vn);
      }
    }
    dx = ball.x - cup.x; dy = ball.y - cup.y; d = Math.hypot(dx, dy);
    if (ball.z < 0 && d + r > R && d > 1e-9) {
      const nx = -dx / d, ny = -dy / d, pen = d + r - R;
      ball.x += nx * pen; ball.y += ny * pen;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) { ball.vx -= (1 + PHYS.CUP_E) * vn * nx; ball.vy -= (1 + PHYS.CUP_E) * vn * ny; }
    }
    if (ball.z - r < -PHYS.CUP_DEPTH) {
      ball.z = r - PHYS.CUP_DEPTH;
      if (ball.vz < 0) ball.vz = -ball.vz * 0.3;
    }

    this._collideStatic(ball, emit);

    if (ball.z + r < 0) return 'cup';

    dx = ball.x - cup.x; dy = ball.y - cup.y; d = Math.hypot(dx, dy);
    const settled = d >= R && Math.abs(ball.z - r) < 1e-4 && ball.vz === 0;
    if (settled) {
      if (this.portals.length) this._portals(ball, emit);
      if (d > this.cupZone) { ball.air = false; ball.cupRef = null; }
      return this._restCheck(ball, this.surfaceAt(ball.x, ball.y, this._s), h);
    }
    ball.air = true;
    ball.rest = 0;
    return null;
  }

  _restCheck(ball, S, dt) {
    if (ball.time > PHYS.MAX_ROLL_TIME) { ball.vx = ball.vy = ball.wx = ball.wy = 0; return 'stop'; }
    const slip = Math.hypot(ball.vx - ball.wx, ball.vy - ball.wy);
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp < PHYS.STOP_SPEED && slip < PHYS.STOP_SPEED) {
      const push = Math.hypot(S.ax, S.ay) * 5 / 7;
      ball.rest += dt;
      if (push <= S.roll || ball.rest > PHYS.REST_TIME) {
        ball.vx = ball.vy = ball.wx = ball.wy = 0;
        ball.rest = 0;
        return 'stop';
      }
    } else {
      ball.rest = 0;
    }
    return null;
  }

  // While the ball rests, only moving parts can disturb it. Returns true if it got knocked.
  idle(ball, dt, emit) {
    if (!this.movers.length) return false;
    if (this.collideMovers(ball, emit) > 0) {
      const c = this._cell(ball.x, ball.y);
      if (c) for (const s of c.segs) hitSeg(ball, s);
      if (Math.hypot(ball.vx, ball.vy) > PHYS.STOP_SPEED) { ball.time = 0; return true; }
    }
    return false;
  }

  _portals(ball, emit) {
    if (ball.lock && Math.hypot(ball.x - ball.lock.x, ball.y - ball.lock.y) > PHYS.PORTAL_R + PHYS.BALL_R) ball.lock = null;
    for (const p of this.portals) {
      for (let k = 0; k < (p.oneWay ? 1 : 2); k++) {
        const from = k ? p.b : p.a, to = k ? p.a : p.b;
        if (ball.lock === from) continue;
        if (Math.hypot(ball.x - from.x, ball.y - from.y) < PHYS.PORTAL_R * 0.7) {
          ball.x = to.x;
          ball.y = to.y;
          ball.lock = to;
          if (p.dir != null) {
            const sp = Math.max(30, Math.hypot(ball.vx, ball.vy) * p.keep);
            ball.vx = ball.wx = Math.cos(p.dir) * sp;
            ball.vy = ball.wy = Math.sin(p.dir) * sp;
          }
          if (emit) emit('portal');
          return;
        }
      }
    }
  }

  /*
   * Aim guide: the line on flat ground through the first bounce. Rolling
   * resistance and slopes are left out on purpose: the read view shows those.
   */
  preview(x, y, angle, speed, maxLen, maxBounces = 1) {
    const g = { x, y, z: PHYS.BALL_R, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, wx: 0, wy: 0 };
    const flat = { ax: 0, ay: 0, roll: 0, slide: 1 };
    const pts = [[x, y]];
    const h = 1 / 240, every = 1.5;
    let len = 0, mark = 0, bounces = 0, end = null;
    for (let i = 0; i < 6000 && len < maxLen; i++) {
      rollDynamics(g, flat, h);
      const sp = Math.hypot(g.vx, g.vy);
      if (sp < 1) break;
      g.x += g.vx * h;
      g.y += g.vy * h;
      len += sp * h;
      let hit = 0;
      const c = this._cell(g.x, g.y);
      if (c) {
        for (const b of c.bumps) hit += hitCircle(g, b.x, b.y, b.r, b.e);
        for (const k of c.caps) hit += hitCapsule(g, k.ax, k.ay, k.bx, k.by, k.r, 0, k.e);
        for (const s of c.segs) hit += hitSeg(g, s);
      }
      if (hit > 0 && ++bounces > maxBounces) { end = 'wall'; pts.push([g.x, g.y]); break; }
      if (len - mark >= every) { pts.push([g.x, g.y]); mark = len; }
      if (Math.hypot(g.x - this.cup.x, g.y - this.cup.y) < PHYS.CUP_R * 0.6) { end = 'cup'; break; }
      if (i % 4 === 0 && this.isWater(g.x, g.y)) { end = 'water'; break; }
    }
    return { pts, end };
  }
}

// One whole putt, start to finish, without drawing. Used by the checker, tests and replays.
function simulatePutt(world, x, y, angle, power, t0, opts = {}) {
  world.t = t0;
  const ball = world.makeBall(x, y);
  world.watch = [ball];
  world.launch(ball, angle, shotSpeed(power));
  const max = Math.ceil((PHYS.MAX_ROLL_TIME + 1) / PHYS.DT);
  const path = opts.path ? [[x, y]] : null;
  let res = null;
  for (let i = 0; i < max; i++) {
    res = world.step(ball, PHYS.DT, opts.emit || null);
    if (path && i % 8 === 7) path.push([ball.x, ball.y]);
    if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y)) return { res: 'bad', ball };
    if (res) break;
  }
  if (!res) res = 'stop';
  return { res, ball, path, time: ball.time, lastDry: ball.lastDry };
}

if (typeof module !== 'undefined') {
  module.exports = { PHYS, World, shotSpeed, flatRoll, powerFor, pointInPoly, polyBBox, rectPoly, rollDynamics, contact, hitSeg, hitCircle, hitCapsule, hitBox, collideBalls, heightAt, bilerp, hash01, simulatePutt, clamp };
}

/*
 * Mini Golf — physics.js
 *
 * Real-world physics in centimetres and seconds. No DOM access, so the same
 * code runs in the browser and in Node (tools/check-levels.js).
 * Coordinates: x → right, y → down (canvas convention), z = height.
 *
 * What is modelled, and where the numbers come from:
 *  - Regulation ball (42.67 mm) and hole (108 mm wide, ≥ 101.6 mm deep).
 *  - The putt starts as a skid: sliding friction slows the ball and spins it
 *    up until it rolls without slipping, at 5/7 of its launch speed
 *    (solid sphere, I = 2/5 m r²).
 *  - Rolling resistance is a constant deceleration taken from the Stimpmeter:
 *    a ball released at 1.83 m/s that rolls STIMP cm gives a = v² / 2d.
 *  - Slopes are given as % grade. A rolling ball feels 5/7 of g·sinθ, and
 *    it can only rest on a slope if that is below the rolling resistance
 *    (about 10% grade on this carpet).
 *  - Rails bounce with a restitution of 0.72. Friction at the rail scrubs the
 *    topspin, so a ball that hits a rail head-on comes back with roughly half
 *    its speed and skids before it rolls again. Banks come off a little
 *    flatter than they went in, like a real ball does.
 *  - The hole is simulated in 3D. Once the centre of the ball is past the
 *    lip it pivots over the edge (rolling, so 5/7 of gravity's pull along
 *    the edge) and then falls freely. When it meets the far lip it is the
 *    textbook "rolling ball hits a step": the push into the edge is absorbed
 *    and angular momentum about the edge (topspin included) is conserved.
 *    The ball then either has the energy to roll up over the lip and out, or
 *    it falls back into the hole. Lip-outs, rattling in and skipping over a
 *    hole all come from that, nothing is scripted. A straight putt drops at
 *    up to about 1.3–1.6 m/s, matching published studies (Holmes 1991;
 *    Penner 2002).
 */
'use strict';

const PHYS = (() => {
  const P = {
    // real-world constants
    G: 981,                // gravity (cm/s²)
    BALL_R: 2.1335,        // regulation ball radius (cm)
    CUP_R: 5.4,            // regulation hole radius (cm)
    CUP_DEPTH: 10.2,       // hole depth (cm)
    STIMP: 240,            // carpet speed: Stimpmeter roll in cm (≈ 8 ft, a slowish putting surface)
    STIMP_SPEED: 183,      // Stimpmeter release speed (cm/s)
    MU_SLIDE: 0.25,        // ball–carpet sliding friction during the skid
    RAIL_E: 0.72,          // rail coefficient of restitution
    RAIL_MU: 0.15,         // ball–rail friction during a bounce
    POST_E: 0.75,          // round posts
    MOVER_E: 0.7,          // moving obstacles
    CUP_E: 0.35,           // the plastic cup liner
    GROUND_E: 0.3,         // landing on the carpet after a hop

    // game settings
    WALL: 4,               // rail thickness drawn outside the boundary (cm)
    DT: 1 / 240,           // physics step (s)
    CUP_SUBSTEPS: 4,       // finer steps while the ball is at the hole
    MAX_SPEED: 420,        // launch speed at 100% power (cm/s)
    MIN_SPEED: 10,
    STOP_SPEED: 0.8,       // cm/s
    REST_TIME: 0.4,
    MAX_ROLL_TIME: 40,
    PORTAL_R: 5,

    // per surface: multipliers on rolling resistance and sliding friction
    SURFACE: {
      green:  { roll: 1,    slide: 1 },
      bridge: { roll: 1.15, slide: 1 },
      sand:   { roll: 9,    slide: 2.2 },
      ice:    { roll: 0.12, slide: 0.15 },
    },
  };
  P.ROLL_DECEL = P.STIMP_SPEED * P.STIMP_SPEED / (2 * P.STIMP);   // ≈ 70 cm/s²
  return P;
})();

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// Launch speed for a given power (0–1). Linear, like a pendulum putting stroke.
function shotSpeed(power) {
  return PHYS.MIN_SPEED + (PHYS.MAX_SPEED - PHYS.MIN_SPEED) * clamp(power, 0, 1);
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

/* ---------------- ball on the carpet ----------------
 * v = (vx, vy) is the velocity of the centre. w = (wx, wy) is the velocity the
 * ball's spin alone would roll it at. v ≠ w means it is skidding.
 * S.ax/S.ay: downhill pull g·grade (cm/s²); S.roll/S.slide: surface multipliers.
 */
function rollDynamics(ball, S, dt) {
  const roll = PHYS.ROLL_DECEL * S.roll;
  const muG = PHYS.MU_SLIDE * S.slide * PHYS.G;
  const sx = ball.vx - ball.wx, sy = ball.vy - ball.wy;
  const slip = Math.hypot(sx, sy);

  if (slip > 0.05) {
    // skidding: friction against the slip slows the ball and spins it up
    const ux = sx / slip, uy = sy / slip;
    const dvx = (S.ax - muG * ux) * dt, dvy = (S.ay - muG * uy) * dt;
    const dwx = 2.5 * muG * ux * dt, dwy = 2.5 * muG * uy * dt;
    const nsx = sx + dvx - dwx, nsy = sy + dvy - dwy;
    if (nsx * sx + nsy * sy <= 0) {
      // starts rolling during this step: angular momentum about the contact point is conserved
      const rx = (5 * ball.vx + 2 * ball.wx) / 7, ry = (5 * ball.vy + 2 * ball.wy) / 7;
      ball.vx = ball.wx = rx;
      ball.vy = ball.wy = ry;
    } else {
      ball.vx += dvx; ball.vy += dvy;
      ball.wx += dwx; ball.wy += dwy;
    }
    return;
  }

  // rolling: slopes act at 5/7 g·sinθ, rolling resistance opposes the motion
  const px = S.ax * 5 / 7, py = S.ay * 5 / 7;
  const push = Math.hypot(px, py);
  const sp = Math.hypot(ball.vx, ball.vy);
  let ax, ay;
  if (sp > 1e-6) {
    ax = px - roll * ball.vx / sp;
    ay = py - roll * ball.vy / sp;
  } else if (push > roll) {
    ax = px * (push - roll) / push;     // starts rolling down a steep slope
    ay = py * (push - roll) / push;
  } else {
    ball.vx = ball.vy = ball.wx = ball.wy = 0;   // held by rolling resistance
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
  const J = -(1 + e) * vn;                        // normal impulse per unit mass
  const tx = -ny, ty = nx;
  const vt = rvx * tx + rvy * ty;
  const dvt = -Math.sign(vt) * Math.min(Math.abs(vt) * 2 / 7, mu * J);   // rail friction
  ball.vx += nx * J + tx * dvt;
  ball.vy += ny * J + ty * dvt;
  // the rail touches the ball at its equator: friction there scrubs spin heading into the rail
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
  return contact(ball, nx, ny, R - d, 0, 0, PHYS.RAIL_E, PHYS.RAIL_MU);
}

function hitCircle(ball, cx, cy, r, e) {
  const dx = ball.x - cx, dy = ball.y - cy, R = r + PHYS.BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  if (d < 1e-7) return contact(ball, 0, -1, R, 0, 0, e, PHYS.RAIL_MU);
  return contact(ball, dx / d, dy / d, R - d, 0, 0, e, PHYS.RAIL_MU);
}

// Capsule from pivot (px,py) to tip (tx,ty), radius rad, spinning at omega rad/s.
function hitArm(ball, px, py, tx, ty, rad, omega) {
  const abx = tx - px, aby = ty - py, len2 = abx * abx + aby * aby;
  const t = clamp(((ball.x - px) * abx + (ball.y - py) * aby) / len2, 0, 1);
  const cx = px + abx * t, cy = py + aby * t;
  const dx = ball.x - cx, dy = ball.y - cy, R = PHYS.BALL_R + rad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2);
  let nx, ny;
  if (d > 1e-7) { nx = dx / d; ny = dy / d; } else { const l = Math.sqrt(len2); nx = -aby / l; ny = abx / l; }
  const qx = cx + nx * rad - px, qy = cy + ny * rad - py;
  return contact(ball, nx, ny, R - d, -omega * qy, omega * qx, PHYS.MOVER_E, PHYS.RAIL_MU);
}

// Axis-aligned box centred at (cx,cy), half sizes hw/hh, moving at (cvx,cvy).
function hitBox(ball, cx, cy, hw, hh, cvx, cvy) {
  const R = PHYS.BALL_R;
  const qx = clamp(ball.x, cx - hw, cx + hw), qy = clamp(ball.y, cy - hh, cy + hh);
  const dx = ball.x - qx, dy = ball.y - qy, d2 = dx * dx + dy * dy;
  if (d2 > 1e-12) {
    if (d2 >= R * R) return 0;
    const d = Math.sqrt(d2);
    return contact(ball, dx / d, dy / d, R - d, cvx, cvy, PHYS.MOVER_E, PHYS.RAIL_MU);
  }
  const ox = hw - Math.abs(ball.x - cx), oy = hh - Math.abs(ball.y - cy);
  if (ox < oy) return contact(ball, Math.sign(ball.x - cx) || 1, 0, ox + R, cvx, cvy, PHYS.MOVER_E, PHYS.RAIL_MU);
  return contact(ball, 0, Math.sign(ball.y - cy) || 1, oy + R, cvx, cvy, PHYS.MOVER_E, PHYS.RAIL_MU);
}

/* ---------------- world ---------------- */

class World {
  constructor(level) {
    this.level = level;
    this.t = 0;
    this.boundary = level.boundary;
    this.walls = level.walls || [];
    this.cup = { x: level.cup[0], y: level.cup[1] };
    this.tee = { x: level.tee[0], y: level.tee[1] };
    this.bbox = polyBBox(this.boundary);
    this.cupZone = PHYS.CUP_R + PHYS.BALL_R + 0.5;

    this.segs = [];
    this._addPoly(this.boundary);
    for (const w of this.walls) this._addPoly(w);

    this.bumpers = (level.bumpers || []).map(([x, y, r]) => ({ x, y, r }));
    this.zones = (level.zones || []).map(World._zone);
    this.movers = (level.movers || []).map(World._mover);
    this.portals = (level.portals || []).map(p => ({
      a: { x: p.a[0], y: p.a[1] },
      b: { x: p.b[0], y: p.b[1] },
    }));
    this._s = {};
  }

  _addPoly(pts) {
    const m = PHYS.BALL_R + 1;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if (Math.abs(ax - bx) < 1e-9 && Math.abs(ay - by) < 1e-9) continue;
      this.segs.push({
        ax, ay, bx, by,
        minx: Math.min(ax, bx) - m, maxx: Math.max(ax, bx) + m,
        miny: Math.min(ay, by) - m, maxy: Math.max(ay, by) + m,
      });
    }
  }

  static _zone(z) {
    const zone = { type: z.type, grade: z.grade ?? z.strength ?? 0 };
    if (z.circle) {
      const [x, y, r] = z.circle;
      zone.circle = { x, y, r };
      zone.bbox = { minx: x - r, miny: y - r, maxx: x + r, maxy: y + r };
    } else {
      zone.poly = z.poly || rectPoly(...z.rect);
      zone.bbox = polyBBox(zone.poly);
    }
    if (z.dir) {
      const l = Math.hypot(z.dir[0], z.dir[1]) || 1;
      zone.dx = z.dir[0] / l;
      zone.dy = z.dir[1] / l;
    }
    return zone;
  }

  static _mover(m) {
    if (m.type === 'spinner') {
      const width = m.width || 3;
      return {
        type: 'spinner', x: m.x, y: m.y, len: m.len || 25, width,
        arms: m.arms || 4, speed: m.speed ?? 1.2, phase: m.phase || 0, hub: m.hub || width * 1.3,
      };
    }
    if (m.type === 'slider') {
      return {
        type: 'slider', x: m.x, y: m.y, w: m.w || 24, h: m.h || 7,
        dx: m.dx || 0, dy: m.dy || 0, period: m.period || 3, phase: m.phase || 0,
      };
    }
    throw new Error('Unknown mover type: ' + m.type);
  }

  static inZone(z, x, y) {
    const b = z.bbox;
    if (x < b.minx || x > b.maxx || y < b.miny || y > b.maxy) return false;
    if (z.circle) {
      const dx = x - z.circle.x, dy = y - z.circle.y;
      return dx * dx + dy * dy <= z.circle.r * z.circle.r;
    }
    return pointInPoly(x, y, z.poly);
  }

  static spinnerAngle(m, t) { return m.phase + m.speed * t; }

  static sliderState(m, t) {
    const w = 2 * Math.PI / m.period, a = w * t + m.phase;
    const s = Math.sin(a), c = Math.cos(a) * w;
    return { x: m.x + m.dx * s, y: m.y + m.dy * s, vx: m.dx * c, vy: m.dy * c };
  }

  // Ground under (x, y). Later zones override earlier ones; slopes add up.
  surfaceAt(x, y, out = {}) {
    out.kind = 'green'; out.ax = 0; out.ay = 0; out.water = false;
    for (const z of this.zones) {
      if (!World.inZone(z, x, y)) continue;
      switch (z.type) {
        case 'water': out.water = true; break;
        case 'bridge': out.water = false; out.kind = 'bridge'; break;
        case 'land': out.water = false; out.kind = 'green'; break;
        case 'sand': case 'ice': out.kind = z.type; break;
        case 'slope': {
          const a = PHYS.G * z.grade / 100;
          out.ax += z.dx * a; out.ay += z.dy * a;
          break;
        }
        case 'funnel': {     // a cone: + slopes down towards the centre, − is a mound
          const dx = z.circle.x - x, dy = z.circle.y - y, d = Math.hypot(dx, dy);
          if (d > 1e-6) {
            const a = PHYS.G * z.grade / 100;
            out.ax += dx / d * a; out.ay += dy / d * a;
          }
          break;
        }
        default: break;
      }
    }
    const s = PHYS.SURFACE[out.kind];
    out.roll = s.roll;
    out.slide = s.slide;
    return out;
  }

  isWater(x, y) { return this.surfaceAt(x, y, this._s).water; }

  // Legal resting spot? (inside the rails, outside walls and posts)
  isOpen(x, y, margin = 0) {
    if (!pointInPoly(x, y, this.boundary)) return false;
    for (const w of this.walls) if (pointInPoly(x, y, w)) return false;
    for (const b of this.bumpers) if (Math.hypot(x - b.x, y - b.y) < b.r + margin) return false;
    if (margin > 0) {
      for (const s of this.segs) {
        const abx = s.bx - s.ax, aby = s.by - s.ay;
        const t = clamp(((x - s.ax) * abx + (y - s.ay) * aby) / (abx * abx + aby * aby), 0, 1);
        if (Math.hypot(x - s.ax - abx * t, y - s.ay - aby * t) < margin) return false;
      }
    }
    return true;
  }

  makeBall(x, y) {
    return { x, y, z: PHYS.BALL_R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, kind: 'green', rest: 0, time: 0, lock: null, air: false };
  }

  // Hit the ball: it leaves the putter skidding, with no spin yet.
  launch(ball, angle, speed) {
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.vz = 0;
    ball.wx = ball.wy = 0;
    ball.rest = 0;
    ball.time = 0;
  }

  collideMovers(ball, emit) {
    let impact = 0;
    for (const m of this.movers) {
      if (m.type === 'spinner') {
        const a0 = World.spinnerAngle(m, this.t);
        for (let k = 0; k < m.arms; k++) {
          const a = a0 + k * 2 * Math.PI / m.arms;
          const tx = m.x + Math.cos(a) * m.len, ty = m.y + Math.sin(a) * m.len;
          impact = Math.max(impact, hitArm(ball, m.x, m.y, tx, ty, m.width / 2, m.speed));
        }
        impact = Math.max(impact, hitCircle(ball, m.x, m.y, m.hub, PHYS.RAIL_E));
      } else {
        const s = World.sliderState(m, this.t);
        impact = Math.max(impact, hitBox(ball, s.x, s.y, m.w / 2, m.h / 2, s.vx, s.vy));
      }
    }
    if (emit && impact > 8) emit('mover', impact);
    return impact;
  }

  _collideStatic(ball, emit) {
    this.collideMovers(ball, emit);
    let bump = 0, wall = 0;
    for (const b of this.bumpers) bump = Math.max(bump, hitCircle(ball, b.x, b.y, b.r, PHYS.POST_E));
    for (const s of this.segs) wall = Math.max(wall, hitSeg(ball, s));
    if (emit) {
      if (bump > 8) emit('bumper', bump);
      if (wall > 8) emit('wall', wall);
    }
  }

  /*
   * One physics step of a moving ball. Returns null, 'stop', 'cup' or 'water'.
   * Near the hole (or while airborne) it switches to the 3D model with sub-steps.
   */
  step(ball, dt, emit) {
    this.t += dt;
    ball.time += dt;
    const dx = ball.x - this.cup.x, dy = ball.y - this.cup.y;
    if (ball.air || dx * dx + dy * dy < this.cupZone * this.cupZone) {
      const n = PHYS.CUP_SUBSTEPS, h = dt / n;
      for (let i = 0; i < n; i++) {
        const r = this._step3D(ball, h, emit);
        if (r) return r;
      }
      return null;
    }
    return this._step2D(ball, dt, emit);
  }

  _step2D(ball, dt, emit) {
    const S = this.surfaceAt(ball.x, ball.y, this._s);
    if (S.water) { if (emit) emit('water'); return 'water'; }
    if (S.kind !== ball.kind) {
      ball.kind = S.kind;
      if (emit && S.kind === 'sand') emit('sand');
    }
    rollDynamics(ball, S, dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    this._collideStatic(ball, emit);
    if (this.portals.length) this._portals(ball, emit);
    return this._restCheck(ball, S, dt);
  }

  // Rim contact: the lip is a circle of radius CUP_R at carpet level (z = 0).
  _rim(ball) {
    const dx = ball.x - this.cup.x, dy = ball.y - this.cup.y, d = Math.hypot(dx, dy);
    if (d < 1e-9) return null;
    const hr = d - PHYS.CUP_R, hz = ball.z;
    const dist = Math.hypot(hr, hz);
    if (dist >= PHYS.BALL_R) return null;
    const ex = dx / d, ey = dy / d, kr = hr / dist, kz = hz / dist;
    return { ex, ey, kr, kz, nx: ex * kr, ny: ey * kr, nz: kz, pen: PHYS.BALL_R - dist };
  }

  _step3D(ball, h, emit) {
    const R = PHYS.CUP_R, r = PHYS.BALL_R, g = PHYS.G;
    let dx = ball.x - this.cup.x, dy = ball.y - this.cup.y, d = Math.hypot(dx, dy);
    const S = this.surfaceAt(ball.x, ball.y, this._s);
    const onCarpet = d >= R && ball.z <= r + 1e-4 && ball.vz <= 1e-6;

    if (onCarpet) {
      if (S.water) { if (emit) emit('water'); return 'water'; }
      ball.z = r;
      ball.vz = 0;
      rollDynamics(ball, S, h);
    } else {
      const lip = this._rim(ball);
      if (lip && lip.nz > 0) {
        // pivoting over the lip: rolling about the edge feels 5/7 of gravity's pull along it
        const gn = -g * lip.nz;
        ball.vx += (-gn * lip.nx) * (5 / 7) * h;
        ball.vy += (-gn * lip.ny) * (5 / 7) * h;
        ball.vz += (-g - gn * lip.nz) * (5 / 7) * h;
        // ...and its spin follows the motion around the edge
        const vt = (ball.vx * lip.ex + ball.vy * lip.ey) * lip.kz - ball.vz * lip.kr;
        const wb = -ball.wx * lip.ey + ball.wy * lip.ex;
        ball.wx = vt * lip.ex - wb * lip.ey;
        ball.wy = vt * lip.ey + wb * lip.ex;
      } else {
        ball.vz -= g * h;           // free fall
      }
    }

    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;

    // carpet
    dx = ball.x - this.cup.x; dy = ball.y - this.cup.y; d = Math.hypot(dx, dy);
    if (d >= R && ball.z < r) {
      ball.z = r;
      if (ball.vz < 0) {
        ball.vz = -ball.vz * PHYS.GROUND_E;
        if (ball.vz < 6) ball.vz = 0;
        else if (emit) emit('land', ball.vz);
      }
    }
    // lip: a rolling ball meeting an edge. The push into the edge is absorbed and
    // angular momentum about the edge is kept: v_t' = (5 v_t + 2 w) / 7, then it rolls over it.
    const lip = this._rim(ball);
    if (lip) {
      ball.x += lip.nx * lip.pen;
      ball.y += lip.ny * lip.pen;
      ball.z += lip.nz * lip.pen;
      const vn = ball.vx * lip.nx + ball.vy * lip.ny + ball.vz * lip.nz;
      if (vn < 0) {
        const { ex, ey, kr, kz } = lip;
        const tx = kz * ex, ty = kz * ey, tz = -kr;        // direction of rolling over the edge
        const bx = -ey, by = ex;                            // along the rim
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
    // cup liner (the ball is below the lip, inside the hole)
    dx = ball.x - this.cup.x; dy = ball.y - this.cup.y; d = Math.hypot(dx, dy);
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

    // all of the ball is below the lip: holed
    if (ball.z + r < 0) { if (emit) emit('cup'); return 'cup'; }

    dx = ball.x - this.cup.x; dy = ball.y - this.cup.y; d = Math.hypot(dx, dy);
    const settled = d >= R && Math.abs(ball.z - r) < 1e-4 && ball.vz === 0;
    if (settled) {
      if (this.portals.length) this._portals(ball, emit);
      if (d > this.cupZone) ball.air = false;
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
      if (push <= PHYS.ROLL_DECEL * S.roll || ball.rest > PHYS.REST_TIME) {
        ball.vx = ball.vy = ball.wx = ball.wy = 0;
        ball.rest = 0;
        return 'stop';
      }
    } else {
      ball.rest = 0;
    }
    return null;
  }

  // While the ball rests, only moving obstacles can disturb it. Returns true if it got knocked.
  idle(ball, dt, emit) {
    this.t += dt;
    if (!this.movers.length) return false;
    if (this.collideMovers(ball, emit) > 0) {
      for (const s of this.segs) hitSeg(ball, s);
      if (Math.hypot(ball.vx, ball.vy) > PHYS.STOP_SPEED) { ball.time = 0; return true; }
    }
    return false;
  }

  _portals(ball, emit) {
    if (ball.lock && Math.hypot(ball.x - ball.lock.x, ball.y - ball.lock.y) > PHYS.PORTAL_R + PHYS.BALL_R) {
      ball.lock = null;
    }
    for (const p of this.portals) {
      for (let k = 0; k < 2; k++) {
        const from = k ? p.b : p.a, to = k ? p.a : p.b;
        if (ball.lock === from) continue;
        if (Math.hypot(ball.x - from.x, ball.y - from.y) < PHYS.PORTAL_R * 0.6) {
          ball.x = to.x;
          ball.y = to.y;
          ball.lock = to;
          if (emit) emit('portal');
          return;
        }
      }
    }
  }

  /*
   * Aim guide: where the ball would go on flat carpet, including how it skids
   * and comes off the first rail. Rolling resistance is left out on purpose,
   * so the guide shows the line, not how far the ball will roll.
   */
  preview(x, y, angle, speed, maxLen, maxBounces = 1) {
    const g = { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, wx: 0, wy: 0 };
    const flat = { ax: 0, ay: 0, roll: 0, slide: 1 };
    const pts = [[x, y]];
    const h = 1 / 240, every = 0.8;
    let len = 0, mark = 0, bounces = 0, end = null;
    for (let i = 0; i < 4000 && len < maxLen; i++) {
      rollDynamics(g, flat, h);
      const sp = Math.hypot(g.vx, g.vy);
      if (sp < 1) break;
      g.x += g.vx * h;
      g.y += g.vy * h;
      len += sp * h;
      let hit = 0;
      for (const b of this.bumpers) hit += hitCircle(g, b.x, b.y, b.r, PHYS.POST_E);
      for (const s of this.segs) hit += hitSeg(g, s);
      if (hit > 0 && ++bounces > maxBounces) { end = 'wall'; pts.push([g.x, g.y]); break; }
      if (len - mark >= every) { pts.push([g.x, g.y]); mark = len; }
      if (Math.hypot(g.x - this.cup.x, g.y - this.cup.y) < PHYS.CUP_R * 0.6) { end = 'cup'; break; }
      if (this.isWater(g.x, g.y)) { end = 'water'; break; }
    }
    return { pts, end };
  }
}

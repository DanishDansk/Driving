/*
 * Mini Golf — render.js
 * Canvas 2D renderer. Everything that never moves (lawn, rails, sand, cup...)
 * is drawn once per hole/resize into an offscreen layer; each frame just
 * copies that layer and draws what moves on top. Cheap phones stay smooth.
 *
 * Camera: the hole is scaled to fit the free screen area and, when that gives a
 * bigger picture (landscape screens), rotated 90° so the tee sits on the left.
 * Light comes from the top-left of the screen whatever the rotation.
 */
'use strict';

const COL = {
  lawn0: '#2f6a42', lawn1: '#12301d',
  green: '#47a95a', stripe: 'rgba(255,255,255,0.05)',
  railTop: '#c98a4b', railLight: '#e3b07a', railSide: '#7d4f27', railEdge: '#5a3818',
  sand: '#ead69c', sandEdge: '#d5b978', sandDot: 'rgba(150,110,50,0.28)',
  water: '#2f92d8', waterDeep: '#1d6db1', waterEdge: 'rgba(200,235,255,0.75)',
  bridge: '#b9814b', bridgeLine: '#8b5a2e', bridgeEdge: '#6e4422',
  ice: '#d9f4fc',
  bumper: '#ef5350', bumperSide: '#9e2f2c', bumperTop: '#ff8f85',
  cup: '#070d09', cupWall: '#2a3a24',
  flag: '#ff4d5a', pole: '#f4f4f4',
};

const TAU = Math.PI * 2;
// World units are centimetres. Decoration sizes below were tuned relative to the
// ball, so they are written as multiples of U (1/12 of the ball radius).
const U = PHYS.BALL_R / 12;

function tracePoly(c, pts) {
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
}

function traceZone(c, z) {
  if (z.circle) {
    c.moveTo(z.circle.x + z.circle.r, z.circle.y);
    c.arc(z.circle.x, z.circle.y, z.circle.r, 0, TAU);
  } else {
    tracePoly(c, z.poly);
  }
}

function traceRoundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function seeded(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function distToPoly(x, y, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const abx = bx - ax, aby = by - ay, l2 = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / l2));
    best = Math.min(best, Math.hypot(x - ax - abx * t, y - ay - aby * t));
  }
  return best;
}

function powerColor(p) {
  // green → yellow → red
  const h = 120 - 120 * Math.min(1, Math.max(0, p));
  return `hsl(${h}, 90%, 55%)`;
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.lctx = this.layer.getContext('2d');
    this.world = null;
    this.levelIndex = 0;
    this.v = { rot: 0, s: 1, cx: 0, cy: 0, wcx: 0, wcy: 0, dpr: 1, w: 1, h: 1 };
    this.fit = { x: 0, y: 0, w: 1, h: 1 };
    this.dirty = true;
    this.flagAlpha = 1;
  }

  setWorld(world, index) {
    this.world = world;
    this.levelIndex = index;
    this._updateView();
    this.dirty = true;
  }

  // cssW/cssH: canvas size in CSS px. fit: the screen rectangle the hole must fit into.
  resize(cssW, cssH, dpr, fit) {
    const v = this.v;
    v.dpr = dpr; v.w = cssW; v.h = cssH;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.layer.width = this.canvas.width;
    this.layer.height = this.canvas.height;
    this.fit = fit;
    this._updateView();
    this.dirty = true;
  }

  _updateView() {
    if (!this.world) return;
    const b = this.world.bbox, pad = PHYS.WALL + 3;
    const W = b.maxx - b.minx + pad * 2, H = b.maxy - b.miny + pad * 2;
    const f = this.fit, v = this.v;
    const upright = Math.min(f.w / W, f.h / H);
    const rotated = Math.min(f.w / H, f.h / W);
    v.rot = rotated > upright * 1.05 ? 1 : 0;
    v.s = Math.max(0.05, v.rot ? rotated : upright);
    v.wcx = (b.minx + b.maxx) / 2;
    v.wcy = (b.miny + b.maxy) / 2;
    v.cx = f.x + f.w / 2;
    v.cy = f.y + f.h / 2;
  }

  // world → CSS px
  w2s(x, y) {
    const v = this.v, dx = x - v.wcx, dy = y - v.wcy;
    return v.rot ? [v.cx - dy * v.s, v.cy + dx * v.s] : [v.cx + dx * v.s, v.cy + dy * v.s];
  }

  // CSS px → world
  s2w(X, Y) {
    const v = this.v, dX = (X - v.cx) / v.s, dY = (Y - v.cy) / v.s;
    return v.rot ? [v.wcx + dY, v.wcy - dX] : [v.wcx + dX, v.wcy + dY];
  }

  // a screen-space vector (CSS px) expressed in world units
  vecToWorld(dX, dY) {
    const v = this.v;
    return v.rot ? [dY / v.s, -dX / v.s] : [dX / v.s, dY / v.s];
  }

  applyWorld(c) {
    const v = this.v, k = v.dpr * v.s;
    if (v.rot) c.setTransform(0, k, -k, 0, v.dpr * (v.cx + v.s * v.wcy), v.dpr * (v.cy - v.s * v.wcx));
    else c.setTransform(k, 0, 0, k, v.dpr * (v.cx - v.s * v.wcx), v.dpr * (v.cy - v.s * v.wcy));
  }

  applyScreen(c) {
    const d = this.v.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
  }

  /* ---------------- static layer ---------------- */

  _drawLayer() {
    const c = this.lctx, w = this.world, v = this.v;
    const W = this.layer.width, H = this.layer.height, dpr = v.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);

    const g = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
    g.addColorStop(0, COL.lawn0);
    g.addColorStop(1, COL.lawn1);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    this._decor(c);

    this.applyWorld(c);
    const B = w.boundary, bb = w.bbox, big = 20000;
    const side = this.vecToWorld(0, 5);      // pseudo-3D: walls are 5px tall on screen
    const sweep = (fn) => { for (let k = 1; k <= 5; k++) { c.save(); c.translate(side[0] * k / 5, side[1] * k / 5); fn(); c.restore(); } };

    // course drop shadow
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = 22 * dpr;
    c.shadowOffsetX = 4 * dpr;
    c.shadowOffsetY = 10 * dpr;
    c.lineJoin = 'round';
    c.lineWidth = PHYS.WALL * 2;
    c.fillStyle = c.strokeStyle = COL.railSide;
    c.beginPath(); tracePoly(c, B);
    c.fill(); c.stroke();
    c.restore();

    // rail: outer face + top, clipped to outside the playing area
    c.save();
    c.beginPath(); c.rect(-big, -big, big * 2, big * 2); tracePoly(c, B);
    c.clip('evenodd');
    c.lineJoin = 'round';
    c.lineWidth = PHYS.WALL * 2;
    c.strokeStyle = COL.railSide;
    sweep(() => { c.beginPath(); tracePoly(c, B); c.stroke(); });
    c.beginPath(); tracePoly(c, B);
    c.strokeStyle = COL.railEdge; c.lineWidth = PHYS.WALL * 2; c.stroke();
    c.strokeStyle = COL.railTop; c.lineWidth = PHYS.WALL * 2 - 4; c.stroke();
    c.strokeStyle = COL.railLight; c.lineWidth = PHYS.WALL * 0.75; c.stroke();
    c.restore();

    // playing surface, clipped to inside
    c.save();
    c.beginPath(); tracePoly(c, B); c.clip();
    c.fillStyle = COL.green;
    c.fillRect(bb.minx - 60, bb.miny - 60, bb.maxx - bb.minx + 120, bb.maxy - bb.miny + 120);
    c.fillStyle = COL.stripe;
    for (let y = bb.miny - 30; y < bb.maxy + 30; y += 30) c.fillRect(bb.minx - 60, y, bb.maxx - bb.minx + 120, 15);
    const rnd = seeded(7 + this.levelIndex);
    c.fillStyle = 'rgba(0,0,0,0.05)';
    const grains = Math.round((bb.maxx - bb.minx) * (bb.maxy - bb.miny) / (260 * U * U));
    for (let i = 0; i < grains; i++) c.fillRect(bb.minx + rnd() * (bb.maxx - bb.minx), bb.miny + rnd() * (bb.maxy - bb.miny), 2 * U, 2 * U);
    this._staticZones(c, rnd);
    // inner face of the rail, visible along top edges
    c.beginPath(); c.rect(-big, -big, big * 2, big * 2);
    c.save(); c.translate(side[0], side[1]); tracePoly(c, B); c.restore();
    c.fillStyle = COL.railSide;
    c.fill('evenodd');
    // soft shade along the rails
    c.beginPath(); tracePoly(c, B);
    c.strokeStyle = 'rgba(0,0,0,0.10)';
    c.lineWidth = 18 * U; c.stroke();
    c.lineWidth = 8 * U; c.stroke();
    c.restore();

    // tee mat
    const T = w.tee;
    c.fillStyle = 'rgba(0,0,0,0.13)';
    c.beginPath(); c.arc(T.x, T.y, PHYS.BALL_R * 2, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2 * U;
    c.setLineDash([4 * U, 5 * U]); c.stroke(); c.setLineDash([]);

    // solid blocks
    for (const poly of w.walls) {
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.35)';
      c.shadowBlur = 10 * dpr; c.shadowOffsetX = 3 * dpr; c.shadowOffsetY = 6 * dpr;
      c.fillStyle = COL.railSide;
      c.beginPath(); tracePoly(c, poly); c.fill();
      c.restore();
      c.fillStyle = COL.railSide;
      sweep(() => { c.beginPath(); tracePoly(c, poly); c.fill(); });
      c.beginPath(); tracePoly(c, poly);
      c.fillStyle = COL.railTop; c.fill();
      c.save(); c.clip();
      c.strokeStyle = COL.railLight; c.lineWidth = 8 * U; c.stroke();
      c.restore();
      c.strokeStyle = COL.railEdge; c.lineWidth = 1.5 * U; c.stroke();
    }

    // posts
    for (const b of w.bumpers) {
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.35)';
      c.shadowBlur = 8 * dpr; c.shadowOffsetX = 3 * dpr; c.shadowOffsetY = 6 * dpr;
      c.fillStyle = COL.bumperSide;
      c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill();
      c.restore();
      c.fillStyle = COL.bumperSide;
      sweep(() => { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill(); });
      const hl = this.vecToWorld(-b.r * 0.35 * v.s, -b.r * 0.35 * v.s);
      const gr = c.createRadialGradient(b.x + hl[0], b.y + hl[1], 1, b.x, b.y, b.r);
      gr.addColorStop(0, COL.bumperTop);
      gr.addColorStop(1, COL.bumper);
      c.fillStyle = gr;
      c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2.5 * U;
      c.beginPath(); c.arc(b.x, b.y, b.r * 0.55, 0, TAU); c.stroke();
    }

    // cup
    const C = w.cup, R = PHYS.CUP_R;
    const down = this.vecToWorld(0, 1), dl = Math.hypot(down[0], down[1]) || 1;
    c.fillStyle = 'rgba(255,255,255,0.14)';
    c.beginPath(); c.arc(C.x, C.y, R + 1.2, 0, TAU); c.fill();
    c.fillStyle = COL.cupWall;
    c.beginPath(); c.arc(C.x, C.y, R, 0, TAU); c.fill();
    c.save(); c.clip();
    c.fillStyle = COL.cup;
    c.beginPath(); c.arc(C.x + down[0] / dl * R * 0.4, C.y + down[1] / dl * R * 0.4, R, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 0.5;
    c.beginPath(); c.arc(C.x, C.y, R - 0.25, 0, TAU); c.stroke();
  }

  _staticZones(c, rnd) {
    for (const z of this.world.zones) {
      const bb = z.bbox;
      c.save();
      c.beginPath(); traceZone(c, z);
      switch (z.type) {
        case 'sand': {
          c.fillStyle = COL.sand; c.fill();
          c.clip();
          c.fillStyle = COL.sandDot;
          const n = Math.round((bb.maxx - bb.minx) * (bb.maxy - bb.miny) / (60 * U * U));
          for (let i = 0; i < n; i++) {
            c.fillRect(bb.minx + rnd() * (bb.maxx - bb.minx), bb.miny + rnd() * (bb.maxy - bb.miny), 2.2 * U, 2.2 * U);
          }
          c.beginPath(); traceZone(c, z);
          c.strokeStyle = COL.sandEdge; c.lineWidth = 8 * U; c.stroke();
          break;
        }
        case 'water': {
          const g = c.createLinearGradient(0, bb.miny, 0, bb.maxy);
          g.addColorStop(0, COL.water);
          g.addColorStop(1, COL.waterDeep);
          c.fillStyle = g; c.fill();
          c.clip();
          c.beginPath(); traceZone(c, z);
          c.strokeStyle = 'rgba(0,40,80,0.35)'; c.lineWidth = 14 * U; c.stroke();
          c.strokeStyle = COL.waterEdge; c.lineWidth = 4 * U; c.stroke();
          break;
        }
        case 'land': {
          c.fillStyle = COL.green; c.fill();
          c.clip();
          c.fillStyle = COL.stripe;
          for (let y = bb.miny - 30; y < bb.maxy + 30; y += 30) c.fillRect(bb.minx - 10, y, bb.maxx - bb.minx + 20, 15);
          c.beginPath(); traceZone(c, z);
          c.strokeStyle = COL.sandEdge; c.lineWidth = 5 * U; c.stroke();
          break;
        }
        case 'ice': {
          c.fillStyle = COL.ice; c.fill();
          c.clip();
          c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2 * U;
          for (let i = 0; i < 26; i++) {
            const x = bb.minx + rnd() * (bb.maxx - bb.minx), y = bb.miny + rnd() * (bb.maxy - bb.miny);
            c.beginPath(); c.moveTo(x, y); c.lineTo(x + (20 + rnd() * 30) * U, y - (8 + rnd() * 10) * U); c.stroke();
          }
          c.beginPath(); traceZone(c, z);
          c.strokeStyle = 'rgba(120,190,220,0.6)'; c.lineWidth = 4 * U; c.stroke();
          break;
        }
        case 'slope': {
          c.fillStyle = 'rgba(10,50,20,0.13)'; c.fill();
          c.clip();
          c.beginPath(); traceZone(c, z);
          c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 4 * U;
          c.setLineDash([10 * U, 10 * U]); c.stroke(); c.setLineDash([]);
          break;
        }
        case 'funnel': {
          const { x, y, r } = z.circle;
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          if (z.grade > 0) { g.addColorStop(0, 'rgba(0,30,10,0.28)'); g.addColorStop(1, 'rgba(0,30,10,0)'); }
          else { g.addColorStop(0, 'rgba(255,255,220,0.30)'); g.addColorStop(1, 'rgba(255,255,220,0)'); }
          c.fillStyle = g; c.fill();
          c.strokeStyle = z.grade > 0 ? 'rgba(0,30,10,0.16)' : 'rgba(255,255,255,0.16)';
          c.lineWidth = 1.5 * U;
          for (const f of [0.35, 0.65, 0.95]) { c.beginPath(); c.arc(x, y, r * f, 0, TAU); c.stroke(); }
          break;
        }
        default: break;
      }
      c.restore();
    }
  }

  // trees and flowers around the course, in screen space
  _decor(c) {
    const w = this.world, v = this.v, dpr = v.dpr;
    const W = this.layer.width, H = this.layer.height;
    const rnd = seeded(1000 + this.levelIndex * 77);
    const count = Math.round((W * H) / (dpr * dpr) / 5200);
    const greens = ['#2e7d32', '#357f3a', '#2a6b33', '#3d8c43', '#24602c'];
    const blooms = ['#fff6c2', '#ffd1e3', '#ffffff', '#ffe082', '#d7c4ff'];
    const keepOut = PHYS.WALL + 10 * U;
    c.fillStyle = 'rgba(255,255,255,0.025)';
    for (let i = 0; i < count * 12; i++) c.fillRect(rnd() * W, rnd() * H, 2 * dpr, 2 * dpr);
    for (let i = 0; i < count; i++) {
      const X = rnd() * W, Y = rnd() * H;
      const isTree = rnd() < 0.7;
      const r = (isTree ? 13 + rnd() * 18 : 8 + rnd() * 6) * dpr;
      const [wx, wy] = this.s2w(X / dpr, Y / dpr);
      const rw = r / dpr / v.s;
      if (pointInPoly(wx, wy, w.boundary) || distToPoly(wx, wy, w.boundary) < rw + keepOut) continue;
      if (isTree) {
        c.fillStyle = 'rgba(0,0,0,0.25)';
        c.beginPath(); c.arc(X + r * 0.25, Y + r * 0.35, r, 0, TAU); c.fill();
        const base = greens[(rnd() * greens.length) | 0];
        c.fillStyle = base;
        c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.10)';
        c.beginPath(); c.arc(X - r * 0.28, Y - r * 0.3, r * 0.55, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.beginPath(); c.arc(X - r * 0.38, Y - r * 0.42, r * 0.28, 0, TAU); c.fill();
      } else {
        const col = blooms[(rnd() * blooms.length) | 0];
        for (let k = 0; k < 5; k++) {
          c.fillStyle = col;
          c.beginPath(); c.arc(X + (rnd() - 0.5) * r * 2, Y + (rnd() - 0.5) * r * 2, 1.8 * dpr, 0, TAU); c.fill();
        }
      }
    }
  }

  /* ---------------- per frame ---------------- */

  draw(G, drag) {
    const c = this.ctx, w = this.world;
    if (!w) return;
    if (this.dirty) { this._drawLayer(); this.dirty = false; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.layer, 0, 0);

    const t = G.time;
    this.applyWorld(c);
    this._animatedZones(c, t);
    this._bridges(c);
    this._portals(c, t);
    this._movers(c);
    this._ball(c, G);

    this.applyScreen(c);
    const aiming = G.mode === 'play' && G.phase === 'rest' && G.aim.active && G.aim.valid;
    if (G.mode === 'play' && G.phase === 'rest') this._halo(c, G, t);
    if (aiming) this._aim(c, G);
    this._flag(c, G, t);
    this._particles(c, G.particles);
    if (drag && drag.id !== null && G.aim.active) this._sling(c, drag, G.aim);
    if (aiming) this._powerLabel(c, G);
  }

  _clipCourse(c) {
    c.beginPath(); tracePoly(c, this.world.boundary); c.clip();
  }

  _animatedZones(c, t) {
    const zones = this.world.zones;
    const lands = zones.filter(z => z.type === 'land');
    for (const z of zones) {
      if (z.type !== 'water' && z.type !== 'slope' && z.type !== 'funnel') continue;
      c.save();
      this._clipCourse(c);
      c.beginPath(); traceZone(c, z);
      if (z.type === 'water') { for (const l of lands) traceZone(c, l); c.clip('evenodd'); } else c.clip();
      const bb = z.bbox;
      if (z.type === 'water') {
        c.strokeStyle = 'rgba(255,255,255,0.32)';
        c.lineWidth = 2 * U;
        c.lineCap = 'round';
        c.setLineDash([12 * U, 22 * U]);
        let row = 0;
        for (let y = bb.miny + 12 * U; y < bb.maxy; y += 16 * U, row++) {
          c.beginPath();
          for (let x = bb.minx; x <= bb.maxx + 12 * U; x += 12 * U) {
            const yy = y + Math.sin(x / U * 0.05 + t * 1.6 + row) * 3 * U;
            if (x === bb.minx) c.moveTo(x, yy); else c.lineTo(x, yy);
          }
          c.lineDashOffset = (-t * 18 - row * 11) * U;
          c.stroke();
        }
        c.setLineDash([]);
      } else if (z.type === 'slope') {
        const cx = (bb.minx + bb.maxx) / 2, cy = (bb.miny + bb.maxy) / 2;
        const R = Math.hypot(bb.maxx - bb.minx, bb.maxy - bb.miny) / 2 + 10;
        const sp = 46 * U, off = (t * 28 * U * Math.max(0.4, z.grade / 8)) % sp;
        c.translate(cx, cy);
        c.rotate(Math.atan2(z.dy, z.dx));
        const onIce = this.world.surfaceAt(cx, cy).kind === 'ice';   // white arrows vanish on pale ice
        c.strokeStyle = onIce ? 'rgba(30,90,125,0.4)' : `rgba(255,255,255,${Math.min(0.32, 0.12 + z.grade * 0.012)})`;
        c.lineWidth = 4 * U; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath();
        for (let x = -R - sp + off; x < R; x += sp) {
          for (let y = -R; y < R; y += sp) {
            c.moveTo(x - 7 * U, y - 9 * U); c.lineTo(x + 3 * U, y); c.lineTo(x - 7 * U, y + 9 * U);
          }
        }
        c.stroke();
      } else {
        const { x, y, r } = z.circle;
        c.lineWidth = 2 * U;
        c.strokeStyle = '#fff';
        for (let k = 0; k < 3; k++) {
          let f = (t * 0.35 + k / 3) % 1;
          if (z.grade > 0) f = 1 - f;
          c.globalAlpha = 0.3 * Math.sin(Math.PI * f);
          c.beginPath(); c.arc(x, y, Math.max(0.2, r * f), 0, TAU); c.stroke();
        }
        c.globalAlpha = 1;
      }
      c.restore();
    }
  }

  _bridges(c) {
    const sh = this.vecToWorld(3, 6);
    for (const z of this.world.zones) {
      if (z.type !== 'bridge') continue;
      const bb = z.bbox;
      c.save();
      this._clipCourse(c);
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.save(); c.translate(sh[0], sh[1]); c.beginPath(); traceZone(c, z); c.fill(); c.restore();
      c.beginPath(); traceZone(c, z);
      c.fillStyle = COL.bridge; c.fill();
      c.save(); c.clip();
      c.strokeStyle = COL.bridgeLine; c.lineWidth = 1.6 * U;
      c.beginPath();
      const gap = 11 * U;
      if (bb.maxy - bb.miny > bb.maxx - bb.minx) {
        for (let y = bb.miny + gap; y < bb.maxy; y += gap) { c.moveTo(bb.minx, y); c.lineTo(bb.maxx, y); }
      } else {
        for (let x = bb.minx + gap; x < bb.maxx; x += gap) { c.moveTo(x, bb.miny); c.lineTo(x, bb.maxy); }
      }
      c.stroke();
      c.restore();
      c.beginPath(); traceZone(c, z);
      c.strokeStyle = COL.bridgeEdge; c.lineWidth = 3 * U; c.stroke();
      c.restore();
    }
  }

  _portals(c, t) {
    const R = PHYS.PORTAL_R;
    for (const p of this.world.portals) {
      for (const e of [p.a, p.b]) {
        const g = c.createRadialGradient(e.x, e.y, R * 0.1, e.x, e.y, R * 1.6);
        g.addColorStop(0, 'rgba(30,0,60,0.95)');
        g.addColorStop(0.5, 'rgba(120,60,230,0.85)');
        g.addColorStop(1, 'rgba(170,110,255,0)');
        c.fillStyle = g;
        c.beginPath(); c.arc(e.x, e.y, R * 1.6, 0, TAU); c.fill();
        c.strokeStyle = '#e2ccff'; c.lineWidth = R * 0.11; c.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          const a = t * 3 + k * TAU / 3;
          c.beginPath(); c.arc(e.x, e.y, R * 0.95, a, a + 1.1); c.stroke();
        }
        c.strokeStyle = 'rgba(226,204,255,0.6)'; c.lineWidth = R * 0.07;
        for (let k = 0; k < 2; k++) {
          const a = -t * 4.5 + k * Math.PI;
          c.beginPath(); c.arc(e.x, e.y, R * 0.55, a, a + 1.4); c.stroke();
        }
      }
    }
  }

  _movers(c) {
    const w = this.world;
    if (!w.movers.length) return;
    const sh = this.vecToWorld(3, 7), sd = this.vecToWorld(0, 5);
    for (const m of w.movers) {
      if (m.type === 'spinner') {
        const a0 = World.spinnerAngle(m, w.t);
        const tips = [];
        for (let k = 0; k < m.arms; k++) {
          const a = a0 + k * TAU / m.arms;
          tips.push([m.x + Math.cos(a) * m.len, m.y + Math.sin(a) * m.len]);
        }
        const arms = (dx, dy, color, width) => {
          c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round';
          c.beginPath();
          for (const [tx, ty] of tips) { c.moveTo(m.x + dx, m.y + dy); c.lineTo(tx + dx, ty + dy); }
          c.stroke();
        };
        arms(sh[0], sh[1], 'rgba(0,0,0,0.25)', m.width);
        arms(sd[0], sd[1], '#6b4423', m.width);
        arms(0, 0, '#f3ead7', m.width);
        arms(0, 0, '#d64545', m.width * 0.36);
        c.fillStyle = '#6b4423';
        c.beginPath(); c.arc(m.x + sd[0], m.y + sd[1], m.hub, 0, TAU); c.fill();
        c.fillStyle = '#a8693c';
        c.beginPath(); c.arc(m.x, m.y, m.hub, 0, TAU); c.fill();
        c.fillStyle = '#5a3418';
        c.beginPath(); c.arc(m.x, m.y, m.hub * 0.45, 0, TAU); c.fill();
      } else {
        const s = World.sliderState(m, w.t);
        const x = s.x - m.w / 2, y = s.y - m.h / 2, rr = Math.min(m.h * 0.3, 6 * U);
        c.fillStyle = 'rgba(0,0,0,0.25)';
        c.beginPath(); traceRoundRect(c, x + sh[0], y + sh[1], m.w, m.h, rr); c.fill();
        c.fillStyle = '#8a6510';
        c.beginPath(); traceRoundRect(c, x + sd[0], y + sd[1], m.w, m.h, rr); c.fill();
        c.beginPath(); traceRoundRect(c, x, y, m.w, m.h, rr);
        c.fillStyle = '#ffc83d'; c.fill();
        c.save(); c.clip();
        c.fillStyle = 'rgba(40,30,0,0.55)';
        const st = m.h * 0.7;
        for (let i = -m.h; i < m.w + m.h; i += st * 2) {
          c.beginPath();
          c.moveTo(x + i, y + m.h); c.lineTo(x + i + st, y + m.h);
          c.lineTo(x + i + st + m.h, y); c.lineTo(x + i + m.h, y);
          c.closePath(); c.fill();
        }
        c.restore();
        c.strokeStyle = '#5c4208'; c.lineWidth = m.h * 0.08;
        c.beginPath(); traceRoundRect(c, x, y, m.w, m.h, rr); c.stroke();
      }
    }
  }

  // Ball, with its height: hops lift it off its shadow, dropping into the hole darkens it.
  _ball(c, G) {
    const b = G.ball, w = this.world;
    if (!b || G.phase === 'splash' || G.phase === 'sunk') return;
    const r = PHYS.BALL_R;
    let x = b.x, y = b.y, z = b.z;
    if (G.phase === 'sinking') {
      const f = Math.min(1, G.phaseT / 0.3);
      x = G.sinkFrom.x + (w.cup.x - G.sinkFrom.x) * f;
      y = G.sinkFrom.y + (w.cup.y - G.sinkFrom.y) * f;
      z = G.sinkFrom.z + (r - PHYS.CUP_DEPTH - G.sinkFrom.z) * f;
    }
    const depth = clamp((r - z) / (2.2 * r), 0, 1);      // 0 on the carpet, 1 at the bottom of the cup
    const lift = Math.max(0, z - r);
    const k = 1 - 0.22 * depth;
    const R = r * k;

    const tr = G.trail;
    for (let i = 0; i < tr.length; i++) {
      const f = (i + 1) / (tr.length + 1);
      c.fillStyle = `rgba(255,255,255,${0.18 * f})`;
      c.beginPath(); c.arc(tr[i][0], tr[i][1], R * (0.45 + 0.45 * f), 0, TAU); c.fill();
    }
    if (depth < 0.15) {
      const liftPx = lift * this.v.s;
      const s = this.vecToWorld(2.5 + liftPx * 0.7, 4 + liftPx * 1.1);
      c.fillStyle = `rgba(0,0,0,${0.3 / (1 + lift * 0.4)})`;
      c.beginPath(); c.arc(x + s[0], y + s[1], R * (1 + lift * 0.05), 0, TAU); c.fill();
    }
    const hl = this.vecToWorld(-1, -1), hlen = Math.hypot(hl[0], hl[1]) || 1;
    const hx = x + hl[0] / hlen * R * 0.4, hy = y + hl[1] / hlen * R * 0.4;
    const g = c.createRadialGradient(hx, hy, R * 0.1, x, y, R);
    const shade = (v) => Math.round(v * (1 - 0.72 * depth));
    g.addColorStop(0, `rgb(${shade(255)},${shade(255)},${shade(255)})`);
    g.addColorStop(0.65, `rgb(${shade(240)},${shade(243)},${shade(244)})`);
    g.addColorStop(1, `rgb(${shade(197)},${shade(204)},${shade(208)})`);
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = R * 0.08;
    c.stroke();
  }

  // Pulsing ring so a small ball is easy to find when it's your turn.
  _halo(c, G, t) {
    const b = G.ball;
    if (!b) return;
    const [X, Y] = this.w2s(b.x, b.y);
    const rp = PHYS.BALL_R * this.v.s;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    c.strokeStyle = `rgba(255,255,255,${0.25 + 0.25 * pulse})`;
    c.lineWidth = 2;
    c.beginPath(); c.arc(X, Y, rp + 6 + 3 * pulse, 0, TAU); c.stroke();
  }

  _aim(c, G) {
    const a = G.aim, b = G.ball, w = this.world;
    const lenPx = 50 + 230 * a.power;
    const { pts, end } = w.preview(b.x, b.y, a.angle, shotSpeed(a.power), lenPx / this.v.s, 1);
    const sp = pts.map(p => this.w2s(p[0], p[1]));
    let total = 0;
    for (let i = 1; i < sp.length; i++) total += Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]);
    c.fillStyle = '#fff';
    let acc = 0, run = 0, next = 16;
    for (let i = 1; i < sp.length; i++) {
      const seg = Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]);
      acc += seg; run += seg;
      if (acc >= next) {
        acc = 0; next = 13;
        const f = total ? run / total : 1;
        c.globalAlpha = 0.95 * (1 - f * 0.7);
        c.beginPath(); c.arc(sp[i][0], sp[i][1], 3.2 - f * 1.4, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
    const last = sp[sp.length - 1];
    if (end === 'cup') {
      const [CX, CY] = this.w2s(w.cup.x, w.cup.y);
      c.strokeStyle = '#7dff9e'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(CX, CY, PHYS.CUP_R * this.v.s + 5, 0, TAU); c.stroke();
    } else if (end === 'water') {
      c.strokeStyle = '#ff6b6b'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(last[0] - 6, last[1] - 6); c.lineTo(last[0] + 6, last[1] + 6);
      c.moveTo(last[0] + 6, last[1] - 6); c.lineTo(last[0] - 6, last[1] + 6);
      c.stroke();
    }
    // power arrow from the ball
    const [X, Y] = this.w2s(b.x, b.y);
    const [X2, Y2] = this.w2s(b.x + Math.cos(a.angle), b.y + Math.sin(a.angle));
    let ux = X2 - X, uy = Y2 - Y;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul; uy /= ul;
    const col = powerColor(a.power);
    const rp = PHYS.BALL_R * this.v.s;
    const r0 = rp + 7, r1 = r0 + 14 + 40 * a.power;
    c.strokeStyle = col; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(X + ux * r0, Y + uy * r0); c.lineTo(X + ux * r1, Y + uy * r1); c.stroke();
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(X + ux * (r1 + 11), Y + uy * (r1 + 11));
    c.lineTo(X + ux * r1 - uy * 7.5, Y + uy * r1 + ux * 7.5);
    c.lineTo(X + ux * r1 + uy * 7.5, Y + uy * r1 - ux * 7.5);
    c.closePath(); c.fill();
    const ang = Math.atan2(uy, ux);
    c.lineWidth = 3;
    c.beginPath(); c.arc(X, Y, rp + 5, ang - Math.PI * a.power, ang + Math.PI * a.power); c.stroke();
  }

  _flag(c, G, t) {
    const w = this.world, cup = w.cup;
    const [X, Y] = this.w2s(cup.x, cup.y);
    const H = Math.max(34, Math.min(70, PHYS.CUP_R * this.v.s * 3));
    let target = 1;
    if (G.ball && G.phase !== 'sunk' && G.phase !== 'sinking') {
      const d = Math.hypot(G.ball.x - cup.x, G.ball.y - cup.y);
      if (d < 30) target = 0.25;
    }
    this.flagAlpha += (target - this.flagAlpha) * 0.12;
    c.globalAlpha = this.flagAlpha;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(X, Y); c.lineTo(X + H * 0.5, Y + H * 0.2); c.stroke();
    c.strokeStyle = COL.pole; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y - H); c.stroke();
    const fw = H * 0.58, fh = H * 0.38, top = Y - H;
    const w1 = Math.sin(t * 5) * fh * 0.14, w2 = Math.sin(t * 5 + 1.6) * fh * 0.14;
    c.fillStyle = COL.flag;
    c.beginPath();
    c.moveTo(X + 1, top);
    c.quadraticCurveTo(X + fw * 0.5, top + w1, X + fw, top + fh * 0.5 + w2);
    c.quadraticCurveTo(X + fw * 0.5, top + fh + w1, X + 1, top + fh);
    c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath(); c.arc(X, top - 1, 2.2, 0, TAU); c.fill();
    if (H > 44) {
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.font = `800 ${Math.round(fh * 0.55)}px ui-rounded, system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(this.levelIndex + 1), X + fw * 0.42, top + fh * 0.5 + (w1 + w2) * 0.3);
    }
    c.globalAlpha = 1;
  }

  _particles(c, list) {
    for (const p of list) {
      const a = Math.max(0, 1 - p.age / p.life);
      c.globalAlpha = a;
      if (p.kind === 'ring') {
        c.strokeStyle = p.color; c.lineWidth = 2.5;
        c.beginPath(); c.arc(p.x, p.y, p.r + p.age * p.grow, 0, TAU); c.stroke();
      } else if (p.kind === 'confetti') {
        c.save();
        c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillStyle = p.color;
        c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * Math.abs(Math.cos(p.rot * 1.7)) + 1);
        c.restore();
      } else {
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  _sling(c, drag, aim) {
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2;
    c.setLineDash([6, 7]);
    c.beginPath(); c.moveTo(drag.sx, drag.sy); c.lineTo(drag.x, drag.y); c.stroke();
    c.setLineDash([]);
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.beginPath(); c.arc(drag.sx, drag.sy, 5, 0, TAU); c.fill();
    c.strokeStyle = aim.valid ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.3)';
    c.lineWidth = 2.5;
    c.beginPath(); c.arc(drag.x, drag.y, 20, 0, TAU); c.stroke();
  }

  _powerLabel(c, G) {
    const a = G.aim, b = G.ball;
    const [X, Y] = this.w2s(b.x, b.y);
    const [X2, Y2] = this.w2s(b.x + Math.cos(a.angle), b.y + Math.sin(a.angle));
    let dx = X2 - X, dy = Y2 - Y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const off = PHYS.BALL_R * this.v.s + 28;
    const lx = X - dx * off, ly = Y - dy * off;
    const txt = Math.round(a.power * 100) + '%';
    c.font = '700 13px ui-rounded, system-ui, sans-serif';
    const tw = c.measureText(txt).width + 14;
    c.fillStyle = 'rgba(8,24,14,0.72)';
    c.beginPath(); traceRoundRect(c, lx - tw / 2, ly - 11, tw, 22, 11); c.fill();
    c.fillStyle = powerColor(a.power);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(txt, lx, ly + 0.5);
  }
}

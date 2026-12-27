/*
 * Mini Golf, render.js
 *
 * Draws a frame: the baked hole picture, then everything that moves (turnstiles,
 * gates, windmill sails, belts, the tide, cups and flags, balls and ghosts, the
 * aim line) and, in the read view, downhill arrows and grade labels.
 * Hole pictures are painted in a worker (paint-worker.js) so the game never stutters.
 */
'use strict';

(() => {
  const MG = window.MG;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- painting holes, in a worker when possible ---------- */
  class Painter {
    constructor() {
      this.jobs = new Map();
      this.seq = 0;
      this.cache = new Map();
      this.worker = null;
      try {
        if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
          this.worker = new Worker('js/paint-worker.js');
          this.worker.onmessage = e => this._done(e.data);
          this.worker.onerror = () => { this.worker = null; for (const [id, j] of this.jobs) this._local(id, j); };
        }
      } catch (e) { this.worker = null; }
    }
    key(L, theme, maxPix) { return (L.defKey || L.id) + '|' + theme + '|' + maxPix; }
    paint(L, theme, maxPix) {
      const key = this.key(L, theme, maxPix);
      if (this.cache.has(key)) return this.cache.get(key);
      const p = new Promise((resolve, reject) => {
        const id = ++this.seq, job = { L, theme, maxPix, resolve, reject };
        this.jobs.set(id, job);
        if (this.worker) this.worker.postMessage({ id, def: L.def, pack: L.pack, index: L.index, theme, maxPix });
        else setTimeout(() => this._local(id, job), 0);
      });
      this.cache.set(key, p);
      if (this.cache.size > 3) this.cache.delete(this.cache.keys().next().value);
      p.catch(() => this.cache.delete(key));
      return p;
    }
    _local(id, job) {
      try {
        const fr = MG.art.frameFor(job.L, job.maxPix);
        const c = document.createElement('canvas'); c.width = fr.W; c.height = fr.H;
        const info = MG.art.paintHole(job.L, job.theme, c, fr);
        const rc = document.createElement('canvas'); rc.width = Math.ceil(fr.W / 2); rc.height = Math.ceil(fr.H / 2);
        MG.art.readLayer(rc, info.contours, fr);
        this.jobs.delete(id);
        job.resolve({ img: c, read: rc, frame: fr });
      } catch (e) { this.jobs.delete(id); job.reject(e); }
    }
    _done(d) {
      const job = this.jobs.get(d.id);
      if (!job) return;
      this.jobs.delete(d.id);
      if (d.error) { this._local(d.id, job); return; }
      job.resolve({ img: d.img, read: d.read, frame: d.frame });
    }
  }


  /* ---------- renderer ---------- */
  const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // dimple centres spread evenly over the ball (a golden-angle spiral)
  const DIMPLES = (() => { const o = [], n = 150; for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - z * z), a = i * 2.399963; o.push(r * Math.cos(a), r * Math.sin(a), z); } return o; })();

  class Renderer {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.cap = 2;          // most screen pixels drawn per CSS pixel; the app lowers it when frames stay slow
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.cam = { x: 0, y: 0, s: 1 };
      this.goal = { x: 0, y: 0, s: 1 };
      this.L = null;
      this.layer = null;
      this.painter = new Painter();
      this.fx = [];
      this.resize();
    }
    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, this.cap);
      const w = window.innerWidth, h = window.innerHeight;
      this.w = w; this.h = h;
      this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
      this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    }
    maxPix() {
      const mob = Math.min(this.w, this.h) < 600;
      return mob ? 2.2e6 : 3.4e6;
    }
    async setHole(L, theme) {
      this.L = L; this.theme = theme; this.layer = null; this.T = MG.THEMES[theme] || MG.THEMES.parkland;
      const t = this.T, sl = Math.hypot(t.sun[0], t.sun[1]), L3 = Math.hypot(...t.sun);
      this.bg = `rgb(${(t.bg || t.land.map(v => Math.round(v * 0.8))).join(',')})`;
      const tanE = (t.sun[2] / L3) / (sl / L3);
      this.sun = { x: t.sun[0] / sl / tanE, y: t.sun[1] / sl / tanE };
      const job = this.painter.paint(L, theme, this.maxPix());
      const res = await job;
      if (this.L === L) this.layer = res;
      return res;
    }
    prefetch(L, theme) { this.painter.paint(L, theme, this.maxPix()).catch(() => {}); }

    /* camera */
    w2s(x, y) { const c = this.cam; return [(x - c.x) * c.s + this.w / 2, (y - c.y) * c.s + this.h / 2]; }
    s2w(sx, sy) { const c = this.cam; return [(sx - this.w / 2) / c.s + c.x, (sy - this.h / 2) / c.s + c.y]; }
    // The scale that shows the whole hole (with room for the panels top and bottom).
    fitScale(pad = { top: 70, bottom: 130, side: 16 }) {
      const b = this.L.bbox;
      const sw = (this.w - pad.side * 2) / (b.maxx - b.minx + 30), sh = (this.h - pad.top - pad.bottom) / (b.maxy - b.miny + 30);
      return Math.min(sw, sh);
    }
    fitHole(pad, instant) {
      const b = this.L.bbox, s = this.fitScale(pad);
      const cy = (b.miny + b.maxy) / 2 + ((pad ? pad.bottom - pad.top : 60) / 2) / s;
      this.goal = { x: (b.minx + b.maxx) / 2, y: cy, s };
      if (instant) Object.assign(this.cam, this.goal);
    }
    frameOn(x, y, s, instant, offY = 0) {
      this.goal = { x, y: y + offY / s, s };
      if (instant) Object.assign(this.cam, this.goal);
    }
    step(dt, k = 6) {
      const a = 1 - Math.exp(-k * dt), c = this.cam, g = this.goal;
      c.x += (g.x - c.x) * a; c.y += (g.y - c.y) * a;
      c.s = Math.exp(Math.log(c.s) + (Math.log(g.s) - Math.log(c.s)) * a);
    }
    // Phones need a bigger minimum zoom so the ball stays visible.
    minScale() { return Math.min(this.w, this.h) < 600 ? 0.55 : 0.5; }

    /* frame */
    draw(S) {
      const ctx = this.ctx, dpr = this.dpr, c = this.cam;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = this.bg || '#0e1511';
      ctx.fillRect(0, 0, this.w, this.h);
      if (!this.L) return;
      const W = (x, y) => ctx.setTransform(dpr * c.s, 0, 0, dpr * c.s, dpr * ((x || 0) - c.x * c.s + this.w / 2), dpr * ((y || 0) - c.y * c.s + this.h / 2));
      this.worldTf = () => W();
      if (this.layer) {
        const fr = this.layer.frame;
        W();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = c.s * dpr > fr.res * 1.5 ? 'high' : 'medium';
        ctx.drawImage(this.layer.img, fr.rect.x, fr.rect.y, fr.W / fr.res, fr.H / fr.res);
        if (S.read && this.layer.read) {
          ctx.globalAlpha = S.readAlpha ?? 1;
          ctx.drawImage(this.layer.read, fr.rect.x, fr.rect.y, fr.W / fr.res, fr.H / fr.res);
          ctx.globalAlpha = 1;
        }
      } else {
        this._loadingPlaceholder();
      }
      W();
      const world = S.world, t = world ? world.t : 0;
      if (world) {
        this._tides(world, t);
        this._belts(world, t);
        this._flows(world, t);
        this._lava(world, t);
        this._surf(world, t);
        this._planks(world, S.balls || []);
        this._u5under(world, t);
      }
      // cups
      if (world) {
        for (const cup of world.cups) this._cup(cup.x, cup.y, 1);
        if (world.shy && this.L.groove) this._groove(world);
        if (S.friendCups) for (const fc of S.friendCups) this._cup(fc.x, fc.y, 0.35);
      } else this._cup(this.L.cup[0], this.L.cup[1], 1);
      // marks under the ball: replay spot, echo start, rim mark
      if (S.marks) for (const m of S.marks) this._mark(m);
      // trails
      if (S.trails) for (const tr of S.trails) this._trail(tr.pts, tr.color, tr.alpha ?? 0.5);
      // movers under balls that are on the ground
      if (world) this._movers(world, t);
      // ghosts, then my ball on top
      if (S.ghosts) for (const g of S.ghosts) this._ghost(g);
      if (S.balls) for (const b of S.balls) this._ball(b.x, b.y, b.z ?? 2.1335, b.alpha ?? 1, b.ring, b.rot);
      // windmill sails and roofs sit above the ball, and so do steam, ghosts and drones
      if (world) { this._sails(world, t); this._steam(world, t); this._gusts(world, t); this._floaters(world, t); this._u5over(world, t); }
      this._weather(S.now || performance.now());
      // flags (screen space so they stay readable)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (world) {
        world.cups.forEach((cup, i) => this._flag(cup.x, cup.y, S.holeNo || 1, S.flagAlpha ?? 1));
        if (world.wander && S.showWander) this._wanderArrow(world);
      } else this._flag(this.L.cup[0], this.L.cup[1], S.holeNo || 1, 1);
      if (S.read) this._readOverlay(S);
      if (S.aim) this._aim(S.aim);
      if (S.labels) for (const lb of S.labels) this._nameTag(lb);
      this._effects(S.now || performance.now());
      if (S.edgeMarker) this._edgeMarker(S.edgeMarker);
    }

    _loadingPlaceholder() {
      const ctx = this.ctx, L = this.L;
      this.worldTf && this.worldTf();
      const c = this.cam, dpr = this.dpr;
      ctx.setTransform(dpr * c.s, 0, 0, dpr * c.s, dpr * (-c.x * c.s + this.w / 2), dpr * (-c.y * c.s + this.h / 2));
      ctx.fillStyle = '#26402a';
      ctx.beginPath();
      L.boundary.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath(); ctx.fill();
    }

    _cup(x, y, alpha) {
      const ctx = this.ctx, R = 5.4;
      ctx.save(); ctx.globalAlpha = alpha;
      const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R);
      g.addColorStop(0, '#050805'); g.addColorStop(1, '#141a12');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.clip();
      ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.arc(x - R * 0.3, y - R * 0.36, R * 0.97, 0, TAU);
      ctx.fillStyle = 'rgba(120,126,104,0.26)'; ctx.fill('evenodd');
      ctx.beginPath(); ctx.arc(x, y, R * 0.9, -0.15, 1.85); ctx.strokeStyle = 'rgba(232,232,222,0.42)'; ctx.lineWidth = R * 0.035; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = Math.max(0.3, 0.8 / this.cam.s); ctx.stroke();
      ctx.restore();
    }

    _groove(world) {
      const ctx = this.ctx, s = world.shy, h = world.home;
      ctx.save();
      ctx.strokeStyle = 'rgba(10,20,8,0.32)'; ctx.lineWidth = 11.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(h.x - s.dx * s.range, h.y - s.dy * s.range); ctx.lineTo(h.x + s.dx * s.range, h.y + s.dy * s.range); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(h.x - s.dx * s.range - s.dy * 5.8, h.y - s.dy * s.range + s.dx * 5.8); ctx.lineTo(h.x + s.dx * s.range - s.dy * 5.8, h.y + s.dy * s.range + s.dx * 5.8); ctx.stroke();
      ctx.restore();
    }

    _flag(x, y, num, alpha) {
      const ctx = this.ctx, [sx, sy] = this.w2s(x, y);
      if (sx < -40 || sy < -60 || sx > this.w + 40 || sy > this.h + 60) return;
      const size = clamp(this.cam.s * 0.9, 0.75, 1.15), H = 30 * size;
      ctx.save(); ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2 * size; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 16 * size, sy + 10 * size); ctx.stroke();
      ctx.strokeStyle = '#e9ebe4'; ctx.lineWidth = 1.6 * size;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - H); ctx.stroke();
      ctx.fillStyle = '#f4f5ef';
      ctx.beginPath(); ctx.moveTo(sx + 0.8 * size, sy - H); ctx.lineTo(sx + 17 * size, sy - H + 3 * size); ctx.lineTo(sx + 17 * size, sy - H + 11 * size); ctx.lineTo(sx + 0.8 * size, sy - H + 13 * size); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0e1511'; ctx.font = `700 ${10 * size}px BSC, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(num), sx + 8.8 * size, sy - H + 7.2 * size);
      ctx.restore();
    }

    _ball(x, y, z, alpha, ring, rot) {
      const ctx = this.ctx, R0 = 2.1335;
      const lift = Math.max(0, z - R0), sink = Math.max(0, R0 - z);
      ctx.save(); ctx.globalAlpha = alpha;
      const R = R0 * (1 + lift * 0.02) * (1 - Math.min(0.35, sink * 0.04));
      if (sink < 2) {
        const sx = x + R * 0.35 + lift * 0.55, sy = y + R * 0.45 + lift * 0.7;
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.2);
        sg.addColorStop(0, 'rgba(0,0,0,0.42)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, R * 1.2, 0, TAU); ctx.fill();
      }
      const g = ctx.createRadialGradient(x - R * 0.38, y - R * 0.42, R * 0.05, x, y, R);
      const dk = Math.min(1, sink / 8);
      g.addColorStop(0, `rgb(${255 - dk * 150},${255 - dk * 150},${255 - dk * 150})`); g.addColorStop(0.55, `rgb(${240 - dk * 150},${242 - dk * 150},${236 - dk * 150})`); g.addColorStop(1, `rgb(${191 - dk * 120},${197 - dk * 120},${187 - dk * 120})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
      // dimples and the printed line sit on the ball and turn with it
      const m = rot || IDENT;
      if (this.cam.s > 2.2) {
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, R * 0.98, 0, TAU); ctx.clip();
        if (this.cam.s > 4.2) {
          ctx.fillStyle = 'rgba(90,96,86,0.17)';
          for (let i = 0; i < DIMPLES.length; i += 3) {
            const a = DIMPLES[i], b = DIMPLES[i + 1], c = DIMPLES[i + 2];
            const pz = m[6] * a + m[7] * b + m[8] * c; if (pz < 0.12) continue;
            const px = m[0] * a + m[1] * b + m[2] * c, py = m[3] * a + m[4] * b + m[5] * c;
            ctx.beginPath(); ctx.ellipse(x + px * R, y + py * R, R * 0.075, R * 0.075 * (0.35 + 0.65 * pz), Math.atan2(py, px) + Math.PI / 2, 0, TAU); ctx.fill();
          }
        }
        // a short printed line, the kind players aim with
        ctx.strokeStyle = 'rgba(196,52,44,0.78)'; ctx.lineWidth = R * 0.13; ctx.lineCap = 'round';
        let pen = false; ctx.beginPath();
        for (let k = -5; k <= 5; k++) {
          const u = k * 0.085, a = Math.cos(u) * 0.24, b = Math.sin(u), c = Math.cos(u) * 0.97;
          const pz = m[6] * a + m[7] * b + m[8] * c;
          if (pz < 0.05) { pen = false; continue; }
          const px = x + (m[0] * a + m[1] * b + m[2] * c) * R, py = y + (m[3] * a + m[4] * b + m[5] * c) * R;
          if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          pen = true;
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      // when zoomed out, a ring keeps the ball findable
      if (ring && this.cam.s < 3.2) this._ring(x, y, ring, 9, 2);
    }

    _ring(x, y, color, rad, width) {
      const ctx = this.ctx, c = this.cam;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const [sx, sy] = this.w2s(x, y);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = width + 2;
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, TAU); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, TAU); ctx.stroke();
      ctx.restore();
    }

    _ghost(g) {
      this._ball(g.x, g.y, g.z ?? 2.1335, g.alpha ?? 0.5, null);
      if (g.color) this._ring(g.x, g.y, g.color, 8.5, 1.8);
    }

    _trail(pts, color, alpha) {
      if (!pts || pts.length < 2) return;
      const ctx = this.ctx;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = color;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * this.cam.s;
        if (acc < 9 && i < pts.length - 1) continue;
        acc = 0;
        const [sx, sy] = this.w2s(pts[i][0], pts[i][1]);
        ctx.globalAlpha = alpha * (0.25 + 0.75 * i / pts.length);
        ctx.beginPath(); ctx.arc(sx, sy, 1.7, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    _mark(m) {
      const ctx = this.ctx;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const [sx, sy] = this.w2s(m.x, m.y);
      if (m.type === 'replay') {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(sx, sy, 9, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(sx - 4, sy); ctx.lineTo(sx + 4, sy); ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 4); ctx.stroke();
      } else if (m.type === 'echo') {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.arc(sx, sy, 7, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      } else if (m.type === 'rim') {
        // where the ball met the cup
        const a = m.angle, r = 5.4 * this.cam.s;
        const [cx, cy] = this.w2s(m.cx, m.cy);
        ctx.strokeStyle = '#ff5b2e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(cx, cy, r + 3, a - 0.32, a + 0.32); ctx.stroke();
      }
      ctx.restore();
    }

    /* moving parts */
    _movers(world, t) {
      const ctx = this.ctx;
      for (const m of world.movers) {
        if (m.type === 'spinner') {
          const a0 = World.spinnerAngle(m, t), so = this.sun, hgt = 7;
          // shadow
          ctx.save();
          ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineCap = 'round'; ctx.lineWidth = m.width;
          for (let k = 0; k < m.arms; k++) {
            const a = a0 + k * TAU / m.arms;
            ctx.beginPath(); ctx.moveTo(m.x - so.x * hgt, m.y - so.y * hgt); ctx.lineTo(m.x + Math.cos(a) * m.len - so.x * hgt, m.y + Math.sin(a) * m.len - so.y * hgt); ctx.stroke();
          }
          ctx.restore();
          for (let k = 0; k < m.arms; k++) {
            const a = a0 + k * TAU / m.arms, ex = m.x + Math.cos(a) * m.len, ey = m.y + Math.sin(a) * m.len;
            const nx = -Math.sin(a), ny = Math.cos(a);
            const g = ctx.createLinearGradient(m.x + nx * m.width / 2, m.y + ny * m.width / 2, m.x - nx * m.width / 2, m.y - ny * m.width / 2);
            if (m.look === 'turnstile') { g.addColorStop(0, '#a77b52'); g.addColorStop(1, '#5b3d24'); }
            else if (m.look === 'carousel') { const red = k % 2 === 0; g.addColorStop(0, red ? '#e0584a' : '#f2ede2'); g.addColorStop(1, red ? '#8e2a22' : '#a8a294'); }
            else if (m.look === 'bamboo') { g.addColorStop(0, '#dccf8c'); g.addColorStop(1, '#7a6c32'); }
            else if (m.look === 'fan') { g.addColorStop(0, '#d4d8dc'); g.addColorStop(0.5, '#9aa0a6'); g.addColorStop(1, '#50555a'); }
            else { g.addColorStop(0, '#e9e4d6'); g.addColorStop(1, '#8f8a7c'); }
            ctx.strokeStyle = g; ctx.lineWidth = m.width; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.fillStyle = m.look === 'turnstile' ? '#3b2717' : '#6c675b';
            ctx.beginPath(); ctx.arc(ex, ey, m.width * 0.55, 0, TAU); ctx.fill();
          }
          const hg = ctx.createRadialGradient(m.x - m.hub * 0.3, m.y - m.hub * 0.3, 0.5, m.x, m.y, m.hub);
          if (m.look === 'carousel') { hg.addColorStop(0, '#f4d878'); hg.addColorStop(1, '#9a7420'); }
          else { hg.addColorStop(0, '#d9d4c4'); hg.addColorStop(1, '#5d574a'); }
          ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(m.x, m.y, m.hub, 0, TAU); ctx.fill();
        } else if (m.type === 'train') {
          this._train(m, t);
        } else if (m.type === 'drift' || (m.type === 'slider' && m.look === 'drone')) {
          // they float: drawn above the ball
        } else if (m.type === 'slider' && this._sliderLook(m, t)) {
          // drawn by its look
        } else if (m.type === 'slider') {
          const s = World.sliderState(m, t), so = this.sun;
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.fillRect(s.x - m.w / 2 - so.x * 8, s.y - m.h / 2 - so.y * 8, m.w, m.h);
          const g = ctx.createLinearGradient(s.x, s.y - m.h / 2, s.x, s.y + m.h / 2);
          if (m.look === 'gate') { g.addColorStop(0, '#9b7048'); g.addColorStop(1, '#5a3b22'); }
          else { g.addColorStop(0, '#d3d0c4'); g.addColorStop(1, '#7e7a6c'); }
          ctx.fillStyle = g; ctx.fillRect(s.x - m.w / 2, s.y - m.h / 2, m.w, m.h);
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.5;
          if (m.look === 'gate') for (let xx = s.x - m.w / 2 + 6; xx < s.x + m.w / 2; xx += 6) { ctx.beginPath(); ctx.moveTo(xx, s.y - m.h / 2); ctx.lineTo(xx, s.y + m.h / 2); ctx.stroke(); }
          ctx.strokeRect(s.x - m.w / 2, s.y - m.h / 2, m.w, m.h);
        }
      }
    }

    // Sliders with a look of their own. Returns false to fall back to a plain block.
    _sliderLook(m, t) {
      const look = m.look;
      if (look !== 'ducks' && look !== 'shoji' && look !== 'sled' && look !== 'bamboo' && look !== 'rover' && look !== 'airlock' && look !== 'crab' && look !== 'bookcase' && look !== 'cart'
        && look !== 'canoe' && look !== 'stonedoor') return false;
      if (look === 'crab') return this._crab(m, t);
      if (look === 'canoe') return this._canoe(m, t);
      if (look === 'stonedoor') return this._stoneDoor(m, t);
      const ctx = this.ctx, s = World.sliderState(m, t), so = this.sun;
      const x0 = s.x - m.w / 2, y0 = s.y - m.h / 2;
      if (look === 'ducks') {
        // white runner ducks walking in file, facing the way they go
        const alongX = m.w >= m.h, n = Math.max(1, Math.round((alongX ? m.w : m.h) / 15));
        const dirv = alongX ? Math.sign(s.vx || 1) : Math.sign(s.vy || 1);
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n, cx = alongX ? x0 + m.w * f : s.x, cy = alongX ? s.y : y0 + m.h * f;
          const wob = Math.sin(t * 9 + i * 1.7) * 0.18, a = (alongX ? (dirv > 0 ? 0 : Math.PI) : (dirv > 0 ? Math.PI / 2 : -Math.PI / 2)) + wob;
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(-so.x * 5, -so.y * 5, 6.2, 3.6, 0, 0, TAU); ctx.fill();
          const g = ctx.createRadialGradient(-1.5, -1.2, 0.4, 0, 0, 6.5);
          g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c9c4b4');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-0.8, 0, 5.8, 3.4, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#d8d2c2'; ctx.beginPath(); ctx.ellipse(-2.2, 0, 3.2, 2.2, 0, 0, TAU); ctx.fill();          // folded wings
          ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(5.2, 0, 2.1, 0, TAU); ctx.fill();                         // head
          ctx.fillStyle = '#e8a23a'; ctx.beginPath(); ctx.moveTo(6.8, -0.9); ctx.lineTo(9.2, 0); ctx.lineTo(6.8, 0.9); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(5.8, -1, 0.35, 0, TAU); ctx.arc(5.8, 1, 0.35, 0, TAU); ctx.fill();
          ctx.restore();
        }
        return true;
      }
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x0 - so.x * 8, y0 - so.y * 8, m.w, m.h);
      if (look === 'shoji') {
        // paper screen in a dark wooden frame with a lattice
        ctx.fillStyle = '#efe7d2'; ctx.fillRect(x0, y0, m.w, m.h);
        ctx.strokeStyle = '#4a3324'; ctx.lineWidth = 1.4; ctx.strokeRect(x0 + 0.7, y0 + 0.7, m.w - 1.4, m.h - 1.4);
        ctx.lineWidth = 0.6;
        const long = m.w >= m.h, L = long ? m.w : m.h;
        for (let d = 7; d < L - 2; d += 7) { ctx.beginPath(); if (long) { ctx.moveTo(x0 + d, y0); ctx.lineTo(x0 + d, y0 + m.h); } else { ctx.moveTo(x0, y0 + d); ctx.lineTo(x0 + m.w, y0 + d); } ctx.stroke(); }
        ctx.beginPath(); if (long) { ctx.moveTo(x0, s.y); ctx.lineTo(x0 + m.w, s.y); } else { ctx.moveTo(s.x, y0); ctx.lineTo(s.x, y0 + m.h); } ctx.stroke();
      } else if (look === 'rover') {
        // a moon rover: six wheels, a white chassis, a deck of solar cells and a mast
        const long = m.w >= m.h, L = long ? m.w : m.h, Wd = long ? m.h : m.w;
        ctx.save(); ctx.translate(s.x, s.y); if (!long) ctx.rotate(Math.PI / 2);
        const dirv = long ? Math.sign(s.vx || 1) : Math.sign(s.vy || 1);
        ctx.fillStyle = '#26282a';
        for (const fx of [-0.36, 0, 0.36]) for (const sy of [-1, 1]) { ctx.beginPath(); ctx.ellipse(fx * L, sy * (Wd / 2 - 1.2), 2.6, 1.4, 0, 0, TAU); ctx.fill(); }
        const g = ctx.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
        g.addColorStop(0, '#f4f6f7'); g.addColorStop(1, '#9ea4a8');
        ctx.fillStyle = g; ctx.fillRect(-L / 2 + 2, -Wd / 2 + 2.4, L - 4, Wd - 4.8);
        ctx.fillStyle = '#1e3260'; ctx.fillRect(-L / 2 + 5, -Wd / 2 + 3.6, L * 0.5, Wd - 7.2);
        ctx.strokeStyle = 'rgba(190,205,235,0.4)'; ctx.lineWidth = 0.35;
        for (let u = -L / 2 + 5 + L * 0.1; u < -L / 2 + 5 + L * 0.5; u += L * 0.1) { ctx.beginPath(); ctx.moveTo(u, -Wd / 2 + 3.6); ctx.lineTo(u, Wd / 2 - 3.6); ctx.stroke(); }
        ctx.fillStyle = '#e8762a'; ctx.beginPath(); ctx.arc(dirv * (L / 2 - 5), 0, 1.6, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (look === 'airlock') {
        // a heavy door with hazard stripes on its leading edges
        const g = ctx.createLinearGradient(x0, y0, x0 + m.w, y0 + m.h);
        g.addColorStop(0, '#c6cacd'); g.addColorStop(1, '#6e7478');
        ctx.fillStyle = g; ctx.fillRect(x0, y0, m.w, m.h);
        ctx.save(); ctx.beginPath(); const long = m.w >= m.h, band = 6;
        if (long) { ctx.rect(x0, y0, band, m.h); ctx.rect(x0 + m.w - band, y0, band, m.h); } else { ctx.rect(x0, y0, m.w, band); ctx.rect(x0, y0 + m.h - band, m.w, band); }
        ctx.clip();
        ctx.fillStyle = '#f2c230'; ctx.fillRect(x0, y0, m.w, m.h);
        ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = 1.6;
        for (let d = -m.h - m.w; d < m.w + m.h; d += 4) { ctx.beginPath(); ctx.moveTo(x0 + d, y0); ctx.lineTo(x0 + d + m.h, y0 + m.h); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.6; ctx.strokeRect(x0, y0, m.w, m.h);
      } else if (look === 'bookcase' || look === 'cart') {
        // a bookcase that slides on hidden rails: a row of book tops along one side
        const long = m.w >= m.h;
        ctx.fillStyle = '#4e2a1a'; ctx.fillRect(x0, y0, m.w, m.h);
        const n = Math.floor((long ? m.w : m.h) / 2.4), R = (i) => ((Math.sin(i * 12.9898 + m.x * 0.1) * 43758.5453) % 1 + 1) % 1;
        const cols = ['#6a1f22', '#1f3a5a', '#2f4a28', '#7a5a22', '#3a2a40', '#8a7a5a'];
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = cols[Math.floor(R(i) * cols.length)];
          const d = (long ? m.w : m.h) * i / n + 0.3, th = long ? m.h * 0.62 : m.w * 0.62;
          if (long) ctx.fillRect(x0 + d, y0 + 1, (m.w / n) - 0.5, th); else ctx.fillRect(x0 + 1, y0 + d, th, (m.h / n) - 0.5);
        }
        ctx.strokeStyle = '#2a140a'; ctx.lineWidth = 1.2; ctx.strokeRect(x0 + 0.6, y0 + 0.6, m.w - 1.2, m.h - 1.2);
      } else if (look === 'sled') {
        const long = m.w >= m.h;
        ctx.fillStyle = '#2a2420';
        if (long) { ctx.fillRect(x0, y0 + 0.5, m.w, 1.4); ctx.fillRect(x0, y0 + m.h - 1.9, m.w, 1.4); } else { ctx.fillRect(x0 + 0.5, y0, 1.4, m.h); ctx.fillRect(x0 + m.w - 1.9, y0, 1.4, m.h); }
        const g = long ? ctx.createLinearGradient(0, y0, 0, y0 + m.h) : ctx.createLinearGradient(x0, 0, x0 + m.w, 0);
        g.addColorStop(0, '#d0483a'); g.addColorStop(1, '#7a2018');
        ctx.fillStyle = g;
        if (long) ctx.fillRect(x0 + 2, y0 + 2, m.w - 4, m.h - 4); else ctx.fillRect(x0 + 2, y0 + 2, m.w - 4, m.h - 4);
        ctx.strokeStyle = 'rgba(40,10,6,0.45)'; ctx.lineWidth = 0.6;
        const L = long ? m.w : m.h;
        for (let d = 5; d < L - 3; d += 5) { ctx.beginPath(); if (long) { ctx.moveTo(x0 + d, y0 + 2); ctx.lineTo(x0 + d, y0 + m.h - 2); } else { ctx.moveTo(x0 + 2, y0 + d); ctx.lineTo(x0 + m.w - 2, y0 + d); } ctx.stroke(); }
        // the curled front points where it is going
        ctx.fillStyle = '#e8e0d0';
        const fx = long ? (s.vx >= 0 ? x0 + m.w - 2 : x0) : x0, fy = long ? y0 : (s.vy >= 0 ? y0 + m.h - 2 : y0);
        if (long) ctx.fillRect(fx, fy, 2, m.h); else ctx.fillRect(fx, fy, m.w, 2);
      } else {
        // bamboo: poles lashed together
        const long = m.w >= m.h, n = Math.max(2, Math.round((long ? m.h : m.w) / 3.6));
        for (let i = 0; i < n; i++) {
          const f0 = i / n, f1 = (i + 1) / n;
          const g = long ? ctx.createLinearGradient(0, y0 + m.h * f0, 0, y0 + m.h * f1) : ctx.createLinearGradient(x0 + m.w * f0, 0, x0 + m.w * f1, 0);
          g.addColorStop(0, '#5f5424'); g.addColorStop(0.4, '#d8cb86'); g.addColorStop(1, '#6e6228');
          ctx.fillStyle = g;
          if (long) ctx.fillRect(x0, y0 + m.h * f0, m.w, m.h / n); else ctx.fillRect(x0 + m.w * f0, y0, m.w / n, m.h);
        }
        ctx.strokeStyle = 'rgba(60,40,16,0.7)'; ctx.lineWidth = 1;
        for (const f of [0.2, 0.8]) { ctx.beginPath(); if (long) { ctx.moveTo(x0 + m.w * f, y0); ctx.lineTo(x0 + m.w * f, y0 + m.h); } else { ctx.moveTo(x0, y0 + m.h * f); ctx.lineTo(x0 + m.w, y0 + m.h * f); } ctx.stroke(); }
      }
      return true;
    }

    // a crab scuttling sideways, legs going
    _crab(m, t) {
      const ctx = this.ctx, s = World.sliderState(m, t), so = this.sun;
      const long = m.w >= m.h, sp = long ? s.vx : s.vy, r = Math.min(m.w, m.h) * 0.42;
      const xs = long ? [s.x - m.w / 2 + r * 1.2, s.x + m.w / 2 - r * 1.2] : [s.x];
      const ys = long ? [s.y] : [s.y - m.h / 2 + r * 1.2, s.y + m.h / 2 - r * 1.2];
      const pts = [];
      for (const x of xs) for (const y of ys) pts.push([x, y]);
      if (pts.length > 1 && Math.abs((long ? m.w : m.h) - 2.4 * r) < r) pts.length = 1;
      for (const [cx, cy] of (pts.length > 1 ? pts : [[s.x, s.y]])) {
        ctx.save(); ctx.translate(cx, cy); if (!long) ctx.rotate(Math.PI / 2);
        const ph = t * 18 + cx * 0.1;
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(-so.x * 3, -so.y * 3, r * 1.05, r * 0.8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#a8401e'; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
        for (let k = 0; k < 4; k++) for (const side of [-1, 1]) {
          const bx = (k - 1.5) * r * 0.42, sw = Math.sin(ph + k * 1.3 + (side > 0 ? 0 : Math.PI)) * r * 0.18;
          ctx.beginPath(); ctx.moveTo(bx, side * r * 0.55); ctx.lineTo(bx + sw, side * r * 1.15); ctx.lineTo(bx + sw * 1.4 + (k - 1.5) * 0.6, side * r * 1.45); ctx.stroke();
        }
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
        g.addColorStop(0, '#f07a44'); g.addColorStop(1, '#a8341a');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.74, 0, 0, TAU); ctx.fill();
        const fwd = Math.sign(sp || 1);
        for (const side of [-1, 1]) {   // claws held up front
          ctx.fillStyle = '#c84a22'; ctx.beginPath(); ctx.ellipse(side * r * 0.75, -r * 0.95 * 1, r * 0.34, r * 0.24, side * 0.5, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-r * 0.22, -r * 0.62, 0.6, 0, TAU); ctx.arc(r * 0.22, -r * 0.62, 0.6, 0, TAU); ctx.fill();
        ctx.restore();
        void fwd;
      }
      return true;
    }

    // ghosts and drones float above the course, so the ball rolls under them
    _floaters(world, t) {
      const ctx = this.ctx, so = this.sun;
      for (const m of world.movers) {
        if (m.type === 'drift' && m.look && m.look !== 'ghost') { this._walker(m, t); continue; }
        if (m.type === 'drift') {
          const s = World.driftState(m, t), r = m.r, sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp;
          ctx.save();
          ctx.globalAlpha = s.alpha;
          // a soft shadow far below: it floats
          ctx.fillStyle = 'rgba(10,14,30,0.22)'; ctx.beginPath(); ctx.ellipse(s.x - so.x * 22, s.y - so.y * 22, r * 0.9, r * 0.7, 0, 0, TAU); ctx.fill();
          const glow = ctx.createRadialGradient(s.x, s.y, r * 0.4, s.x, s.y, r * 2.1);
          glow.addColorStop(0, 'rgba(190,225,255,0.35)'); glow.addColorStop(1, 'rgba(190,225,255,0)');
          ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.1, 0, TAU); ctx.fill();
          // the sheet: round at the head, a wavy hem trailing behind
          ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(uy, ux));
          const body = ctx.createRadialGradient(r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * 1.3);
          body.addColorStop(0, 'rgba(250,252,255,0.96)'); body.addColorStop(0.7, 'rgba(214,228,242,0.9)'); body.addColorStop(1, 'rgba(170,190,215,0.8)');
          ctx.fillStyle = body;
          ctx.beginPath();
          ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
          const tail = r * 1.25;
          for (let k = 0; k <= 8; k++) {
            const v = r - (2 * r) * k / 8, w = Math.sin(t * 6 + k * 1.6) * r * 0.12 + (k & 1 ? r * 0.22 : 0);
            ctx.lineTo(-tail - w, v);
          }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(20,24,40,0.85)';
          ctx.beginPath(); ctx.ellipse(r * 0.45, -r * 0.32, r * 0.13, r * 0.2, 0, 0, TAU); ctx.ellipse(r * 0.45, r * 0.32, r * 0.13, r * 0.2, 0, 0, TAU); ctx.fill();
          ctx.restore();
        } else if (m.type === 'slider' && m.look === 'drone') {
          const s = World.sliderState(m, t), w = m.w, h = m.h, hx = w / 2 - Math.min(w, h) * 0.22, hy = h / 2 - Math.min(w, h) * 0.22, rr = Math.min(w, h) * 0.24;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.26)';
          ctx.beginPath(); ctx.ellipse(s.x - so.x * 26, s.y - so.y * 26, w * 0.42, h * 0.42, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#2c3034'; ctx.lineWidth = Math.max(1.2, rr * 0.35); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(s.x - hx, s.y - hy); ctx.lineTo(s.x + hx, s.y + hy); ctx.moveTo(s.x + hx, s.y - hy); ctx.lineTo(s.x - hx, s.y + hy); ctx.stroke();
          for (const [dx, dy] of [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]) {
            ctx.fillStyle = 'rgba(200,210,220,0.28)'; ctx.beginPath(); ctx.arc(s.x + dx, s.y + dy, rr, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(230,236,240,0.5)'; ctx.lineWidth = 0.5;
            const a = t * 40 + dx;
            ctx.beginPath(); ctx.moveTo(s.x + dx + Math.cos(a) * rr, s.y + dy + Math.sin(a) * rr); ctx.lineTo(s.x + dx - Math.cos(a) * rr, s.y + dy - Math.sin(a) * rr); ctx.stroke();
            ctx.fillStyle = '#1a1c1e'; ctx.beginPath(); ctx.arc(s.x + dx, s.y + dy, rr * 0.22, 0, TAU); ctx.fill();
          }
          const bg = ctx.createRadialGradient(s.x - 1, s.y - 1, 0.5, s.x, s.y, Math.min(w, h) * 0.26);
          bg.addColorStop(0, '#5a6066'); bg.addColorStop(1, '#202326');
          ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(s.x, s.y, Math.min(w, h) * 0.26, 0, TAU); ctx.fill();
          const on = Math.floor(t * 2) % 2 === 0;
          ctx.fillStyle = on ? '#ff4a3a' : '#5a1a14'; ctx.beginPath(); ctx.arc(s.x - hx * 0.5, s.y, 0.9, 0, TAU); ctx.fill();
          ctx.fillStyle = on ? '#3aff7a' : '#144a24'; ctx.beginPath(); ctx.arc(s.x + hx * 0.5, s.y, 0.9, 0, TAU); ctx.fill();
          ctx.restore();
        }
      }
    }

    /* ---------- update 5 ---------- */
    // a wooden toy train: an engine with a funnel, then open cars with blocks in them
    _train(m, t) {
      const ctx = this.ctx, so = this.sun, COL = ['#2f6fb8', '#d8483a', '#f0b030', '#5cae5c'];
      const cars = World.trainCars(m, t), Lc = m.r * 2.6, Wc = m.r * 1.7;
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i];
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.hd);
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-Lc / 2 - so.x * 5, -Wc / 2 - so.y * 5, Lc, Wc);
        ctx.fillStyle = '#1e1e1e'; for (const wx of [-Lc * 0.3, Lc * 0.3]) for (const sy of [-1, 1]) ctx.fillRect(wx - 1.6, sy * Wc / 2 - (sy > 0 ? 0.4 : 1.2), 3.2, 1.6);
        ctx.fillStyle = c.engine ? '#d8483a' : COL[i % COL.length]; ctx.fillRect(-Lc / 2, -Wc / 2, Lc, Wc);
        ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.6; ctx.strokeRect(-Lc / 2, -Wc / 2, Lc, Wc);
        if (c.engine) {
          ctx.fillStyle = '#2a2a2a'; ctx.fillRect(-Lc / 2 + 1, -Wc / 2 + 1, Lc * 0.38, Wc - 2);      // the cab roof
          ctx.fillStyle = '#3a3a3a'; ctx.beginPath(); ctx.arc(Lc * 0.22, 0, Wc * 0.26, 0, TAU); ctx.fill();   // funnel
          ctx.fillStyle = '#f4d84a'; ctx.beginPath(); ctx.arc(Lc / 2 - 1, 0, 1.2, 0, TAU); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-Lc / 2 + 1.5, -Wc / 2 + 1.5, Lc - 3, Wc - 3);
          ctx.fillStyle = COL[(i + 2) % COL.length]; ctx.fillRect(-Lc * 0.25, -Wc * 0.25, Wc * 0.5, Wc * 0.5);
        }
        ctx.restore();
        if (i > 0) { const p = cars[i - 1]; ctx.strokeStyle = '#444'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(c.x + Math.cos(c.hd) * Lc / 2, c.y + Math.sin(c.hd) * Lc / 2); ctx.lineTo(p.x - Math.cos(p.hd) * Lc / 2, p.y - Math.sin(p.hd) * Lc / 2); ctx.stroke(); }
      }
      // puffs of steam from the funnel drifting back
      const e = cars[0];
      for (let k = 0; k < 4; k++) {
        const f = ((t * 1.2 + k / 4) % 1), back = f * 26;
        const x = e.x + Math.cos(e.hd) * Lc * 0.22 - Math.cos(e.hd) * back, y = e.y + Math.sin(e.hd) * Lc * 0.22 - Math.sin(e.hd) * back;
        ctx.fillStyle = `rgba(250,250,250,${0.4 * (1 - f)})`; ctx.beginPath(); ctx.arc(x, y, 1.5 + f * 4, 0, TAU); ctx.fill();
      }
    }

    // things on the ground that move with the course clock: rocking decks, whirlpools, leaves the wind blows
    _u5under(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.sway && z.poly) {
          // the deck rolls: the side that is up catches the light, the low side darkens, the hanging lantern swings
          const k = World.swayTilt(z, t), b = z.bbox, cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2, half = Math.abs(z.dx) * (b.maxx - b.minx) / 2 + Math.abs(z.dy) * (b.maxy - b.miny) / 2;
          ctx.save(); ctx.beginPath(); z.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
          const g = ctx.createLinearGradient(cx - z.dx * half, cy - z.dy * half, cx + z.dx * half, cy + z.dy * half);
          const a = Math.min(0.22, Math.abs(k) * 0.2);
          if (k > 0) { g.addColorStop(0, `rgba(255,236,200,${a})`); g.addColorStop(1, `rgba(20,10,0,${a * 1.3})`); } else { g.addColorStop(0, `rgba(20,10,0,${a * 1.3})`); g.addColorStop(1, `rgba(255,236,200,${a})`); }
          ctx.fillStyle = g; ctx.fillRect(b.minx, b.miny, b.maxx - b.minx, b.maxy - b.miny);
          ctx.restore();
          // tilt arrows painted on the planks show which way it is leaning now
          if (Math.abs(k) > 0.3) {
            ctx.save(); ctx.globalAlpha = Math.min(0.55, (Math.abs(k) - 0.3) * 1.2);
            const ux = z.dx * Math.sign(k), uy = z.dy * Math.sign(k);
            ctx.strokeStyle = '#fff4dc'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
            for (const o of [-1, 1]) {
              const ox = cx - uy * o * half * 0.5, oy = cy + ux * o * half * 0.5, tx = ox + ux * 9, ty = oy + uy * 9;
              ctx.beginPath(); ctx.moveTo(ox - ux * 9, oy - uy * 9); ctx.lineTo(tx, ty); ctx.moveTo(tx - ux * 4 - uy * 3.5, ty - uy * 4 + ux * 3.5); ctx.lineTo(tx, ty); ctx.lineTo(tx - ux * 4 + uy * 3.5, ty - uy * 4 - ux * 3.5); ctx.stroke();
            }
            ctx.restore();
          }
        } else if (z.whirl) {
          const c = z.circle, dir = Math.sign(z.whirl.spin || 1);
          ctx.save(); ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.clip();
          const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
          g.addColorStop(0, 'rgba(10,40,70,0.45)'); g.addColorStop(0.6, 'rgba(30,90,120,0.18)'); g.addColorStop(1, 'rgba(60,140,160,0)');
          ctx.fillStyle = g; ctx.fillRect(c.x - c.r, c.y - c.r, 2 * c.r, 2 * c.r);
          ctx.lineCap = 'round';
          for (let arm = 0; arm < 4; arm++) {
            ctx.beginPath();
            for (let i = 0; i <= 30; i++) { const f = i / 30, rr = c.r * (0.08 + 0.9 * f), a = dir * t * 1.6 + arm * TAU / 4 - dir * f * 3.2; const X = c.x + Math.cos(a) * rr, Y = c.y + Math.sin(a) * rr; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
            ctx.strokeStyle = 'rgba(220,245,255,0.28)'; ctx.lineWidth = 2; ctx.stroke();
          }
          // bits of sand and weed going round
          for (let k = 0; k < 12; k++) {
            const rr = c.r * (0.2 + 0.75 * hash01(k, 3)), a = dir * t * (2.2 * c.r / (rr + 10)) + hash01(k, 7) * TAU;
            ctx.fillStyle = 'rgba(240,250,255,0.5)'; ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr, 0.9, 0, TAU); ctx.fill();
          }
          ctx.restore();
        } else if (z.move && z.poly) {
          if (!z._leaves) {
            // scatter leaves inside the patch once; they ride along with it
            const b0 = { minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity };
            for (const [x, y] of z.poly) { b0.minx = Math.min(b0.minx, x); b0.maxx = Math.max(b0.maxx, x); b0.miny = Math.min(b0.miny, y); b0.maxy = Math.max(b0.maxy, y); }
            const area = (b0.maxx - b0.minx) * (b0.maxy - b0.miny), n = Math.min(900, Math.round(area / 9)), out = [];
            for (let i = 0; i < n * 3 && out.length < n; i++) {
              const x = b0.minx + hash01(i, 1) * (b0.maxx - b0.minx), y = b0.miny + hash01(i, 2) * (b0.maxy - b0.miny);
              if (!World.inZone({ bbox: b0, poly: z.poly }, x, y)) continue;
              out.push([x, y, hash01(i, 3) * TAU, hash01(i, 4)]);
            }
            z._leaves = out;
          }
          const o = World.moveOff(z, t), COL = ['#ce5c24', '#de9634', '#b03620', '#966832', '#c4aa46', '#7a4022'];
          ctx.save(); ctx.translate(o.x, o.y);
          ctx.fillStyle = 'rgba(30,20,8,0.22)'; ctx.beginPath(); z.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x + 1, y + 1.4) : ctx.moveTo(x + 1, y + 1.4))); ctx.closePath(); ctx.fill();
          for (const [x, y, a, c] of z._leaves) {
            const wob = Math.sin(t * 3 + c * 20) * 0.3;
            ctx.fillStyle = COL[Math.floor(c * COL.length)];
            ctx.beginPath(); ctx.ellipse(x, y, 2.3, 1.4, a + wob, 0, TAU); ctx.fill();
          }
          ctx.restore();
        }
      }
    }

    // above the ball: cannon smoke and the flash of a bumper that was just hit
    _u5over(world, t) {
      const ctx = this.ctx;
      for (const p of world.portals || []) {
        if (p.look !== 'cannon' || p.fired == null) continue;
        const age = t - p.fired;
        if (age < 0 || age > 1.6) continue;
        const a = p.dir;
        if (age < 0.12) { ctx.fillStyle = `rgba(255,214,120,${1 - age / 0.12})`; ctx.beginPath(); ctx.arc(p.b.x + Math.cos(a) * 4, p.b.y + Math.sin(a) * 4, 9, 0, TAU); ctx.fill(); }
        for (let k = 0; k < 7; k++) {
          const f = age / 1.6, d = 6 + age * (30 + hash01(k, 2) * 30), sp = (hash01(k, 5) - 0.5) * 1.1;
          const x = p.b.x + Math.cos(a + sp) * d, y = p.b.y + Math.sin(a + sp) * d;
          ctx.fillStyle = `rgba(226,222,214,${0.55 * (1 - f)})`; ctx.beginPath(); ctx.arc(x, y, 4 + age * 10, 0, TAU); ctx.fill();
        }
      }
      for (const b of world.bumpers || []) {
        if (!b.kick || b.hit == null) continue;
        const age = t - b.hit;
        if (age < 0 || age > 0.35) continue;
        ctx.strokeStyle = `rgba(255,232,120,${1 - age / 0.35})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 2 + age * 30, 0, TAU); ctx.stroke();
      }
    }

    /* ---------- update 4 ---------- */
    // things that wander on a loop: a Komodo dragon on patrol, a temple boulder, a rock floating between sky islands
    _walker(m, t) {
      const ctx = this.ctx, so = this.sun, s = World.driftState(m, t), r = m.r;
      const sp = Math.hypot(s.vx, s.vy), hd = sp > 0.5 ? Math.atan2(s.vy, s.vx) : (m._hd ?? 0);
      m._hd = hd;
      ctx.save();
      if (m.look === 'dragon') {
        ctx.fillStyle = 'rgba(20,16,8,0.3)';
        ctx.beginPath(); ctx.ellipse(s.x - so.x * 3, s.y - so.y * 3, r * 1.25, r * 0.62, hd, 0, TAU); ctx.fill();
        ctx.translate(s.x, s.y); ctx.rotate(hd);
        const step = t * (1.2 + sp * 0.06), sway = Math.sin(step * 2) * 0.18;
        // tail: thick at the hips, swinging as it walks
        ctx.fillStyle = '#5d5b44';
        ctx.beginPath(); ctx.moveTo(-r * 0.75, -r * 0.32);
        const n = 7, pts = [];
        for (let k = 0; k <= n; k++) { const f = k / n, x = -r * 0.75 - f * r * 1.9, y = Math.sin(step * 2 - f * 2.2) * r * 0.35 * f + sway * r * f; pts.push([x, y, r * 0.32 * (1 - f) + 0.6]); }
        for (const [x, y, w] of pts) ctx.lineTo(x, y - w);
        for (let k = pts.length - 1; k >= 0; k--) ctx.lineTo(pts[k][0], pts[k][1] + pts[k][2]);
        ctx.closePath(); ctx.fill();
        // legs: splayed, front left with back right
        ctx.strokeStyle = '#4d4b37'; ctx.lineWidth = r * 0.17; ctx.lineCap = 'round';
        for (const [lx, side, ph] of [[r * 0.5, -1, 0], [r * 0.5, 1, Math.PI], [-r * 0.55, -1, Math.PI], [-r * 0.55, 1, 0]]) {
          const st = Math.sin(step * 2 + ph) * r * 0.28;
          ctx.beginPath(); ctx.moveTo(lx, side * r * 0.3); ctx.lineTo(lx + st + r * 0.12, side * r * 0.78); ctx.lineTo(lx + st + r * 0.3, side * r * 0.86); ctx.stroke();
        }
        // body, with darker mottling
        const g = ctx.createRadialGradient(r * 0.1, -r * 0.15, r * 0.1, 0, 0, r * 1.1);
        g.addColorStop(0, '#7f7c5c'); g.addColorStop(1, '#4f4d37');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, sway * r * 0.2, r * 1.0, r * 0.48, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(40,36,22,0.35)';
        for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.arc(-r * 0.7 + k * r * 0.24, Math.sin(k * 2.1) * r * 0.22, r * 0.07, 0, TAU); ctx.fill(); }
        // neck and head, the tongue flicking now and then
        ctx.fillStyle = '#6d6a4d';
        ctx.beginPath(); ctx.ellipse(r * 1.05, -sway * r * 0.15, r * 0.34, r * 0.26, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#76735a';
        ctx.beginPath(); ctx.ellipse(r * 1.42, -sway * r * 0.25, r * 0.36, r * 0.22, 0, 0, TAU); ctx.fill();
        if (Math.sin(t * 2.3 + m.phase * 3) > 0.82) {
          ctx.strokeStyle = '#d9a33a'; ctx.lineWidth = 0.7;
          const hx = r * 1.76, hy = -sway * r * 0.25;
          ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + r * 0.3, hy); ctx.lineTo(hx + r * 0.42, hy - r * 0.08); ctx.moveTo(hx + r * 0.3, hy); ctx.lineTo(hx + r * 0.42, hy + r * 0.08); ctx.stroke();
        }
        ctx.fillStyle = '#1b1a12';
        ctx.beginPath(); ctx.arc(r * 1.5, -sway * r * 0.25 - r * 0.13, 0.7, 0, TAU); ctx.arc(r * 1.5, -sway * r * 0.25 + r * 0.13, 0.7, 0, TAU); ctx.fill();
      } else if (m.look === 'jelly') {
        // a moon jellyfish: a see-through bell with four pale rings, its frilly arms trailing behind as it pulses along
        const pulse = 1 + Math.sin(t * 3 + m.phase * 2) * 0.08;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = 'rgba(30,20,70,0.16)'; ctx.beginPath(); ctx.arc(s.x - so.x * 6, s.y - so.y * 6, r * 0.95, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(150,110,200,0.55)'; ctx.lineWidth = 1;
        for (let k = 0; k < 6; k++) {
          const a = hd + Math.PI + (k - 2.5) * 0.25; ctx.beginPath(); ctx.moveTo(s.x + Math.cos(a) * r * 0.5, s.y + Math.sin(a) * r * 0.5);
          for (let i = 1; i <= 6; i++) { const f = i / 6, w = Math.sin(t * 4 + k + f * 5) * 2.2; ctx.lineTo(s.x + Math.cos(a) * (r * 0.5 + f * r * 1.8) - Math.sin(a) * w, s.y + Math.sin(a) * (r * 0.5 + f * r * 1.8) + Math.cos(a) * w); }
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(s.x - r * 0.2, s.y - r * 0.25, r * 0.1, s.x, s.y, r * pulse);
        g.addColorStop(0, 'rgba(252,244,255,0.85)'); g.addColorStop(0.65, 'rgba(196,160,236,0.6)'); g.addColorStop(1, 'rgba(150,110,210,0.5)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r * pulse, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(120,80,180,0.7)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(s.x, s.y, r * pulse, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(190,90,170,0.8)'; ctx.lineWidth = 1.2;
        for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.4; ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * r * 0.32, s.y + Math.sin(a) * r * 0.32, r * 0.17, 0, TAU); ctx.stroke(); }
      } else if (m.look === 'boulder') {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath(); ctx.ellipse(s.x - so.x * 6, s.y - so.y * 6, r * 1.02, r * 0.95, 0, 0, TAU); ctx.fill();
        const g = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.4, r * 0.1, s.x, s.y, r * 1.05);
        g.addColorStop(0, '#b3ab98'); g.addColorStop(0.6, '#827a69'); g.addColorStop(1, '#4b453b');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
        // carved bands roll over the top the way it travels
        const ux = Math.cos(hd), uy = Math.sin(hd), roll = (s.x * ux + s.y * uy) / r;
        ctx.save(); ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.clip();
        ctx.strokeStyle = 'rgba(48,40,30,0.55)'; ctx.lineWidth = r * 0.09;
        for (let k = 0; k < 3; k++) {
          const a = roll + k * TAU / 3, c = Math.cos(a);
          if (c < 0) continue;
          const off = Math.sin(a) * r, half = Math.sqrt(Math.max(0, r * r - off * off));
          ctx.beginPath(); ctx.moveTo(s.x + ux * off - uy * half, s.y + uy * off + ux * half); ctx.lineTo(s.x + ux * off + uy * half, s.y + uy * off - ux * half); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(70,110,50,0.4)';
        ctx.beginPath(); ctx.arc(s.x + r * 0.35, s.y + r * 0.45, r * 0.3, 0, TAU); ctx.fill();
        ctx.restore();
      } else {   // skyrock: a lump of rock with grass on top, floating a little above the ground
        const bob = Math.sin(t * 1.3 + m.phase) * 1.5;
        ctx.fillStyle = 'rgba(10,20,40,0.22)';
        ctx.beginPath(); ctx.ellipse(s.x - so.x * (16 + bob), s.y - so.y * (16 + bob), r * 0.95, r * 0.85, 0, 0, TAU); ctx.fill();
        ctx.translate(s.x, s.y - bob * 0.3);
        const pts = [];
        for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, rr = r * (0.86 + 0.2 * Math.abs(Math.sin(k * 7.3 + m.x))); pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
        const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#a39684'); g.addColorStop(1, '#5a4e42');
        ctx.fillStyle = g; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
        const gg = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, -r * 0.1, -r * 0.15, r * 0.8); gg.addColorStop(0, '#8fc25e'); gg.addColorStop(1, '#4f8a34');
        ctx.fillStyle = gg; ctx.beginPath(); pts.forEach(([x, y], i) => { const X = x * 0.72 - r * 0.1, Y = y * 0.72 - r * 0.14; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    // an outrigger canoe gliding along the lagoon current
    _canoe(m, t) {
      const ctx = this.ctx, s = World.sliderState(m, t), so = this.sun, along = m.w >= m.h;
      const L = along ? m.w : m.h, Wd = along ? m.h : m.w;
      ctx.save();
      ctx.translate(s.x, s.y); if (!along) ctx.rotate(Math.PI / 2);
      const hw = Wd * 0.28, hy = -Wd * 0.16, oy = Wd * 0.36;
      ctx.fillStyle = 'rgba(0,30,40,0.25)';
      ctx.beginPath(); ctx.ellipse(-so.x * 3, hy - so.y * 3, L / 2, hw, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6d5236'; ctx.lineWidth = 1.6;      // the booms out to the float
      for (const bx of [-L * 0.2, L * 0.2]) { ctx.beginPath(); ctx.moveTo(bx, hy); ctx.lineTo(bx, oy); ctx.stroke(); }
      ctx.fillStyle = '#9b7a52'; ctx.beginPath(); ctx.ellipse(0, oy, L * 0.32, Wd * 0.07, 0, 0, TAU); ctx.fill();
      const hull = () => { ctx.beginPath(); ctx.moveTo(-L / 2, hy); ctx.quadraticCurveTo(0, hy - hw * 2, L / 2, hy); ctx.quadraticCurveTo(0, hy + hw * 2, -L / 2, hy); ctx.closePath(); };
      const g = ctx.createLinearGradient(0, hy - hw, 0, hy + hw); g.addColorStop(0, '#a0643a'); g.addColorStop(1, '#5c351c');
      ctx.fillStyle = g; hull(); ctx.fill();
      ctx.fillStyle = '#3e2414'; ctx.beginPath(); ctx.ellipse(0, hy, L * 0.4, hw * 0.55, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 1.2;
      for (const bx of [-L * 0.2, 0, L * 0.2]) { ctx.beginPath(); ctx.moveTo(bx, hy - hw * 0.55); ctx.lineTo(bx, hy + hw * 0.55); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;      // a little wake at the ends
      const dir = Math.sign((along ? s.vx : s.vy) || 1);
      ctx.beginPath(); ctx.moveTo(-dir * L / 2, hy); ctx.lineTo(-dir * (L / 2 + 8), hy - 4); ctx.moveTo(-dir * L / 2, hy); ctx.lineTo(-dir * (L / 2 + 8), hy + 4); ctx.stroke();
      ctx.restore();
      return true;
    }

    // a carved stone door that grinds open and shut in the temple
    _stoneDoor(m, t) {
      const ctx = this.ctx, s = World.sliderState(m, t), so = this.sun;
      const x0 = s.x - m.w / 2, y0 = s.y - m.h / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fillRect(x0 - so.x * 9, y0 - so.y * 9, m.w, m.h);
      const g = ctx.createLinearGradient(x0, y0, x0 + m.w, y0 + m.h); g.addColorStop(0, '#a49e8a'); g.addColorStop(1, '#615c4e');
      ctx.fillStyle = g; ctx.fillRect(x0, y0, m.w, m.h);
      ctx.strokeStyle = 'rgba(40,36,28,0.6)'; ctx.lineWidth = 0.8; ctx.strokeRect(x0 + 2, y0 + 2, m.w - 4, m.h - 4);
      const c = Math.min(m.w, m.h) * 0.3;          // a carved spiral
      ctx.beginPath();
      for (let k = 0; k <= 30; k++) { const a = k / 30 * TAU * 1.6, rr = c * (0.15 + 0.85 * k / 30); const X = s.x + Math.cos(a) * rr, Y = s.y + Math.sin(a) * rr; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
      ctx.fillStyle = 'rgba(80,120,60,0.45)'; ctx.fillRect(x0, y0 + m.h - 2.5, m.w, 2.5);
      ctx.restore();
      return true;
    }

    // wind gusts across the sky islands, water jets from the temple walls
    _gusts(world, t) {
      const ctx = this.ctx;
      if (!world.gusts || !world.gusts.length) return;
      for (const z of world.gusts) {
        const p = World.gustPower(z, t), wait = World.gustWait(z, t), warn = wait > 0 && wait < 1 ? 1 - wait : 0;
        if (p <= 0 && warn <= 0) continue;
        if (!z._ext) {
          let s0 = Infinity, s1 = -Infinity, w0 = Infinity, w1 = -Infinity;
          for (const [x, y] of z.poly) { const sA = x * z.dx + y * z.dy, wA = -x * z.dy + y * z.dx; s0 = Math.min(s0, sA); s1 = Math.max(s1, sA); w0 = Math.min(w0, wA); w1 = Math.max(w1, wA); }
          z._ext = { s0, s1, w0, w1 };
        }
        const E = z._ext, len = E.s1 - E.s0, wid = E.w1 - E.w0, jet = z.look === 'jet';
        const P = (sA, wA) => [z.dx * sA - z.dy * wA, z.dy * sA + z.dx * wA];
        ctx.save();
        ctx.beginPath(); z.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
        if (jet && p > 0) {
          // the floor gets wet under the jet, then a tapering stream of water from the serpent's mouth to the far wall
          ctx.fillStyle = `rgba(40,60,70,${0.12 * p})`; ctx.fill();
          const wm = (E.w0 + E.w1) / 2, reach = E.s0 + len * Math.min(1, 0.25 + p * 0.9);
          const a0 = P(E.s0, wm - 2.5), a1 = P(reach, wm - wid * 0.42), b1 = P(reach, wm + wid * 0.42), b0 = P(E.s0, wm + 2.5);
          const g = ctx.createLinearGradient(...P(E.s0, wm), ...P(E.s1, wm));
          g.addColorStop(0, `rgba(225,242,255,${0.85 * p})`); g.addColorStop(0.7, `rgba(190,225,250,${0.55 * p})`); g.addColorStop(1, `rgba(190,225,250,${0.2 * p})`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); ctx.lineTo(b0[0], b0[1]); ctx.closePath(); ctx.fill();
          const c0 = P(E.s0, wm), c1 = P(reach, wm);
          ctx.strokeStyle = `rgba(255,255,255,${0.7 * p})`; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(c0[0], c0[1]); ctx.lineTo(c1[0], c1[1]); ctx.stroke();
          // spray where it hits the far wall
          if (reach >= E.s1 - 1) for (let k = 0; k < 7; k++) {
            const f = ((t * 3 + hash01(k, 5)) % 1), q = P(E.s1 - 2 - f * 8, wm + (hash01(k, 9) - 0.5) * wid * 1.1);
            ctx.fillStyle = `rgba(235,248,255,${0.7 * p * (1 - f)})`;
            ctx.beginPath(); ctx.arc(q[0], q[1], 1.2 + f * 1.2, 0, TAU); ctx.fill();
          }
        }
        const n = Math.max(4, Math.round(wid / (jet ? 6 : 16) * Math.max(1, len / 200)));
        ctx.lineCap = 'round';
        for (let k = 0; k < n; k++) {
          const h1 = hash01(k, 11), h2 = hash01(k, 29);
          const wA = E.w0 + wid * (k + 0.5) / n + (h2 - 0.5) * wid / n;
          if (p > 0) {
            const speed = jet ? 420 : 300, sl = jet ? 26 : 34, sA = E.s0 + (((t * speed + h1 * len) % (len + sl)) + len + sl) % (len + sl) - sl;
            ctx.strokeStyle = jet ? `rgba(255,255,255,${0.75 * p})` : `rgba(255,255,255,${0.32 * p})`;
            ctx.lineWidth = jet ? 2 : 1.1;
            const a = P(sA, wA), b = P(sA + sl * (0.6 + 0.4 * p), wA + Math.sin(t * 5 + k) * (jet ? 0.4 : 1.5));
            ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          } else if (k % 2 === 0) {
            // about to blow: leaves stirring, or drips at the spout
            const sA = jet ? E.s0 + 3 + ((t * 40 + h1 * 9) % 9) : E.s0 + h1 * len + Math.sin(t * 6 + k) * 3, q = P(sA, wA);
            ctx.fillStyle = jet ? `rgba(220,240,255,${0.6 * warn})` : `rgba(240,236,210,${0.5 * warn})`;
            ctx.beginPath(); ctx.arc(q[0], q[1], jet ? 1.1 : 1.4, 0, TAU); ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // waves running up the beach and drawing back
    _surf(world, t) {
      const ctx = this.ctx;
      if (!world.surfs || !world.surfs.length) return;
      const Wc = this.T.water;
      for (const z of world.surfs) {
        const st = World.surfState(z, t);
        if (st.front <= 0.5) continue;
        const dx = z.dx, dy = z.dy, px = -dy, py = dx, s0 = z.s0, s1 = s0 + st.front, big = 4000;
        ctx.save();
        ctx.beginPath(); z.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
        const P = (s, w) => [dx * s + px * w, dy * s + py * w];
        const g = ctx.createLinearGradient(...P(s0, 0), ...P(s1, 0));
        g.addColorStop(0, `rgba(${Wc.sh[0]},${Wc.sh[1]},${Wc.sh[2]},0.9)`); g.addColorStop(0.75, `rgba(${Wc.sh[0] + 30},${Wc.sh[1] + 24},${Wc.sh[2] + 20},0.55)`); g.addColorStop(1, 'rgba(255,255,255,0.35)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(...P(s0 - 20, -big)); ctx.lineTo(...P(s0 - 20, big));
        for (let w = big; w >= -big; w -= 12) { const s = s1 + Math.sin(w * 0.05 + t * 1.3) * 3 + Math.sin(w * 0.13 - t) * 1.5; ctx.lineTo(...P(s, w)); }
        ctx.closePath(); ctx.fill();
        // foam at the front of the wave
        ctx.strokeStyle = `rgba(255,255,255,${st.f > 0 ? 0.85 : 0.5})`; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
        ctx.beginPath();
        let first = true;
        for (let w = -big; w <= big; w += 12) { const s = s1 + Math.sin(w * 0.05 + t * 1.3) * 3 + Math.sin(w * 0.13 - t) * 1.5; const q = P(s, w); if (first) { ctx.moveTo(...q); first = false; } else ctx.lineTo(...q); }
        ctx.stroke();
        ctx.restore();
      }
    }

    // rain over the rooftops, mist in the manor
    _weather(now) {
      const th = this.theme;
      if (th !== 'city' && th !== 'manor') return;
      const ctx = this.ctx, dpr = this.dpr, w = this.w, h = this.h;
      const still = this.still ?? (this.still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = now / 1000;
      if (th === 'city') {
        const n = Math.round(w * h / (still ? 26000 : 9000));
        ctx.strokeStyle = 'rgba(196,212,240,0.22)'; ctx.lineWidth = 1; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12345.678;
          const fx = a - Math.floor(a), fy = b - Math.floor(b), sp = 620 + fx * 380;
          const y = ((fy * (h + 60) + (still ? 0 : t * sp)) % (h + 60)) - 30, x = ((fx * (w + 80) - (still ? 0 : t * sp * 0.18)) % (w + 80) + (w + 80)) % (w + 80) - 40;
          ctx.moveTo(x, y); ctx.lineTo(x - 2.6, y + 14);
        }
        ctx.stroke();
      } else {
        for (let i = 0; i < 6; i++) {
          const ph = i * 1.7, r = Math.max(w, h) * (0.35 + 0.08 * (i % 3));
          const x = w * (0.5 + 0.45 * Math.sin((still ? 0 : t * 0.035) + ph)), y = h * (0.5 + 0.4 * Math.cos((still ? 0 : t * 0.028) + ph * 1.3));
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(200,210,214,0.09)'); g.addColorStop(1, 'rgba(200,210,214,0)');
          ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
      }
      ctx.restore();
    }

    _sails(world, t) {
      const ctx = this.ctx;
      for (const m of world.movers) {
        if (m.type !== 'blade') continue;
        const a0 = m.phase + m.speed * t, so = this.sun, hub = { x: m.x, y: m.y - 4 };
        // the sails' shadow shows them turning (they stand upright, so we see their shadow cross)
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (let k = 0; k < m.arms; k++) {
          const a = a0 + k * TAU / m.arms;
          const ux = Math.cos(a), uz = -Math.sin(a), hz = m.len + 6;
          const p = (r, w) => { const x = m.x + ux * r, z = hz + uz * r; return [x - so.x * z + w * 0, m.y + 10 - so.y * z]; };
          const [x0, y0] = p(6, 0), [x1, y1] = p(m.len, 0);
          ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 7; ctx.lineCap = 'butt';
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
        }
        ctx.restore();
        // the sails seen from above: a bar whose ends swing in and out
        for (let k = 0; k < m.arms; k++) {
          const a = a0 + k * TAU / m.arms, x1 = m.x + Math.cos(a) * m.len;
          const near = Math.sin(a) > 0;   // pointing down towards the ground
          ctx.strokeStyle = near ? '#d8cfb8' : '#b8ae96'; ctx.lineWidth = 3; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(x1, hub.y); ctx.stroke();
          ctx.fillStyle = 'rgba(236,228,206,0.9)';
          const xa = m.x + Math.cos(a) * m.len * 0.35, xb = x1;
          ctx.fillRect(Math.min(xa, xb), hub.y - 4.5, Math.abs(xb - xa), 4);
        }
        ctx.fillStyle = '#3a2a1c'; ctx.beginPath(); ctx.arc(hub.x, hub.y, 3, 0, TAU); ctx.fill();
        // where a sail sweeps the mouth right now
        const s = World.bladeState(m, t);
        if (s.on) { ctx.fillStyle = 'rgba(40,28,16,0.85)'; ctx.fillRect(s.x - m.thick / 2, m.y - m.thick / 2, m.thick, m.thick); }
      }
    }

    // the course outline as a path, so moving water and lava never spill over the rails
    _bpath(world) {
      if (world._bpath) return world._bpath;
      const P = new Path2D();
      world.boundary.forEach(([x, y], i) => i ? P.lineTo(x, y) : P.moveTo(x, y)); P.closePath();
      return (world._bpath = P);
    }

    _tides(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'tide') continue;
        const b = z.band, hw = World.tideHalf(b, t);
        if (hw <= 0.2) continue;
        ctx.save();
        ctx.clip(this._bpath(world));
        const top = [], bot = [];
        for (let x = b.x0; x <= b.x1 + 0.1; x += 8) { const yc = World.tideY(b, x); top.push([x, yc - hw]); bot.push([x, yc + hw]); }
        const W = this.T.water, lav = z.hz === 'lava';
        ctx.fillStyle = lav ? 'rgba(226,84,26,0.97)' : `rgba(${W.sh[0]},${W.sh[1]},${W.sh[2]},0.92)`;
        ctx.beginPath(); top.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); bot.reverse().forEach(([x, y]) => ctx.lineTo(x, y)); ctx.closePath(); ctx.fill();
        if (lav) {   // a hot core along the middle of the surge
          ctx.save(); ctx.clip();
          ctx.strokeStyle = 'rgba(255,196,80,0.55)'; ctx.lineWidth = Math.max(1, hw * 0.7); ctx.lineCap = 'round';
          ctx.beginPath(); for (let x = b.x0; x <= b.x1 + 0.1; x += 8) { const y = World.tideY(b, x); x === b.x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = lav ? 'rgba(70,24,14,0.85)' : `rgba(${W.rim[0]},${W.rim[1]},${W.rim[2]},0.6)`; ctx.lineWidth = lav ? 1.8 : 1.2;
        ctx.stroke();
        // ripples move with the water
        ctx.strokeStyle = lav ? 'rgba(80,20,8,0.3)' : 'rgba(255,255,255,0.10)'; ctx.lineWidth = 0.8;
        for (let k = 0; k < 5; k++) {
          const off = ((t * 9 + k * 23) % 60) - 30;
          if (Math.abs(off) > hw - 1) continue;
          ctx.beginPath();
          for (let x = b.x0; x <= b.x1; x += 10) { const y = World.tideY(b, x) + off + Math.sin(x * 0.08 + k) * 1.2; x === b.x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _belts(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'belt') continue;
        const P = z.poly, sp = Math.hypot(z.vx, z.vy) || 1, ux = z.vx / sp, uy = z.vy / sp;
        ctx.save();
        ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
        ctx.fillStyle = '#2d2b27'; ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(160,150,130,0.35)'; ctx.lineWidth = 1.6;
        const b = z.bbox, span = Math.hypot(b.maxx - b.minx, b.maxy - b.miny), off = (t * sp) % 12;
        const cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2;
        for (let d = -span; d < span; d += 12) {
          const px = cx + ux * (d + off), py = cy + uy * (d + off);
          ctx.beginPath(); ctx.moveTo(px - uy * span, py + ux * span); ctx.lineTo(px + uy * span, py - ux * span); ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
      }
    }

    // running water: streaks drift with the current
    _flows(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'flow') continue;
        const P = z.poly, sp = Math.hypot(z.vx, z.vy) || 1, ux = z.vx / sp, uy = z.vy / sp;
        const b = z.bbox, cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2, span = Math.hypot(b.maxx - b.minx, b.maxy - b.miny) / 2 + 10;
        ctx.save();
        ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
        ctx.lineCap = 'round';
        const n = Math.min(40, Math.round(span * 0.3));
        for (let k = 0; k < n; k++) {
          const across = (hash01(k, 3) - 0.5) * span * 2, len = 4 + hash01(k, 5) * 7;
          const along = ((t * sp * (0.8 + hash01(k, 9) * 0.4) + hash01(k, 7) * span * 2) % (span * 2)) - span;
          const x = cx + ux * along - uy * across, y = cy + uy * along + ux * across, wv = Math.sin(t * 5 + k) * 0.8;
          ctx.strokeStyle = `rgba(236,246,242,${0.08 + hash01(k, 11) * 0.12})`; ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ux * len * 0.5 - uy * wv, y + uy * len * 0.5 + ux * wv, x + ux * len, y + uy * len); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // molten lava breathes: a slow glow over the painted surface, and the odd bubble
    _lava(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'lava') continue;
        const P = z.poly, b = z.bbox;
        ctx.save();
        ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + b.minx * 0.013);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,96,24,${0.05 + 0.08 * pulse})`;
        ctx.fillRect(b.minx, b.miny, b.maxx - b.minx, b.maxy - b.miny);
        ctx.globalCompositeOperation = 'source-over';
        const area = (b.maxx - b.minx) * (b.maxy - b.miny), nb = Math.min(8, 1 + Math.round(area / 9000));
        for (let k = 0; k < nb; k++) {
          const per = 1.7, tt = t + k * per / nb, n = Math.floor(tt / per), f = (tt % per) / per;
          const bx = b.minx + hash01(n, k * 7 + 1) * (b.maxx - b.minx), by = b.miny + hash01(n, k * 7 + 2) * (b.maxy - b.miny);
          if (!World.inZone(z, bx, by)) continue;
          const r = 0.8 + f * 3.4;
          ctx.fillStyle = `rgba(255,214,120,${(1 - f) * 0.35})`; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = `rgba(70,20,8,${(1 - f) * 0.5})`; ctx.lineWidth = 0.6; ctx.stroke();
        }
        ctx.restore();
      }
    }

    // steam vents: a warning wisp in the last second, then a billowing puff that drifts off
    _steam(world, t) {
      const ctx = this.ctx;
      if (!world.vents || !world.vents.length) return;
      const so = this.sun;
      for (const z of world.vents) {
        const c = z.circle, v = z.vent, u = ((t + v.phase) % v.period + v.period) % v.period, wait = World.ventWait(z, t);
        const warn = wait > 0 && wait < 1.1 ? 1 - wait / 1.1 : 0;
        if (warn > 0) {
          for (let k = 0; k < 3; k++) {
            const a = t * 3 + k * 2.1, r = 2 + warn * 4 + k;
            ctx.fillStyle = `rgba(240,240,236,${0.12 * warn})`;
            ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * 2, c.y + Math.sin(a) * 2 - k * 2, r, 0, TAU); ctx.fill();
          }
        }
        // puffs born while it blows; each rises (drifts away from the sun) and spreads for 1.8 s
        for (let k = 0; k < 10; k++) {
          const born = k * 0.13;
          if (born > v.on) break;
          let age = u - born;
          if (age < 0) age += v.period;
          if (age > 1.8) continue;
          const f = age / 1.8, r = c.r * (0.35 + f * 1.2) * (0.8 + hash01(k, 3) * 0.4);
          const dx = (-so.x * 26 + (hash01(k, 5) - 0.5) * 18) * f, dy = (-so.y * 26 - 10 + (hash01(k, 7) - 0.5) * 18) * f;
          const a = 0.42 * (1 - f) * (1 - f);
          const g = ctx.createRadialGradient(c.x + dx - r * 0.3, c.y + dy - r * 0.3, r * 0.1, c.x + dx, c.y + dy, r);
          g.addColorStop(0, `rgba(250,250,246,${a})`); g.addColorStop(1, 'rgba(250,250,246,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x + dx, c.y + dy, r, 0, TAU); ctx.fill();
        }
      }
    }

    _planks(world, balls) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'plank') continue;
        let tilt = 0;
        for (const b of balls) {
          if (!World.inZone(z, b.x, b.y)) continue;
          const s = (b.x - z.px) * z.ux + (b.y - z.py) * z.uy;
          tilt = Math.sign(s);
        }
        const P = z.poly;
        ctx.save();
        ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
        const b = z.bbox;
        const g = ctx.createLinearGradient(z.px - z.ux * 80, z.py - z.uy * 80, z.px + z.ux * 80, z.py + z.uy * 80);
        const lo = 'rgba(70,48,30,1)', mid = 'rgba(132,96,62,1)', hi = 'rgba(176,134,92,1)';
        if (tilt > 0) { g.addColorStop(0, hi); g.addColorStop(1, lo); } else if (tilt < 0) { g.addColorStop(0, lo); g.addColorStop(1, hi); } else { g.addColorStop(0, mid); g.addColorStop(1, mid); }
        ctx.fillStyle = g; ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.6;
        for (let k = -20; k <= 20; k++) { const ox = -z.uy * k * 6, oy = z.ux * k * 6; ctx.beginPath(); ctx.moveTo(z.px + ox - z.ux * 200, z.py + oy - z.uy * 200); ctx.lineTo(z.px + ox + z.ux * 200, z.py + oy + z.uy * 200); ctx.stroke(); }
        ctx.restore();
        // the pivot
        ctx.fillStyle = 'rgba(30,20,12,0.6)';
        ctx.beginPath(); ctx.moveTo(z.px - z.uy * 40, z.py + z.ux * 40); ctx.lineTo(z.px + z.uy * 40, z.py - z.ux * 40);
        ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(30,20,12,0.6)'; ctx.stroke();
      }
    }

    _wanderArrow(world) {
      const ctx = this.ctx, n = world.cup.next;
      if (!n) return;
      const [ax, ay] = this.w2s(world.cup.x, world.cup.y), [bx, by] = this.w2s(n[0], n[1]);
      const d = Math.hypot(bx - ax, by - ay);
      if (d < 14) return;
      const ux = (bx - ax) / d, uy = (by - ay) / d;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ax + ux * 10, ay + uy * 10); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(bx - ux * 7 - uy * 4, by - uy * 7 + ux * 4); ctx.lineTo(bx, by); ctx.lineTo(bx - ux * 7 + uy * 4, by - uy * 7 - ux * 4); ctx.stroke();
      ctx.restore();
    }

    /* read view: downhill arrows and grade labels */
    _readOverlay(S) {
      const L = this.L, H = L.height, ctx = this.ctx, mul = S.slopeMul || 1;
      if (!H) return;
      const spacing = clamp(36 / this.cam.s, 18, 140);
      const [x0, y0] = this.s2w(0, 0), [x1, y1] = this.s2w(this.w, this.h);
      ctx.save();
      ctx.strokeStyle = `rgba(250,250,236,${S.readAlpha != null ? 0.7 * S.readAlpha : 0.7})`; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const W = S.world;
      for (let y = Math.floor(y0 / spacing) * spacing; y < y1; y += spacing) {
        for (let x = Math.floor(x0 / spacing) * spacing; x < x1; x += spacing) {
          const xx = x + ((Math.round(y / spacing) & 1) ? spacing / 2 : 0);
          if (W && !W.isOpen(xx, y)) continue;
          const gx = MG.art.samp ? bil(H, H.gx, xx, y) : 0, gy = bil(H, H.gy, xx, y), sl = Math.hypot(gx, gy);
          if (sl < 0.006) continue;
          const dx = -gx / sl, dy = -gy / sl, [sx, sy] = this.w2s(xx, y);
          const len = 3.5 + Math.min(sl * mul, 0.14) * 42;
          const tx = sx + dx * len * 0.5, ty = sy + dy * len * 0.5, px = -dy, py = dx;
          ctx.beginPath();
          ctx.moveTo(tx + (-dx * 0.8 + px * 0.65) * len * 0.6, ty + (-dy * 0.8 + py * 0.65) * len * 0.6);
          ctx.lineTo(tx, ty);
          ctx.lineTo(tx + (-dx * 0.8 - px * 0.65) * len * 0.6, ty + (-dy * 0.8 - py * 0.65) * len * 0.6);
          ctx.stroke();
        }
      }
      ctx.restore();
      for (const p of S.gradeAt || []) this._gradeLabel(p[0], p[1], mul);
    }

    _gradeLabel(x, y, mul) {
      const H = this.L.height, ctx = this.ctx;
      const gx = bil(H, H.gx, x, y), gy = bil(H, H.gy, x, y), sl = Math.hypot(gx, gy);
      const text = (sl * mul * 100).toFixed(sl * mul < 0.1 ? 1 : 0) + '%', [sx, sy] = this.w2s(x, y);
      ctx.save();
      ctx.font = '600 13px BSC, sans-serif';
      const tw = ctx.measureText(text).width, w = tw + 25, h = 21;
      ctx.fillStyle = 'rgba(9,14,11,0.78)'; ctx.fillRect(sx - w / 2, sy - h / 2, w, h);
      if (sl > 0.002) {
        const dx = -gx / sl, dy = -gy / sl, ax = sx - w / 2 + 10, ay = sy;
        ctx.strokeStyle = '#f2f3ea'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(ax - dx * 5, ay - dy * 5); ctx.lineTo(ax + dx * 5, ay + dy * 5);
        ctx.moveTo(ax + dx * 5 + (-dx * 0.7 + dy * 0.6) * 4, ay + dy * 5 + (-dy * 0.7 - dx * 0.6) * 4); ctx.lineTo(ax + dx * 5, ay + dy * 5);
        ctx.lineTo(ax + dx * 5 + (-dx * 0.7 - dy * 0.6) * 4, ay + dy * 5 + (-dy * 0.7 + dx * 0.6) * 4); ctx.stroke();
      }
      ctx.fillStyle = '#f2f3ea'; ctx.textBaseline = 'middle'; ctx.fillText(text, sx - w / 2 + 19, sy + 0.5);
      ctx.restore();
    }

    /* aim: the line, the guide dots and the drag handle */
    _aim(A) {
      const ctx = this.ctx, [bx, by] = this.w2s(A.x, A.y);
      ctx.save();
      // guide: dotted line through the first bounce
      if (A.guide && A.guide.length > 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        let acc = 0;
        for (let i = 1; i < A.guide.length; i++) {
          const [sx, sy] = this.w2s(A.guide[i][0], A.guide[i][1]);
          const [px, py] = this.w2s(A.guide[i - 1][0], A.guide[i - 1][1]);
          acc += Math.hypot(sx - px, sy - py);
          if (acc < 11) continue;
          acc = 0;
          const d = Math.hypot(sx - bx, sy - by);
          if (d < 46) continue;
          ctx.globalAlpha = clamp(1 - i / A.guide.length, 0.15, 0.9);
          ctx.beginPath(); ctx.arc(sx, sy, 2, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // arrow from the ball
      const dx = Math.cos(A.angle), dy = Math.sin(A.angle);
      const col = A.color || '#ff5b2e';
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
      const s0 = 10, s1 = 22 + 20 * A.power;
      ctx.beginPath(); ctx.moveTo(bx + dx * s0, by + dy * s0); ctx.lineTo(bx + dx * s1, by + dy * s1); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(bx + dx * (s1 + 8), by + dy * (s1 + 8)); ctx.lineTo(bx + dx * s1 - dy * 5.5, by + dy * s1 + dx * 5.5); ctx.lineTo(bx + dx * s1 + dy * 5.5, by + dy * s1 - dx * 5.5); ctx.closePath(); ctx.fill();
      // lag ball: where your finger is pointing now, ahead of the real line
      if (A.ghostAngle != null) {
        const gx = Math.cos(A.ghostAngle), gy = Math.sin(A.ghostAngle);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(bx + gx * s0, by + gy * s0); ctx.lineTo(bx + gx * (s1 + 6), by + gy * (s1 + 6)); ctx.stroke(); ctx.setLineDash([]);
      }
      // pull handle: a band from the ball back to the finger
      if (A.drag) {
        const [fx, fy] = A.drag;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(fx, fy); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = A.cancel ? 'rgba(255,255,255,0.5)' : col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fx, fy, 14, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }

    _nameTag(lb) {
      const ctx = this.ctx, [sx0, sy0] = this.w2s(lb.x, lb.y);
      const sx = sx0 + 12, sy = sy0 - 30;
      ctx.save();
      ctx.font = '600 13px BSC, sans-serif';
      const tw = ctx.measureText(lb.name).width, w = tw + 18, h = 21;
      ctx.fillStyle = 'rgba(9,14,11,0.82)'; ctx.fillRect(sx, sy, w, h);
      ctx.fillStyle = lb.color; ctx.fillRect(sx, sy, 3, h);
      ctx.fillStyle = '#eef1e8'; ctx.textBaseline = 'middle'; ctx.fillText(lb.name, sx + 9, sy + h / 2 + 0.5);
      ctx.restore();
    }

    _edgeMarker(E) {
      // points to the cup when it is off screen
      const ctx = this.ctx, [cx, cy] = this.w2s(E.x, E.y);
      if (cx > 30 && cx < this.w - 30 && cy > E.top + 20 && cy < this.h - E.bottom - 20) return;
      const mx = clamp(cx, 50, this.w - 50), my = clamp(cy, E.top + 22, this.h - E.bottom - 22);
      ctx.save();
      ctx.font = '600 14px BSC, sans-serif';
      const label = E.label, tw = ctx.measureText(label).width, w = tw + 34, h = 26;
      ctx.fillStyle = 'rgba(9,14,11,0.86)'; ctx.fillRect(mx - w / 2, my - h / 2, w, h);
      ctx.strokeStyle = 'rgba(232,238,224,0.22)'; ctx.strokeRect(mx - w / 2 + 0.5, my - h / 2 + 0.5, w - 1, h - 1);
      const a = Math.atan2(cy - my, cx - mx);
      ctx.fillStyle = '#eef1e8';
      ctx.beginPath(); ctx.moveTo(mx - w / 2 + 12 + Math.cos(a) * 6, my + Math.sin(a) * 6); ctx.lineTo(mx - w / 2 + 12 + Math.cos(a + 2.4) * 5, my + Math.sin(a + 2.4) * 5); ctx.lineTo(mx - w / 2 + 12 + Math.cos(a - 2.4) * 5, my + Math.sin(a - 2.4) * 5); ctx.fill();
      ctx.textBaseline = 'middle'; ctx.fillText(label, mx - w / 2 + 24, my + 0.5);
      ctx.restore();
    }

    /* short effects: splash rings, the putt tap, the cup drop */
    addFx(type, x, y, extra = {}) { this.fx.push({ type, x, y, t0: performance.now(), ...extra }); }
    _effects(now) {
      const ctx = this.ctx;
      this.fx = this.fx.filter(f => now - f.t0 < (f.dur || 900));
      for (const f of this.fx) {
        const k = Math.min(1, Math.max(0, (now - f.t0) / (f.dur || 900))), [sx, sy] = this.w2s(f.x, f.y);
        ctx.save();
        if (f.type === 'splash') {
          for (let i = 0; i < 3; i++) {
            const kk = k - i * 0.15; if (kk <= 0) continue;
            ctx.strokeStyle = `rgba(230,240,236,${0.7 * (1 - kk)})`; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(sx, sy, (4 + kk * 26) * this.cam.s, (3 + kk * 20) * this.cam.s, 0, 0, TAU); ctx.stroke();
          }
        } else if (f.type === 'lava') {
          const s = this.cam.s;
          ctx.fillStyle = `rgba(255,${150 + 60 * (1 - k)},40,${0.9 * (1 - k)})`;
          for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU + 0.4, r = (3 + k * (14 + (i % 3) * 5)) * s, lift = Math.sin(Math.PI * Math.min(1, k * 1.4)) * 8 * s;
            ctx.beginPath(); ctx.arc(sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.7 - lift, Math.max(1, (2.2 - 1.6 * k) * Math.max(1, s * 0.5)), 0, TAU); ctx.fill();
          }
          ctx.fillStyle = `rgba(60,52,50,${0.4 * Math.sin(Math.PI * k)})`;
          for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; ctx.beginPath(); ctx.arc(sx + Math.cos(a) * 6 * s - k * 6 * s, sy + Math.sin(a) * 4 * s - k * 22 * s, (4 + 8 * k) * s, 0, TAU); ctx.fill(); }
        } else if (f.type === 'tap') {
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(sx, sy, 6 + k * 16, 0, TAU); ctx.stroke();
        } else if (f.type === 'fall') {
          // the ball drops away out of sight, a little grit with it
          const s = this.cam.s, r = 2.1335 * s * (1 - 0.88 * k), oy = k * k * 5 * s;
          ctx.globalAlpha = Math.max(0, 1 - k * k);
          const g = ctx.createRadialGradient(sx - r * 0.35, sy + oy - r * 0.4, r * 0.05, sx, sy + oy, r);
          g.addColorStop(0, '#ffffff'); g.addColorStop(1, `rgb(${Math.round(190 - 120 * k)},${Math.round(196 - 120 * k)},${Math.round(186 - 120 * k)})`);
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy + oy, Math.max(0.3, r), 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(200,196,186,${0.6 * (1 - k)})`;
          for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; ctx.beginPath(); ctx.arc(sx + Math.cos(a) * (3 + 6 * k) * s * 0.5, sy + oy * 1.4 + Math.sin(a) * 2 * s * 0.5, Math.max(0.6, 1.2 * (1 - k) * s * 0.3), 0, TAU); ctx.fill(); }
        } else if (f.type === 'puff') {
          ctx.fillStyle = f.dust ? `rgba(196,196,190,${0.5 * (1 - k)})` : `rgba(226,210,170,${0.45 * (1 - k)})`;
          for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; ctx.beginPath(); ctx.arc(sx + Math.cos(a) * k * 14 * this.cam.s, sy + Math.sin(a) * k * 10 * this.cam.s, 2 + 3 * (1 - k), 0, TAU); ctx.fill(); }
        } else if (f.type === 'spit') {
          ctx.strokeStyle = `rgba(255,91,46,${0.8 * (1 - k)})`; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(sx, sy, (6 + k * 14) * Math.max(1, this.cam.s * 0.5), 0, TAU); ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function bil(H, A, x, y) {
    let fx = (x - H.x0) / H.step, fy = (y - H.y0) / H.step;
    if (fx < 0) fx = 0; else if (fx > H.nx - 1.001) fx = H.nx - 1.001;
    if (fy < 0) fy = 0; else if (fy > H.ny - 1.001) fy = H.ny - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, n = H.nx, k = j * n + i;
    const a = A[k], b = A[k + 1], c = A[k + n], d = A[k + n + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }

  MG.Renderer = Renderer;
  MG.Painter = Painter;
})();

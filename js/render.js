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
  class Renderer {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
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
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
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
      this.bg = `rgb(${t.land.map(v => Math.round(v * 0.8)).join(',')})`;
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
        this._planks(world, S.balls || []);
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
      if (S.balls) for (const b of S.balls) this._ball(b.x, b.y, b.z ?? 2.1335, b.alpha ?? 1, b.ring);
      // windmill sails and roofs sit above the ball
      if (world) this._sails(world, t);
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

    _ball(x, y, z, alpha, ring) {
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
      if (this.cam.s > 5) {
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, R * 0.98, 0, TAU); ctx.clip();
        ctx.fillStyle = 'rgba(90,96,86,0.16)';
        const st = R * 0.2;
        for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
          const px = x + (i + (j & 1) * 0.5) * st, py = y + j * st * 0.87;
          const d = Math.hypot(px - x, py - y) / R; if (d > 0.97) continue;
          ctx.beginPath(); ctx.arc(px, py, st * 0.3 * (1 - d * 0.4), 0, TAU); ctx.fill();
        }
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
            else { g.addColorStop(0, '#e9e4d6'); g.addColorStop(1, '#8f8a7c'); }
            ctx.strokeStyle = g; ctx.lineWidth = m.width; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.fillStyle = m.look === 'turnstile' ? '#3b2717' : '#6c675b';
            ctx.beginPath(); ctx.arc(ex, ey, m.width * 0.55, 0, TAU); ctx.fill();
          }
          const hg = ctx.createRadialGradient(m.x - m.hub * 0.3, m.y - m.hub * 0.3, 0.5, m.x, m.y, m.hub);
          hg.addColorStop(0, '#d9d4c4'); hg.addColorStop(1, '#5d574a');
          ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(m.x, m.y, m.hub, 0, TAU); ctx.fill();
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

    _tides(world, t) {
      const ctx = this.ctx;
      for (const z of world.zones) {
        if (z.type !== 'tide') continue;
        const b = z.band, hw = World.tideHalf(b, t);
        if (hw <= 0.2) continue;
        ctx.save();
        const top = [], bot = [];
        for (let x = b.x0; x <= b.x1 + 0.1; x += 8) { const yc = World.tideY(b, x); top.push([x, yc - hw]); bot.push([x, yc + hw]); }
        const W = this.T.water;
        ctx.fillStyle = `rgba(${W.sh[0]},${W.sh[1]},${W.sh[2]},0.92)`;
        ctx.beginPath(); top.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); bot.reverse().forEach(([x, y]) => ctx.lineTo(x, y)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(${W.rim[0]},${W.rim[1]},${W.rim[2]},0.6)`; ctx.lineWidth = 1.2;
        ctx.stroke();
        // ripples move with the water
        ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 0.8;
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
        } else if (f.type === 'tap') {
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(sx, sy, 6 + k * 16, 0, TAU); ctx.stroke();
        } else if (f.type === 'puff') {
          ctx.fillStyle = `rgba(226,210,170,${0.45 * (1 - k)})`;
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

/*
 * Mini Golf, art.js
 *
 * Paints the parts of a hole that never move into one image: ground, greens,
 * rails, sand, water, bridges, walls, logs, posts, contour lines and scenery.
 * Runs in a Web Worker on an OffscreenCanvas when the browser has one, or on
 * the page otherwise. Everything is drawn from the same hole data the physics
 * uses, so what you see is what the ball feels.
 */
'use strict';

(() => {
  const G = (typeof window !== 'undefined' ? window : self);
  const MG = G.MG = G.MG || {};
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- noise ---------- */
  function hash(ix, iy) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  // value-noise tile, sampled with wrap-around: much cheaper per pixel than computing noise
  const NT = 256, NOISE = (() => {
    const a = new Float32Array(NT * NT);
    const base = new Float32Array(NT * NT);
    for (let i = 0; i < NT * NT; i++) base[i] = hash(i % NT, (i / NT) | 0);
    for (let j = 0; j < NT; j++) for (let i = 0; i < NT; i++) a[j * NT + i] = base[j * NT + i];
    return a;
  })();
  function nz(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const i0 = ix & 255, j0 = iy & 255, i1 = (i0 + 1) & 255, j1 = (j0 + 1) & 255;
    const a = NOISE[j0 * NT + i0], b = NOISE[j0 * NT + i1], c = NOISE[j1 * NT + i0], d = NOISE[j1 * NT + i1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y, o = 3) {
    let s = 0, amp = 0.5, f = 1, n = 0;
    for (let i = 0; i < o; i++) { s += amp * nz(x * f + i * 17.3, y * f - i * 9.1); n += amp; f *= 2; amp *= 0.5; }
    return s / n;
  }
  function rng(seed) {
    let a = seed | 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------- signed distance grids ----------
   * Positive inside the shapes, negative outside, exact within `band` cm of an edge.
   */
  function sdfGrid(polys, rect, step, band) {
    const nx = Math.ceil(rect.w / step) + 1, ny = Math.ceil(rect.h / step) + 1;
    const x0 = rect.x, y0 = rect.y;
    const d2 = new Float32Array(nx * ny).fill(band * band);
    const ins = new Uint8Array(nx * ny);
    const tmp = polys.length > 1 ? new Uint8Array(nx * ny) : null;
    for (const P of polys) {
      const n = P.length;
      const mark = tmp || ins;
      if (tmp) tmp.fill(0);
      // inside, row by row
      const xs = [];
      for (let j = 0; j < ny; j++) {
        const y = y0 + j * step;
        xs.length = 0;
        for (let i = 0, k = n - 1; i < n; k = i++) {
          const a = P[k], b = P[i];
          if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        if (xs.length < 2) continue;
        xs.sort((p, q) => p - q);
        for (let m = 0; m + 1 < xs.length; m += 2) {
          const i0 = Math.max(0, Math.ceil((xs[m] - x0) / step)), i1 = Math.min(nx - 1, Math.floor((xs[m + 1] - x0) / step));
          for (let i = i0; i <= i1; i++) mark[j * nx + i] ^= 1;
        }
      }
      if (tmp) for (let q = 0; q < tmp.length; q++) ins[q] |= tmp[q];
      // distance near each edge (edges buried inside another shape of the set do not count)
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const a = P[k], b = P[i];
        if (tmp) { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (polys.some(Q => Q !== P && pointInPoly(mx, my, Q))) continue; }
        const minx = Math.min(a[0], b[0]) - band, maxx = Math.max(a[0], b[0]) + band;
        const miny = Math.min(a[1], b[1]) - band, maxy = Math.max(a[1], b[1]) + band;
        const i0 = Math.max(0, Math.floor((minx - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((maxx - x0) / step));
        const j0 = Math.max(0, Math.floor((miny - y0) / step)), j1 = Math.min(ny - 1, Math.ceil((maxy - y0) / step));
        const abx = b[0] - a[0], aby = b[1] - a[1], l2 = abx * abx + aby * aby || 1e-9;
        for (let j = j0; j <= j1; j++) {
          const y = y0 + j * step;
          for (let ii = i0; ii <= i1; ii++) {
            const x = x0 + ii * step;
            let t = ((x - a[0]) * abx + (y - a[1]) * aby) / l2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = x - a[0] - abx * t, dy = y - a[1] - aby * t, q = dx * dx + dy * dy, o = j * nx + ii;
            if (q < d2[o]) d2[o] = q;
          }
        }
      }
      if (polys.length > 1) for (let o = 0; o < nx * ny; o++) if (ins[o] > 1) ins[o] = 1;
    }
    const d = new Float32Array(nx * ny);
    for (let o = 0; o < nx * ny; o++) d[o] = ins[o] ? Math.sqrt(d2[o]) : -Math.sqrt(d2[o]);
    return { x0, y0, step, nx, ny, d, band };
  }
  function samp(F, x, y) {
    let fx = (x - F.x0) / F.step, fy = (y - F.y0) / F.step;
    if (fx < 0 || fy < 0 || fx > F.nx - 1.001 || fy > F.ny - 1.001) return -F.band;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, n = F.nx, k = j * n + i, A = F.d;
    const a = A[k], b = A[k + 1], c = A[k + n], dd = A[k + n + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + dd) * tx * ty;
  }
  function sampH(H, A, x, y) {
    let fx = (x - H.x0) / H.step, fy = (y - H.y0) / H.step;
    if (fx < 0) fx = 0; else if (fx > H.nx - 1.001) fx = H.nx - 1.001;
    if (fy < 0) fy = 0; else if (fy > H.ny - 1.001) fy = H.ny - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, n = H.nx, k = j * n + i;
    const a = A[k], b = A[k + 1], c = A[k + n], d = A[k + n + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }

  /* ---------- looks ---------- */
  const THEMES = {
    parkland: {
      sun: [-0.52, -0.6, 0.6], shade: 0.4, warm: [1.02, 1.0, 0.96],
      carpet: [78, 130, 56], stripe: 46, stripeAmp: 0.034, green: [82, 134, 58], collar: [70, 118, 47], rough: [63, 104, 42],
      land: [58, 96, 38], dry: [104, 110, 56], sand: [218, 200, 156], mud: [120, 104, 74],
      water: { sh: [72, 104, 92], dp: [24, 60, 74], rim: [170, 188, 176] },
      rail: 'wood', railW: 8, railH: 6, railC: [124, 90, 58], fence: 'hedge', tree: 'oak', trees: 16, scrub: 0.2,
    },
    seaside: {
      sun: [-0.42, -0.5, 0.76], shade: 0.22, warm: [0.98, 1.0, 1.02],
      carpet: [104, 138, 70], stripe: 60, stripeAmp: 0.022, green: [108, 142, 72], collar: [100, 130, 66], rough: [140, 142, 92],
      land: [168, 160, 112], dry: [196, 184, 136], sand: [224, 208, 168], mud: [128, 120, 96],
      water: { sh: [86, 118, 112], dp: [34, 66, 76], rim: [196, 204, 190] },
      rail: 'wood', railW: 8, railH: 5, railC: [132, 112, 88], fence: 'dune', tree: 'tuft', trees: 110, scrub: 0,
    },
    canyon: {
      sun: [-0.74, -0.34, 0.5], shade: 0.48, warm: [1.07, 0.98, 0.9],
      carpet: [74, 124, 60], stripe: 40, stripeAmp: 0.03, green: [80, 130, 62], collar: [96, 120, 62], rough: [150, 104, 70],
      land: [170, 92, 58], dry: [196, 126, 80], sand: [210, 164, 120], mud: [140, 92, 66],
      water: { sh: [82, 112, 104], dp: [36, 70, 76], rim: [190, 170, 140] },
      rail: 'rock', railW: 10, railH: 8, railC: [168, 84, 54], fence: 'rock', tree: 'scrub', trees: 26, scrub: 0.5,
    },
    alpine: {
      sun: [-0.46, -0.66, 0.6], shade: 0.42, warm: [0.97, 1.0, 1.05],
      carpet: [74, 128, 70], stripe: 52, stripeAmp: 0.03, green: [76, 132, 72], collar: [66, 116, 60], rough: [76, 112, 58],
      land: [84, 118, 60], dry: [128, 134, 86], sand: [184, 174, 150], mud: [104, 98, 84],
      water: { sh: [60, 112, 128], dp: [14, 46, 74], rim: [180, 200, 204] },
      rail: 'stone', railW: 10, railH: 7, railC: [136, 136, 130], fence: 'stone', tree: 'pine', trees: 18, scrub: 0.1,
    },
    classic: {
      sun: [-0.5, -0.62, 0.6], shade: 0.38, warm: [1.0, 1.0, 1.0],
      carpet: [52, 128, 70], stripe: 0, stripeAmp: 0, green: [56, 132, 74], collar: [50, 116, 64], rough: [70, 112, 50],
      land: [74, 116, 52], dry: [112, 116, 66], sand: [222, 206, 160], mud: [120, 104, 74],
      water: { sh: [64, 120, 140], dp: [20, 66, 98], rim: [176, 204, 212] },
      rail: 'board', railW: 7, railH: 6, railC: [176, 128, 80], fence: 'hedge', tree: 'oak', trees: 12, scrub: 0.3,
    },
  };
  MG.THEMES = THEMES;

  function shadeOut(out, r, g, b, k) { out[0] = clamp(r * k, 0, 255); out[1] = clamp(g * k, 0, 255); out[2] = clamp(b * k, 0, 255); }

  /* ---------- painting ---------- */
  // Works out the picture's world rectangle and resolution for a hole.
  function frameFor(L, maxPix) {
    const b = L.bbox, m = 150;
    const rect = { x: Math.floor(b.minx - m), y: Math.floor(b.miny - m), w: Math.ceil(b.maxx - b.minx + 2 * m), h: Math.ceil(b.maxy - b.miny + 2 * m) };
    const res = clamp(Math.sqrt(maxPix / (rect.w * rect.h)), 0.8, 2.6);
    return { rect, res, W: Math.ceil(rect.w * res), H: Math.ceil(rect.h * res) };
  }

  /*
   * paintHole(L, themeId, canvas, frame) paints into `canvas` (sized frame.W x frame.H).
   * Returns { contours } for the read view.
   */
  function paintHole(L, themeId, canvas, frame) {
    const T = THEMES[themeId] || THEMES.parkland;
    const { rect, res, W, H } = frame;
    const ctx = canvas.getContext('2d');
    const sl = Math.hypot(T.sun[0], T.sun[1]), Lx = T.sun[0] / sl, Ly = T.sun[1] / sl;
    const L3 = (() => { const l = Math.hypot(...T.sun); return T.sun.map(c => c / l); })();
    const tanE = L3[2] / Math.hypot(L3[0], L3[1]);
    const SX = Lx / tanE, SY = Ly / tanE;    // towards the sun, per cm of height
    const hill = (gx, gy, ex) => {
      const soft = 1 / (1 + Math.hypot(gx, gy) * ex * 1.2);   // steep banks shade less than straight maths says
      const nx = -gx * ex * soft, ny = -gy * ex * soft, nl = Math.sqrt(nx * nx + ny * ny + 1);
      return ((nx * L3[0] + ny * L3[1] + L3[2]) / nl) / L3[2];
    };
    const step = 2, band = 60;
    const FB = sdfGrid([L.boundary], rect, step, band);
    const wallPolys = L.art.walls.map(w => w.pts);
    const FW = wallPolys.length ? sdfGrid(wallPolys, rect, step, 30) : null;
    const wallLook = L.art.walls.length ? L.art.walls[0].look : 'stone';
    const zones = [];
    const add = (type, polys, extra = {}) => {
      if (!polys.length) return;
      const bb = polyBBox(polys.flat());
      zones.push({ type, F: sdfGrid(polys, rect, step, 40), bb: { minx: bb.minx - 40, miny: bb.miny - 40, maxx: bb.maxx + 40, maxy: bb.maxy + 40 }, ...extra });
    };
    add('collar', L.art.collars);
    add('green', L.art.greens);
    for (const z of L.art.zones) {
      if (z.type === 'tide') {
        const b = z.band;
        const poly = MG.geo.bandPts({ x0: b.x0, x1: b.x1, y: b.y, w: b.wmax, amp: b.amp, k: b.k, seed: b.seed });
        add('mud', [poly], { tide: b });
      } else if (z.poly && z.type !== 'slope' && z.type !== 'funnel' && z.type !== 'belt' && z.type !== 'plank') add(z.type, [z.poly], { look: z.look, src: z.src, dir: z.dir });
    }
    const HG = L.height;
    const mini = L.kind === 'mini';
    const RW = mini ? T.railW : 0;
    const water = zones.filter(z => z.type === 'water');
    const sand = zones.filter(z => z.type === 'sand');

    // the ground beyond the hole gets its own gentle lumps
    const landH = (x, y) => 26 * (fbm(x / 520 + 3, y / 520, 3) - 0.5) + 4 * (fbm(x / 90, y / 90, 2) - 0.5);
    const LG = (() => {
      const st = 6, nx = Math.ceil(rect.w / st) + 3, ny = Math.ceil(rect.h / st) + 3, x0 = rect.x - st, y0 = rect.y - st;
      const h = new Float32Array(nx * ny), gx = new Float32Array(nx * ny), gy = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = landH(x0 + i * st, y0 + j * st);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(ny - 1, j + 1);
        gx[j * nx + i] = (h[j * nx + i1] - h[j * nx + i0]) / ((i1 - i0) * st);
        gy[j * nx + i] = (h[j1 * nx + i] - h[j0 * nx + i]) / ((j1 - j0) * st);
      }
      return { x0, y0, step: st, nx, ny, h, gx, gy };
    })();
    const Hg = { gx: 0, gy: 0 };
    function landGrad(x, y) { Hg.gx = sampH(LG, LG.gx, x, y); Hg.gy = sampH(LG, LG.gy, x, y); }

    const img = ctx.createImageData(W, H), D = img.data, out = [0, 0, 0];
    const amp = clamp(res / 2.2, 0.35, 1);
    const stripeA = ((themeId === 'alpine' ? 20 : themeId === 'canyon' ? -18 : 16) * Math.PI) / 180;
    const sc = Math.cos(stripeA), ss = Math.sin(stripeA);

    function grass(base, x, y, gd, gx, gy, out, kind) {
      let [r, g, b] = base, k = 1;
      const sp = hash(Math.floor(x * 4), Math.floor(y * 4)) - 0.5;
      if (kind === 'green' || kind === 'carpet') {
        if (T.stripe) {
          const t = (x * sc + y * ss) / T.stripe, band = (Math.floor(t) & 1) ? 1 : -1, f = t - Math.floor(t);
          const soft = smooth(0, 0.05, f) * smooth(1, 0.95, f);
          k += band * T.stripeAmp * soft;
        }
        k += (nz(x * 0.8, y * 0.8) - 0.5) * 0.05 * amp + sp * 0.045 * amp + (fbm(x / 26, y / 26, 2) - 0.5) * 0.06;
        if (themeId === 'classic') k += (hash(Math.floor(x * 6), Math.floor(y * 6)) - 0.5) * 0.06 * amp;
        if (res > 2) k += (nz(x * 2.6, y * 0.9) - 0.5) * 0.06;
      } else if (kind === 'collar') {
        k += (nz(x * 0.7, y * 0.7) - 0.5) * 0.08 * amp + sp * 0.08 * amp + (fbm(x / 20, y / 20, 2) - 0.5) * 0.08;
      } else {
        const clump = fbm(x / 30, y / 30, 3), dry = smooth(0.6, 0.82, clump) * 0.3;
        r = lerp(r, T.dry[0], dry); g = lerp(g, T.dry[1], dry); b = lerp(b, T.dry[2], dry);
        k += (nz(x / 2.2, y / 2.2) - 0.5) * 0.16 * amp + sp * 0.1 * amp + (clump - 0.5) * 0.07;
      }
      k *= 1 + (hill(gx, gy, kind === 'rough' || kind === 'land' ? 3 : 4) - 1) * 0.9;
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }

    function sandC(x, y, sd, gx, gy, out, Z) {
      const u = x * 0.8 + y * 0.6, v = -x * 0.6 + y * 0.8;
      const rake = Math.sin(u * TAU / 3.6 + Math.sin(v * 0.035) * 2.4);
      let k = 1 + rake * 0.03 + (hash(Math.floor(x * 5), Math.floor(y * 5)) - 0.5) * 0.06 + (nz(x / 6, y / 6) - 0.5) * 0.06;
      // the lip: the bank facing away from the sun is in shade
      const e = 1.2, nx = samp(Z.F, x + e, y) - samp(Z.F, x - e, y), ny = samp(Z.F, x, y + e) - samp(Z.F, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const facing = (nx * Lx + ny * Ly) / nl;
      const near = smooth(14, 1, sd), pot = Z.look === 'pot' ? 1.7 : 1;
      k *= facing < 0 ? 1 - 0.42 * near * -facing * pot : 1 - 0.08 * near * facing;
      if (sd < 0.9) k *= 0.82;
      k *= 1 + (hill(gx, gy, 2) - 1) * (Z.look === 'pot' ? 0.22 : 0.4);
      if (Z.look === 'pot') k *= 0.9;
      const S = T.sand;
      out[0] = S[0] * k; out[1] = S[1] * k; out[2] = S[2] * k;
    }

    function waterC(x, y, sd, Z, out) {
      const depth = smooth(0, 50, sd), Wc = T.water;
      let r = lerp(Wc.sh[0], Wc.dp[0], depth), g = lerp(Wc.sh[1], Wc.dp[1], depth), b = lerp(Wc.sh[2], Wc.dp[2], depth);
      let k = 1 + (nz(x / 7 + y / 30, y / 12) - 0.5) * 0.08 + (nz(x / 2.5, y / 4) - 0.5) * 0.04;
      const e = 1.2, nx = samp(Z.F, x + e, y) - samp(Z.F, x - e, y), ny = samp(Z.F, x, y + e) - samp(Z.F, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const facing = -(nx * Lx + ny * Ly) / nl;
      if (facing > 0) k *= 1 - 0.28 * smooth(12, 0, sd) * facing;
      if (sd < 2.4) { const t = smooth(2.4, 0, sd) * 0.45 * (facing < 0 ? 1 : 0.4); r = lerp(r, Wc.rim[0], t); g = lerp(g, Wc.rim[1], t); b = lerp(b, Wc.rim[2], t); }
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }

    function deckC(x, y, Z, sd, out) {
      // planks run across the bridge; the bridge's long side is its direction of travel
      const bb = Z.bb, long = (bb.maxy - bb.miny) > (bb.maxx - bb.minx);
      const along = long ? y : x, across = long ? x : y;
      const pl = 9, f = ((along / pl) % 1 + 1) % 1, idx = Math.floor(along / pl);
      let k = 0.92 + (hash(idx, 7) - 0.5) * 0.14 + (nz(across * 0.6, idx * 3.1) - 0.5) * 0.12 + (nz(across * 2.4, along * 0.3) - 0.5) * 0.06;
      if (f < 0.07 || f > 0.95) k *= 0.6;
      if (sd < 1.2) k *= 0.62;
      const c = themeId === 'alpine' ? [126, 98, 70] : themeId === 'seaside' ? [148, 128, 100] : [128, 94, 62];
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
    }

    function railC(x, y, fb, out) {
      // fb: 0 at the playing edge, -RW at the outside edge
      const e = 1, nx = samp(FB, x + e, y) - samp(FB, x - e, y), ny = samp(FB, x, y + e) - samp(FB, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const inward = (nx * Lx + ny * Ly) / nl;      // > 0: the playing side faces the sun
      const u = -fb / RW;
      let [r, g, b] = T.railC, k = 1;
      if (T.rail === 'wood' || T.rail === 'board') {
        const grain = nz((x + y) * 0.06, fb * 1.4) - 0.5;
        k = 0.95 + grain * 0.2 + (nz(x * 0.9 + y * 0.9, fb * 3) - 0.5) * 0.08;
        if (T.rail === 'board') { const seg = Math.floor((x * 0.7 - y * 0.7) / 60); k += (hash(seg, 3) - 0.5) * 0.1; }
      } else if (T.rail === 'stone') {
        const bx = Math.floor((x * 0.7 + y * 0.7) / 16), by = Math.floor(fb / 5);
        const tone = hash(bx, by * 7 + 3);
        k = 0.82 + tone * 0.28 + (nz(x / 3, y / 3) - 0.5) * 0.14;
        const fx = (((x * 0.7 + y * 0.7) / 16) % 1 + 1) % 1;
        if (fx < 0.06) k *= 0.7;
      } else {
        const R = fbm(x / 9, y / 9, 3);
        k = 0.76 + R * 0.44 + (nz(x / 2, y / 2) - 0.5) * 0.1;
        r = lerp(r, 190, smooth(0.62, 0.8, R) * 0.4); g = lerp(g, 110, smooth(0.62, 0.8, R) * 0.4);
      }
      // bevels: the two edges catch or lose the light
      if (u < 0.18) k *= inward > 0 ? 1.18 : 0.72;
      else if (u > 0.82) k *= inward > 0 ? 0.7 : 1.12;
      else k *= 1.04;
      if (u < 0.05 || u > 0.96) k *= 0.6;
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }

    function wallC(x, y, fw, look, out) {
      const e = 1, nx = samp(FW, x + e, y) - samp(FW, x - e, y), ny = samp(FW, x, y + e) - samp(FW, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const facing = -(nx * Lx + ny * Ly) / nl;
      const inner = -fw;
      let r, g, b, k;
      if (look === 'hedge') {
        const leaf = fbm(x / 2.2, y / 2.2, 3), blob = fbm(x / 9, y / 9, 2);
        r = 46; g = 82; b = 34;
        k = 0.7 + leaf * 0.5 + (blob - 0.5) * 0.3;
        if (inner < 4) k *= facing > 0 ? 1.12 : 0.78;
      } else if (look === 'wood') {
        r = 128; g = 92; b = 60; k = 0.9 + (nz((x + y) * 0.05, inner) - 0.5) * 0.2;
        if (inner < 1.6) k *= facing > 0 ? 1.15 : 0.7;
      } else if (look === 'rock') {
        const R = fbm(x / 8, y / 8, 3);
        [r, g, b] = T.railC; k = 0.74 + R * 0.46;
        if (inner < 3) k *= facing > 0 ? 1.15 : 0.72;
      } else {
        const bx = Math.floor(x / 14 + Math.floor(y / 7) * 0.5), by = Math.floor(y / 7);
        const tone = hash(bx, by);
        r = 150; g = 146; b = 136;
        if (themeId === 'canyon') { r = 176; g = 104; b = 70; }
        k = 0.8 + tone * 0.3 + (nz(x / 2.5, y / 2.5) - 0.5) * 0.12;
        const fx = ((x / 14 + Math.floor(y / 7) * 0.5) % 1 + 1) % 1, fy = ((y / 7) % 1 + 1) % 1;
        if (fx < 0.06 || fy < 0.08) k *= 0.72;
        if (inner < 2) k *= facing > 0 ? 1.16 : 0.7;
      }
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }

    const railH = T.railH, wallH = 9;
    function shadowAt(x, y) {
      let n = 0;
      if (mini) {
        for (const h of [2.2, 3.8, 5.4]) if (h <= railH && samp(FB, x + SX * h, y + SY * h) < 0 && samp(FB, x + SX * h, y + SY * h) > -RW - 1) n++;
      }
      if (FW) for (const h of [3, 5.5, 8]) if (samp(FW, x + SX * h, y + SY * h) > 0) n++;
      return n;
    }

    const zoneHit = [];
    for (let py = 0; py < H; py++) {
      const y = rect.y + (py + 0.5) / res;
      for (let px = 0; px < W; px++) {
        const x = rect.x + (px + 0.5) / res;
        const fb = samp(FB, x, y);
        let gx = 0, gy = 0;
        if (fb > -band + 2) { gx = sampH(HG, HG.gx, x, y); gy = sampH(HG, HG.gy, x, y); }
        if (mini && fb < 0 && fb > -RW) {
          railC(x, y, fb, out);
        } else if (fb < 0) {
          // beyond the hole
          landGrad(x, y);
          const lgx = Hg.gx + gx * smooth(-60, -10, fb), lgy = Hg.gy + gy * smooth(-60, -10, fb);
          if (!mini && fb > -12 && T.fence !== 'none') {
            fenceC(x, y, fb, out);
          } else {
            let wz = null, wsd = 0;
            for (const Z of water) { const sd = samp(Z.F, x, y); if (sd > 0) { wz = Z; wsd = sd; } }
            if (wz) { waterC(x, y, wsd, wz, out); const o = (py * W + px) * 4; D[o] = clamp(out[0] * T.warm[0], 0, 255); D[o + 1] = clamp(out[1] * T.warm[1], 0, 255); D[o + 2] = clamp(out[2] * T.warm[2], 0, 255); D[o + 3] = 255; continue; }
            grass(T.land, x, y, 0, lgx, lgy, out, 'land');
            if (mini) {
              // the rail throws a shadow on the grass outside it too
              const s = samp(FB, x + SX * railH * 0.8, y + SY * railH * 0.8);
              if (s > -RW) { out[0] *= 1 - T.shade * 0.7; out[1] *= 1 - T.shade * 0.7; out[2] *= 1 - T.shade * 0.7; }
            }
            // wet banks by water
            for (const Z of water) {
              const sd = samp(Z.F, x, y);
              if (sd > -16 && sd <= 0) { const t = smooth(-16, 0, sd) * 0.6; out[0] = lerp(out[0], 84, t); out[1] = lerp(out[1], 86, t); out[2] = lerp(out[2], 58, t); }
            }
          }
        } else {
          // on the course
          let kind = mini ? (L.base || 'carpet') : 'rough', top = null, sd = 0;
          zoneHit.length = 0;
          for (const Z of zones) {
            if (x < Z.bb.minx || x > Z.bb.maxx || y < Z.bb.miny || y > Z.bb.maxy) continue;
            const d = samp(Z.F, x, y);
            if (d > 0) { top = Z; sd = d; zoneHit.push(Z); }
          }
          if (top && top.type === 'water') {
            // bridges are listed after water, so they win when they overlap
            waterC(x, y, sd, top, out);
          } else if (top && top.type === 'bridge') {
            deckC(x, y, top, sd, out);
          } else if (top && top.type === 'sand') {
            sandC(x, y, sd, gx, gy, out, top);
          } else {
            if (top) kind = top.type === 'mud' ? 'mud' : top.type === 'rock' ? 'rock' : top.type;
            if (kind === 'mud') {
              const k = 0.9 + (nz(x / 3, y / 3) - 0.5) * 0.16 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.06;
              const ripple = Math.sin(x * 0.5 + nz(x / 20, y / 20) * 5) * 0.03;
              out[0] = T.mud[0] * (k + ripple); out[1] = T.mud[1] * (k + ripple); out[2] = T.mud[2] * (k + ripple);
              out[0] *= hill(gx, gy, 2); out[1] *= hill(gx, gy, 2); out[2] *= hill(gx, gy, 2);
            } else if (kind === 'rock') {
              const R = fbm(x / 7, y / 7, 3), k = (0.78 + R * 0.4) * hill(gx, gy, 3);
              out[0] = T.railC[0] * k; out[1] = T.railC[1] * k; out[2] = T.railC[2] * k;
            } else {
              const base = kind === 'green' ? T.green : kind === 'collar' ? T.collar : kind === 'rough' ? T.rough : T.carpet;
              grass(base, x, y, 0, gx, gy, out, kind === 'carpet' ? 'carpet' : kind);
              if (kind === 'green' && sd < 1.6) { out[0] *= 0.88; out[1] *= 0.88; out[2] *= 0.88; }
            }
            // water edges darken the grass near them
            for (const Z of water) {
              const d = samp(Z.F, x, y);
              if (d > -10 && d <= 0) { const t = smooth(-10, 0, d) * 0.55; out[0] = lerp(out[0], 84, t); out[1] = lerp(out[1], 88, t); out[2] = lerp(out[2], 58, t); }
            }
            for (const Z of sand) {
              const d = samp(Z.F, x, y);
              if (d > -4 && d <= 0) { const k = 1 - 0.14 * smooth(-4, 0, d); out[0] *= k; out[1] *= k; out[2] *= k; }
            }
          }
          if (mini && fb < 1.4) { const k = 0.55 + 0.45 * fb / 1.4; out[0] *= k; out[1] *= k; out[2] *= k; }
          const fw = FW ? samp(FW, x, y) : -99;
          if (fw > 0) wallC(x, y, fw, wallLook, out);
          else {
            const n = shadowAt(x, y);
            if (n) { const k = 1 - T.shade * Math.min(1, n / 3); out[0] *= k; out[1] *= k; out[2] *= k; }
          }
        }
        const o = (py * W + px) * 4;
        D[o] = clamp(out[0] * T.warm[0], 0, 255); D[o + 1] = clamp(out[1] * T.warm[1], 0, 255); D[o + 2] = clamp(out[2] * T.warm[2], 0, 255); D[o + 3] = 255;
      }
    }

    function fenceC(x, y, fb, out) {
      const u = -fb;
      if (T.fence === 'hedge') {
        const leaf = fbm(x / 2.4, y / 2.4, 3), blob = fbm(x / 10, y / 10, 2);
        let k = 0.68 + leaf * 0.5 + (blob - 0.5) * 0.3;
        if (u < 2.5) k *= 0.8;
        shadeOut(out, 46, 80, 34, k);
      } else if (T.fence === 'stone') {
        const bx = Math.floor((x + y) / 15), by = Math.floor(u / 4.5);
        let k = 0.78 + hash(bx, by) * 0.3 + (nz(x / 3, y / 3) - 0.5) * 0.12;
        if (u < 1.2 || u > 10.8) k *= 0.7;
        shadeOut(out, 140, 138, 130, k);
      } else if (T.fence === 'dune') {
        const k = 0.88 + (fbm(x / 6, y / 6, 3) - 0.5) * 0.3;
        const tuft = smooth(0.55, 0.7, fbm(x / 3.5, y / 3.5, 2));
        shadeOut(out, lerp(206, 132, tuft), lerp(192, 140, tuft), lerp(146, 88, tuft), k);
      } else {
        const R = fbm(x / 8, y / 8, 3);
        let k = 0.72 + R * 0.46;
        if (u < 2) k *= 0.8;
        shadeOut(out, T.railC[0], T.railC[1], T.railC[2], k);
      }
    }

    ctx.putImageData(img, 0, 0);

    // ----- vector layer: world units -----
    ctx.save();
    ctx.setTransform(res, 0, 0, res, -rect.x * res, -rect.y * res);
    const shadowOff = (h) => ({ x: -SX * h * res, y: -SY * h * res });

    // contour lines on the playing area
    const contours = buildContours(HG, L, FB, 1, 5);
    ctx.lineCap = 'round';
    for (const c of contours.values()) {
      ctx.strokeStyle = `rgba(246,244,226,${(c.idx ? 0.2 : 0.1) * c.w})`;
      ctx.lineWidth = (c.idx ? 1.2 : 0.8) / res;
      ctx.stroke(c.path);
    }

    // tee
    drawTee(ctx, L, T, res);
    // logs and pipes lying on the ground
    for (const g of L.art.logs) drawLog(ctx, g, T, shadowOff, res, themeId);
    for (const p of L.art.posts) drawPost(ctx, p, shadowOff, res, themeId);
    for (const p of L.art.rocks) drawRock(ctx, p, T, shadowOff, res, themeId);
    for (const p of L.pipes || []) { drawPipeMouth(ctx, p.a, shadowOff, res, true); drawPipeMouth(ctx, p.b, shadowOff, res, false, p.dir); }
    for (const m of L.movers) drawMoverBase(ctx, m, T, shadowOff, res, themeId);
    // scenery
    drawDecor(ctx, L, T, themeId, FB, rect, res, shadowOff, zones);
    ctx.restore();
    // fade the outer edge so the picture melts into the plain ground colour around it
    {
      const cw = canvas.width, chh = canvas.height, f = Math.min(cw, chh) * 0.12;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out';
      const side = (x0, y0, x1, y1, rx, ry, rw, rh) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh); };
      side(0, 0, f, 0, 0, 0, f, chh); side(cw, 0, cw - f, 0, cw - f, 0, f, chh);
      side(0, 0, 0, f, 0, 0, cw, f); side(0, chh, 0, chh - f, 0, chh - f, cw, f);
      ctx.restore();
    }
    return { contours, rect, res };
  }

  /* ---------- contours ---------- */
  function buildContours(HG, L, FB, interval, every) {
    const buckets = new Map();
    const { nx, ny, h, x0, y0, step } = HG;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      const a = h[k], b = h[k + 1], c = h[k + nx + 1], d = h[k + nx];
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
      const l0 = Math.ceil(lo / interval), l1 = Math.floor(hi / interval);
      if (l1 < l0) continue;
      const X = x0 + i * step, Y = y0 + j * step;
      const fb = samp(FB, X + step / 2, Y + step / 2);
      if (fb < 0) continue;
      const w = L.kind === 'mini' ? 1 : 1;
      for (let l = l0; l <= l1; l++) {
        const v = l * interval, p = [];
        if ((a < v) !== (b < v)) p.push(X + step * (v - a) / (b - a), Y);
        if ((b < v) !== (c < v)) p.push(X + step, Y + step * (v - b) / (c - b));
        if ((d < v) !== (c < v)) p.push(X + step * (v - d) / (c - d), Y + step);
        if ((a < v) !== (d < v)) p.push(X, Y + step * (v - a) / (d - a));
        if (p.length < 4) continue;
        const idx = (((l % every) + every) % every) === 0;
        const key = (idx ? 'i' : 'n');
        if (!buckets.has(key)) buckets.set(key, { idx, w, path: new Path2D(), segs: [] });
        const B = buckets.get(key);
        B.path.moveTo(p[0], p[1]); B.path.lineTo(p[2], p[3]);
        B.segs.push(p[0], p[1], p[2], p[3]);
        if (p.length === 8) { B.path.moveTo(p[4], p[5]); B.path.lineTo(p[6], p[7]); B.segs.push(p[4], p[5], p[6], p[7]); }
      }
    }
    return buckets;
  }

  /* ---------- objects ---------- */
  function withShadow(ctx, off, blur, alpha, draw) {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = off.x; ctx.shadowOffsetY = off.y;
    draw();
    ctx.restore();
  }

  function drawTee(ctx, L, T, res) {
    const [x, y] = L.tee;
    if (L.kind === 'mini') {
      ctx.save();
      ctx.fillStyle = 'rgba(20,40,18,0.35)';
      ctx.fillRect(x - 13, y - 9, 26, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x - 12, y - 8, 24, 1);
      ctx.restore();
    }
    for (const s of [-1, 1]) {
      const mx = x + s * 22, my = y + 6;
      const g = ctx.createRadialGradient(mx - 0.8, my - 0.8, 0.2, mx, my, 2.4);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#9aa294');
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(mx + 1.2, my + 1.4, 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, 2.2, 0, TAU); ctx.fill();
    }
  }

  function drawLog(ctx, g, T, so, res, themeId) {
    const [ax, ay] = g.a, [bx, by] = g.b, r = g.r;
    const pipe = g.look === 'pipe';
    withShadow(ctx, so(r * 1.6), 6 * res, 0.45, () => {
      ctx.lineCap = 'round'; ctx.lineWidth = r * 2;
      ctx.strokeStyle = pipe ? '#5d6466' : '#4b3424';
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    });
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const gr = ctx.createLinearGradient(ax + nx * r, ay + ny * r, ax - nx * r, ay - ny * r);
    if (pipe) { gr.addColorStop(0, '#9aa3a4'); gr.addColorStop(0.45, '#c8cfcf'); gr.addColorStop(1, '#4b5254'); }
    else { gr.addColorStop(0, '#8a6a4c'); gr.addColorStop(0.4, '#6e5038'); gr.addColorStop(1, '#3a281b'); }
    ctx.lineCap = 'round'; ctx.lineWidth = r * 2; ctx.strokeStyle = gr;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    if (!pipe) {
      // bark ridges
      const R = rng(Math.round(ax * 7 + by));
      ctx.strokeStyle = 'rgba(30,20,12,0.35)'; ctx.lineWidth = 0.5;
      for (let i = 0; i < l / 2.2; i++) {
        const t = R(), off = (R() - 0.5) * r * 1.6, len = 3 + R() * 8;
        const sx = ax + dx * t + nx * off, sy = ay + dy * t + ny * off;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + dx / l * len, sy + dy / l * len); ctx.stroke();
      }
      // cut ends show rings
      for (const [ex, ey] of [[ax, ay], [bx, by]]) {
        ctx.fillStyle = '#b08a5c'; ctx.beginPath(); ctx.arc(ex, ey, r * 0.82, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.lineWidth = 0.4;
        for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.arc(ex, ey, r * 0.82 * k / 4, 0, TAU); ctx.stroke(); }
      }
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.6;
      for (let t = 0.1; t < 1; t += 0.22) { ctx.beginPath(); ctx.moveTo(ax + dx * t + nx * r, ay + dy * t + ny * r); ctx.lineTo(ax + dx * t - nx * r, ay + dy * t - ny * r); ctx.stroke(); }
    }
  }

  function drawPost(ctx, p, so, res, themeId) {
    const [x, y, r] = p;
    withShadow(ctx, so(9), 5 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
    const c = themeId === 'classic' ? ['#ff8a66', '#d8461e', '#7a1c08'] : ['#5b5f58', '#33362f', '#151713'];
    g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, c[2]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
  }

  function rockPath(x, y, r, seed) {
    const R = rng(seed), p = new Path2D(), n = 7 + Math.floor(R() * 3);
    const rad = [], squash = 0.7 + R() * 0.3, rot = R() * TAU;
    for (let i = 0; i < n; i++) rad.push(r * (0.72 + R() * 0.38));
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, q = rad[i % n];
      const u = Math.cos(a) * q, v = Math.sin(a) * q * squash;
      const px = x + u * Math.cos(rot) - v * Math.sin(rot), py = y + u * Math.sin(rot) + v * Math.cos(rot);
      if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
    }
    p.closePath();
    return p;
  }
  function drawRock(ctx, p, T, so, res, themeId) {
    const [x, y, r] = p;
    const path = rockPath(x, y, r, Math.round(x * 13 + y * 7));
    withShadow(ctx, so(r * 1.2), 5 * res, 0.5, () => { ctx.fillStyle = '#333'; ctx.fill(path); });
    const g = ctx.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.1, x, y, r * 1.1);
    const c = themeId === 'canyon' ? ['#c47c56', '#94502f', '#4e2412'] : themeId === 'alpine' ? ['#9a9b93', '#6c6e66', '#363832'] : ['#9a9384', '#6e675a', '#3a352d'];
    g.addColorStop(0, c[0]); g.addColorStop(0.55, c[1]); g.addColorStop(1, c[2]);
    ctx.fillStyle = g; ctx.fill(path);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.4; ctx.stroke(path);
  }

  function drawPipeMouth(ctx, at, so, res, intake, dir) {
    const [x, y] = at, r = 7.2;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 1.8, r + 1.2, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, r + 1.4);
    g.addColorStop(0, '#d6dcdc'); g.addColorStop(0.7, '#8c9596'); g.addColorStop(1, '#4c5455');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r + 1.4, 0, TAU); ctx.fill();
    const h = ctx.createRadialGradient(x + 1, y + 1, 0.5, x, y, r);
    h.addColorStop(0, '#020302'); h.addColorStop(1, intake ? '#1d2320' : '#2a302c');
    ctx.fillStyle = h; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    if (!intake && dir != null) {
      const a = dir * Math.PI / 180;
      ctx.strokeStyle = 'rgba(240,240,230,0.55)'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      const ex = x + Math.cos(a) * (r + 9), ey = y + Math.sin(a) * (r + 9);
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3)); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex + Math.cos(a + 2.5) * 3, ey + Math.sin(a + 2.5) * 3); ctx.lineTo(ex, ey); ctx.lineTo(ex + Math.cos(a - 2.5) * 3, ey + Math.sin(a - 2.5) * 3); ctx.stroke();
    }
  }

  function drawMoverBase(ctx, m, T, so, res, themeId) {
    if (m.type === 'turnstile' || m.type === 'spinner') {
      // worn ring where the arms sweep
      ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(m.x, m.y, (m.len || 25) * 0.85, 0, TAU); ctx.stroke();
    } else if (m.type === 'gate' || m.type === 'slider') {
      // the slot the gate runs in
      const w = m.w || 24, h = m.h || 7, dx = m.dx || 0, dy = m.dy || 0;
      ctx.fillStyle = 'rgba(20,16,10,0.35)';
      const x0 = Math.min(m.x - w / 2 - Math.abs(dx), m.x - w / 2), x1 = Math.max(m.x + w / 2 + Math.abs(dx), m.x + w / 2);
      const y0 = Math.min(m.y - h / 2 - Math.abs(dy), m.y - h / 2), y1 = Math.max(m.y + h / 2 + Math.abs(dy), m.y + h / 2);
      ctx.fillRect(x0, (y0 + y1) / 2 - 0.8, x1 - x0, 1.6);
    } else if (m.type === 'blade' && m.roof) {
      // the mill house itself (static); sails are drawn live
      const [x, y, w, h] = m.roof;
      withShadow(ctx, so(26), 10 * res, 0.5, () => { ctx.fillStyle = '#5a3a26'; ctx.fillRect(x, y, w, h); });
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, '#9a5a3c'); g.addColorStop(0.5, '#7a4430'); g.addColorStop(0.5, '#5c3122'); g.addColorStop(1, '#4a281c');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.6;
      for (let yy = y + 5; yy < y + h; yy += 5) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, w / 2, h);
    }
  }

  /* ---------- scenery ---------- */
  function drawDecor(ctx, L, T, themeId, FB, rect, res, so, zones) {
    const d = L.decor || {};
    const R = rng((d.seed || 7) * 7919 + (L.index || 0) * 131);
    const clear = (x, y, r) => samp(FB, x, y) < -(r + (L.kind === 'mini' ? T.railW + 8 : 14)) && !zones.some(Z => Z.type === 'water' && samp(Z.F, x, y) > -r);
    const n = d.trees ?? T.trees;
    const items = [];
    for (let i = 0; i < n * 40 && items.length < n; i++) {
      const x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
      const big = T.tree === 'tuft' ? 6 + R() * 8 : T.tree === 'scrub' ? 10 + R() * 16 : T.tree === 'pine' ? 30 + R() * 34 : 34 + R() * 40;
      if (!clear(x, y, big * 0.7)) continue;
      if (items.some(t => Math.hypot(t.x - x, t.y - y) < (t.r + big) * (T.tree === 'tuft' ? 1 : 0.75))) continue;
      items.push({ x, y, r: big, s: R() });
    }
    items.sort((a, b) => a.y - b.y);
    if (T.tree === 'oak') for (const t of items) oak(ctx, t, so, res);
    else if (T.tree === 'pine') for (const t of items) pine(ctx, t, so, res);
    else if (T.tree === 'scrub') for (const t of items) scrub(ctx, t, so, res);
    else if (T.tree === 'tuft') for (const t of items) tuft(ctx, t);
    // a few boulders in the canyon and the mountains
    if (themeId === 'canyon' || themeId === 'alpine') {
      for (let i = 0, k = 0; i < 200 && k < 14; i++) {
        const x = rect.x + R() * rect.w, y = rect.y + R() * rect.h, r = 5 + R() * 12;
        if (!clear(x, y, r)) continue;
        drawRock(ctx, [x, y, r], T, so, res, themeId); k++;
      }
    }
  }

  function oak(ctx, t, so, res) {
    const R = rng(Math.round(t.x * 31 + t.y * 17));
    const lobes = [], nl = 5 + Math.floor(R() * 4);
    for (let k = 0; k < nl; k++) { const a = R() * TAU, dd = t.r * (0.22 + R() * 0.36); lobes.push([t.x + Math.cos(a) * dd, t.y + Math.sin(a) * dd, t.r * (0.42 + R() * 0.28)]); }
    lobes.push([t.x, t.y, t.r * 0.6]);
    const sil = new Path2D();
    for (const [lx, ly, lr] of lobes) { sil.moveTo(lx + lr, ly); sil.arc(lx, ly, lr, 0, TAU); }
    withShadow(ctx, so(t.r * 0.62), t.r * 0.4 * res, 0.45, () => { ctx.fillStyle = '#1c3414'; ctx.fill(sil); });
    ctx.save();
    ctx.clip(sil);
    const base = t.s < 0.5 ? ['#62893f', '#3a5f27', '#1c3414'] : ['#748a45', '#465f2b', '#223317'];
    const g = ctx.createRadialGradient(t.x - t.r * 0.45, t.y - t.r * 0.5, t.r * 0.05, t.x, t.y, t.r * 1.25);
    g.addColorStop(0, base[0]); g.addColorStop(0.5, base[1]); g.addColorStop(1, base[2]);
    ctx.fillStyle = g; ctx.fillRect(t.x - t.r * 1.5, t.y - t.r * 1.5, t.r * 3, t.r * 3);
    for (const [lx, ly, lr] of lobes) {
      const hg = ctx.createRadialGradient(lx - lr * 0.4, ly - lr * 0.45, 0, lx - lr * 0.2, ly - lr * 0.25, lr * 0.95);
      hg.addColorStop(0, 'rgba(190,215,140,0.16)'); hg.addColorStop(1, 'rgba(190,215,140,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, TAU); ctx.fill();
      const sg = ctx.createRadialGradient(lx + lr * 0.35, ly + lr * 0.4, 0, lx + lr * 0.3, ly + lr * 0.35, lr * 0.9);
      sg.addColorStop(0, 'rgba(6,18,4,0.22)'); sg.addColorStop(1, 'rgba(6,18,4,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, TAU); ctx.fill();
    }
    for (let k = 0; k < 260; k++) {
      const a = R() * TAU, dd = Math.sqrt(R()) * t.r * 1.05, dx = t.x + Math.cos(a) * dd, dy = t.y + Math.sin(a) * dd;
      const l = ((dx - t.x) * -0.63 + (dy - t.y) * -0.77) / t.r + (R() - 0.5) * 0.9;
      ctx.fillStyle = l > 0.1 ? 'rgba(200,225,150,0.13)' : 'rgba(5,16,3,0.2)';
      ctx.beginPath(); ctx.arc(dx, dy, t.r * (0.025 + R() * 0.05), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function pine(ctx, t, so, res) {
    const R = rng(Math.round(t.x * 23 + t.y * 29));
    const n = 11 + Math.floor(R() * 4), star = new Path2D();
    for (let i = 0; i <= n * 2; i++) {
      const a = i / (n * 2) * TAU + R() * 0.12, q = t.r * (i % 2 ? 0.58 + R() * 0.12 : 0.95 + R() * 0.1);
      const px = t.x + Math.cos(a) * q, py = t.y + Math.sin(a) * q;
      if (i === 0) star.moveTo(px, py); else star.lineTo(px, py);
    }
    star.closePath();
    withShadow(ctx, so(t.r * 0.75), t.r * 0.3 * res, 0.5, () => { ctx.fillStyle = '#0e2214'; ctx.fill(star); });
    const g = ctx.createRadialGradient(t.x - t.r * 0.3, t.y - t.r * 0.35, t.r * 0.05, t.x, t.y, t.r);
    g.addColorStop(0, '#4f7a4c'); g.addColorStop(0.45, '#2c5232'); g.addColorStop(1, '#14301c');
    ctx.fillStyle = g; ctx.fill(star);
    // whorls of branches
    ctx.strokeStyle = 'rgba(160,200,150,0.14)'; ctx.lineWidth = Math.max(0.4, t.r * 0.03);
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + R() * 0.3;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(a) * t.r * 0.85, t.y + Math.sin(a) * t.r * 0.85); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,40,24,0.5)'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.08, 0, TAU); ctx.fill();
  }

  function scrub(ctx, t, so, res) {
    const R = rng(Math.round(t.x * 11 + t.y * 3));
    const p = new Path2D();
    for (let k = 0; k < 7; k++) { const a = R() * TAU, dd = t.r * 0.4 * R(); p.moveTo(t.x + Math.cos(a) * dd + t.r * 0.4, t.y + Math.sin(a) * dd); p.arc(t.x + Math.cos(a) * dd, t.y + Math.sin(a) * dd, t.r * (0.3 + R() * 0.25), 0, TAU); }
    withShadow(ctx, so(t.r * 0.8), t.r * 0.2 * res, 0.45, () => { ctx.fillStyle = '#3c3a1c'; ctx.fill(p); });
    const g = ctx.createRadialGradient(t.x - t.r * 0.3, t.y - t.r * 0.3, 0, t.x, t.y, t.r);
    g.addColorStop(0, '#8e8a4a'); g.addColorStop(1, '#4a4a24');
    ctx.fillStyle = g; ctx.fill(p);
  }

  function tuft(ctx, t) {
    const R = rng(Math.round(t.x * 7 + t.y * 5));
    ctx.lineCap = 'round';
    for (let k = 0; k < 16; k++) {
      const a = -Math.PI / 2 + (R() - 0.5) * 2.6, l = t.r * (0.5 + R() * 0.6);
      ctx.strokeStyle = R() < 0.5 ? 'rgba(120,130,70,0.85)' : 'rgba(170,166,104,0.8)';
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.quadraticCurveTo(t.x + Math.cos(a) * l * 0.5, t.y + Math.sin(a) * l * 0.3, t.x + Math.cos(a) * l, t.y + Math.sin(a) * l * 0.7); ctx.stroke();
    }
  }

  // Strong contour lines for the read view, at half resolution on a clear layer.
  function readLayer(canvas, contours, fr) {
    const ctx = canvas.getContext('2d'), s = fr.res / 2;
    ctx.setTransform(s, 0, 0, s, -fr.rect.x * s, -fr.rect.y * s);
    ctx.lineCap = 'round';
    for (const c of contours.values()) {
      ctx.strokeStyle = c.idx ? 'rgba(250,248,230,0.62)' : 'rgba(250,248,230,0.34)';
      ctx.lineWidth = (c.idx ? 1.6 : 1) / s;
      ctx.stroke(c.path);
    }
  }

  MG.art = { paintHole, frameFor, readLayer, THEMES, sdfGrid, samp, fbm, nz, hash, rng };
})();

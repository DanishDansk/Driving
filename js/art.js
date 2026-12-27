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
    // update 2
    bali: {
      sun: [-0.5, -0.55, 0.66], shade: 0.36, warm: [1.03, 1.01, 0.94],
      carpet: [88, 140, 54], stripe: 44, stripeAmp: 0.03, green: [94, 148, 56], collar: [80, 130, 46], rough: [74, 120, 40],
      land: [70, 116, 42], dry: [132, 140, 64], sand: [222, 204, 160], mud: [112, 92, 64],
      water: { sh: [104, 134, 112], dp: [56, 90, 84], rim: [192, 204, 172] },
      rail: 'bamboo', railW: 8, railH: 6, railC: [184, 166, 100], fence: 'bund', tree: 'palm', trees: 9, scrub: 0.2,
    },
    kyoto: {
      sun: [-0.48, -0.6, 0.64], shade: 0.4, warm: [1.0, 0.99, 0.97],
      carpet: [70, 114, 58], stripe: 0, stripeAmp: 0, green: [72, 118, 60], collar: [62, 104, 52], rough: [58, 94, 46],
      land: [62, 94, 48], dry: [98, 104, 62], sand: [212, 206, 190], mud: [96, 86, 72],
      water: { sh: [72, 106, 102], dp: [22, 50, 58], rim: [172, 184, 172] },
      rail: 'wood', railW: 8, railH: 6, railC: [92, 64, 46], fence: 'hedge', tree: 'maple', trees: 11, scrub: 0.1,
    },
    winter: {
      sun: [-0.44, -0.62, 0.5], shade: 0.42, warm: [0.97, 1.0, 1.05],
      carpet: [72, 120, 78], stripe: 50, stripeAmp: 0.026, green: [76, 124, 80], collar: [70, 112, 72], rough: [96, 116, 92],
      land: [232, 237, 244], dry: [214, 222, 232], sand: [228, 226, 218], mud: [126, 122, 118],
      water: { sh: [92, 122, 138], dp: [30, 56, 78], rim: [222, 232, 238] },
      rail: 'snowwood', railW: 9, railH: 7, railC: [122, 86, 58], fence: 'snow', tree: 'snowpine', trees: 14, scrub: 0, ground: 'snow', bank: [176, 190, 204], bg: [220, 226, 234],
    },
    volcano: {
      sun: [-0.6, -0.42, 0.6], shade: 0.5, warm: [1.06, 0.98, 0.92],
      carpet: [72, 106, 62], stripe: 40, stripeAmp: 0.02, green: [76, 110, 64], collar: [70, 98, 58], rough: [84, 84, 70],
      land: [62, 58, 56], dry: [86, 78, 72], sand: [124, 116, 108], mud: [70, 60, 54],
      water: { sh: [92, 150, 146], dp: [34, 96, 104], rim: [206, 210, 198] },
      rail: 'basalt', railW: 10, railH: 8, railC: [70, 66, 66], fence: 'basalt', tree: 'dead', trees: 7, scrub: 0, ground: 'ash', bank: [44, 42, 42], bg: [64, 60, 57],
    },
    // update 3. `night` darkens everything away from the lit course; `gap` says what a drop looks like.
    city: {
      sun: [-0.4, -0.52, 0.75], shade: 0.42, warm: [0.97, 0.98, 1.04],
      carpet: [62, 130, 90], stripe: 0, stripeAmp: 0, green: [66, 134, 92], collar: [58, 118, 80], rough: [60, 100, 72],
      land: [64, 65, 70], dry: [74, 75, 80], sand: [176, 166, 146], mud: [62, 60, 62],
      water: { sh: [96, 198, 214], dp: [28, 118, 168], rim: [222, 236, 242] },
      rail: 'parapet', railW: 9, railH: 8, railC: [150, 148, 142], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'roof', bank: [52, 54, 60], bg: [20, 22, 30], gap: 'alley',
      night: { far: [0.36, 0.39, 0.56], near: [0.97, 0.97, 1.03], reach: 58 },
    },
    manor: {
      sun: [-0.5, -0.46, 0.74], shade: 0.42, warm: [1.04, 0.98, 0.9],
      carpet: [60, 90, 68], stripe: 0, stripeAmp: 0, green: [62, 94, 70], collar: [56, 84, 62], rough: [58, 76, 58],
      land: [98, 66, 46], dry: [108, 74, 52], sand: [182, 162, 132], mud: [72, 54, 42],
      water: { sh: [70, 88, 80], dp: [18, 26, 26], rim: [130, 140, 128] },
      rail: 'mahogany', railW: 9, railH: 7, railC: [146, 74, 44], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'floor', bank: [52, 38, 30], bg: [24, 17, 13], gap: 'floorhole',
      night: { far: [0.4, 0.33, 0.29], near: [0.98, 0.92, 0.84], reach: 58 },
    },
    moon: {
      sun: [-0.72, -0.4, 0.4], shade: 0.62, warm: [1.0, 1.0, 1.02],
      carpet: [158, 156, 150], stripe: 0, stripeAmp: 0, green: [158, 156, 150], collar: [146, 144, 138], rough: [118, 116, 112],
      land: [106, 105, 102], dry: [124, 122, 118], sand: [170, 168, 162], mud: [92, 90, 88],
      water: { sh: [70, 76, 84], dp: [20, 22, 26], rim: [150, 152, 156] },
      rail: 'alu', railW: 8, railH: 6, railC: [192, 196, 200], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'regolith', bank: [84, 84, 84], bg: [72, 72, 70], gap: 'chasm',
    },
    tropical: {
      sun: [-0.45, -0.56, 0.7], shade: 0.32, warm: [1.03, 1.01, 0.96],
      carpet: [86, 156, 76], stripe: 48, stripeAmp: 0.03, green: [88, 158, 76], collar: [80, 142, 66], rough: [150, 158, 100],
      land: [226, 208, 164], dry: [234, 218, 178], sand: [234, 216, 172], mud: [150, 130, 100],
      water: { sh: [92, 204, 196], dp: [16, 106, 148], rim: [236, 246, 238] },
      rail: 'wood', railW: 8, railH: 5, railC: [150, 120, 84], fence: 'dune', tree: 'palm', trees: 8, scrub: 0,
      ground: 'beach', bank: [200, 178, 134], bg: [214, 196, 152], sea: true,
    },
    // update 4
    komodo: {
      sun: [-0.52, -0.5, 0.69], shade: 0.36, warm: [1.05, 1.0, 0.93],
      carpet: [98, 150, 70], stripe: 44, stripeAmp: 0.025, green: [104, 154, 72], collar: [118, 148, 70], rough: [178, 160, 98],
      land: [186, 164, 102], dry: [214, 188, 124], sand: [238, 194, 186], mud: [140, 108, 78],
      water: { sh: [96, 206, 196], dp: [18, 100, 138], rim: [240, 224, 216] },
      rail: 'wood', railW: 8, railH: 5, railC: [150, 120, 84], fence: 'none', tree: 'palm', trees: 6, scrub: 0.3,
      ground: 'savanna', bank: [204, 168, 148], bg: [194, 170, 108],
    },
    rajaampat: {
      sun: [-0.45, -0.55, 0.7], shade: 0.3, warm: [1.0, 1.02, 1.02],
      carpet: [70, 146, 88], stripe: 0, stripeAmp: 0, green: [74, 150, 90], collar: [68, 136, 80], rough: [96, 140, 84],
      land: [226, 214, 176], dry: [236, 226, 190], sand: [240, 232, 206], mud: [150, 132, 104],
      water: { sh: [64, 212, 204], dp: [8, 92, 148], rim: [228, 252, 246] },
      rail: 'board', railW: 8, railH: 5, railC: [146, 112, 80], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'lagoon', bank: [190, 226, 210], bg: [56, 186, 188],
    },
    sky: {
      sun: [-0.5, -0.6, 0.62], shade: 0.34, warm: [1.0, 1.0, 1.03],
      carpet: [92, 160, 80], stripe: 0, stripeAmp: 0, green: [96, 166, 84], collar: [88, 150, 74], rough: [108, 150, 78],
      land: [104, 150, 82], dry: [140, 160, 92], sand: [226, 212, 170], mud: [120, 100, 80],
      water: { sh: [120, 190, 230], dp: [40, 100, 170], rim: [235, 245, 255] },
      rail: 'none', railW: 0, railH: 0, railC: [150, 140, 128], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'sky', bank: [150, 190, 230], bg: [150, 196, 236], gap: 'sky',
    },
    jungle: {
      sun: [-0.4, -0.6, 0.7], shade: 0.45, warm: [0.98, 1.02, 0.95],
      carpet: [72, 124, 66], stripe: 0, stripeAmp: 0, green: [76, 130, 70], collar: [66, 112, 58], rough: [54, 92, 46],
      land: [56, 84, 42], dry: [96, 98, 58], sand: [178, 160, 120], mud: [86, 68, 46],
      water: { sh: [70, 132, 112], dp: [18, 50, 42], rim: [150, 170, 150] },
      rail: 'stone', railW: 9, railH: 7, railC: [128, 124, 106], fence: 'none', tree: 'jungle', trees: 12, scrub: 0.5,
      ground: 'jungle', bank: [62, 76, 46], bg: [42, 62, 34], gap: 'pit',
    },
    // update 5
    pirate: {
      sun: [-0.5, -0.5, 0.7], shade: 0.36, warm: [1.04, 1.0, 0.95],
      carpet: [84, 146, 72], stripe: 46, stripeAmp: 0.028, green: [88, 150, 74], collar: [80, 136, 66], rough: [150, 150, 96],
      land: [222, 202, 156], dry: [232, 214, 170], sand: [230, 210, 166], mud: [140, 120, 92],
      water: { sh: [70, 178, 176], dp: [14, 74, 112], rim: [232, 242, 232] },
      rail: 'ship', railW: 10, railH: 7, railC: [96, 64, 40], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'sea', bank: [196, 172, 128], bg: [22, 88, 110], sea: true,
    },
    toyroom: {
      sun: [-0.45, -0.62, 0.64], shade: 0.36, warm: [1.04, 1.0, 0.95],
      carpet: [96, 150, 196], stripe: 0, stripeAmp: 0, green: [96, 150, 196], collar: [86, 136, 180], rough: [120, 110, 100],
      land: [176, 128, 84], dry: [186, 140, 96], sand: [236, 222, 186], mud: [120, 96, 70],
      water: { sh: [110, 170, 220], dp: [40, 90, 160], rim: [230, 240, 250] },
      rail: 'toy', railW: 9, railH: 8, railC: [220, 80, 60], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'toycarpet', bank: [120, 90, 64], bg: [92, 104, 132],
    },
    autumn: {
      sun: [-0.62, -0.46, 0.56], shade: 0.44, warm: [1.07, 1.0, 0.9],
      carpet: [84, 128, 58], stripe: 44, stripeAmp: 0.03, green: [88, 132, 60], collar: [86, 118, 54], rough: [104, 106, 56],
      land: [96, 96, 50], dry: [146, 120, 64], sand: [208, 186, 140], mud: [100, 80, 58],
      water: { sh: [86, 104, 88], dp: [32, 50, 48], rim: [176, 172, 150] },
      rail: 'wood', railW: 8, railH: 6, railC: [116, 84, 56], fence: 'none', tree: 'maple', trees: 15, scrub: 0.2,
      ground: 'autumn', bank: [92, 80, 52], bg: [92, 76, 44],
    },
    reef: {
      sun: [-0.4, -0.6, 0.7], shade: 0.3, warm: [0.84, 0.98, 1.08],
      carpet: [214, 192, 142], stripe: 0, stripeAmp: 0, green: [214, 192, 142], collar: [196, 184, 150], rough: [120, 150, 110],
      land: [132, 150, 138], dry: [150, 160, 140], sand: [222, 210, 176], mud: [130, 120, 100],
      water: { sh: [40, 110, 140], dp: [6, 30, 60], rim: [150, 200, 210] },
      rail: 'coral', railW: 10, railH: 7, railC: [196, 120, 110], fence: 'none', tree: 'none', trees: 0, scrub: 0,
      ground: 'reef', bank: [150, 160, 140], bg: [20, 86, 110], gap: 'trench',
    },
  };
  MG.THEMES = THEMES;

  function shadeOut(out, r, g, b, k) { out[0] = clamp(r * k, 0, 255); out[1] = clamp(g * k, 0, 255); out[2] = clamp(b * k, 0, 255); }

  /* ---------- painting ---------- */
  // Works out the picture's world rectangle and resolution for a hole.
  function frameFor(L, maxPix) {
    const b = L.bbox, m = 150;
    const rect = { x: Math.floor(b.minx - m), y: Math.floor(b.miny - m), w: Math.ceil(b.maxx - b.minx + 2 * m), h: Math.ceil(b.maxy - b.miny + 2 * m) };
    const res = clamp(Math.sqrt(maxPix / (rect.w * rect.h)), maxPix > 3e6 ? 1.35 : 1.15, 2.6);   // long holes stay sharp when you zoom in
    return { rect, res, W: Math.ceil(rect.w * res), H: Math.ceil(rect.h * res) };
  }

  /*
   * paintHole(L, themeId, canvas, frame) paints into `canvas` (sized frame.W x frame.H).
   * Returns { contours } for the read view.
   */
  let LIGHTS = [];     // lamps, candles and neon found while drawing: they glow after the night shade goes on
  function paintHole(L, themeId, canvas, frame) {
    const T = THEMES[themeId] || THEMES.parkland;
    LIGHTS = [];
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
    // walls of different looks each get their own field so each paints its own way
    const wallLooks = [...new Set(L.art.walls.map(w => w.look))];
    const FWL = wallLooks.length > 1 ? wallLooks.map(look => ({ look, F: sdfGrid(L.art.walls.filter(w => w.look === look).map(w => w.pts), rect, step, 30) })) : [{ look: wallLooks[0] || 'stone', F: FW }];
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
        add('mud', [poly], { tide: b, look: z.look });
      } else if (z.poly && !z.move && z.type !== 'slope' && z.type !== 'funnel' && z.type !== 'belt' && z.type !== 'plank' && z.type !== 'gust') add(z.type, [z.poly], { look: z.look, src: z.src, dir: z.dir });
      else if (z.type === 'vent' && z.circle) add('vent', [MG.geo.circlePts(z.circle[0], z.circle[1], z.circle[2], 28)], { c: z.circle });
    }
    const HG = L.height;
    const mini = L.kind === 'mini';
    const RW = mini ? T.railW : 0;
    const water = zones.filter(z => z.type === 'water');
    const sand = zones.filter(z => z.type === 'sand');
    const lava = zones.filter(z => z.type === 'lava');
    const gaps = zones.filter(z => z.type === 'gap');
    const inGap = (x, y) => { for (const Z of gaps) { if (x < Z.bb.minx || x > Z.bb.maxx || y < Z.bb.miny || y > Z.bb.maxy) continue; const d = samp(Z.F, x, y); if (d > 0) { gapHit.Z = Z; gapHit.sd = d; return true; } } return false; };
    const gapHit = { Z: null, sd: 0 };
    const stones = zones.filter(z => z.type === 'land' && z.look === 'stone');
    const lands = zones.filter(z => z.type === 'land');
    const bank = T.bank || [84, 86, 58];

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
      if (themeId === 'city' || themeId === 'moon') {
        // a steel walkway: open grating over the drop
        const gx2 = ((across / 2.4) % 1 + 1) % 1, gy2 = ((along / 1.2) % 1 + 1) % 1, hole = gx2 > 0.25 && gy2 > 0.4;
        let k2 = hole ? 0.22 : 0.92 + (nz(x / 9, y / 9) - 0.5) * 0.1;
        if (sd < 2) k2 = 1.05;
        const c2 = themeId === 'moon' ? [176, 180, 186] : [130, 134, 140];
        out[0] = c2[0] * k2; out[1] = c2[1] * k2; out[2] = c2[2] * k2;
        return;
      }
      if (themeId === 'tropical' && f > 0.86 && sd > 2) { waterC(x, y, 30, Z, out); out[0] *= 0.7; out[1] *= 0.7; out[2] *= 0.7; return; }   // daylight between the slats
      const c = themeId === 'alpine' ? [126, 98, 70] : themeId === 'seaside' ? [148, 128, 100] : themeId === 'manor' ? [112, 76, 50] : themeId === 'tropical' ? [170, 136, 92] : [128, 94, 62];
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
    }

    /* ---- update 2 surfaces ---- */
    function snowC(x, y, gx, gy, out) {
      const drift = fbm(x / 70, y / 70, 3), fine = nz(x / 2.2, y / 2.2) - 0.5;
      let k = 0.94 + (drift - 0.5) * 0.12 + fine * 0.035 * amp;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.9;
      if (hash(Math.floor(x * 3), Math.floor(y * 3)) > 0.988) k *= 1.07;      // glints
      const cool = clamp((1 - k) * 2.2, 0, 1);                               // shade goes blue
      out[0] = lerp(240, 196, cool) * k; out[1] = lerp(244, 212, cool) * k; out[2] = lerp(250, 236, cool) * k;
    }
    function iceC(x, y, sd, gx, gy, out) {
      const n = fbm(x / 46, y / 46, 3);
      let k = 0.96 + (n - 0.5) * 0.14;
      const c = Math.abs(nz(x / 20 + n * 2.4, y / 20 - n) - 0.5);
      if (c < 0.014) k *= 0.8 + c * 10;                                         // cracks
      const sc = Math.sin((x * 0.42 + y * 0.9) * 0.22 + nz(x / 34, y / 34) * 7);
      if (sc > 0.994) k *= 1.07;                                                // skate scratches
      const frost = smooth(10, 0, sd);                                          // frosted rim
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.5;
      out[0] = lerp(182, 226, frost) * k; out[1] = lerp(214, 234, frost) * k; out[2] = lerp(228, 242, frost) * k;
      if (sd < 1.2) { out[0] *= 0.82; out[1] *= 0.86; out[2] *= 0.9; }
    }
    function gravelC(x, y, Z, gx, gy, out) {
      const rk = Z.src && Z.src.rake;
      let k = 0.9 + (hash(Math.floor(x * 4), Math.floor(y * 4)) - 0.5) * 0.16 + (nz(x * 1.3, y * 1.3) - 0.5) * 0.1;
      if (rk) {
        let across, px, py;
        if (rk.center) { const dx = x - rk.center[0], dy = y - rk.center[1], d = Math.hypot(dx, dy) || 1; across = d; px = dx / d; py = dy / d; }
        else { const d = rk.dir || [0, 1], l = Math.hypot(d[0], d[1]) || 1; px = -d[1] / l; py = d[0] / l; across = x * px + y * py; }
        const ph = across / 5.4 * TAU, ridge = 0.5 - 0.5 * Math.cos(ph), slope = Math.sin(ph);
        const facing = px * Lx + py * Ly;
        k *= 0.9 + ridge * 0.14 + slope * facing * 0.1;
      }
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.6;
      out[0] = 202 * k; out[1] = 196 * k; out[2] = 182 * k;
    }
    function mossC(x, y, gx, gy, out) {
      const cush = fbm(x / 7, y / 7, 3), fine = nz(x * 1.6, y * 1.6) - 0.5;
      let k = 0.82 + cush * 0.32 + fine * 0.08 * amp;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.9;
      const y2 = smooth(0.62, 0.78, cush) * 0.25;
      out[0] = lerp(64, 108, y2) * k; out[1] = lerp(104, 126, y2) * k; out[2] = lerp(44, 52, y2) * k;
    }
    function obsidianC(x, y, gx, gy, out) {
      const f = fbm(x / 30, y / 30, 3), ch = Math.abs(Math.sin(f * 11));      // conchoidal ripples, faint
      let k = 0.9 + ch * 0.1 + (nz(x / 3, y / 3) - 0.5) * 0.04;
      const h = hill(gx, gy, 4);
      k *= h;
      const spec = smooth(0.97, 1, ch) * 0.22 + smooth(0.55, 0.75, f) * 0.18 + smooth(1.04, 1.12, h) * 0.5;   // glassy highlights
      out[0] = 30 * k + spec * 70; out[1] = 28 * k + spec * 72; out[2] = 36 * k + spec * 84;
    }
    function ashC(x, y, gx, gy, out) {
      const clump = fbm(x / 16, y / 16, 3), rip = Math.sin(x * 0.35 + y * 0.12 + nz(x / 40, y / 40) * 6) * 0.025;
      let k = 0.9 + (clump - 0.5) * 0.18 + (hash(Math.floor(x * 5), Math.floor(y * 5)) - 0.5) * 0.08 * amp + rip;
      k *= 1 + (hill(gx, gy, 2.5) - 1) * 0.9;
      const S = T.sand;
      out[0] = S[0] * k; out[1] = S[1] * k; out[2] = S[2] * k;
    }
    // molten lava: hot channels between darker cooling skins
    function lavaC(x, y, sd, out) {
      const w = fbm(x / 26 + 5, y / 26, 3), skin = fbm(x / 9 + w * 3, y / 9 - w * 2, 3);
      const hot = smooth(0.62, 0.38, skin) * (0.6 + 0.4 * smooth(0, 16, sd));
      const r = lerp(92, 255, hot), g = lerp(26, lerp(96, 196, hot * hot), hot), b = lerp(18, 40, hot * hot);
      const edge = smooth(4, 0, sd);
      out[0] = lerp(r, 50, edge * 0.7); out[1] = lerp(g, 34, edge * 0.7); out[2] = lerp(b, 28, edge * 0.7);
    }
    // cooled crust left where a lava surge pulled back
    function crustC(x, y, gx, gy, out) {
      const plate = fbm(x / 12, y / 12, 3), crack = Math.abs(nz(x / 9 + plate * 3, y / 9) - 0.5);
      let k = 0.82 + plate * 0.3 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.06;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.8;
      out[0] = 58 * k; out[1] = 50 * k; out[2] = 48 * k;
      if (crack < 0.018) { const t = 1 - crack / 0.018; out[0] = lerp(out[0], 214, t * 0.75); out[1] = lerp(out[1], 74, t * 0.75); out[2] = lerp(out[2], 26, t * 0.75); }
    }
    // a running channel: shallow clear water over a pebble bed
    function flowC(x, y, sd, out) {
      const peb = fbm(x / 3.2, y / 3.2, 2), k = 0.8 + peb * 0.35;
      const Wc = T.water, d = smooth(0, 8, sd), w = 0.62 + d * 0.22;
      if (themeId === 'rajaampat') {
        // a shallow run of clear water over white sand, where the boards stop: light rippling on the bottom
        const ca = Math.abs(Math.sin(x * 0.55 + nz(x / 12, y / 12) * 5) + Math.sin(y * 0.5 + nz(y / 12 + 4, x / 12) * 5));
        const kk = 0.95 + peb * 0.08 + smooth(1.7, 1.95, ca) * 0.12;
        out[0] = lerp(232, Wc.sh[0], 0.5) * kk; out[1] = lerp(226, Wc.sh[1], 0.5) * kk; out[2] = lerp(200, Wc.sh[2], 0.5) * kk;
        if (sd < 3.2) { const t = smooth(3.2, 0.6, sd), g = 0.85 + hash(Math.floor(x / 9), Math.floor(y / 9)) * 0.2; out[0] = lerp(out[0], 118 * g, t); out[1] = lerp(out[1], 86 * g, t); out[2] = lerp(out[2], 58 * g, t); }
        return;
      }
      out[0] = lerp(140 * k, Wc.sh[0] * 1.05, w); out[1] = lerp(132 * k, Wc.sh[1] * 1.08, w); out[2] = lerp(112 * k, Wc.sh[2] * 1.12, w);
      if (sd < 3) { const t = smooth(3, 0, sd); out[0] = lerp(out[0], 96, t); out[1] = lerp(out[1], 92, t); out[2] = lerp(out[2], 82, t); }
    }
    // stepping stone: a flat-topped granite slab with rounded, shaded edges
    function stoneC(x, y, sd, Z, out) {
      const e = 1.2, nx = samp(Z.F, x + e, y) - samp(Z.F, x - e, y), ny = samp(Z.F, x, y + e) - samp(Z.F, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const facing = -(nx * Lx + ny * Ly) / nl, rim = smooth(5, 0, sd);
      let k = 0.86 + fbm(x / 5, y / 5, 3) * 0.24 + (hash(Math.floor(x * 4), Math.floor(y * 4)) - 0.5) * 0.08;
      k *= 1 + rim * facing * 0.3;
      const moss = smooth(0.6, 0.75, fbm(x / 6 + 9, y / 6, 2)) * smooth(9, 2, sd) * 0.6;
      out[0] = lerp(150, 92, moss) * k; out[1] = lerp(148, 118, moss) * k; out[2] = lerp(140, 70, moss) * k;
    }
    // steam vent: a cracked, stained hole in the ground
    function ventC(x, y, sd, Z, out) {
      const c = Z.c, d = Math.hypot(x - c[0], y - c[1]) / c[2];
      const stain = smooth(1, 0.25, d), hole = smooth(0.34, 0.2, d);
      out[0] = lerp(out[0], 172, stain * 0.55); out[1] = lerp(out[1], 160, stain * 0.55); out[2] = lerp(out[2], 112, stain * 0.5);
      const crack = Math.abs(Math.sin(Math.atan2(y - c[1], x - c[0]) * 5 + nz(x / 4, y / 4) * 3));
      if (d < 0.75 && crack < 0.08) { out[0] *= 0.55; out[1] *= 0.55; out[2] *= 0.55; }
      out[0] = lerp(out[0], 18, hole); out[1] = lerp(out[1], 16, hole); out[2] = lerp(out[2], 14, hole);
    }

    /* ---- update 3 surfaces ---- */
    // a flat roof: rubber membrane over tar, grit, wet patches that catch the light
    function roofC(x, y, gx, gy, out) {
      const peb = hash(Math.floor(x * 2.5), Math.floor(y * 2.5)), blot = fbm(x / 40, y / 40, 3);
      let k = 0.88 + (peb - 0.5) * 0.18 * amp + (blot - 0.5) * 0.18 + (nz(x / 1.6, y / 1.6) - 0.5) * 0.08;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.6;
      const wet = smooth(0.58, 0.74, fbm(x / 55 + 3, y / 55, 2)) * 0.5;
      out[0] = lerp(74, 92, wet) * k; out[1] = lerp(75, 98, wet) * k; out[2] = lerp(80, 116, wet) * k;
      const seam = ((x / 100) % 1 + 1) % 1;                                  // membrane sheets, a metre wide
      if (seam < 0.012) { out[0] *= 0.82; out[1] *= 0.82; out[2] *= 0.82; }
    }
    // steel deck plates with a raised diamond tread
    function metalC(x, y, gx, gy, out) {
      const u = (x + y) * 0.7071, v = (y - x) * 0.7071, cu = Math.floor(u / 3.2), cv = Math.floor(v / 3.2);
      const fu = u / 3.2 - cu - 0.5, fv = v / 3.2 - cv - 0.5, alt = (cu + cv) & 1;
      const lug = alt ? smooth(0.16, 0.07, Math.abs(fu)) * smooth(0.42, 0.3, Math.abs(fv)) : smooth(0.16, 0.07, Math.abs(fv)) * smooth(0.42, 0.3, Math.abs(fu));
      let k = 0.9 + (nz(x / 22, y / 22) - 0.5) * 0.14 + (hash(Math.floor(x / 60), Math.floor(y / 120)) - 0.5) * 0.06;
      k *= 1 + lug * 0.22 * (alt ? Lx - Ly : Lx + Ly) + lug * 0.1;
      if ((((x / 60) % 1 + 1) % 1) < 0.02 || (((y / 120) % 1 + 1) % 1) < 0.01) k *= 0.62;   // plate seams
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.5;
      out[0] = 128 * k; out[1] = 132 * k; out[2] = 138 * k;
    }
    // a rain puddle: shallow, dark, with the night sky and the neon in it
    function puddleC(x, y, sd, out) {
      roofC(x, y, 0, 0, out);
      const d = smooth(0, 6, sd), ref = fbm(x / 30, y / 12, 2);
      const pink = smooth(0.55, 0.75, ref) * 0.5, cyan = smooth(0.62, 0.8, fbm(x / 26 + 7, y / 10, 2)) * 0.45;
      const r = 26 + pink * 120 + cyan * 10, g = 32 + pink * 30 + cyan * 120, b = 52 + pink * 70 + cyan * 130;
      out[0] = lerp(out[0] * 0.8, r, 0.85 * d); out[1] = lerp(out[1] * 0.8, g, 0.85 * d); out[2] = lerp(out[2] * 0.8, b, 0.85 * d);
      if (sd < 1.4) { out[0] *= 1.15; out[1] *= 1.15; out[2] *= 1.2; }
    }
    // a skylight: glass panes in a dark frame, lit from the room below
    function glassC(x, y, sd, out) {
      const fx = ((x / 30) % 1 + 1) % 1, fy = ((y / 30) % 1 + 1) % 1;
      const frame = fx < 0.06 || fy < 0.06 || sd < 2.2;
      if (frame) { const k = 0.9 + (nz(x / 3, y / 3) - 0.5) * 0.1; out[0] = 58 * k; out[1] = 62 * k; out[2] = 70 * k; return; }
      const glow = 0.5 + 0.5 * fbm(x / 60, y / 60, 2), sheen = smooth(0.92, 1, Math.sin((x - y) * 0.05 + nz(x / 80, y / 80) * 3));
      out[0] = lerp(96, 236, glow * 0.55) + sheen * 40; out[1] = lerp(130, 206, glow * 0.55) + sheen * 40; out[2] = lerp(150, 150, glow * 0.55) + sheen * 46;
    }
    // old floorboards, nine centimetres wide, running across the room
    function floorC(x, y, gx, gy, out) {
      const row = Math.floor(y / 9), f = ((y / 9) % 1 + 1) % 1, off = hash(row, 11) * 300, len = 110 + hash(row, 4) * 90;
      const seg = Math.floor((x + off) / len), g2 = (((x + off) / len) % 1 + 1) % 1;
      let k = 0.84 + hash(row, seg + 3) * 0.2 + (nz((x + off) * 0.035, y * 0.7) - 0.5) * 0.18 + (nz(x * 0.4, y * 3) - 0.5) * 0.05;
      if (f < 0.07) k *= 0.5; else if (f > 0.93) k *= 0.85;
      if (g2 < 0.006) k *= 0.55;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.6;
      out[0] = 104 * k; out[1] = 70 * k; out[2] = 46 * k;
    }
    // a worn Persian rug: dark border, a gold line, a red field with a lattice and a medallion
    function rugC(x, y, sd, Z, out) {
      const bb = Z.bb, cx = (bb.minx + bb.maxx) / 2, cy = (bb.miny + bb.maxy) / 2;
      let r = 122, g = 30, b = 32;
      if (sd < 5) { r = 30; g = 34; b = 64; if (((Math.floor((x + y) / 4)) & 1) && sd > 1.2 && sd < 3.8) { r = 150; g = 116; b = 56; } }
      else if (sd < 6.2) { r = 184; g = 144; b = 64; }
      else {
        const u = (x - cx) / 14, v = (y - cy) / 14, lat = Math.abs(((u + v) % 1 + 1) % 1 - 0.5) + Math.abs(((u - v) % 1 + 1) % 1 - 0.5);
        if (lat < 0.12) { r = 196; g = 158; b = 92; } else if (lat > 0.82) { r = 40; g = 44; b = 76; }
        const m = Math.hypot((x - cx) / Math.max(20, (bb.maxx - bb.minx) / 2 - 18), (y - cy) / Math.max(20, (bb.maxy - bb.miny) / 2 - 18));
        if (m < 0.42) { const ring = Math.abs(Math.sin(m * 22)); r = lerp(r, 40, 0.6 * (ring > 0.8)); g = lerp(g, 46, 0.6 * (ring > 0.8)); b = lerp(b, 82, 0.6 * (ring > 0.8)); }
      }
      const worn = smooth(0.55, 0.8, fbm(x / 24, y / 24, 3)) * 0.35, k = 0.9 + (hash(Math.floor(x * 2), Math.floor(y * 2)) - 0.5) * 0.12;
      out[0] = lerp(r, 150, worn) * k; out[1] = lerp(g, 120, worn) * k; out[2] = lerp(b, 100, worn) * k;
    }
    // the moon's ground: fine grey grit pitted with small craters; on the course it has been raked smooth
    function regolithC(x, y, gx, gy, out, groomed) {
      let k = 0.9 + (fbm(x / 60, y / 60, 3) - 0.5) * 0.18 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.12 * amp + (nz(x / 2, y / 2) - 0.5) * 0.06;
      const cs = groomed ? 46 : 22, ci = Math.floor(x / cs), cj = Math.floor(y / cs);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = ci + di, b2 = cj + dj, h = hash(a * 3 + 1, b2 * 5 + 2);
        if (h > (groomed ? 0.2 : 0.55)) continue;
        const ccx = (a + hash(a, b2 * 7)) * cs, ccy = (b2 + hash(a * 11, b2)) * cs, cr = 1.5 + hash(a * 13, b2 * 3) * (groomed ? 3 : 6);
        const dx = x - ccx, dy = y - ccy, d = Math.hypot(dx, dy) / cr;
        if (d < 1.25) {
          const face = (dx * Lx + dy * Ly) / (Math.hypot(dx, dy) || 1);
          if (d < 1) k *= 1 - 0.4 * face * Math.sin(d * Math.PI / 2) - 0.08;     // the bowl: lit on the far side
          else k *= 1 + 0.18 * face * (1.25 - d) * 4;                             // the raised rim
        }
      }
      if (groomed) k *= 1 + Math.sin((x * 0.2 + y * 0.98) * 1.6) * 0.025;       // rake lines
      k *= hill(gx, gy, 4);
      out[0] = 126 * k; out[1] = 124 * k; out[2] = 120 * k;
    }
    // soft dust: paler, smooth, with boot prints in it
    function dustC(x, y, gx, gy, out) {
      let k = 0.95 + (fbm(x / 20, y / 20, 3) - 0.5) * 0.1 + (nz(x / 1.5, y / 1.5) - 0.5) * 0.04;
      const bi = Math.floor(x / 34), bj = Math.floor(y / 34);
      if (hash(bi, bj) < 0.25) {
        const px = (bi + 0.5) * 34, py = (bj + 0.5) * 34, a = hash(bi * 3, bj) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const u = (x - px) * ca + (y - py) * sa, v = -(x - px) * sa + (y - py) * ca;
        if (Math.abs(u) < 7 && Math.abs(v) < 3 && Math.abs(v) > 0.3) k *= 0.82 + 0.08 * Math.sin(u * 2.4);
      }
      k *= hill(gx, gy, 4);
      out[0] = 156 * k; out[1] = 154 * k; out[2] = 150 * k;
    }
    // beach sand: wind ripples, a few shell bits
    function beachC(x, y, gx, gy, out) {
      const rip = Math.sin((x * 0.3 + y * 0.95) * 0.55 + nz(x / 30, y / 30) * 5) * 0.03;
      let k = 0.96 + rip + (fbm(x / 26, y / 26, 3) - 0.5) * 0.08 + (hash(Math.floor(x * 4), Math.floor(y * 4)) - 0.5) * 0.06 * amp;
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.8;
      const S = T.land;
      out[0] = S[0] * k; out[1] = S[1] * k; out[2] = S[2] * k;
      if (hash(Math.floor(x * 1.3), Math.floor(y * 1.3)) > 0.997) { out[0] = 246; out[1] = 236; out[2] = 222; }
    }
    // wet sand where the waves run: darker, smooth, shining
    function wetsandC(x, y, sd, gx, gy, out, Z) {
      const sheen = smooth(0.55, 0.85, fbm(x / 22, y / 22, 2)) * 0.12;
      let k = 0.92 + (nz(x / 5, y / 5) - 0.5) * 0.05 + sheen;
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.6;
      out[0] = 198 * k; out[1] = 178 * k; out[2] = 138 * k;
      const d = Z && Z.dir;
      if (d) {   // old foam lines left by the waves, running along the shore
        const l = Math.hypot(d[0], d[1]) || 1, u = (x * d[0] + y * d[1]) / l, v = (-x * d[1] + y * d[0]) / l;
        const f = (((u + Math.sin(v * 0.035) * 6 + Math.sin(v * 0.11) * 2) / 26) % 1 + 1) % 1;
        if (f < 0.05) { const t = (1 - f / 0.05) * 0.35; out[0] = lerp(out[0], 236, t); out[1] = lerp(out[1], 230, t); out[2] = lerp(out[2], 214, t); }
      }
    }
    /* ---------- update 4 grounds and surfaces ---------- */
    // Komodo: golden savanna grass with bare red earth showing through
    function savannaC(x, y, gx, gy, out) {
      grass(T.land, x, y, 0, gx, gy, out, 'land');
      const soil = smooth(0.62, 0.78, fbm(x / 46 + 3, y / 46 - 7, 3));
      if (soil > 0) { const k = 0.9 + (nz(x / 3, y / 3) - 0.5) * 0.2; out[0] = lerp(out[0], 162 * k, soil); out[1] = lerp(out[1], 112 * k, soil); out[2] = lerp(out[2], 80 * k, soil); }
      const tuft = hash(Math.floor(x / 2.2), Math.floor(y / 2.2));
      if (tuft > 0.93) { out[0] *= 0.8; out[1] *= 0.78; out[2] *= 0.7; }
    }
    // tall savanna grass: golden straw in clumps, the blades all leaning one way, darker in the gaps between clumps
    function tallGrassC(x, y, gx, gy, sd, out) {
      const u = x * 0.8 + y * 0.6, v = -x * 0.6 + y * 0.8;
      const olive = smooth(0.4, 0.7, fbm(x / 60 + 9, y / 60 - 2, 3));
      let r = lerp(206, 160, olive), g = lerp(170, 150, olive), b = lerp(86, 78, olive);
      const clump = fbm(x / 7 + 1, y / 7 + 4, 3);
      const blade = nz(u / 0.9, v / 5.5), tip = hash(Math.floor(u / 1.1), Math.floor(v / 4));
      let k = 0.8 + blade * 0.36 + (tip > 0.9 ? 0.12 : 0);
      k *= 0.72 + smooth(0.3, 0.6, clump) * 0.34;
      // shorter, thinner grass at the edge of the patch
      const e = smooth(0, 8, sd);
      k = lerp(1, k, e); r = lerp(T.rough[0], r, e); g = lerp(T.rough[1], g, e); b = lerp(T.rough[2], b, e);
      const hl = hill(gx, gy, 3);
      out[0] = r * k * hl; out[1] = g * k * hl; out[2] = b * k * hl;
    }
    // Raja Ampat: clear turquoise water over white sand, with coral heads and light dancing on the bottom
    function lagoonC(x, y, out) {
      const deep = smooth(0.35, 0.8, fbm(x / 260 + 11, y / 260 - 4, 3)), Wc = T.water;
      let r = lerp(Wc.sh[0], Wc.dp[0], deep * 0.85), g = lerp(Wc.sh[1], Wc.dp[1], deep * 0.85), b = lerp(Wc.sh[2], Wc.dp[2], deep * 0.85);
      const coral = smooth(0.68, 0.76, fbm(x / 22 + 5, y / 22 + 2, 3)) * (1 - deep);
      if (coral > 0) {
        const k = 0.8 + hash(Math.floor(x / 2.5), Math.floor(y / 2.5)) * 0.3, tint = hash(Math.floor(x / 40), Math.floor(y / 40));
        const C = tint < 0.45 ? [118, 104, 86] : tint < 0.8 ? [92, 122, 104] : [150, 112, 132];
        r = lerp(r, C[0] * k, coral * 0.55); g = lerp(g, C[1] * k, coral * 0.55); b = lerp(b, C[2] * k, coral * 0.55);
      }
      const ca = Math.abs(Math.sin(x * 0.21 + nz(x / 30, y / 30) * 6) + Math.sin(y * 0.19 + nz(y / 30 + 4, x / 30) * 6));
      const k = 1 + (ca > 1.65 ? 0.07 : 0) * (1 - deep) + (nz(x / 6, y / 6) - 0.5) * 0.04;
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }
    // Sky Islands: looking down on a sea of cloud, with the islands' shadows lying on it far below
    function skyC(x, y, out) {
      const c = fbm(x / 170 + 2, y / 170 - 3, 4), puff = smooth(0.42, 0.62, c);
      const e = 6, dl = fbm((x + Lx * e) / 170 + 2, (y + Ly * e) / 170 - 3, 4) - c;
      let r = lerp(122, 236, puff), g = lerp(176, 242, puff), b = lerp(232, 250, puff);
      const lit = 1 + clamp(dl * 18, -0.12, 0.08) * puff;
      r *= lit; g *= lit; b *= lit;
      if (lands.length) {
        let sh = 0;
        for (const Z of lands) if (samp(Z.F, x + SX * 120, y + SY * 120) > 0) { sh = 1; break; }
        if (sh) { r *= 0.8; g *= 0.83; b *= 0.9; }
      }
      out[0] = r; out[1] = g; out[2] = b;
    }
    // Jungle: dark forest floor, leaf litter and ferns
    function jungleC(x, y, gx, gy, out) {
      grass(T.land, x, y, 0, gx, gy, out, 'land');
      // patches of ferns and broad leaves on the forest floor, darker in the gaps between them
      const patch = smooth(0.48, 0.64, fbm(x / 26 + 8, y / 26, 3));
      if (patch > 0) {
        const cs = 6, cx = Math.floor(x / cs), cy = Math.floor(y / cs);
        let best = 0, tone = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const hx = cx + i, hy = cy + j, px = (hx + hash(hx, hy)) * cs, py = (hy + hash(hy + 11, hx)) * cs;
          const a = hash(hx + 3, hy - 5) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
          const u = ((x - px) * ca + (y - py) * sa) / 5.2, v = (-(x - px) * sa + (y - py) * ca) / 2.3;
          const d = 1 - (u * u + v * v);
          if (d > best) { best = d; tone = hash(hx - 9, hy + 2) + (v > 0 ? 0.12 : 0); }
        }
        if (best > 0) {
          const k = 0.72 + best * 0.4 + tone * 0.18;
          out[0] = lerp(out[0], 60 * k, patch); out[1] = lerp(out[1], 112 * k, patch); out[2] = lerp(out[2], 44 * k, patch);
        } else { const k = 1 - 0.4 * patch; out[0] *= k; out[1] *= k; out[2] *= k; }
      }
      // leaf litter on the open ground
      const leaf = hash(Math.floor(x / 1.6), Math.floor(y / 1.6));
      if (leaf > 0.9 && patch < 0.5) { out[0] = lerp(out[0], 120, 0.5); out[1] = lerp(out[1], 92, 0.5); out[2] = lerp(out[2], 52, 0.5); }
    }
    // the temple floor: big worn flagstones, moss in the joints
    function templeC(x, y, gx, gy, out) {
      const row = Math.floor(y / 18), off = (row % 3) * 0.37, col = Math.floor(x / 26 + off);
      const fx = ((x / 26 + off) % 1 + 1) % 1, fy = ((y / 18) % 1 + 1) % 1;
      const tone = hash(col, row), wear = fbm(x / 9, y / 9, 3);
      let k = 0.82 + tone * 0.22 + (wear - 0.5) * 0.16 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.05;
      let r = 154, g = 148, b = 128;
      const joint = fx < 0.035 || fx > 0.975 || fy < 0.05 || fy > 0.96;
      if (joint) { r = 76; g = 100; b = 56; k = 0.85 + wear * 0.2; }
      else { const moss = smooth(0.62, 0.8, fbm(x / 14 + 4, y / 14, 3)) * 0.55; r = lerp(r, 96, moss); g = lerp(g, 124, moss); b = lerp(b, 70, moss); }
      k *= hill(gx, gy, 3);
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
    }
    // a bank of cloud between islands: bright, soft, lumpy
    function cloudC(x, y, sd, gx, gy, out) {
      // a soft cloud bank: big rounded puffs, lit on the sunny side, blue-grey where it thins at the edge
      const S = 34, c = fbm(x / S + 1, y / S, 3), e = 6, dl = fbm((x + Lx * e) / S + 1, (y + Ly * e) / S, 3) - c;
      const puff = smooth(0, 20, sd);
      const k = 0.89 + puff * 0.08 + clamp(dl * 1.6, -0.05, 0.04) + (c - 0.5) * 0.04;
      out[0] = lerp(204, 247, puff) * k; out[1] = lerp(216, 249, puff) * k; out[2] = lerp(236, 253, puff) * k;
    }

    /* ---------- update 5 grounds and surfaces ---------- */
    // a ship's deck: long oak planks along the ship, tarred seams, a nail at each beam
    function shipDeckC(x, y, Z, sd, gx, gy, out) {
      const d = (Z && Z.dir) || (Z && Z.src && Z.src.dir) || [1, 0], vert = Math.abs(d[0]) > Math.abs(d[1]);
      const along = vert ? y : x, across = vert ? x : y;   // planks run across the way the deck rocks
      const pw = 11, row = Math.floor(across / pw), f = ((across / pw) % 1 + 1) % 1, off = hash(row, 21) * 400, len = 160 + hash(row, 22) * 120;
      const seg = Math.floor((along + off) / len), g2 = (((along + off) / len) % 1 + 1) % 1;
      let k = 0.84 + hash(row, seg + 5) * 0.18 + (nz((along + off) * 0.03, across * 0.5) - 0.5) * 0.16 + (nz(along * 0.5, across * 3) - 0.5) * 0.05;
      if (f < 0.06) k *= 0.42; else if (f > 0.94) k *= 0.82;
      if (g2 < 0.005) k *= 0.5;
      const nail = ((((along + off) / 40) % 1 + 1) % 1);
      if (nail < 0.012 && Math.abs(f - 0.5) > 0.3 && Math.abs(f - 0.5) < 0.38) k *= 0.55;
      if (sd < 1.2) k *= 0.6;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.6;
      out[0] = 150 * k; out[1] = 112 * k; out[2] = 74 * k;
    }
    // foam play mat: big soft squares in four colours, with interlocking teeth at the joins
    function playmatC(x, y, gx, gy, out) {
      const S2 = 60, ix = Math.floor(x / S2), iy = Math.floor(y / S2), fx = x / S2 - ix, fy = y / S2 - iy;
      const COLS = [[112, 160, 200], [232, 196, 110], [132, 182, 130], [220, 134, 118]];
      let cx = ix, cy = iy;
      // the teeth: a tab sticks out into the next tile at the middle of each side
      const tooth = (u, v) => Math.abs(v - 0.5) < 0.09 && u < 0.07;
      if (tooth(fx, fy) && (ix & 1)) cx = ix - 1; else if (tooth(1 - fx, fy) && !(ix & 1)) cx = ix + 1;
      if (tooth(fy, fx) && (iy & 1)) cy = iy - 1; else if (tooth(1 - fy, fx) && !(iy & 1)) cy = iy + 1;
      const c = COLS[(((cx * 3 + cy * 5) % 4) + 4) % 4];
      let k = 0.94 + (nz(x / 3, y / 3) - 0.5) * 0.05 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.04;
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
      if (edge < 0.008) k *= 0.8;
      k *= 1 + (hill(gx, gy, 3) - 1) * 0.6;
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
    }
    // the open sea round the ship: deep blue-green, wind ripples and the odd white cap
    function seaC(x, y, out) {
      const Wc = T.water, deep = smooth(0.3, 0.8, fbm(x / 300 + 4, y / 300, 3));
      let r = lerp(Wc.sh[0], Wc.dp[0], 0.45 + deep * 0.5), g = lerp(Wc.sh[1], Wc.dp[1], 0.45 + deep * 0.5), b = lerp(Wc.sh[2], Wc.dp[2], 0.45 + deep * 0.5);
      const rip = Math.sin(x * 0.12 + y * 0.05 + nz(x / 40, y / 40) * 5), k = 1 + rip * 0.05 + (nz(x / 6, y / 9) - 0.5) * 0.06;
      out[0] = r * k; out[1] = g * k; out[2] = b * k;
      if (rip > 0.97 && hash(Math.floor(x / 30), Math.floor(y / 14)) > 0.6) { out[0] = lerp(out[0], 230, 0.5); out[1] = lerp(out[1], 240, 0.5); out[2] = lerp(out[2], 240, 0.5); }
    }
    // the bedroom carpet round the play area: soft blue-grey pile
    function toyCarpetC(x, y, out) {
      const k = 0.9 + (hash(Math.floor(x * 2), Math.floor(y * 2)) - 0.5) * 0.12 + (fbm(x / 40, y / 40, 2) - 0.5) * 0.08;
      out[0] = 112 * k; out[1] = 124 * k; out[2] = 152 * k;
    }
    // the toy room floor: honey-coloured boards
    function toyFloorC(x, y, out) {
      floorC(x, y, 0, 0, out);
      out[0] = out[0] * 1.5 + 8; out[1] = out[1] * 1.55 + 6; out[2] = out[2] * 1.5;
    }
    // fallen leaves: maple, oak and birch leaves lying in a heap, lit from the sun
    const LEAF = [[206, 92, 36], [222, 150, 52], [176, 54, 32], [150, 104, 50], [196, 170, 70], [120, 64, 34]];
    function leafAt(x, y, dens, out) {
      const cs = 3.4, cx = Math.floor(x / cs), cy = Math.floor(y / cs);
      let best = -1, tone = 0, lit = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const hx = cx + i, hy = cy + j;
        if (hash(hx * 5 + 1, hy * 7 - 3) > dens) continue;
        const px = (hx + hash(hx, hy)) * cs, py = (hy + hash(hy + 11, hx)) * cs;
        const a = hash(hx + 3, hy - 5) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const u = ((x - px) * ca + (y - py) * sa) / 2.6, v = (-(x - px) * sa + (y - py) * ca) / 1.6;
        const d = 1 - (u * u + v * v) - 0.25 * Math.abs(Math.sin(Math.atan2(v, u) * 5));
        const z = hash(hx - 9, hy + 2);
        if (d > 0 && z > best) { best = z; tone = hash(hx + 17, hy * 3); lit = d + (Math.abs(v) < 0.08 ? -0.25 : 0); }
      }
      if (best < 0) return false;
      const c = LEAF[Math.floor(tone * LEAF.length)], k = 0.72 + lit * 0.3 + best * 0.12;
      out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
      return true;
    }
    function leavesC(x, y, sd, gx, gy, out) {
      grass(T.rough, x, y, 0, gx, gy, out, 'rough');
      const dens = 0.55 + 0.4 * smooth(0, 14, sd);
      if (leafAt(x, y, dens, out)) { const h = hill(gx, gy, 3); out[0] *= h; out[1] *= h; out[2] *= h; }
      else { out[0] *= 0.55; out[1] *= 0.5; out[2] *= 0.45; }    // shadow down between the leaves
    }
    // wet leaves pressed flat on the grass after rain: dark, glossy, slippery
    function wetLeavesC(x, y, sd, gx, gy, out) {
      grass(T.green, x, y, 0, gx, gy, out, 'collar');
      out[0] *= 0.72; out[1] *= 0.74; out[2] *= 0.72;
      if (leafAt(x + 7.3, y - 3.1, 0.5, out)) { out[0] = out[0] * 0.45 + 20; out[1] = out[1] * 0.42 + 18; out[2] = out[2] * 0.42 + 16; }
      const sheen = smooth(0.62, 0.8, fbm(x / 14, y / 14, 2)) * 0.25;
      out[0] += sheen * 60; out[1] += sheen * 64; out[2] += sheen * 70;
    }
    // Autumn Forest: grass under the trees with a scatter of fallen leaves
    function autumnC(x, y, gx, gy, out) {
      grass(T.land, x, y, 0, gx, gy, out, 'land');
      const drift = smooth(0.35, 0.7, fbm(x / 60 + 2, y / 60, 3));
      leafAt(x, y, 0.08 + drift * 0.5, out);
    }
    // the sea floor: rippled sand with sunlight dancing on it (the course and the ground round it)
    function seabedC(x, y, gx, gy, out, wild) {
      const rip = Math.sin((x * 0.5 + y * 0.86) * 0.42 + nz(x / 30, y / 30) * 4) * 0.045;
      let k = 0.94 + rip + (fbm(x / 30, y / 30, 3) - 0.5) * 0.1 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.05 * amp;
      k *= 1 + (hill(gx, gy, 2) - 1) * 0.8;
      const ca = Math.abs(Math.sin(x * 0.16 + nz(x / 26, y / 26) * 6) + Math.sin(y * 0.15 + nz(y / 26 + 4, x / 26) * 6));
      const S = wild ? T.land : T.carpet;
      out[0] = S[0] * k; out[1] = S[1] * k; out[2] = S[2] * k;
      if (ca > 1.7) { out[0] += 18; out[1] += 22; out[2] += 22; }
      if (wild) {
        // coral rubble and sea grass tufts away from the course
        const patch = smooth(0.6, 0.72, fbm(x / 34 + 7, y / 34, 3));
        if (patch > 0) { const tone = hash(Math.floor(x / 50), Math.floor(y / 50)), C = tone < 0.4 ? [176, 110, 120] : tone < 0.75 ? [190, 150, 90] : [130, 110, 160];
          const kk = 0.7 + fbm(x / 2.2, y / 2.2, 2) * 0.5; out[0] = lerp(out[0], C[0] * kk, patch * 0.8); out[1] = lerp(out[1], C[1] * kk, patch * 0.8); out[2] = lerp(out[2], C[2] * kk, patch * 0.8); }
      }
    }
    function seagrassC(x, y, sd, gx, gy, out) {
      seabedC(x, y, gx, gy, out, false);
      const u = x * 0.9 + y * 0.44, v = -x * 0.44 + y * 0.9;
      const blade = nz(u / 0.7, v / 6), clump = smooth(0.3, 0.6, fbm(x / 8, y / 8, 3)) * smooth(0, 6, sd);
      const k = (0.7 + blade * 0.5) * hill(gx, gy, 3);
      out[0] = lerp(out[0], 70 * k, clump); out[1] = lerp(out[1], 132 * k, clump); out[2] = lerp(out[2], 86 * k, clump);
    }

    // a drop: an alley between buildings, a hole in the floorboards, a chasm in the moon's crust
    function gapC(x, y, sd, Z, out) {
      const look = T.gap || 'alley';
      if (look === 'trench') {
        // the reef drops away into deep blue water
        const jag = (nz(x / 5, y / 5) - 0.5) * 4, s2 = sd - jag;
        if (s2 < 0) { seabedC(x, y, 0, 0, out, false); return; }
        const deep = smooth(0, 30, s2), R2 = fbm(x / 6, y / 6, 3), rock = smooth(10, 2, s2);
        out[0] = lerp(lerp(30, 6, deep), 120 * R2, rock * 0.6); out[1] = lerp(lerp(84, 34, deep), 110 * R2, rock * 0.6); out[2] = lerp(lerp(118, 70, deep), 104 * R2, rock * 0.6);
        return;
      }
      if (look === 'sky') {
        // the rocky underside of the island just past its edge, then open sky down to the clouds
        let dl = -1e9, LZ = null;
        for (const Q of lands) { const v = samp(Q.F, x, y); if (v > dl) { dl = v; LZ = Q; } }
        const under = -dl;
        if (LZ && under < 9) {
          const e2 = 1.2, nx = samp(LZ.F, x + e2, y) - samp(LZ.F, x - e2, y), ny = samp(LZ.F, x, y + e2) - samp(LZ.F, x, y - e2), nl = Math.hypot(nx, ny) || 1;
          const lit = -(nx * Lx + ny * Ly) / nl, strata = Math.sin(under * 1.4 + nz(x / 5, y / 5) * 3) * 0.06;
          const k = (0.62 + fbm(x / 4, y / 4, 2) * 0.3 + strata) * (lit > 0 ? 0.8 + 0.4 * lit : 0.55) * (1 - under / 18);
          out[0] = 132 * k; out[1] = 112 * k; out[2] = 92 * k;
          if (under < 1.2) { out[0] = 92; out[1] = 120; out[2] = 60; }
          return;
        }
        skyC(x, y, out);
        return;
      }
      if (look === 'pit') {
        // a stone-lined pit in the temple floor: the lip, block walls dropping away, darkness below
        const e2 = 1.2, nx = samp(Z.F, x + e2, y) - samp(Z.F, x - e2, y), ny = samp(Z.F, x, y + e2) - samp(Z.F, x, y - e2), nl = Math.hypot(nx, ny) || 1;
        const lit = (nx * Lx + ny * Ly) / nl;
        if (sd < 1.6) { const k = 0.9 + (nz(x / 2, y / 2) - 0.5) * 0.15; out[0] = 168 * k; out[1] = 160 * k; out[2] = 138 * k; return; }
        const deep = smooth(1.6, 28, sd), course = Math.floor((sd - 1.6) / 2.6), tx = x * (-ny / nl) + y * (nx / nl);
        const joint = (((sd - 1.6) / 2.6) % 1) < 0.14 || ((((tx / 8) + (course & 1) * 0.5) % 1) + 1) % 1 < 0.06;
        const k = (lit > 0 ? 0.5 + 0.4 * lit : 0.3) * (joint ? 0.6 : 0.9 + hash(Math.floor(tx / 8), course) * 0.2);
        // far below: damp rubble and ferns in the half dark
        const rub = 0.75 + fbm(x / 4, y / 4, 2) * 0.5, fern = smooth(0.62, 0.7, fbm(x / 9 + 3, y / 9, 2));
        const br = lerp(30, 30, fern) * rub, bg = lerp(28, 44, fern) * rub, bb = lerp(20, 22, fern) * rub;
        out[0] = lerp(120 * k, br, deep); out[1] = lerp(112 * k, bg, deep); out[2] = lerp(96 * k, bb, deep);
        const root = Math.abs(Math.sin(tx * 0.35 + nz(x / 6, y / 6) * 5));
        if (root < 0.05 && sd < 14) { out[0] = 70; out[1] = 52; out[2] = 34; }
        else if (root < 0.09 && sd < 9) { out[0] = 58; out[1] = 84; out[2] = 40; }
        return;
      }
      const e = 1.2, nx = samp(Z.F, x + e, y) - samp(Z.F, x - e, y), ny = samp(Z.F, x, y + e) - samp(Z.F, x, y - e), nl = Math.hypot(nx, ny) || 1;
      const lit = (nx * Lx + ny * Ly) / nl;      // > 0: this wall faces the light
      if (look === 'floorhole') {
        const jag = (hash(Math.floor(y / 9), 7) - 0.5) * 5 + (nz(x / 2.5, y / 2.5) - 0.5) * 2.4;
        const s2 = sd - 1.5 - jag;
        if (s2 < 0) { floorC(x, y, 0, 0, out); return; }
        if (s2 < 1.3) { out[0] = 156; out[1] = 116; out[2] = 76; return; }            // splintered ends
        const jx = ((x / 40) % 1 + 1) % 1, deep = smooth(0, 18, s2);
        if (jx < 0.18) { const k = 0.5 + 0.35 * (1 - deep) + (nz(x / 3, y * 0.5) - 0.5) * 0.1; out[0] = 86 * k; out[1] = 58 * k; out[2] = 38 * k; return; }   // joists below
        const glow = smooth(0.55, 0.8, fbm(x / 34, y / 34, 2)) * 0.6;
        out[0] = lerp(30, 10, deep) + glow * 8; out[1] = lerp(22, 12, deep) + glow * 18; out[2] = lerp(16, 11, deep) + glow * 14;
        return;
      }
      if (look === 'chasm') {
        const jag = (nz(x / 4, y / 4) - 0.5) * 4, s2 = sd - jag;
        if (s2 < 0) { regolithC(x, y, 0, 0, out, false); return; }
        const R = fbm(x / 6, y / 6, 3), wall = smooth(14, 2, s2);
        const k = (0.5 + R * 0.4) * (lit > 0 ? 0.55 + 0.6 * lit : 0.3) * wall;
        out[0] = 6 + 120 * k; out[1] = 6 + 118 * k; out[2] = 8 + 116 * k;
        if (s2 < 1.2 && lit > 0) { out[0] += 40; out[1] += 40; out[2] += 40; }
        return;
      }
      // alley: the coping on the roof edge, brick walls dropping away with fire escapes on them, the street far below
      if (sd < 1.6) { const k = 0.8 + (nz(x / 3, y / 3) - 0.5) * 0.1; out[0] = 154 * k; out[1] = 150 * k; out[2] = 144 * k; return; }
      const tx = x * (-ny / nl) + y * (nx / nl), side = lit > 0 ? 1 : 0;
      const wall = smooth(14, 4, sd), course = Math.floor((sd - 1.6) / 1.4), bf = (((tx / 9 + (course & 1) * 0.5) % 1) + 1) % 1;
      let r = 12, g = 12, b = 20;
      if (wall > 0) {
        const mortar = bf < 0.06 || (((sd - 1.6) / 1.4) % 1) < 0.15;
        const kb = (lit > 0 ? 0.6 + 0.45 * lit : 0.34) * (mortar ? 0.7 : 1) * (0.85 + hash(Math.floor(tx / 9), course) * 0.3);
        r = lerp(r, 120 * kb, wall); g = lerp(g, 70 * kb, wall); b = lerp(b, 56 * kb, wall);
      }
      // a fire escape landing bolted to the wall here and there
      const seg = Math.floor(tx / 70), fe = hash(seg, 31 + side) > 0.55, fu = ((tx / 70) % 1 + 1) % 1;
      if (fe && sd > 2.4 && sd < 11 && fu > 0.2 && fu < 0.75) {
        const grid = ((((tx / 1.6) % 1) + 1) % 1) < 0.3 || ((((sd) / 1.6) % 1) + 1) % 1 < 0.3;
        const edge = sd > 10 || fu < 0.23 || fu > 0.72;
        const k = edge ? 0.9 : grid ? 0.62 : 0.16;
        r = 70 * k + r * 0.2; g = 74 * k + g * 0.2; b = 82 * k + b * 0.2;
      }
      if (sd > 10) {
        // the street far below: pools of lamp light, and now and then a car's lights
        const glow = smooth(0.56, 0.8, fbm(x / 40, y / 40, 2)) * smooth(10, 24, sd);
        r += glow * 86; g += glow * 52; b += glow * 16;
        const cs = Math.floor(tx / 120), cu = ((tx / 120) % 1 + 1) % 1;
        if (hash(cs, 77) > 0.7 && Math.abs(cu - 0.5) < 0.012 && sd > 16) { const red = hash(cs, 78) > 0.5; r = red ? 230 : 255; g = red ? 40 : 236; b = red ? 30 : 200; }
      }
      out[0] = r; out[1] = g; out[2] = b;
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
      } else if (T.rail === 'bamboo') {
        // two poles side by side, with a node every 30 cm or so
        const along = x * 0.7 + y * 0.7, pole = u < 0.5 ? 0 : 1, uu = (u * 2) % 1;
        const node = ((along / 31 + pole * 0.37) % 1 + 1) % 1;
        k = 0.78 + Math.sin(uu * Math.PI) * 0.34 + (nz(along * 0.05, pole * 9) - 0.5) * 0.1;
        if (node < 0.05) k *= 0.72; else if (node < 0.09) k *= 1.08;
        if (uu < 0.08 || uu > 0.92) k *= 0.7;
        g += 4 * Math.sin(uu * Math.PI);
      } else if (T.rail === 'snowwood') {
        const grain = nz((x + y) * 0.06, fb * 1.4) - 0.5;
        k = 0.95 + grain * 0.2;
        if (u < 0.55) {   // snow lying on top of the rail
          const s = 0.94 + (nz(x / 3, y / 3) - 0.5) * 0.08 + (inward > 0 ? 0.05 : -0.08);
          out[0] = 236 * s; out[1] = 240 * s; out[2] = 248 * s;
          if (u > 0.5) { out[0] *= 0.8; out[1] *= 0.84; out[2] *= 0.9; }
          return;
        }
      } else if (T.rail === 'basalt') {
        const bx = Math.floor((x * 0.7 + y * 0.7) / 13), by = Math.floor(fb / 5);
        k = 0.78 + hash(bx, by * 5 + 1) * 0.32 + (nz(x / 2.5, y / 2.5) - 0.5) * 0.16;
        const fx = (((x * 0.7 + y * 0.7) / 13) % 1 + 1) % 1;
        if (fx < 0.07) k *= 0.6;
      } else if (T.rail === 'parapet') {
        // a concrete parapet, a coping stone every 60 cm
        const along = x * 0.7 + y * 0.7, seg = Math.floor(along / 60), f = ((along / 60) % 1 + 1) % 1;
        k = 0.84 + hash(seg, 9) * 0.12 + (hash(Math.floor(x * 3), Math.floor(y * 3)) - 0.5) * 0.12 + (nz(x / 4, y / 4) - 0.5) * 0.1;
        if (f < 0.012) k *= 0.6;
      } else if (T.rail === 'mahogany') {
        const grain = nz((x + y) * 0.05, fb * 1.6) - 0.5;
        k = 0.84 + grain * 0.22 + Math.sin(u * Math.PI) * 0.18;
        if (Math.abs(u - 0.34) < 0.07) k *= 1.3;     // polish
      } else if (T.rail === 'alu') {
        const along = x * 0.7 + y * 0.7, f = ((along / 50) % 1 + 1) % 1;
        k = 0.9 + (nz(along * 0.02, fb * 6) - 0.5) * 0.12 + Math.sin(u * Math.PI) * 0.12;
        if (f < 0.035 && Math.abs(u - 0.5) < 0.18) k *= 0.55;   // a bolt every 50 cm
      } else if (T.rail === 'ship') {
        // a ship's rail: dark tarred timber with a pale cap
        const grain = nz((x + y) * 0.05, fb * 1.6) - 0.5;
        k = 0.86 + grain * 0.2;
        if (u < 0.4) { r = 176; g = 140; b = 96; k = 0.92 + grain * 0.16; }
      } else if (T.rail === 'toy') {
        // wooden building blocks in a row, each its own colour, the edges rounded
        const along = x * 0.7 + y * 0.7, bi = Math.floor(along / 12), f = ((along / 12) % 1 + 1) % 1;
        const TOY = [[220, 72, 56], [244, 190, 60], [70, 132, 206], [96, 178, 96], [240, 236, 222]];
        [r, g, b] = TOY[Math.floor(hash(bi, 13) * TOY.length)];
        k = 0.94 + (nz(along * 0.2, fb) - 0.5) * 0.06;
        if (f < 0.05 || f > 0.95) k *= 0.7;
      } else if (T.rail === 'coral') {
        // a low wall of coral: knobbly, in pinks and ochres
        const R2 = fbm(x / 2.8, y / 2.8, 3), tone = fbm(x / 30, y / 30, 2);
        r = lerp(206, 196, tone); g = lerp(112, 160, tone); b = lerp(116, 96, tone);
        k = 0.66 + R2 * 0.6;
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

    function wallC(x, y, fw, look, out, F = FW) {
      const e = 1, nx = samp(F, x + e, y) - samp(F, x - e, y), ny = samp(F, x, y + e) - samp(F, x, y - e), nl = Math.hypot(nx, ny) || 1;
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
      } else if (look === 'snow') {
        // a snowbank: rounded, bright on the sunny side, blue on the far side
        const rise = smooth(0, 9, inner), drift = fbm(x / 9, y / 9, 3);
        k = 0.9 + drift * 0.14 + (nz(x / 2, y / 2) - 0.5) * 0.04;
        k *= 1 + (1 - rise) * (facing > 0 ? 0.08 : -0.22);
        const cool = clamp((1 - k) * 2.4, 0, 1);
        r = lerp(242, 196, cool); g = lerp(246, 212, cool); b = lerp(252, 238, cool);
      } else if (look === 'bamboo') {
        // a bundle of poles lying along the wall's long side
        const vert = Math.abs(nx) > Math.abs(ny);
        const across = vert ? x : y, along = vert ? y : x, pole = ((across / 4.2) % 1 + 1) % 1, node = ((along / 28 + Math.floor(across / 4.2) * 0.31) % 1 + 1) % 1;
        r = 180; g = 164; b = 98;
        k = 0.72 + Math.sin(pole * Math.PI) * 0.36;
        if (node < 0.05) k *= 0.75;
        if (inner < 1.5) k *= facing > 0 ? 1.1 : 0.72;
      } else if (look === 'basalt') {
        // hexagonal columns seen from above
        const sx = x / 9, sy = y / 7.8, row = Math.floor(sy), off = row & 1 ? 0.5 : 0, col = Math.floor(sx + off);
        const fx = sx + off - col - 0.5, fy = sy - row - 0.5, edge = Math.max(Math.abs(fx), Math.abs(fy) * 1.15);
        r = 74; g = 70; b = 70; k = 0.78 + hash(col, row) * 0.3;
        if (edge > 0.44) k *= 0.55;
        if (inner < 2) k *= facing > 0 ? 1.15 : 0.72;
      } else if (look === 'shrine') {
        // dark volcanic stone, carved courses, moss in the joints
        const by = Math.floor(y / 6), bx = Math.floor(x / 18 + (by & 1) * 0.5);
        r = 86; g = 88; b = 80; k = 0.8 + hash(bx, by) * 0.24 + (nz(x / 2, y / 2) - 0.5) * 0.12;
        const fy = ((y / 6) % 1 + 1) % 1, fx = ((x / 18 + (by & 1) * 0.5) % 1 + 1) % 1;
        if (fy < 0.1 || fx < 0.04) { r = 70; g = 96; b = 52; k *= 0.8; }
        if (inner < 2) k *= facing > 0 ? 1.14 : 0.7;
      } else if (look === 'ac') {
        // a rooftop air conditioner: painted sheet metal with louvres (its fan is drawn on top)
        r = 184; g = 188; b = 188;
        const lv = ((y / 2.6) % 1 + 1) % 1;
        k = 0.92 + (lv < 0.25 ? -0.1 : 0.03) + (nz(x / 9, y / 9) - 0.5) * 0.08;
        if (inner < 1.6) k *= facing > 0 ? 1.12 : 0.7;
      } else if (look === 'brick') {
        const by = Math.floor(y / 6.5), bx = Math.floor(x / 20 + (by & 1) * 0.5);
        r = 138; g = 72; b = 54; k = 0.8 + hash(bx, by) * 0.3 + (nz(x / 2, y / 2) - 0.5) * 0.1;
        const fy = ((y / 6.5) % 1 + 1) % 1, fx = ((x / 20 + (by & 1) * 0.5) % 1 + 1) % 1;
        if (fy < 0.12 || fx < 0.04) { r = 150; g = 142; b = 132; k = 0.85; }
        if (inner < 2.4) { r = 156; g = 152; b = 146; k = facing > 0 ? 1.05 : 0.62; }   // concrete cap
      } else if (look === 'bookcase') {
        r = 84; g = 46; b = 30;
        k = 0.85 + (nz((x + y) * 0.06, inner * 0.8) - 0.5) * 0.2;
        if (inner < 2.2) k *= facing > 0 ? 1.25 : 0.7;
        else if (inner < 3) k *= 0.7;
      } else if (look === 'module') {
        r = 224; g = 226; b = 228;
        const px = ((x / 40) % 1 + 1) % 1, py = ((y / 40) % 1 + 1) % 1;
        k = 0.92 + hash(Math.floor(x / 40), Math.floor(y / 40)) * 0.06;
        if (px < 0.025 || py < 0.025) k *= 0.72;
        if (inner > 2.2 && inner < 3.6) { r = 232; g = 122; b = 42; k = 1; }   // a safety stripe round the top
        if (inner < 1.4) k *= facing > 0 ? 1.08 : 0.7;
      } else if (look === 'karst') {
        // a limestone islet: pale, streaked rock, with jungle on top
        const top = smooth(3, 6, inner), R = fbm(x / 7, y / 7, 3), streak = Math.abs(Math.sin(x * 0.4 + nz(x / 5, y / 9) * 4));
        if (top > 0.5) { const leaf = fbm(x / 3, y / 3, 3); r = 52; g = 98; b = 44; k = 0.7 + leaf * 0.55; }
        else { r = 178; g = 174; b = 160; k = 0.72 + R * 0.36 - (streak < 0.12 ? 0.18 : 0); }
        if (inner < 2) k *= facing > 0 ? 1.12 : 0.66;
      } else if (look === 'temple' || look === 'serpent') {
        // big carved blocks, moss in the joints; the serpent's head has scales
        const by = Math.floor(y / 9), bx = Math.floor(x / 22 + (by & 1) * 0.5);
        r = 140; g = 134; b = 114; k = 0.8 + hash(bx, by) * 0.22 + (nz(x / 2.4, y / 2.4) - 0.5) * 0.1;
        const fy = ((y / 9) % 1 + 1) % 1, fx = ((x / 22 + (by & 1) * 0.5) % 1 + 1) % 1;
        if (look === 'serpent') { const sc = Math.abs(Math.sin(x * 0.9) * Math.sin(y * 0.9)); k = 0.82 + sc * 0.22; r = 128; g = 136; b = 108; }
        else if (fy < 0.08 || fx < 0.035) { r = 78; g = 104; b = 56; k *= 0.85; }
        if (inner < 2) k *= facing > 0 ? 1.14 : 0.68;
      } else if (look === 'toyblock') {
        // a wall of wooden building blocks, each its own colour
        const bx = Math.floor((x + 200) / 10), by = Math.floor((y + 200) / 10), TOY = [[220, 72, 56], [244, 190, 60], [70, 132, 206], [96, 178, 96], [240, 236, 222]];
        [r, g, b] = TOY[Math.floor(hash(bx, by) * TOY.length)];
        const fx = (((x + 200) / 10) % 1 + 1) % 1, fy = (((y + 200) / 10) % 1 + 1) % 1;
        k = 0.94 + (nz(x / 3, y / 3) - 0.5) * 0.06;
        if (fx < 0.06 || fy < 0.06) k *= 0.72;
        if (inner < 1.6) k *= facing > 0 ? 1.12 : 0.72;
      } else if (look === 'coral') {
        const R2 = fbm(x / 2.6, y / 2.6, 3), tone = fbm(x / 24, y / 24, 2);
        r = lerp(210, 200, tone); g = lerp(110, 168, tone); b = lerp(120, 96, tone); k = 0.62 + R2 * 0.6;
        if (inner < 2) k *= facing > 0 ? 1.12 : 0.7;
      } else if (look === 'crate') {
        const pl = ((y / 10) % 1 + 1) % 1, idx = Math.floor(y / 10);
        r = 156; g = 118; b = 74; k = 0.86 + hash(idx, 5) * 0.14 + (nz(x * 0.08, idx * 3) - 0.5) * 0.12;
        if (pl < 0.08) k *= 0.5;
        if (inner < 2.5) k *= facing > 0 ? 1.1 : 0.72;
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
          if (gaps.length && inGap(x, y)) gapC(x, y, gapHit.sd, gapHit.Z, out);     // the rail stops at a drop
          else railC(x, y, fb, out);
        } else if (fb < 0) {
          // beyond the hole
          landGrad(x, y);
          const lgx = Hg.gx + gx * smooth(-60, -10, fb), lgy = Hg.gy + gy * smooth(-60, -10, fb);
          if (!mini && fb > -12 && T.fence !== 'none' && !(T.sea && water.some(Z => samp(Z.F, x, y) > 0))) {
            fenceC(x, y, fb, out);
          } else {
            let wz = null, wsd = 0;
            for (const Z of water) { const sd = samp(Z.F, x, y); if (sd > 0) { wz = Z; wsd = sd; } }
            if (wz) { waterC(x, y, wsd, wz, out); const o = (py * W + px) * 4; D[o] = clamp(out[0] * T.warm[0], 0, 255); D[o + 1] = clamp(out[1] * T.warm[1], 0, 255); D[o + 2] = clamp(out[2] * T.warm[2], 0, 255); D[o + 3] = 255; continue; }
            if (gaps.length && inGap(x, y)) { gapC(x, y, gapHit.sd, gapHit.Z, out); const o = (py * W + px) * 4; D[o] = clamp(out[0] * T.warm[0], 0, 255); D[o + 1] = clamp(out[1] * T.warm[1], 0, 255); D[o + 2] = clamp(out[2] * T.warm[2], 0, 255); D[o + 3] = 255; continue; }
            if (T.ground === 'snow') snowC(x, y, lgx, lgy, out);
            else if (T.ground === 'ash') { ashC(x, y, lgx, lgy, out); const k = 0.62; out[0] *= k; out[1] *= k; out[2] *= k; }
            else if (T.ground === 'roof') roofC(x, y, 0, 0, out);
            else if (T.ground === 'floor') floorC(x, y, 0, 0, out);
            else if (T.ground === 'regolith') regolithC(x, y, lgx * 1.6, lgy * 1.6, out, false);
            else if (T.ground === 'beach') beachC(x, y, lgx, lgy, out);
            else if (T.ground === 'savanna') savannaC(x, y, lgx, lgy, out);
            else if (T.ground === 'lagoon') lagoonC(x, y, out);
            else if (T.ground === 'sky') skyC(x, y, out);
            else if (T.ground === 'jungle') jungleC(x, y, lgx, lgy, out);
            else if (T.ground === 'toyfloor') toyFloorC(x, y, out);
            else if (T.ground === 'toycarpet') toyCarpetC(x, y, out);
            else if (T.ground === 'sea') seaC(x, y, out);
            else if (T.ground === 'autumn') autumnC(x, y, lgx, lgy, out);
            else if (T.ground === 'reef') seabedC(x, y, lgx, lgy, out, true);
            else grass(T.land, x, y, 0, lgx, lgy, out, 'land');
            if (mini && T.rail !== 'none') {
              // the rail throws a shadow on the grass outside it too
              const s = samp(FB, x + SX * railH * 0.8, y + SY * railH * 0.8);
              if (s > -RW) { out[0] *= 1 - T.shade * 0.7; out[1] *= 1 - T.shade * 0.7; out[2] *= 1 - T.shade * 0.7; }
            }
            // wet banks by water
            for (const Z of water) {
              const sd = samp(Z.F, x, y);
              if (sd > -16 && sd <= 0) { const t = smooth(-16, 0, sd) * 0.6; out[0] = lerp(out[0], bank[0], t); out[1] = lerp(out[1], bank[1], t); out[2] = lerp(out[2], bank[2], t); }
            }
          }
        } else {
          // on the course
          let kind = mini ? (L.base || 'carpet') : 'rough', top = null, sd = 0, vz = null, vsd = 0;
          zoneHit.length = 0;
          for (const Z of zones) {
            if (x < Z.bb.minx || x > Z.bb.maxx || y < Z.bb.miny || y > Z.bb.maxy) continue;
            const d = samp(Z.F, x, y);
            if (d > 0) { if (Z.type === 'vent') { vz = Z; vsd = d; continue; } top = Z; sd = d; zoneHit.push(Z); }
          }
          if (top && top.type === 'water') {
            // bridges are listed after water, so they win when they overlap
            waterC(x, y, sd, top, out);
            for (const Z of stones) { if (samp(Z.F, x + SX * 2.5, y + SY * 2.5) > 0) { out[0] *= 0.62; out[1] *= 0.64; out[2] *= 0.66; break; } }
          } else if (top && top.type === 'gap') {
            gapC(x, y, sd, top, out);
          } else if (top && top.type === 'lava') {
            lavaC(x, y, sd, out);
          } else if (top && top.type === 'flow') {
            flowC(x, y, sd, out);
          } else if (top && top.type === 'bridge') {
            deckC(x, y, top, sd, out);
          } else if (top && top.type === 'sand') {
            sandC(x, y, sd, gx, gy, out, top);
          } else if (top && top.type === 'land' && top.look === 'stone') {
            stoneC(x, y, sd, top, out);
          } else {
            if (top) kind = top.type === 'mud' ? 'mud' : top.type === 'rock' ? 'rock' : top.type === 'land' ? (top.src && top.src.kind) || 'green' : top.type;
            if (kind === 'mud' && top && top.look === 'lava') crustC(x, y, gx, gy, out);
            else if (kind === 'snow') snowC(x, y, gx, gy, out);
            else if (kind === 'ice') iceC(x, y, sd, gx, gy, out);
            else if (kind === 'gravel') gravelC(x, y, top, gx, gy, out);
            else if (kind === 'moss') mossC(x, y, gx, gy, out);
            else if (kind === 'obsidian') obsidianC(x, y, gx, gy, out);
            else if (kind === 'ash') ashC(x, y, gx, gy, out);
            else if (kind === 'roof') roofC(x, y, gx, gy, out);
            else if (kind === 'metal') metalC(x, y, gx, gy, out);
            else if (kind === 'puddle') puddleC(x, y, sd, out);
            else if (kind === 'glass') glassC(x, y, sd, out);
            else if (kind === 'floor') { if (themeId === 'toyroom') toyFloorC(x, y, out); else floorC(x, y, gx, gy, out); }
            else if (kind === 'rug') rugC(x, y, sd, top, out);
            else if (kind === 'regolith') regolithC(x, y, gx, gy, out, true);
            else if (kind === 'dust') dustC(x, y, gx, gy, out);
            else if (kind === 'wetsand' || kind === 'surf') wetsandC(x, y, sd, gx, gy, out, top);
            else if (kind === 'savanna') tallGrassC(x, y, gx, gy, sd, out);
            else if (kind === 'cloud') cloudC(x, y, sd, gx, gy, out);
            else if (kind === 'temple') templeC(x, y, gx, gy, out);
            else if (kind === 'deck') shipDeckC(x, y, top, sd, gx, gy, out);
            else if (kind === 'playmat') playmatC(x, y, gx, gy, out);
            else if (kind === 'leaves') leavesC(x, y, sd, gx, gy, out);
            else if (kind === 'wetleaves') wetLeavesC(x, y, sd, gx, gy, out);
            else if (kind === 'seabed') seabedC(x, y, gx, gy, out, false);
            else if (kind === 'seagrass') seagrassC(x, y, sd, gx, gy, out);
            else if (kind === 'mud') {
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
          // scorched ground and a warm glow round lava
          for (const Z of lava) {
            if (x < Z.bb.minx || x > Z.bb.maxx || y < Z.bb.miny || y > Z.bb.maxy) continue;
            const d = samp(Z.F, x, y);
            if (d > -14 && d <= 0) { const t = smooth(-14, 0, d); out[0] = lerp(out[0], 46, t * 0.7) + 60 * t * t; out[1] = lerp(out[1], 36, t * 0.7) + 14 * t * t; out[2] = lerp(out[2], 32, t * 0.7); }
          }
          if (vz) ventC(x, y, vsd, vz, out);
          if (mini && fb < 1.4 && T.rail !== 'none') { const k = 0.55 + 0.45 * fb / 1.4; out[0] *= k; out[1] *= k; out[2] *= k; }
          const fw = FW ? samp(FW, x, y) : -99;
          if (fw > 0) {
            let G = FWL[0], gf = fw;
            if (FWL.length > 1) for (const g2 of FWL) { const v = samp(g2.F, x, y); if (v > 0) { G = g2; gf = v; break; } }
            wallC(x, y, gf, G.look, out, G.F);
          }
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
      } else if (T.fence === 'bund') {
        // the grassy earth bank between paddies
        const k = 0.86 + (fbm(x / 5, y / 5, 3) - 0.5) * 0.3, tuft = smooth(0.55, 0.72, fbm(x / 3, y / 3, 2));
        shadeOut(out, lerp(112, 82, tuft), lerp(112, 128, tuft), lerp(62, 46, tuft), k * (u < 2 ? 0.8 : 1));
      } else if (T.fence === 'snow') {
        const rise = smooth(0, 6, u), k = 0.92 + (fbm(x / 8, y / 8, 3) - 0.5) * 0.12 - (1 - rise) * 0.12;
        const cool = clamp((1 - k) * 2.4, 0, 1);
        shadeOut(out, lerp(242, 196, cool), lerp(246, 212, cool), lerp(252, 238, cool), k);
      } else if (T.fence === 'basalt') {
        const sx = x / 9, sy = y / 7.8, row = Math.floor(sy), off = row & 1 ? 0.5 : 0, col = Math.floor(sx + off);
        const fx = sx + off - col - 0.5, fy = sy - row - 0.5, edge = Math.max(Math.abs(fx), Math.abs(fy) * 1.15);
        let k = 0.76 + hash(col, row) * 0.3;
        if (edge > 0.44 || u < 1.2) k *= 0.55;
        shadeOut(out, 72, 68, 68, k);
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
      if (c.steep) continue;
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
    for (const p of L.art.springs || []) drawSpring(ctx, p, shadowOff, res);
    for (const p of L.pipes || []) if (p.look === 'cannon') drawCannon(ctx, p, shadowOff, res); else { drawPipeMouth(ctx, p.a, shadowOff, res, true, null, p.look, p.r); drawPipeMouth(ctx, p.b, shadowOff, res, false, p.dir, p.look); }
    for (const m of L.movers) drawMoverBase(ctx, m, T, shadowOff, res, themeId);
    for (const w of L.art.walls) if (w.look === 'ac') drawFan(ctx, w.pts);
    if (themeId === 'tropical' || themeId === 'sky' || themeId === 'jungle') for (const z of L.art.zones) if (z.type === 'bridge' && z.poly) drawRopes(ctx, z.poly, shadowOff, res, themeId === 'jungle');
    for (const z of L.art.zones) if (z.type === 'gust' && z.look === 'jet' && z.poly) serpentHead(ctx, z, shadowOff, res);
    // scenery
    drawDecor(ctx, L, T, themeId, FB, rect, res, shadowOff, zones);
    ctx.restore();
    // night: everything away from the lit course sinks into the dark, then the lamps glow
    if (T.night) {
      const N = T.night, im = ctx.getImageData(0, 0, W, H), d = im.data, lo = -(RW + 4);
      for (let py = 0; py < H; py++) {
        const y = rect.y + (py + 0.5) / res;
        for (let px = 0; px < W; px++) {
          const x = rect.x + (px + 0.5) / res, t = smooth(-N.reach, lo, samp(FB, x, y)), o = (py * W + px) * 4;
          d[o] *= N.far[0] + (N.near[0] - N.far[0]) * t; d[o + 1] *= N.far[1] + (N.near[1] - N.far[1]) * t; d[o + 2] *= N.far[2] + (N.near[2] - N.far[2]) * t;
        }
      }
      ctx.putImageData(im, 0, 0);
    }
    if (LIGHTS.length) {
      ctx.save();
      ctx.setTransform(res, 0, 0, res, -rect.x * res, -rect.y * res);
      ctx.globalCompositeOperation = 'lighter';
      for (const l of LIGHTS) {
        const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
        g.addColorStop(0, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},${l.a})`); g.addColorStop(0.35, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},${l.a * 0.4})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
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
      const steep = hi - lo > 1.25 * interval;   // a bank (a terrace riser): shading shows it better than a pile of lines
      for (let l = l0; l <= l1; l++) {
        const v = l * interval, p = [];
        if ((a < v) !== (b < v)) p.push(X + step * (v - a) / (b - a), Y);
        if ((b < v) !== (c < v)) p.push(X + step, Y + step * (v - b) / (c - b));
        if ((d < v) !== (c < v)) p.push(X + step * (v - d) / (c - d), Y + step);
        if ((a < v) !== (d < v)) p.push(X, Y + step * (v - a) / (d - a));
        if (p.length < 4) continue;
        const idx = (((l % every) + every) % every) === 0;
        const key = (idx ? 'i' : 'n') + (steep ? 's' : '');
        if (!buckets.has(key)) buckets.set(key, { idx, w, steep, path: new Path2D(), segs: [] });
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
    const pipe = g.look === 'pipe', bam = g.look === 'bamboo';
    withShadow(ctx, so(r * 1.6), 6 * res, 0.45, () => {
      ctx.lineCap = 'round'; ctx.lineWidth = r * 2;
      ctx.strokeStyle = pipe ? '#5d6466' : '#4b3424';
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    });
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    if (bam) {
      const gb = ctx.createLinearGradient(ax + nx * r, ay + ny * r, ax - nx * r, ay - ny * r);
      gb.addColorStop(0, '#d8cc8a'); gb.addColorStop(0.35, '#b8a862'); gb.addColorStop(1, '#5e5426');
      ctx.lineCap = 'butt'; ctx.lineWidth = r * 2; ctx.strokeStyle = gb;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'rgba(70,60,20,0.55)'; ctx.lineWidth = 0.9;
      for (let t = 26; t < l - 4; t += 26) { const px = ax + dx / l * t, py = ay + dy / l * t; ctx.beginPath(); ctx.moveTo(px + nx * r, py + ny * r); ctx.lineTo(px - nx * r, py - ny * r); ctx.stroke(); }
      for (const [ex, ey] of [[ax, ay], [bx, by]]) { ctx.fillStyle = '#e4d9a0'; ctx.beginPath(); ctx.arc(ex, ey, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#4a4220'; ctx.beginPath(); ctx.arc(ex, ey, r * 0.66, 0, TAU); ctx.fill(); }
      return;
    }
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
      if (themeId === 'winter') {   // a line of snow along the top
        ctx.strokeStyle = 'rgba(244,247,252,0.92)'; ctx.lineWidth = r * 0.9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ax + nx * r * 0.35, ay + ny * r * 0.35); ctx.lineTo(bx + nx * r * 0.35, by + ny * r * 0.35); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.6;
      for (let t = 0.1; t < 1; t += 0.22) { ctx.beginPath(); ctx.moveTo(ax + dx * t + nx * r, ay + dy * t + ny * r); ctx.lineTo(ax + dx * t - nx * r, ay + dy * t - ny * r); ctx.stroke(); }
    }
  }

  function drawPost(ctx, p, so, res, themeId) {
    const [x, y, r] = p;
    if (themeId === 'pirate') { barrelTop(ctx, x, y, r, so, res); return; }
    if (themeId === 'toyroom') {   // a stacking-rings toy, seen from above
      withShadow(ctx, so(14), 5 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const RING = ['#d8483a', '#f0a830', '#f4d84a', '#5cb860', '#4a8ad0'];
      for (let k = 0; k < 5; k++) { const rr = r * (1 - k * 0.17); ctx.fillStyle = RING[k]; ctx.beginPath(); ctx.arc(x - so(1).x * k * 0.5, y - so(1).y * k * 0.5, rr, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.5; ctx.stroke(); }
      ctx.fillStyle = '#e8d6b0'; ctx.beginPath(); ctx.arc(x - so(1).x * 3, y - so(1).y * 3, r * 0.2, 0, TAU); ctx.fill();
      return;
    }
    if (themeId === 'autumn') {   // a tree stump: bark, then the rings
      withShadow(ctx, so(10), 5 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      ctx.fillStyle = '#4e3826'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r * 0.85); g.addColorStop(0, '#d8b888'); g.addColorStop(1, '#a8845a');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 0.84, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(110,76,44,0.5)'; ctx.lineWidth = 0.4;
      for (let k = 1; k < 6; k++) { ctx.beginPath(); ctx.arc(x + 0.3 * k * 0.2, y, r * 0.84 * k / 6, 0, TAU); ctx.stroke(); }
      return;
    }
    if (themeId === 'reef') { brainCoral(ctx, x, y, r, so, res); return; }
    if (themeId === 'winter') {   // a snowman, seen from above: body, head, hat, carrot
      withShadow(ctx, so(16), 6 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const b = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      b.addColorStop(0, '#ffffff'); b.addColorStop(0.7, '#e2e8f0'); b.addColorStop(1, '#a9b6c6');
      ctx.fillStyle = b; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      const hx = x - so(1).x * 0.6, hy = y - so(1).y * 0.6, hr = r * 0.62;
      const h = ctx.createRadialGradient(hx - hr * 0.4, hy - hr * 0.45, hr * 0.1, hx, hy, hr);
      h.addColorStop(0, '#ffffff'); h.addColorStop(1, '#b8c4d2');
      ctx.fillStyle = h; ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e0702a'; ctx.beginPath(); ctx.moveTo(hx - 1, hy + hr * 0.3); ctx.lineTo(hx + 1, hy + hr * 0.3); ctx.lineTo(hx, hy + hr * 1.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1d1f24'; ctx.beginPath(); ctx.arc(hx, hy - hr * 0.1, hr * 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#b8322a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(hx, hy - hr * 0.1, hr * 0.5, 0, TAU); ctx.stroke();
      return;
    }
    if (themeId === 'kyoto' || themeId === 'bali' || themeId === 'volcano') {
      // stone lantern base (Kyoto), carved stone (Bali), basalt column (Volcano)
      withShadow(ctx, so(12), 5 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const c = themeId === 'volcano' ? ['#77716d', '#4a4542', '#211e1d'] : themeId === 'bali' ? ['#8c8e80', '#5c6052', '#2c2f27'] : ['#c4c2b8', '#8d8b80', '#4f4d45'];
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, c[2]);
      ctx.fillStyle = g;
      ctx.beginPath();
      if (themeId === 'volcano') { for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
      else ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, TAU); ctx.stroke();
      if (themeId === 'kyoto') { ctx.fillStyle = '#6f6d63'; ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, TAU); ctx.fill(); }
      if (themeId === 'bali') { ctx.fillStyle = 'rgba(96,130,60,0.6)'; ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.35, r * 0.35, 0, TAU); ctx.fill(); }
      return;
    }
    if (themeId === 'city') {   // a vent pipe through the roof
      withShadow(ctx, so(14), 5 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      g.addColorStop(0, '#d6dadd'); g.addColorStop(0.6, '#8c9296'); g.addColorStop(1, '#3e4347');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#121416'; ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(x, y, r * 0.8, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
      return;
    }
    if (themeId === 'manor') {  // a brass candelabra with three candles
      withShadow(ctx, so(18), 6 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      g.addColorStop(0, '#f2d58a'); g.addColorStop(0.55, '#a87c2c'); g.addColorStop(1, '#4a3410');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * TAU - Math.PI / 2, cx = x + Math.cos(a) * r * 0.55, cy = y + Math.sin(a) * r * 0.55;
        ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.22, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd77a'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.1, 0, TAU); ctx.fill();
      }
      LIGHTS.push({ x, y, r: 70, c: [255, 170, 80], a: 0.34 });
      return;
    }
    if (themeId === 'moon') {   // a beacon: a white post with a red lamp
      withShadow(ctx, so(16), 4 * res, 0.55, () => { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#c6cacd'); g.addColorStop(1, '#5c6064');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff3b2a'; ctx.beginPath(); ctx.arc(x, y, r * 0.34, 0, TAU); ctx.fill();
      LIGHTS.push({ x, y, r: 22, c: [255, 60, 40], a: 0.45 });
      return;
    }
    if (themeId === 'rajaampat') {   // a jetty pile: an old wooden post with barnacles and a turn of rope
      withShadow(ctx, so(10), 4 * res, 0.45, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#9c7a54'); g.addColorStop(0.7, '#6a4c30'); g.addColorStop(1, '#3a2818');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(50,32,16,0.55)'; ctx.lineWidth = 0.45;
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.arc(x + 0.3 * k, y, r * k / 4.2, 0, TAU); ctx.stroke(); }
      ctx.strokeStyle = '#cdb78a'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(x, y, r * 0.98, 0.4, 2.2); ctx.stroke();
      for (let k = 0; k < 6; k++) { const a = k * 1.7 + 0.3; ctx.fillStyle = '#d8d4c6'; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85, 0.7, 0, TAU); ctx.fill(); }
      return;
    }
    if (themeId === 'sky') {   // a little rock spire with moss on its top
      withShadow(ctx, so(18), 6 * res, 0.4, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
      g.addColorStop(0, '#c9bfae'); g.addColorStop(0.6, '#8d8172'); g.addColorStop(1, '#4c443a');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(96,150,70,0.75)'; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.45, 0, TAU); ctx.fill();
      return;
    }
    if (themeId === 'jungle') {   // a carved stone pillar, square, with a ring cut round its top
      withShadow(ctx, so(16), 5 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); });
      const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      g.addColorStop(0, '#b6ae94'); g.addColorStop(1, '#5e5948');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.strokeStyle = 'rgba(40,36,26,0.55)'; ctx.lineWidth = 0.6; ctx.strokeRect(x - r * 0.62, y - r * 0.62, r * 1.24, r * 1.24);
      ctx.fillStyle = 'rgba(78,110,56,0.6)'; ctx.fillRect(x - r, y + r * 0.55, r * 2, r * 0.45);
      return;
    }
    if (themeId === 'tropical' || themeId === 'komodo') {   // a palm trunk, cut low, with coconuts at its foot
      withShadow(ctx, so(12), 5 * res, 0.45, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#b0905e'); g.addColorStop(0.7, '#7a5c38'); g.addColorStop(1, '#3e2c18');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,20,0.5)'; ctx.lineWidth = 0.5;
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.arc(x, y, r * k / 4, 0, TAU); ctx.stroke(); }
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + 0.6, cx = x + Math.cos(a) * r * 1.25, cy = y + Math.sin(a) * r * 1.25;
        const cg = ctx.createRadialGradient(cx - 1, cy - 1, 0.3, cx, cy, r * 0.42);
        cg.addColorStop(0, '#8a7a3c'); cg.addColorStop(1, '#3c3214');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, r * 0.4, 0, TAU); ctx.fill();
      }
      return;
    }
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
    const c = themeId === 'canyon' ? ['#c47c56', '#94502f', '#4e2412'] : themeId === 'alpine' ? ['#9a9b93', '#6c6e66', '#363832']
      : themeId === 'volcano' ? ['#5e5856', '#3a3533', '#181515'] : themeId === 'bali' ? ['#8e9282', '#5f6656', '#2d3328']
      : themeId === 'kyoto' ? ['#a9a8a0', '#76756c', '#3c3b35'] : themeId === 'winter' ? ['#a6a8ac', '#74777c', '#3c3f44']
      : themeId === 'moon' ? ['#b4b2ac', '#7c7a75', '#2c2b29'] : themeId === 'tropical' ? ['#6e6a62', '#4a4741', '#24221f'] : ['#9a9384', '#6e675a', '#3a352d'];
    g.addColorStop(0, c[0]); g.addColorStop(0.55, c[1]); g.addColorStop(1, c[2]);
    ctx.fillStyle = g; ctx.fill(path);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.4; ctx.stroke(path);
    if (themeId === 'winter') {   // snow cap on the sunny top
      ctx.save(); ctx.clip(path);
      ctx.fillStyle = 'rgba(244,247,252,0.95)'; ctx.beginPath(); ctx.ellipse(x - r * 0.25, y - r * 0.3, r * 0.75, r * 0.55, -0.4, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (themeId === 'bali' || themeId === 'kyoto') {   // moss on the shady side
      ctx.save(); ctx.clip(path);
      ctx.fillStyle = themeId === 'bali' ? 'rgba(92,128,52,0.55)' : 'rgba(84,116,56,0.45)'; ctx.beginPath(); ctx.ellipse(x + r * 0.45, y + r * 0.5, r * 0.7, r * 0.5, 0.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawPipeMouth(ctx, at, so, res, intake, dir, look, rIn) {
    if (look === 'hearth') return drawHearth(ctx, at, intake, dir, intake && rIn ? Math.max(9, rIn / 0.7) : 9);
    const [x, y] = at, r = intake && rIn ? Math.max(7.2, rIn / 0.7) : 7.2;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 1.8, r + 1.2, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, r + 1.4);
    if (look === 'bamboo') { g.addColorStop(0, '#efe4a8'); g.addColorStop(0.7, '#c4b46a'); g.addColorStop(1, '#6e6230'); }
    else { g.addColorStop(0, '#d6dcdc'); g.addColorStop(0.7, '#8c9596'); g.addColorStop(1, '#4c5455'); }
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

  // Haunted Manor: the way in is a fireplace with embers, the way out a trapdoor propped open in the floor
  function drawHearth(ctx, at, intake, dir, r) {
    const [x, y] = at;
    if (intake) {
      const w = r * 2.7, h = r * 2.3;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2.5, w, h);
      ctx.fillStyle = '#7b3d2b'; ctx.fillRect(x - w / 2, y - h / 2, w, h);                       // brick surround
      ctx.strokeStyle = 'rgba(40,18,10,0.55)'; ctx.lineWidth = 0.6;
      for (let yy = y - h / 2 + 3; yy < y + h / 2; yy += 3) { ctx.beginPath(); ctx.moveTo(x - w / 2, yy); ctx.lineTo(x + w / 2, yy); ctx.stroke(); }
      for (let k = 0, yy = y - h / 2; yy < y + h / 2; yy += 3, k++) for (let xx = x - w / 2 + (k % 2 ? 2.5 : 0); xx < x + w / 2; xx += 5) { ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, Math.min(y + h / 2, yy + 3)); ctx.stroke(); }
      ctx.fillStyle = '#4a2a1c'; ctx.fillRect(x - w / 2 - 1.5, y - h / 2 - 1.5, w + 3, 3);         // the mantel shelf
      const g = ctx.createRadialGradient(x, y + r * 0.3, 1, x, y, r);                             // the firebox, sooty
      g.addColorStop(0, '#3a160a'); g.addColorStop(0.6, '#1c0c06'); g.addColorStop(1, '#0b0604');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      for (let k = 0; k < 9; k++) {                                                                // embers
        const a = k * 2.39, d = r * 0.25 + (k % 3) * r * 0.15, ex = x + Math.cos(a) * d, ey = y + r * 0.25 + Math.sin(a) * d * 0.45;
        ctx.fillStyle = k % 3 ? 'rgba(255,120,40,0.85)' : 'rgba(255,200,90,0.95)';
        ctx.beginPath(); ctx.arc(ex, ey, 0.9 + (k % 2) * 0.5, 0, TAU); ctx.fill();
      }
      LIGHTS.push({ x, y, r: 46, c: [255, 120, 50], a: 0.3 });
      return;
    }
    const s = 9;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - s + 1.5, y - s + 2, 2 * s, 2 * s);
    ctx.fillStyle = '#0b0806'; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);                          // the hole under the trapdoor
    const g = ctx.createRadialGradient(x, y, 1, x, y, s * 1.2); g.addColorStop(0, '#000'); g.addColorStop(1, '#2a1b12');
    ctx.fillStyle = g; ctx.fillRect(x - s + 1.5, y - s + 1.5, 2 * s - 3, 2 * s - 3);
    ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 1.6; ctx.strokeRect(x - s, y - s, 2 * s, 2 * s);  // the frame
    if (dir != null) {                                                                               // the open lid lies back, away from the way out
      const a = (dir + 180) * Math.PI / 180, cx = x + Math.cos(a) * (s + 6), cy = y + Math.sin(a) * (s + 6);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-s + 1, -5 + 1.5, 2 * s, 10);
      ctx.fillStyle = '#7a5434'; ctx.fillRect(-s, -5, 2 * s, 10);
      ctx.strokeStyle = 'rgba(40,25,12,0.6)'; ctx.lineWidth = 0.6;
      for (let k = -s + 4.5; k < s; k += 4.5) { ctx.beginPath(); ctx.moveTo(k, -5); ctx.lineTo(k, 5); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(240,230,210,0.5)'; ctx.lineWidth = 1; ctx.lineCap = 'round';           // a faint arrow: the way the ball comes out
      const b = dir * Math.PI / 180, ex = x + Math.cos(b) * (s + 10), ey = y + Math.sin(b) * (s + 10);
      ctx.beginPath(); ctx.moveTo(x + Math.cos(b) * (s + 3), y + Math.sin(b) * (s + 3)); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex + Math.cos(b + 2.5) * 3, ey + Math.sin(b + 2.5) * 3); ctx.lineTo(ex, ey); ctx.lineTo(ex + Math.cos(b - 2.5) * 3, ey + Math.sin(b - 2.5) * 3); ctx.stroke();
    }
  }

  /* ---------- update 5 props ---------- */
  function barrelTop(ctx, x, y, r, so, res) {
    withShadow(ctx, so(r * 1.6), 6 * res, 0.5, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r); g.addColorStop(0, '#b48a5a'); g.addColorStop(1, '#6c4a2a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(50,30,14,0.55)'; ctx.lineWidth = 0.5;
    for (let k = -3; k <= 3; k++) { const o = k * r / 3.6, h = Math.sqrt(Math.max(0, r * r - o * o)); ctx.beginPath(); ctx.moveTo(x + o, y - h); ctx.lineTo(x + o, y + h); ctx.stroke(); }
    ctx.strokeStyle = '#3c3a36'; ctx.lineWidth = Math.max(0.8, r * 0.12); ctx.beginPath(); ctx.arc(x, y, r * 0.93, 0, TAU); ctx.stroke();
  }
  function brainCoral(ctx, x, y, r, so, res) {
    withShadow(ctx, so(r * 1.2), 6 * res, 0.4, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); g.addColorStop(0, '#e8c890'); g.addColorStop(1, '#9a7448');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 0.95, 0, TAU); ctx.clip();
    ctx.strokeStyle = 'rgba(110,70,40,0.55)'; ctx.lineWidth = Math.max(0.5, r * 0.08);
    for (let k = -4; k <= 4; k++) { ctx.beginPath(); for (let i = 0; i <= 20; i++) { const u = -r + 2 * r * i / 20, v = k * r / 4.5 + Math.sin(u * 0.6 + k * 2) * r * 0.1; i ? ctx.lineTo(x + u, y + v) : ctx.moveTo(x + u, y + v); } ctx.stroke(); }
    ctx.restore();
  }
  // a springy toy bumper: chrome ring, red cap, a yellow star on top
  function drawSpring(ctx, p, so, res) {
    const [x, y, r] = p;
    withShadow(ctx, so(10), 5 * res, 0.5, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const c = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); c.addColorStop(0, '#f4f6f8'); c.addColorStop(0.6, '#a0a8b0'); c.addColorStop(1, '#505860');
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r * 0.75); g.addColorStop(0, '#ff7a64'); g.addColorStop(1, '#b42418');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 0.74, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd84a'; ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k & 1 ? r * 0.16 : r * 0.4; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }
  // a cannon on its carriage: the ball goes in at the open back (a) and is fired out of the muzzle (b)
  function drawCannon(ctx, p, so, res) {
    const [ax, ay] = p.a, [bx, by] = p.b, a = Math.atan2(by - ay, bx - ax), L2 = Math.hypot(bx - ax, by - ay);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    withShadow(ctx, so(14), 6 * res, 0.5, () => { ctx.fillStyle = '#333'; ctx.fillRect(4, -10, L2 - 6, 20); });
    // carriage and wheels
    ctx.fillStyle = '#6a4626'; ctx.fillRect(5, -11, L2 * 0.55, 22);
    ctx.fillStyle = '#3c2814';
    for (const wx of [10, L2 * 0.5]) for (const sy of [-1, 1]) ctx.fillRect(wx - 4, sy * 12 - 2, 8, 4);
    // the barrel: black iron, a ring at the muzzle
    const g = ctx.createLinearGradient(0, -8, 0, 8); g.addColorStop(0, '#5c6064'); g.addColorStop(0.35, '#2a2c2e'); g.addColorStop(1, '#0e0f10');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(2, -8.5); ctx.lineTo(L2 - 6, -6); ctx.lineTo(L2 - 6, 6); ctx.lineTo(2, 8.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a3d40'; ctx.fillRect(L2 - 8, -7.5, 5, 15);
    ctx.fillStyle = '#060606'; ctx.beginPath(); ctx.arc(L2 - 3, 0, 4.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#202224'; ctx.beginPath(); ctx.arc(0, 0, 8.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#030303'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function trainTrack(ctx, m) {
    const rx = m.rx || 80, ry = m.ry || 50;
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.ellipse(m.x + 1, m.y + 1.5, rx, ry, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#c89a60'; ctx.lineWidth = 10; ctx.beginPath(); ctx.ellipse(m.x, m.y, rx, ry, 0, 0, TAU); ctx.stroke();
    const n = Math.round((rx + ry) * Math.PI / 6);
    ctx.strokeStyle = '#a07644'; ctx.lineWidth = 1.2;
    for (let k = 0; k < n; k++) { const t = k / n * TAU, x = m.x + rx * Math.cos(t), y = m.y + ry * Math.sin(t), tx = -rx * Math.sin(t), ty = ry * Math.cos(t), l = Math.hypot(tx, ty), nx = ty / l, ny = -tx / l; ctx.beginPath(); ctx.moveTo(x - nx * 5, y - ny * 5); ctx.lineTo(x + nx * 5, y + ny * 5); ctx.stroke(); }
    ctx.strokeStyle = '#8a9096'; ctx.lineWidth = 0.9;
    for (const d of [-3.2, 3.2]) { ctx.beginPath(); ctx.ellipse(m.x, m.y, rx + d, ry + d, 0, 0, TAU); ctx.stroke(); }
  }
  function treasure(ctx, x, y, R, so, res) {
    const w = 26, h = 17, a = (R() - 0.5) * 0.8;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    withShadow(ctx, so(16), 7 * res, 0.5, () => { ctx.fillStyle = '#333'; ctx.fillRect(-w / 2, -h / 2, w, h); });
    ctx.fillStyle = '#7a4a24'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5a3418'; for (let k = 1; k < 4; k++) ctx.fillRect(-w / 2, -h / 2 + k * h / 4 - 0.4, w, 0.8);
    ctx.fillStyle = '#d8a83a'; ctx.fillRect(-w / 2, -h / 2, 2.2, h); ctx.fillRect(w / 2 - 2.2, -h / 2, 2.2, h); ctx.fillRect(-2, -h / 2, 4, h);
    ctx.fillStyle = '#f4d46a'; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(w / 2 + 3 + R() * 8, -h / 2 + R() * h, 1.6, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function ropeCoil(ctx, x, y, R, so, res) {
    const r = 8 + R() * 3;
    withShadow(ctx, so(4), 4 * res, 0.4, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    ctx.strokeStyle = '#c8a874'; ctx.lineWidth = 1.6;
    for (let rr = r; rr > 1.5; rr -= 1.9) { ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(90,64,30,0.6)'; ctx.lineWidth = 0.4;
    for (let rr = r; rr > 1.5; rr -= 1.9) { ctx.beginPath(); ctx.arc(x, y, rr - 0.8, 0, TAU); ctx.stroke(); }
  }
  function toyBlock(ctx, x, y, R, so, res) {
    const s2 = 9 + R() * 4, a = R() * TAU, COL = ['#d8483a', '#f0b030', '#4a86cc', '#5cae5c', '#9a5ac0'], c = COL[Math.floor(R() * COL.length)];
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    withShadow(ctx, so(s2), 5 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.fillRect(-s2 / 2, -s2 / 2, s2, s2); });
    ctx.fillStyle = c; ctx.fillRect(-s2 / 2, -s2 / 2, s2, s2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `700 ${s2 * 0.62}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ABCDEFGHKMPRST'[Math.floor(R() * 14)], 0, s2 * 0.04);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.6; ctx.strokeRect(-s2 / 2 + 0.5, -s2 / 2 + 0.5, s2 - 1, s2 - 1);
    ctx.restore();
  }
  function toyBall(ctx, x, y, R, so, res) {
    const r = 10 + R() * 6;
    withShadow(ctx, so(r * 1.5), 6 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const C = ['#d8483a', '#f4f0e4', '#4a86cc', '#f0b030'];
    for (let k = 0; k < 4; k++) { ctx.fillStyle = C[k]; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, k * TAU / 4 + 0.4, (k + 1) * TAU / 4 + 0.4); ctx.closePath(); ctx.fill(); }
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function crayon(ctx, x, y, R, so, res) {
    const a = R() * TAU, L2 = 18, COL = ['#d8483a', '#3a78c8', '#e8c030', '#4aa050', '#8a4ab8', '#e07a30'], c = COL[Math.floor(R() * COL.length)];
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    withShadow(ctx, so(2), 3 * res, 0.4, () => { ctx.fillStyle = '#333'; ctx.fillRect(-L2 / 2, -1.5, L2, 3); });
    ctx.fillStyle = c; ctx.fillRect(-L2 / 2, -1.5, L2 - 3, 3); ctx.beginPath(); ctx.moveTo(L2 / 2 - 3, -1.5); ctx.lineTo(L2 / 2, 0); ctx.lineTo(L2 / 2 - 3, 1.5); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-L2 / 2 + 3, -1.5, 6, 3);
    ctx.restore();
  }
  function pumpkin(ctx, x, y, R, so, res) {
    const r = 7 + R() * 5;
    withShadow(ctx, so(r), 5 * res, 0.45, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r); g.addColorStop(0, '#f4a040'); g.addColorStop(1, '#b4521a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,50,10,0.5)'; ctx.lineWidth = 0.5;
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2); ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); ctx.stroke(); }
    ctx.fillStyle = '#5a6a2a'; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, TAU); ctx.fill();
  }
  function mushrooms(ctx, x, y, R, so, res) {
    for (let k = 0; k < 4; k++) {
      const mx = x + (R() - 0.5) * 14, my = y + (R() - 0.5) * 14, r = 2 + R() * 2.4;
      withShadow(ctx, so(4), 3 * res, 0.4, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(mx, my, r, 0, TAU); ctx.fill(); });
      const g = ctx.createRadialGradient(mx - r * 0.3, my - r * 0.3, 0, mx, my, r); g.addColorStop(0, '#e8d0a8'); g.addColorStop(1, '#9a6a3a');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, r, 0, TAU); ctx.fill();
    }
  }
  function seaFan(ctx, x, y, R, so, res) {
    const r = 14 + R() * 14, c = R() < 0.5 ? [196, 80, 110] : R() < 0.5 ? [220, 150, 70] : [150, 96, 190];
    ctx.save(); ctx.lineCap = 'round';
    const grow = (px, py, a, len, w, d) => {
      const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
      ctx.strokeStyle = `rgb(${c.map(v => Math.round(v * (0.7 + d * 0.08))).join(',')})`; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ex, ey); ctx.stroke();
      if (d < 4) for (const da of [-0.5, 0.45]) grow(ex, ey, a + da + (R() - 0.5) * 0.3, len * 0.68, w * 0.7, d + 1);
    };
    withShadow(ctx, so(8), 4 * res, 0.35, () => { for (let k = 0; k < 5; k++) grow(x, y, k / 5 * TAU + R(), r * 0.45, 2.6, 0); });
    ctx.restore();
  }
  function anemone(ctx, x, y, R, so, res) {
    const r = 6 + R() * 5, hue = R() < 0.5 ? '#e87a9a' : '#9ad06a';
    ctx.strokeStyle = hue; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    for (let k = 0; k < 18; k++) { const a = k / 18 * TAU + R() * 0.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 0.4) * r * 0.6, y + Math.sin(a + 0.4) * r * 0.6, x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.stroke(); }
    ctx.fillStyle = '#f4e6c8'; ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, TAU); ctx.fill();
  }
  function starfish(ctx, x, y, R) {
    const r = 4 + R() * 3, a0 = R() * TAU;
    ctx.fillStyle = R() < 0.5 ? '#e0703a' : '#d8485a'; ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = a0 + k * Math.PI / 5, rr = k & 1 ? r * 0.38 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }

  function drawMoverBase(ctx, m, T, so, res, themeId) {
    if (m.type === 'train') { trainTrack(ctx, m); return; }
    if (m.type === 'turnstile' || m.type === 'spinner') {
      // worn ring where the arms sweep
      ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(m.x, m.y, (m.len || 25) * 0.85, 0, TAU); ctx.stroke();
    } else if ((m.type === 'gate' || m.type === 'slider') && (m.look === 'ducks' || m.look === 'canoe' || m.look === 'crab')) {
      // ducks, canoes and crabs need no slot
    } else if ((m.type === 'gate' || m.type === 'slider') && m.look === 'sled') {
      // runner tracks pressed into the snow
      const w = m.w || 24, h = m.h || 7, dx = m.dx || 0, dy = m.dy || 0, long = w >= h;
      ctx.strokeStyle = 'rgba(120,140,170,0.35)'; ctx.lineWidth = 1.2;
      for (const off of [-1, 1]) {
        const ox = long ? 0 : off * (w / 2 - 1.2), oy = long ? off * (h / 2 - 1.2) : 0;
        ctx.beginPath(); ctx.moveTo(m.x - dx - (long ? w / 2 : 0) + ox, m.y - dy - (long ? 0 : h / 2) + oy); ctx.lineTo(m.x + dx + (long ? w / 2 : 0) + ox, m.y + dy + (long ? 0 : h / 2) + oy); ctx.stroke();
      }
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
  /* ---------- update 4 scenery ---------- */
  // a karst islet in the lagoon: undercut at the waterline, pale limestone, a hat of jungle on top
  function karstIslet(ctx, x, y, r, R, so, res) {
    const pts = [];
    for (let k = 0; k < 11; k++) { const a = k / 11 * TAU, q = r * (0.8 + R() * 0.35); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86]); }
    const path = new Path2D(); pts.forEach(([px, py], i) => (i ? path.lineTo(px, py) : path.moveTo(px, py))); path.closePath();
    ctx.save();
    ctx.fillStyle = 'rgba(6,60,72,0.45)'; ctx.translate(-so(10).x * 0.6, -so(10).y * 0.6); ctx.scale(1, 1); ctx.fill(path); ctx.restore();
    withShadow(ctx, so(30), 12 * res, 0.45, () => { ctx.fillStyle = '#b8b2a0'; ctx.fill(path); });
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r * 1.1);
    g.addColorStop(0, '#d6d0be'); g.addColorStop(1, '#8a8474'); ctx.fillStyle = g; ctx.fill(path);
    oak(ctx, { x: x - r * 0.06, y: y - r * 0.08, r: r * 0.78, s: R() }, so, res, JUNGLE[Math.floor(R() * JUNGLE.length)]);
  }
  // a small floating island seen from above, its shadow far below on the clouds
  function skyIslet(ctx, x, y, r, R, so, res) {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, q = r * (0.78 + R() * 0.32); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
    const path = new Path2D(); pts.forEach(([px, py], i) => (i ? path.lineTo(px, py) : path.moveTo(px, py))); path.closePath();
    withShadow(ctx, so(120), 26 * res, 0.25, () => { ctx.fillStyle = '#7a6a58'; ctx.fill(path); });
    ctx.fillStyle = '#7a6a58'; ctx.fill(path);
    ctx.save(); ctx.translate(x, y); ctx.scale(0.86, 0.86); ctx.translate(-x - r * 0.05, -y - r * 0.06);
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, '#8fc462'); g.addColorStop(1, '#4e8a36'); ctx.fillStyle = g; ctx.fill(path); ctx.restore();
    if (r > 24) oak(ctx, { x: x + r * 0.1, y: y - r * 0.05, r: r * 0.36, s: R() }, so, res);
  }
  // broken temple stones half lost in the ferns
  function ruin(ctx, x, y, r, R, so, res) {
    const n = 2 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const a = R() * TAU, w = r * (0.5 + R() * 0.5), h = r * (0.3 + R() * 0.3), cx = x + Math.cos(a) * r * 0.4, cy = y + Math.sin(a) * r * 0.4, rot = R() * Math.PI;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
      withShadow(ctx, so(10), 4 * res, 0.45, () => { ctx.fillStyle = '#6a6452'; ctx.fillRect(-w / 2, -h / 2, w, h); });
      const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); g.addColorStop(0, '#aaa286'); g.addColorStop(1, '#5c5746');
      ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = 'rgba(70,110,50,0.55)'; ctx.fillRect(-w / 2, h * 0.1, w, h * 0.4);
      ctx.restore();
    }
  }
  // the stone serpent head a temple water jet spurts from
  function serpentHead(ctx, z, so, res) {
    const src = z.src || z, d = src.dir || [1, 0], l = Math.hypot(d[0], d[1]) || 1, dx = d[0] / l, dy = d[1] / l;
    let s0 = Infinity, w0 = Infinity, w1 = -Infinity;
    for (const [px, py] of z.poly) { s0 = Math.min(s0, px * dx + py * dy); const w = -px * dy + py * dx; w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
    const wm = (w0 + w1) / 2, hx = dx * (s0 - 5) - dy * wm, hy = dy * (s0 - 5) + dx * wm, r = 9;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(dy, dx));
    withShadow(ctx, so(12), 5 * res, 0.5, () => { ctx.fillStyle = '#444'; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.2, r * 0.85, 0, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.2);
    g.addColorStop(0, '#a8b08a'); g.addColorStop(1, '#4e5640'); ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.2, r * 0.85, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,46,30,0.5)'; ctx.lineWidth = 0.5;
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(-r * 0.3 + k * 2.2, 0, r * 0.5, -1, 1); ctx.stroke(); }
    ctx.fillStyle = '#1a1a12'; ctx.beginPath(); ctx.ellipse(r * 1.05, 0, r * 0.22, r * 0.3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d8c060'; ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.45, 1.1, 0, TAU); ctx.arc(r * 0.35, r * 0.45, 1.1, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawDecor(ctx, L, T, themeId, FB, rect, res, so, zones) {
    const d = L.decor || {};
    const R = rng((d.seed || 7) * 7919 + (L.index || 0) * 131);
    const clear = (x, y, r) => samp(FB, x, y) < -(r + (L.kind === 'mini' ? T.railW + 8 : 14)) && !zones.some(Z => (Z.type === 'water' || Z.type === 'gap') && samp(Z.F, x, y) > -r);
    const n = d.trees ?? T.trees;
    const items = [];
    // things that belong to each place go down first, set clear of the course; the trees then keep out of their way
    const place = (count, r, draw) => {
      for (let i = 0, k = 0; i < 300 && k < count; i++) {
        const x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
        if (!clear(x, y, r) || items.some(t => Math.hypot(t.x - x, t.y - y) < t.r + r + 10)) continue;
        draw(x, y, R); items.push({ x, y, r, deco: true }); k++;
      }
    };
    if (themeId === 'bali') place(d.shrines ?? 2, 22, (x, y, Rr) => shrine(ctx, x, y, Rr, so, res));
    if (themeId === 'kyoto') place(d.lanterns ?? 3, 12, (x, y, Rr) => lantern(ctx, x, y, Rr, so, res));
    if (themeId === 'winter') place(d.houses ?? 2, 46, (x, y, Rr) => house(ctx, x, y, Rr, so, res));
    if (themeId === 'city') {
      place(d.tanks ?? 1, 34, (x, y, Rr) => waterTank(ctx, x, y, Rr, so, res));
      place(d.signs ?? 3, 24, (x, y, Rr) => neonSign(ctx, x, y, Rr, so, res));
      place(d.vents ?? 5, 7, (x, y, Rr) => ventCap(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'manor') {
      place(d.chairs ?? 2, 26, (x, y, Rr) => armchair(ctx, x, y, Rr, so, res));
      place(d.tables ?? 3, 14, (x, y, Rr) => candleTable(ctx, x, y, Rr, so, res));
      place(d.clocks ?? 1, 18, (x, y, Rr) => grandClock(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'moon') {
      place(d.craters ?? 5, 44, (x, y, Rr) => crater(ctx, x, y, Rr, so, res));
      place(d.panels ?? 2, 40, (x, y, Rr) => solarPanels(ctx, x, y, Rr, so, res));
      place(d.dishes ?? 1, 22, (x, y, Rr) => dish(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'tropical') {
      place(d.umbrellas ?? 2, 24, (x, y, Rr) => umbrella(ctx, x, y, Rr, so, res));
      place(d.shells ?? 12, 3, (x, y, Rr) => shell(ctx, x, y, Rr));
    }
    if (themeId === 'rajaampat') {
      for (let k = 0, i = 0; i < 300 && k < (d.karsts ?? 5); i++) {
        const r = 34 + R() * 30, x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
        if (!clear(x, y, r) || items.some(t => Math.hypot(t.x - x, t.y - y) < t.r + r + 10)) continue;
        karstIslet(ctx, x, y, r, R, so, res); items.push({ x, y, r, deco: true }); k++;
      }
    }
    if (themeId === 'sky') {
      for (let k = 0, i = 0; i < 300 && k < (d.islets ?? 4); i++) {
        const r = 16 + R() * 26, x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
        if (!clear(x, y, r) || items.some(t => Math.hypot(t.x - x, t.y - y) < t.r + r + 30)) continue;
        if (zones.some(Z => Z.type === 'land' && samp(Z.F, x, y) > -(r + 40))) continue;
        skyIslet(ctx, x, y, r, R, so, res); items.push({ x, y, r, deco: true }); k++;
      }
    }
    if (themeId === 'jungle') place(d.ruins ?? 3, 18, (x, y, Rr) => ruin(ctx, x, y, 18, Rr, so, res));
    if (themeId === 'pirate') {
      // rocky islets with a palm or two, and barrels and a chest bobbing in the water round the ship
      for (let k = 0, i = 0; i < 300 && k < (d.isles ?? 2); i++) {
        const r = 30 + R() * 24, x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
        if (!clear(x, y, r) || items.some(t => Math.hypot(t.x - x, t.y - y) < t.r + r + 10)) continue;
        karstIslet(ctx, x, y, r, R, so, res); items.push({ x, y, r, deco: true }); k++;
      }
      place(d.barrels ?? 5, 10, (x, y, Rr) => barrelTop(ctx, x, y, 8 + Rr() * 3, so, res));
      place(d.chests ?? 1, 22, (x, y, Rr) => treasure(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'toyroom') {
      place(d.blocks ?? 9, 9, (x, y, Rr) => toyBlock(ctx, x, y, Rr, so, res));
      place(d.balls ?? 1, 16, (x, y, Rr) => toyBall(ctx, x, y, Rr, so, res));
      place(d.crayons ?? 6, 9, (x, y, Rr) => crayon(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'autumn') {
      place(d.pumpkins ?? 2, 12, (x, y, Rr) => pumpkin(ctx, x, y, Rr, so, res));
      place(d.mushrooms ?? 3, 10, (x, y, Rr) => mushrooms(ctx, x, y, Rr, so, res));
    }
    if (themeId === 'reef') {
      place(d.fans ?? 7, 22, (x, y, Rr) => seaFan(ctx, x, y, Rr, so, res));
      place(d.corals ?? 5, 14, (x, y, Rr) => brainCoral(ctx, x, y, 8 + Rr() * 6, so, res));
      place(d.anemones ?? 5, 9, (x, y, Rr) => anemone(ctx, x, y, Rr, so, res));
      place(d.stars ?? 6, 5, (x, y, Rr) => starfish(ctx, x, y, Rr));
    }
    const nd = items.length;
    for (let i = 0; i < n * 40 && items.length - nd < n; i++) {
      const x = rect.x + R() * rect.w, y = rect.y + R() * rect.h;
      const big = T.tree === 'tuft' ? 6 + R() * 8 : T.tree === 'scrub' ? 10 + R() * 16 : T.tree === 'pine' || T.tree === 'snowpine' ? 30 + R() * 34
        : T.tree === 'palm' ? 36 + R() * 22 : T.tree === 'maple' ? 26 + R() * 26 : T.tree === 'dead' ? 18 + R() * 18 : 34 + R() * 40;
      if (!clear(x, y, big * 0.7)) continue;
      if (items.some(t => Math.hypot(t.x - x, t.y - y) < (t.r + big) * (T.tree === 'tuft' ? 1 : 0.75))) continue;
      items.push({ x, y, r: big, s: R() });
    }
    const trees = items.filter(t => !t.deco).sort((a, b) => a.y - b.y);
    if (T.tree === 'oak') for (const t of trees) oak(ctx, t, so, res);
    else if (T.tree === 'pine') for (const t of trees) pine(ctx, t, so, res);
    else if (T.tree === 'snowpine') for (const t of trees) { pine(ctx, t, so, res); snowOn(ctx, t); }
    else if (T.tree === 'scrub') for (const t of trees) scrub(ctx, t, so, res);
    else if (T.tree === 'tuft') for (const t of trees) tuft(ctx, t);
    else if (T.tree === 'palm') for (const t of trees) palm(ctx, t, so, res);
    else if (T.tree === 'maple') for (const t of trees) oak(ctx, t, so, res, MAPLE[Math.floor(t.s * MAPLE.length)]);
    else if (T.tree === 'dead') for (const t of trees) deadTree(ctx, t, so, res);
    else if (T.tree === 'jungle') for (const t of trees) oak(ctx, t, so, res, JUNGLE[Math.floor(t.s * JUNGLE.length)]);
    // a few boulders in the canyon, the mountains, on the volcano, the moon and the beach
    if (themeId === 'canyon' || themeId === 'alpine' || themeId === 'volcano' || themeId === 'moon' || themeId === 'tropical' || themeId === 'komodo') {
      for (let i = 0, k = 0; i < 200 && k < (themeId === 'tropical' ? 5 : themeId === 'komodo' ? 9 : 14); i++) {
        const x = rect.x + R() * rect.w, y = rect.y + R() * rect.h, r = 5 + R() * 12;
        if (!clear(x, y, r)) continue;
        drawRock(ctx, [x, y, r], T, so, res, themeId); k++;
      }
    }
  }

  const JUNGLE = [
    { base: ['#3f7a34', '#28562a', '#122e16'], hi: 'rgba(200,240,150,0.14)', dot: ['rgba(200,240,160,0.12)', 'rgba(4,20,6,0.22)'], sh: '#0e2210' },
    { base: ['#4c8a3a', '#2e6230', '#14341a'], hi: 'rgba(210,245,160,0.15)', dot: ['rgba(210,245,170,0.12)', 'rgba(4,22,8,0.22)'], sh: '#10261a' },
    { base: ['#5a8e2e', '#3a6626', '#1a3412'], hi: 'rgba(225,245,150,0.15)', dot: ['rgba(225,245,160,0.12)', 'rgba(10,24,4,0.2)'], sh: '#16280e' },
  ];
  const MAPLE = [
    { base: ['#d4602e', '#a43c1c', '#541a0c'], hi: 'rgba(255,206,150,0.18)', dot: ['rgba(255,214,160,0.14)', 'rgba(60,10,4,0.2)'], sh: '#3a1a10' },
    { base: ['#e39436', '#b45c1e', '#5e2a0e'], hi: 'rgba(255,226,150,0.18)', dot: ['rgba(255,232,170,0.14)', 'rgba(60,24,4,0.2)'], sh: '#3c2412' },
    { base: ['#c2442e', '#8e2a1e', '#46120c'], hi: 'rgba(255,190,160,0.16)', dot: ['rgba(255,200,170,0.13)', 'rgba(50,6,4,0.2)'], sh: '#341410' },
    { base: ['#93a040', '#62742a', '#2e3a14'], hi: 'rgba(220,235,150,0.16)', dot: ['rgba(220,235,160,0.13)', 'rgba(10,20,4,0.2)'], sh: '#1e2a10' },
  ];
  function oak(ctx, t, so, res, pal) {
    const R = rng(Math.round(t.x * 31 + t.y * 17));
    const lobes = [], nl = 5 + Math.floor(R() * 4);
    for (let k = 0; k < nl; k++) { const a = R() * TAU, dd = t.r * (0.22 + R() * 0.36); lobes.push([t.x + Math.cos(a) * dd, t.y + Math.sin(a) * dd, t.r * (0.42 + R() * 0.28)]); }
    lobes.push([t.x, t.y, t.r * 0.6]);
    const sil = new Path2D();
    for (const [lx, ly, lr] of lobes) { sil.moveTo(lx + lr, ly); sil.arc(lx, ly, lr, 0, TAU); }
    withShadow(ctx, so(t.r * 0.62), t.r * 0.4 * res, 0.45, () => { ctx.fillStyle = pal ? pal.sh : '#1c3414'; ctx.fill(sil); });
    ctx.save();
    ctx.clip(sil);
    const base = pal ? pal.base : t.s < 0.5 ? ['#62893f', '#3a5f27', '#1c3414'] : ['#748a45', '#465f2b', '#223317'];
    const g = ctx.createRadialGradient(t.x - t.r * 0.45, t.y - t.r * 0.5, t.r * 0.05, t.x, t.y, t.r * 1.25);
    g.addColorStop(0, base[0]); g.addColorStop(0.5, base[1]); g.addColorStop(1, base[2]);
    ctx.fillStyle = g; ctx.fillRect(t.x - t.r * 1.5, t.y - t.r * 1.5, t.r * 3, t.r * 3);
    for (const [lx, ly, lr] of lobes) {
      const hg = ctx.createRadialGradient(lx - lr * 0.4, ly - lr * 0.45, 0, lx - lr * 0.2, ly - lr * 0.25, lr * 0.95);
      hg.addColorStop(0, pal ? pal.hi : 'rgba(190,215,140,0.16)'); hg.addColorStop(1, 'rgba(190,215,140,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, TAU); ctx.fill();
      const sg = ctx.createRadialGradient(lx + lr * 0.35, ly + lr * 0.4, 0, lx + lr * 0.3, ly + lr * 0.35, lr * 0.9);
      sg.addColorStop(0, 'rgba(6,18,4,0.22)'); sg.addColorStop(1, 'rgba(6,18,4,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, TAU); ctx.fill();
    }
    for (let k = 0; k < 260; k++) {
      const a = R() * TAU, dd = Math.sqrt(R()) * t.r * 1.05, dx = t.x + Math.cos(a) * dd, dy = t.y + Math.sin(a) * dd;
      const l = ((dx - t.x) * -0.63 + (dy - t.y) * -0.77) / t.r + (R() - 0.5) * 0.9;
      ctx.fillStyle = pal ? (l > 0.1 ? pal.dot[0] : pal.dot[1]) : l > 0.1 ? 'rgba(200,225,150,0.13)' : 'rgba(5,16,3,0.2)';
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

  // snow lying on the sunny side of a pine
  function snowOn(ctx, t) {
    const R = rng(Math.round(t.x * 5 + t.y * 3));
    for (let k = 0; k < 16; k++) {
      const a = Math.PI * 1.25 + (R() - 0.5) * 2.2, d = t.r * (0.15 + R() * 0.65);
      ctx.fillStyle = `rgba(242,246,252,${0.55 + R() * 0.35})`;
      ctx.beginPath(); ctx.ellipse(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, t.r * (0.06 + R() * 0.08), t.r * (0.04 + R() * 0.05), a, 0, TAU); ctx.fill();
    }
  }

  // a coconut palm from above: long fronds from a crown, cast far because palms are tall
  function palm(ctx, t, so, res) {
    const R = rng(Math.round(t.x * 19 + t.y * 13));
    const n = 9 + Math.floor(R() * 4), rot = R() * TAU, shapes = [];
    for (let k = 0; k < n; k++) {
      const a = rot + k / n * TAU + (R() - 0.5) * 0.3, len = t.r * (0.78 + R() * 0.3), bend = (R() - 0.5) * 0.6, w = t.r * (0.13 + R() * 0.05);
      const ca = Math.cos(a), sa = Math.sin(a), tx = t.x + Math.cos(a + bend) * len, ty = t.y + Math.sin(a + bend) * len;
      const mx = t.x + ca * len * 0.55, my = t.y + sa * len * 0.55, nx = -sa * w, ny = ca * w;
      const p = new Path2D();
      p.moveTo(t.x, t.y); p.quadraticCurveTo(mx + nx, my + ny, tx, ty); p.quadraticCurveTo(mx - nx, my - ny, t.x, t.y);
      shapes.push({ p, tx, ty, mx, my, nx, ny });
    }
    const all = new Path2D(); for (const s of shapes) all.addPath(s.p);
    withShadow(ctx, so(t.r * 1.6), t.r * 0.12 * res, 0.4, () => { ctx.fillStyle = '#1e3814'; ctx.fill(all); });
    for (const s of shapes) {
      const g = ctx.createLinearGradient(t.x, t.y, s.tx, s.ty);
      g.addColorStop(0, '#3e6424'); g.addColorStop(0.6, '#6a9638'); g.addColorStop(1, '#8cb052');
      ctx.fillStyle = g; ctx.fill(s.p);
      ctx.strokeStyle = 'rgba(16,34,8,0.4)'; ctx.lineWidth = 0.45;
      for (let q = 0.2; q < 0.95; q += 0.12) {   // leaflets
        const px = t.x + (s.tx - t.x) * q, py = t.y + (s.ty - t.y) * q, f = Math.sin(q * Math.PI) * 0.9;
        ctx.beginPath(); ctx.moveTo(px + s.nx * f, py + s.ny * f); ctx.lineTo(px - s.nx * f, py - s.ny * f); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(214,214,140,0.35)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.quadraticCurveTo(s.mx, s.my, s.tx, s.ty); ctx.stroke();
    }
    for (let k = 0; k < 4; k++) { const a = R() * TAU; ctx.fillStyle = k ? '#6e5a2a' : '#856e34'; ctx.beginPath(); ctx.arc(t.x + Math.cos(a) * t.r * 0.08, t.y + Math.sin(a) * t.r * 0.08, t.r * 0.055, 0, TAU); ctx.fill(); }
  }

  // a bare, burnt tree
  function deadTree(ctx, t, so, res) {
    const R = rng(Math.round(t.x * 17 + t.y * 23)), segs = [];
    const branch = (x, y, a, len, w, d) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      segs.push([x, y, ex, ey, w]);
      if (d < 3) for (let k = 0; k < 2; k++) branch(ex, ey, a + (k ? 1 : -1) * (0.3 + R() * 0.5), len * (0.55 + R() * 0.2), w * 0.6, d + 1);
    };
    const n = 4 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) branch(t.x, t.y, k / n * TAU + R() * 0.6, t.r * (0.42 + R() * 0.2), 2.4, 0);
    ctx.lineCap = 'round';
    withShadow(ctx, so(t.r * 0.9), 2 * res, 0.5, () => { ctx.strokeStyle = '#2a2420'; for (const [x0, y0, x1, y1, w] of segs) { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); } });
    ctx.strokeStyle = '#5e524a';
    for (const [x0, y0, x1, y1, w] of segs) { ctx.lineWidth = w * 0.7; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    ctx.fillStyle = '#3a302a'; ctx.beginPath(); ctx.arc(t.x, t.y, 3.2, 0, TAU); ctx.fill();
  }

  // a small Balinese stone shrine with a ceremonial umbrella beside it
  function shrine(ctx, x, y, R, so, res) {
    const s = 9 + R() * 4;
    withShadow(ctx, so(24), 6 * res, 0.5, () => { ctx.fillStyle = '#2b2b26'; ctx.fillRect(x - s, y - s, s * 2, s * 2); });
    const tiers = [['#5f6156', 1], ['#74776a', 0.72], ['#8a8c7e', 0.46]];
    for (const [c, f] of tiers) { ctx.fillStyle = c; ctx.fillRect(x - s * f, y - s * f, s * 2 * f, s * 2 * f); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.5; ctx.strokeRect(x - s * f, y - s * f, s * 2 * f, s * 2 * f); }
    ctx.fillStyle = '#c9a646'; ctx.beginPath(); ctx.arc(x, y, s * 0.16, 0, TAU); ctx.fill();
    // umbrella (tedung): white or yellow, scalloped
    const ux = x + s * 1.9, uy = y - s * 0.4, ur = 7 + R() * 2, col = R() < 0.5 ? ['#f3efe2', '#c9c1a4'] : ['#f0cf4a', '#b8921e'];
    withShadow(ctx, so(30), 4 * res, 0.4, () => { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(ux, uy, ur, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(ux - ur * 0.3, uy - ur * 0.3, 0.5, ux, uy, ur);
    g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
    ctx.fillStyle = g; ctx.beginPath();
    for (let k = 0; k <= 24; k++) { const a = k / 24 * TAU, q = ur * (k % 2 ? 0.92 : 1); ctx.lineTo(ux + Math.cos(a) * q, uy + Math.sin(a) * q); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a5a20'; ctx.beginPath(); ctx.arc(ux, uy, 1.1, 0, TAU); ctx.fill();
    // a small offering tray at the foot
    ctx.fillStyle = '#7a9a3a'; ctx.fillRect(x - s * 0.3, y + s * 1.15, 5, 5);
    ctx.fillStyle = '#e8b830'; ctx.beginPath(); ctx.arc(x - s * 0.3 + 2.5, y + s * 1.15 + 2.5, 1.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d8442e'; ctx.beginPath(); ctx.arc(x - s * 0.3 + 1.2, y + s * 1.15 + 1.4, 0.8, 0, TAU); ctx.fill();
  }

  // a stone lantern (toro) from above: a wide roof with a knob on top
  function lantern(ctx, x, y, R, so, res) {
    const r = 8 + R() * 3, rot = R() * 0.3;
    const roof = new Path2D();
    for (let k = 0; k < 6; k++) { const a = rot + k / 6 * TAU; roof.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    roof.closePath();
    withShadow(ctx, so(30), 5 * res, 0.5, () => { ctx.fillStyle = '#2e2d28'; ctx.fill(roof); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r * 1.05);
    g.addColorStop(0, '#c2c0b4'); g.addColorStop(0.6, '#8f8d82'); g.addColorStop(1, '#55534a');
    ctx.fillStyle = g; ctx.fill(roof);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.5;
    for (let k = 0; k < 6; k++) { const a = rot + k / 6 * TAU; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.stroke(); }
    ctx.fillStyle = 'rgba(90,118,60,0.45)'; ctx.beginPath(); ctx.arc(x + r * 0.35, y + r * 0.35, r * 0.35, 0, TAU); ctx.fill();
    ctx.fillStyle = '#a7a597'; ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, TAU); ctx.fill();
  }

  // a village house with snow on its roof and a chimney
  function house(ctx, x, y, R, so, res) {
    const w = 52 + R() * 20, h = 36 + R() * 12, along = R() < 0.5;
    const W = along ? w : h, H = along ? h : w;
    withShadow(ctx, so(70), 10 * res, 0.45, () => { ctx.fillStyle = '#2a2a30'; ctx.fillRect(x - W / 2, y - H / 2, W, H); });
    // two roof slopes: the one facing the sun is brighter
    const wall = ['#8a3b2c', '#6e5a48', '#4e6a7a'][Math.floor(R() * 3)];
    ctx.fillStyle = wall; ctx.fillRect(x - W / 2 - 1, y - H / 2 - 1, W + 2, H + 2);
    if (along) {
      ctx.fillStyle = '#f1f4f9'; ctx.fillRect(x - W / 2, y - H / 2, W, H / 2);
      ctx.fillStyle = '#c6d2e0'; ctx.fillRect(x - W / 2, y, W, H / 2);
      ctx.strokeStyle = 'rgba(80,90,110,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x - W / 2, y); ctx.lineTo(x + W / 2, y); ctx.stroke();
    } else {
      ctx.fillStyle = '#f1f4f9'; ctx.fillRect(x - W / 2, y - H / 2, W / 2, H);
      ctx.fillStyle = '#c6d2e0'; ctx.fillRect(x, y - H / 2, W / 2, H);
      ctx.strokeStyle = 'rgba(80,90,110,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y - H / 2); ctx.lineTo(x, y + H / 2); ctx.stroke();
    }
    // eaves show a little of the roof tiles where the snow slid off
    ctx.fillStyle = 'rgba(60,40,34,0.5)'; ctx.fillRect(x - W / 2, y + H / 2 - 2, W, 2);
    const cx = x + W * (R() - 0.5) * 0.5, cy = y + H * (R() < 0.5 ? -0.25 : 0.25);
    ctx.fillStyle = '#5a4038'; ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
    ctx.fillStyle = '#1c1414'; ctx.fillRect(cx - 2, cy - 2, 4, 4);
  }

  // Strong contour lines for the read view, at half resolution on a clear layer.
  /* ---------- update 3 scenery ---------- */
  // the fan grille on top of an air conditioner
  function drawFan(ctx, pts) {
    const bb = polyBBox(pts), cx = (bb.minx + bb.maxx) / 2, cy = (bb.miny + bb.maxy) / 2, r = Math.min(bb.maxx - bb.minx, bb.maxy - bb.miny) * 0.36;
    if (r < 4) return;
    ctx.fillStyle = '#1f2326'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a6064';
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * TAU + 0.4;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r * 0.9, a, a + 0.62); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(200,206,210,0.55)'; ctx.lineWidth = 0.45;
    for (let k = 1; k <= 4; k++) { ctx.beginPath(); ctx.arc(cx, cy, r * k / 4, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
    ctx.fillStyle = '#9aa0a4'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.16, 0, TAU); ctx.fill();
  }
  // a rope bridge: ropes along both sides, tied to posts at the ends
  function drawRopes(ctx, poly, so, res, vine) {
    const bb = polyBBox(poly), long = (bb.maxy - bb.miny) > (bb.maxx - bb.minx);
    const sides = long ? [[[bb.minx, bb.miny], [bb.minx, bb.maxy]], [[bb.maxx, bb.miny], [bb.maxx, bb.maxy]]] : [[[bb.minx, bb.miny], [bb.maxx, bb.miny]], [[bb.minx, bb.maxy], [bb.maxx, bb.maxy]]];
    for (const [a, b] of sides) {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(a[0] + so(6).x / res, a[1] + so(6).y / res); ctx.lineTo(b[0] + so(6).x / res, b[1] + so(6).y / res); ctx.stroke();
      ctx.strokeStyle = vine ? '#4f6a2a' : '#c9b07a'; ctx.lineWidth = vine ? 1.6 : 1.3;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      if (vine) {   // leaves along the vine
        const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7));
        for (let k = 1; k < n; k++) {
          const f = k / n, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, ang = hash(k, x | 0) * TAU;
          ctx.fillStyle = k % 2 ? '#5f8a32' : '#3f6424';
          ctx.beginPath(); ctx.ellipse(x + Math.cos(ang) * 1.6, y + Math.sin(ang) * 1.6, 2.2, 1.1, ang, 0, TAU); ctx.fill();
        }
      }
      for (const p of [a, b]) {
        withShadow(ctx, so(14), 4 * res, 0.45, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, TAU); ctx.fill(); });
        ctx.fillStyle = '#7a5a36'; ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, TAU); ctx.fill();
        ctx.fillStyle = '#a88452'; ctx.beginPath(); ctx.arc(p[0] - 0.6, p[1] - 0.6, 1.5, 0, TAU); ctx.fill();
      }
    }
  }
  function waterTank(ctx, x, y, R, so, res) {
    const r = 26 + R() * 10;
    withShadow(ctx, so(60), 10 * res, 0.55, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, '#8a6a4c'); g.addColorStop(0.7, '#5e4430'); g.addColorStop(1, '#30221a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,12,0.55)'; ctx.lineWidth = 0.6;
    for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.stroke(); }
    ctx.strokeStyle = '#2a2a2c'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, r * 0.96, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#3a3a3c'; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
  }
  const NEON = [[255, 64, 160], [40, 224, 255], [255, 176, 48], [150, 90, 255]];
  function neonSign(ctx, x, y, R, so, res) {
    const c = NEON[Math.floor(R() * NEON.length)], w = 34 + R() * 18, h = 7, a = Math.floor(R() * 2) * Math.PI / 2;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    withShadow(ctx, so(30), 6 * res, 0.5, () => { ctx.fillStyle = '#111'; ctx.fillRect(-w / 2, -h / 2, w, h); });
    ctx.fillStyle = '#2a2c30'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = `rgb(${c.join(',')})`; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w / 2 + 3, 0); for (let u = -w / 2 + 3; u < w / 2 - 3; u += 4) ctx.lineTo(u + 2, (Math.floor(u) & 4) ? -1.6 : 1.6); ctx.stroke();
    ctx.restore();
    LIGHTS.push({ x, y, r: 80 + R() * 30, c, a: 0.42 });
  }
  function ventCap(ctx, x, y, R, so, res) {
    const r = 4 + R() * 3;
    withShadow(ctx, so(10), 3 * res, 0.5, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0.3, x, y, r);
    g.addColorStop(0, '#c8ccd0'); g.addColorStop(1, '#4c5054');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function armchair(ctx, x, y, R, so, res) {
    const a = R() * TAU, w = 34, h = 32;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    withShadow(ctx, so(34), 8 * res, 0.55, () => { ctx.fillStyle = '#111'; ctx.fillRect(-w / 2, -h / 2, w, h); });
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#8a2a30'); g.addColorStop(1, '#3e0e14');
    ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5c1820'; ctx.fillRect(-w / 2, -h / 2, w, 9); ctx.fillRect(-w / 2, -h / 2, 6, h); ctx.fillRect(w / 2 - 6, -h / 2, 6, h);
    ctx.fillStyle = 'rgba(255,220,200,0.12)'; ctx.fillRect(-w / 2 + 7, -h / 2 + 10, w - 14, h - 12);
    ctx.restore();
  }
  function candleTable(ctx, x, y, R, so, res) {
    const r = 11 + R() * 3;
    withShadow(ctx, so(26), 6 * res, 0.5, () => { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, '#7a4a30'); g.addColorStop(1, '#2e1a10');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd77a'; ctx.beginPath(); ctx.arc(x, y, 1, 0, TAU); ctx.fill();
    LIGHTS.push({ x, y, r: 60, c: [255, 160, 70], a: 0.32 });
  }
  function grandClock(ctx, x, y, R, so, res) {
    const w = 18, h = 12;
    withShadow(ctx, so(60), 8 * res, 0.55, () => { ctx.fillStyle = '#111'; ctx.fillRect(x - w / 2, y - h / 2, w, h); });
    const g = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
    g.addColorStop(0, '#6a3a22'); g.addColorStop(1, '#2a160c');
    ctx.fillStyle = g; ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.strokeStyle = '#b08a3c'; ctx.lineWidth = 0.6; ctx.strokeRect(x - w / 2 + 1.5, y - h / 2 + 1.5, w - 3, h - 3);
  }
  function crater(ctx, x, y, R, so, res) {
    const r = 18 + R() * 30, sx = -so(1).x / res, sy = -so(1).y / res, sl = Math.hypot(sx, sy) || 1;
    const ux = sx / sl, uy = sy / sl;    // towards the sun: the inside of the bowl on that side is in shadow
    const g = ctx.createRadialGradient(x + ux * r * 0.3, y + uy * r * 0.3, r * 0.15, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.7, 'rgba(0,0,0,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    const away = Math.atan2(-uy, -ux), toward = Math.atan2(uy, ux);
    ctx.strokeStyle = 'rgba(236,236,228,0.42)'; ctx.lineWidth = r * 0.12;     // the far wall catches the light
    ctx.beginPath(); ctx.arc(x, y, r * 0.9, away - 1.2, away + 1.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(236,236,228,0.22)'; ctx.lineWidth = r * 0.08;     // the rim's outer slope facing the sun
    ctx.beginPath(); ctx.arc(x, y, r * 1.06, toward - 1, toward + 1); ctx.stroke();
  }
  function solarPanels(ctx, x, y, R, so, res) {
    const n = 2 + Math.floor(R() * 2), w = 22, h = 34, gap = 4, a = Math.floor(R() * 2) * Math.PI / 2;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    for (let i = 0; i < n; i++) {
      const px = -((n * (w + gap)) / 2) + i * (w + gap);
      withShadow(ctx, so(20), 4 * res, 0.6, () => { ctx.fillStyle = '#111'; ctx.fillRect(px, -h / 2, w, h); });
      const g = ctx.createLinearGradient(px, -h / 2, px + w, h / 2);
      g.addColorStop(0, '#3a5a9a'); g.addColorStop(0.5, '#1c2e5a'); g.addColorStop(1, '#101a36');
      ctx.fillStyle = g; ctx.fillRect(px, -h / 2, w, h);
      ctx.strokeStyle = 'rgba(200,210,230,0.35)'; ctx.lineWidth = 0.4;
      for (let u = px + w / 4; u < px + w; u += w / 4) { ctx.beginPath(); ctx.moveTo(u, -h / 2); ctx.lineTo(u, h / 2); ctx.stroke(); }
      for (let v = -h / 2 + h / 6; v < h / 2; v += h / 6) { ctx.beginPath(); ctx.moveTo(px, v); ctx.lineTo(px + w, v); ctx.stroke(); }
      ctx.strokeStyle = '#c8ccd0'; ctx.lineWidth = 0.8; ctx.strokeRect(px, -h / 2, w, h);
    }
    ctx.restore();
  }
  function dish(ctx, x, y, R, so, res) {
    const r = 16 + R() * 6;
    withShadow(ctx, so(40), 6 * res, 0.6, () => { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    const g = ctx.createRadialGradient(x + r * 0.3, y + r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#cfd3d6'); g.addColorStop(1, '#7c8084');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8a8e92'; ctx.lineWidth = 0.8;
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); ctx.lineTo(x, y); ctx.stroke(); }
    ctx.fillStyle = '#555a5e'; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
  }
  const SHADE = [[214, 72, 56], [46, 130, 170], [236, 184, 60], [70, 150, 110]];
  function umbrella(ctx, x, y, R, so, res) {
    const r = 22 + R() * 6, c = SHADE[Math.floor(R() * SHADE.length)], rot = R();
    withShadow(ctx, so(70), 10 * res, 0.45, () => { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    for (let k = 0; k < 8; k++) {
      const a0 = (k / 8 + rot) * TAU, a1 = ((k + 1) / 8 + rot) * TAU;
      ctx.fillStyle = k & 1 ? '#f4efe4' : `rgb(${c.join(',')})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r); ctx.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r); ctx.closePath(); ctx.fill();
    }
    const hl = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
    hl.addColorStop(0, 'rgba(255,255,255,0.25)'); hl.addColorStop(1, 'rgba(0,0,0,0.15)');
    ctx.fillStyle = hl; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a4630'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill();
  }
  function shell(ctx, x, y, R) {
    const star = R() < 0.3, a = R() * TAU;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    if (star) {
      ctx.fillStyle = '#e07a4a'; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const rr = k & 1 ? 1.4 : 4, aa = k / 10 * TAU; ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#f2e6d6'; ctx.beginPath(); ctx.ellipse(0, 0, 2.6, 2, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(150,120,90,0.6)'; ctx.lineWidth = 0.3;
      for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(0, 1.8); ctx.lineTo(k * 1.1, -1.8); ctx.stroke(); }
    }
    ctx.restore();
  }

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

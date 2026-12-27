/*
 * Mini Golf, holes.js
 *
 * Builds a playable hole from a short description. All sizes in centimetres,
 * x to the right, y down. Put the tee near the bottom and the cup near the top.
 *
 * Hole fields
 *   name, par, hint            par is checked by tools/check-holes.js
 *   kind: 'mini' | 'green'     mini golf lane with rails, or an open putting green
 *   lane: { pts, w }           mini: centre line (smooth curve through pts) and full width
 *                              (one number, or one width per point)
 *   greens: [shape]            green: the putting surface; a collar is added around it, rough beyond
 *   fence: [[x,y]...]          green: outer limit (default: a rounded box around everything)
 *   tee, cup: [x, y]
 *   terrain: [feature]         heights in cm, see FEATURES below
 *   zones: [{ type, shape }]   sand, water, bridge, belt, plank, tide, rough, collar, green, mud, rock,
 *                              gravel (rake: { dir } or { center }), snow, ice, obsidian, ash, moss,
 *                              flow (running water channel, v: [vx, vy]), lava (costs a stroke like water),
 *                              vent (circle; period, on, phase, push: a steam vent on the course clock),
 *                              tide with look 'lava' (a lava surge; dry: what it leaves when it pulls back)
 *                              gap (a drop: costs a stroke like water), land (kind: solid ground over a gap or water),
 *                              gust (dir; period, on, phase, push, rise, fall, look wind or jet: pushes a rolling ball only),
 *                              savanna, cloud, temple (update 4 surfaces)
 *   walls: [{ shape, look }]   solid blocks inside the course (look: stone, hedge, wood, rock, snow, bamboo, basalt, shrine)
 *   logs: [{ a, b, r, look }]  round logs and pipes lying on the ground (capsules)
 *   posts: [[x, y, r]]         rubber bumper posts
 *   rocks: [[x, y, r]]         round rocks (deader bounce)
 *   movers: [...]              turnstile, gate, spinner, slider, blade (see physics.js)
 *   pipes: [{ a, b, dir, r, look }]  drain pipes: in at a (catch radius r), out at b heading dir (degrees); look 'bamboo'
 *   decoys, groove, wander     optional Goofy settings (worked out automatically if missing)
 *   decor: { trees, seed, ... } scenery around the hole
 *
 * Shapes: { blob: [cx, cy, rx, ry, rot?, wob?, seed?] } | { rect: [x, y, w, h, r?] } |
 *         { circle: [x, y, r] } | { poly: [[x,y]...] } | { lane: { pts, w } } | { band: {...} }
 */
'use strict';

const MG = (() => { const R = typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : global; return (R.MG = R.MG || {}); })();

(() => {
  const r2 = v => Math.round(v * 100) / 100;
  const TAU = Math.PI * 2;
  const sm = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  /* ---------- curves ---------- */
  // Catmull-Rom through ctrl points, resampled every `spacing` cm. Returns { pts, S, total, T (normalised param per point) }.
  function denseCurve(ctrl, spacing = 3) {
    if (ctrl.length === 2) ctrl = [ctrl[0], [(ctrl[0][0] + ctrl[1][0]) / 2, (ctrl[0][1] + ctrl[1][1]) / 2], ctrl[1]];
    const fine = [], fineU = [];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
      const steps = Math.max(8, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.8));
      for (let j = 0; j < steps; j++) {
        const t = j / steps, t2 = t * t, t3 = t2 * t;
        const q = [0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
        fine.push(q); fineU.push(i + t);
      }
    }
    fine.push(ctrl[ctrl.length - 1].slice()); fineU.push(ctrl.length - 1);
    const pts = [fine[0]], S = [0], U = [0];
    let acc = 0, tot = 0;
    for (let i = 1; i < fine.length; i++) {
      const d = Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
      acc += d; tot += d;
      if (acc >= spacing || i === fine.length - 1) { pts.push(fine[i]); S.push(tot); U.push(fineU[i]); acc = 0; }
    }
    return { pts, S, U, total: tot };
  }

  function widthAt(w, u) {
    if (!Array.isArray(w)) return w;
    const i = Math.floor(u), f = u - i;
    const a = w[Math.min(i, w.length - 1)], b = w[Math.min(i + 1, w.length - 1)];
    return a + (b - a) * (f * f * (3 - 2 * f));
  }

  // Lane outline: both edges plus round ends. Returns a closed polygon.
  function lanePoly(lane, spacing = 4) {
    const C = denseCurve(lane.pts, spacing), n = C.pts.length;
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = C.pts[Math.max(0, i - 1)], b = C.pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const hw = widthAt(lane.w, C.U[i]) / 2, p = C.pts[i];
      L.push([r2(p[0] - ty * hw), r2(p[1] + tx * hw)]);
      R.push([r2(p[0] + ty * hw), r2(p[1] - tx * hw)]);
    }
    const cap = (p, from, hw, steps = 10) => {
      const out = [];
      for (let k = 1; k < steps; k++) {
        const a = from - Math.PI * k / steps;
        out.push([r2(p[0] + Math.cos(a) * hw), r2(p[1] + Math.sin(a) * hw)]);
      }
      return out;
    };
    const e = C.pts[n - 1], e0 = C.pts[n - 2], s = C.pts[0], s1 = C.pts[1];
    const ae = Math.atan2(e[1] - e0[1], e[0] - e0[0]), as = Math.atan2(s1[1] - s[1], s1[0] - s[0]);
    const hwE = widthAt(lane.w, C.U[n - 1]) / 2, hwS = widthAt(lane.w, 0) / 2;
    const poly = [...L, ...cap(e, ae + Math.PI / 2, hwE), ...R.reverse(), ...cap(s, as - Math.PI / 2, hwS)];
    return simplify(removeLoops(poly), 0.25);
  }

  // Inner edges of tight bends fold over themselves; cut those little loops out.
  function removeLoops(P) {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      out.push(P[i]);
      const m = out.length;
      if (m < 4) continue;
      const a = out[m - 2], b = out[m - 1];
      for (let k = Math.max(0, m - 60); k < m - 3; k++) {
        const c = out[k], d = out[k + 1], X = segX(a, b, c, d);
        if (X) { out.splice(k + 1, m - k - 1, X, b); break; }
      }
    }
    return out;
  }
  function segX(a, b, c, d) {
    const r1x = b[0] - a[0], r1y = b[1] - a[1], r2x = d[0] - c[0], r2y = d[1] - c[1];
    const den = r1x * r2y - r1y * r2x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((c[0] - a[0]) * r2y - (c[1] - a[1]) * r2x) / den, u = ((c[0] - a[0]) * r1y - (c[1] - a[1]) * r1x) / den;
    if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
    return [r2(a[0] + r1x * t), r2(a[1] + r1y * t)];
  }

  function simplify(P, tol) {
    if (P.length < 8) return P;
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
    const st = [[0, P.length - 1]];
    while (st.length) {
      const [i, j] = st.pop();
      const a = P[i], b = P[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      let md = 0, mi = -1;
      for (let k = i + 1; k < j; k++) {
        const d = Math.abs((P[k][0] - a[0]) * dy - (P[k][1] - a[1]) * dx) / l;
        if (d > md) { md = d; mi = k; }
      }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([i, mi], [mi, j]); }
    }
    return P.filter((_, k) => keep[k]);
  }

  function blobPts(cx, cy, rx, ry, rot = 0, wob = 0.1, seed = 1, steps = 44) {
    const pts = [], c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i < steps; i++) {
      const a = i / steps * TAU;
      const k = 1 + wob * (0.6 * Math.sin(3 * a + seed) + 0.4 * Math.sin(5 * a + seed * 2.3));
      const u = rx * k * Math.cos(a), v = ry * k * Math.sin(a);
      pts.push([r2(cx + u * c - v * s), r2(cy + u * s + v * c)]);
    }
    return pts;
  }

  function roundRect(x, y, w, h, r = 0, steps = 6) {
    if (r <= 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    r = Math.min(r, w / 2, h / 2);
    const arc = (cx, cy, a0, a1) => {
      const out = [];
      for (let i = 0; i <= steps; i++) { const a = (a0 + (a1 - a0) * i / steps) * Math.PI / 180; out.push([r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))]); }
      return out;
    };
    return [...arc(x + r, y + r, 180, 270), ...arc(x + w - r, y + r, 270, 360), ...arc(x + w - r, y + h - r, 0, 90), ...arc(x + r, y + h - r, 90, 180)];
  }

  function circlePts(x, y, r, steps = 28) {
    const out = [];
    for (let i = 0; i < steps; i++) { const a = i / steps * TAU; out.push([r2(x + Math.cos(a) * r), r2(y + Math.sin(a) * r)]); }
    return out;
  }

  // Wavy band across the hole (creeks): from x0 to x1 around y, half width w/2.
  function bandPts(b) {
    const top = [], bot = [], steps = Math.max(10, Math.ceil((b.x1 - b.x0) / 12));
    for (let i = 0; i <= steps; i++) {
      const x = b.x0 + (b.x1 - b.x0) * i / steps;
      const yc = b.y + (b.amp || 0) * Math.sin(x * (b.k || 0.02) + (b.seed || 0));
      const hw = b.w / 2 * (1 + (b.wob || 0) * Math.sin(x * 0.045 + (b.seed || 0) * 2.1));
      top.push([r2(x), r2(yc - hw)]); bot.push([r2(x), r2(yc + hw)]);
    }
    return [...top, ...bot.reverse()];
  }

  function shapePoly(s) {
    if (s.poly) return s.poly;
    if (s.blob) { const [cx, cy, rx, ry, rot = 0, wob = 0.1, seed = 1] = s.blob; return blobPts(cx, cy, rx, ry, rot * Math.PI / 180, wob, seed); }
    if (s.rect) { const [x, y, w, h, r = 0] = s.rect; return roundRect(x, y, w, h, r); }
    if (s.circle) return circlePts(...s.circle);
    if (s.lane) return lanePoly(s.lane);
    if (s.band) return bandPts(s.band);
    throw new Error('Unknown shape');
  }

  // Grow a closed polygon outwards by d (approximate offset along vertex normals).
  function grow(P, d) {
    const n = P.length, out = [];
    let area = 0;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
      let n1x = (b[1] - a[1]), n1y = -(b[0] - a[0]), n2x = (c[1] - b[1]), n2y = -(c[0] - b[0]);
      const l1 = Math.hypot(n1x, n1y) || 1, l2 = Math.hypot(n2x, n2y) || 1;
      let nx = n1x / l1 + n2x / l2, ny = n1y / l1 + n2y / l2;
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      out.push([r2(b[0] + sgn * nx * d), r2(b[1] + sgn * ny * d)]);
    }
    return removeLoops(out);
  }

  /* ---------- terrain ---------- */
  function vn(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const h = (a, b) => hash01(a, b);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y, o = 3) {
    let s = 0, amp = 0.5, f = 1, n = 0;
    for (let i = 0; i < o; i++) { s += amp * vn(x * f + i * 17.3, y * f - i * 9.1); n += amp; f *= 2; amp *= 0.5; }
    return s / n;
  }
  function segDist(x, y, a, b) {
    const abx = b[0] - a[0], aby = b[1] - a[1], l2 = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby) / l2));
    return Math.hypot(x - a[0] - abx * t, y - a[1] - aby * t);
  }
  const deg = d => d * Math.PI / 180;

  // Each feature returns a height (cm) at (x, y).
  const FEATURES = {
    // whole-hole tilt: `down` is the direction a ball runs (degrees, 0 = right, 90 = down the screen)
    tilt(f, x, y) {
      const a = deg(f.down), ox = f.at ? f.at[0] : 0, oy = f.at ? f.at[1] : 0;
      const h = -(f.grade / 100) * ((x - ox) * Math.cos(a) + (y - oy) * Math.sin(a));
      if (!f.r) return h;
      const d = Math.hypot(x - ox, y - oy);
      return h * (1 - sm(f.r * 0.55, f.r, d)) + (d > f.r ? 0 : 0);
    },
    // ridge (h > 0) or swale (h < 0) along a segment, w = width of the shoulder
    ridge(f, x, y) {
      const d = segDist(x, y, f.a, f.b);
      return f.h * Math.exp(-(d * d) / (2 * f.w * f.w));
    },
    // bowl (depth > 0 sinks), or mound with depth < 0
    bowl(f, x, y) {
      const d = Math.hypot(x - f.at[0], y - f.at[1]);
      return -f.depth * (1 - sm(0, f.r, d));
    },
    mound(f, x, y) {
      const d = Math.hypot(x - f.at[0], y - f.at[1]);
      return f.h * (1 - sm(0, f.r, d));
    },
    // step between two levels along the line a-b; `up` is a point on the high side
    tier(f, x, y) {
      const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], l = Math.hypot(dx, dy) || 1;
      let sd = ((x - f.a[0]) * dy - (y - f.a[1]) * dx) / l;
      const su = ((f.up[0] - f.a[0]) * dy - (f.up[1] - f.a[1]) * dx) / l;
      if (su < 0) sd = -sd;
      let h = f.h * sm(-f.w, f.w, sd);
      if (f.len) {   // only along part of the line
        const t = ((x - f.a[0]) * dx + (y - f.a[1]) * dy) / l;
        h *= sm(-f.fade || -40, 0, t) * (1 - sm(l, l + (f.fade || 40), t));
      }
      return h;
    },
    saddle(f, x, y) {
      const a = deg(f.rot || 0), dx = x - f.at[0], dy = y - f.at[1];
      const u = (dx * Math.cos(a) + dy * Math.sin(a)) / f.r, v = (-dx * Math.sin(a) + dy * Math.cos(a)) / f.r;
      return f.h * (u * u - v * v) * Math.exp(-(u * u + v * v));
    },
    // a ramp limited to a strip: falls along `dir` across the rect, level beyond it
    ramp(f, x, y) {
      const [rx, ry, rw, rh] = f.rect, l = Math.hypot(f.dir[0], f.dir[1]) || 1, ux = f.dir[0] / l, uy = f.dir[1] / l;
      const cx = rx + rw / 2, cy = ry + rh / 2, half = (Math.abs(ux) * rw + Math.abs(uy) * rh) / 2;
      const s = (x - cx) * ux + (y - cy) * uy, k = f.soft || 8;
      const sc = s < -half - k ? -half : s > half + k ? half : (s < -half + k ? -half + (s + half + k) ** 2 / (4 * k) : s > half - k ? half - (half + k - s) ** 2 / (4 * k) : s);
      return -(f.grade / 100) * sc;
    },
    // cone: grade > 0 falls to the centre, grade < 0 is a mound (like the old funnels)
    cone(f, x, y) {
      const d = Math.hypot(x - f.at[0], y - f.at[1]), r = f.r, k = 8;
      const dd = Math.sqrt(d * d + 16);
      const m = dd < r - k ? dd : dd > r + k ? r : r - (r + k - dd) ** 2 / (4 * k);
      return (f.grade / 100) * (m - r);
    },
    noise(f, x, y) { return f.amp * (fbm(x / f.scale + (f.seed || 0) * 7.1, y / f.scale - (f.seed || 0) * 3.3, 3) - 0.5); },
    // jump ramp: from its foot `at` it rises along `dir` for `len` cm to height h, then drops back
    // to the ground within `drop` cm. w = width; the ramp gets steeper towards its lip (curve).
    kicker(f, x, y) {
      const l = Math.hypot(f.dir[0], f.dir[1]) || 1, ux = f.dir[0] / l, uy = f.dir[1] / l;
      const dx = x - f.at[0], dy = y - f.at[1], s = dx * ux + dy * uy, w = Math.abs(-dx * uy + dy * ux), half = f.w / 2;
      if (w > half + 6 || s <= 0) return 0;
      const drop = f.drop || 4, side = 1 - sm(half, half + 6, w);
      let h = 0;
      if (s <= f.len) h = f.h * Math.pow(s / f.len, f.curve || 1.4);
      else if (s <= f.len + drop) h = f.h * (1 - sm(f.len, f.len + drop, s));
      return h * side;
    },
    // narrow ridge between two hollows
    spine(f, x, y) {
      const d = segDist(x, y, f.a, f.b);
      const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], l = Math.hypot(dx, dy) || 1;
      const sd = ((x - f.a[0]) * dy - (y - f.a[1]) * dx) / l;
      const along = Math.exp(-(Math.max(0, d - Math.abs(sd)) ** 2) / (2 * 30 * 30));
      return f.h * Math.exp(-(sd * sd) / (2 * f.w * f.w)) * along - f.hollow * Math.exp(-((Math.abs(sd) - f.w * 3) ** 2) / (2 * (f.w * 1.6) ** 2)) * along;
    },
  };

  function heightFn(terrain) {
    const list = (terrain || []).map(f => ({ f, fn: FEATURES[f.f] || (() => { throw new Error('Unknown terrain feature ' + f.f); }) }));
    return (x, y) => { let h = 0; for (const { f, fn } of list) h += fn(f, x, y); return h; };
  }

  function buildHeight(def, bbox, step = 4) {
    const pad = 60;
    const x0 = Math.floor((bbox.minx - pad) / step) * step, y0 = Math.floor((bbox.miny - pad) / step) * step;
    const nx = Math.ceil((bbox.maxx + pad - x0) / step) + 1, ny = Math.ceil((bbox.maxy + pad - y0) / step) + 1;
    const H = heightFn(def.terrain);
    const h = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = H(x0 + i * step, y0 + j * step);
    // flatten the cup area to 2% or less, like a real hole location
    const [cx, cy] = def.cup, R = def.cupFlat || 38;
    const h0 = H(cx, cy), e = 2;
    let gx = (H(cx + e, cy) - H(cx - e, cy)) / (2 * e), gy = (H(cx, cy + e) - H(cx, cy - e)) / (2 * e);
    const g = Math.hypot(gx, gy), lim = def.cupGrade ?? 0.018;
    if (g > lim) { gx *= lim / g; gy *= lim / g; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, y = y0 + j * step, d = Math.hypot(x - cx, y - cy);
      if (d > R * 1.6) continue;
      const w = 1 - sm(R * 0.55, R * 1.6, d), k = j * nx + i;
      h[k] = h[k] * (1 - w) + (h0 + gx * (x - cx) + gy * (y - cy)) * w;
    }
    const G = { x0, y0, step, nx, ny, h, gx: new Float32Array(nx * ny), gy: new Float32Array(nx * ny) };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(ny - 1, j + 1);
      G.gx[j * nx + i] = (h[j * nx + i1] - h[j * nx + i0]) / ((i1 - i0) * step);
      G.gy[j * nx + i] = (h[j1 * nx + i] - h[j0 * nx + i]) / ((j1 - j0) * step);
    }
    return G;
  }

  /* ---------- build ---------- */
  const ZONE_TYPES = new Set(['sand', 'water', 'bridge', 'belt', 'plank', 'tide', 'rough', 'collar', 'green', 'mud', 'rock', 'land', 'slope', 'funnel', 'ice', 'carpet',
    'gravel', 'snow', 'obsidian', 'ash', 'moss', 'flow', 'lava', 'vent',
    'gap', 'surf', 'roof', 'metal', 'puddle', 'glass', 'floor', 'rug', 'regolith', 'dust', 'wetsand',
    'gust', 'savanna', 'cloud', 'temple',
    'deck', 'playmat', 'leaves', 'wetleaves', 'seabed', 'seagrass', 'whirl']);

  // how lively each kind of wall is (rails are 0.72)
  const WALL_E = { hedge: 0.45, rock: 0.55, snow: 0.22, bamboo: 0.62, basalt: 0.5, shrine: 0.55, ice: 0.8, wood: 0.65,
    ac: 0.5, brick: 0.5, bookcase: 0.5, module: 0.55, crate: 0.5,
    karst: 0.55, temple: 0.5, serpent: 0.5, toyblock: 0.6, coral: 0.4 };
  const WALL_SND = new Set(['snow', 'bamboo', 'basalt', 'shrine', 'ice', 'ac', 'brick', 'bookcase', 'module', 'crate']);
  const WALL_SND_AS = { karst: 'rock', temple: 'stone', serpent: 'stone', toyblock: 'bamboo', coral: 'rock' };
  const POST = { volcano: { e: 0.5, snd: 'basalt' }, kyoto: { e: 0.55, snd: 'shrine' }, bali: { e: 0.55, snd: 'shrine' }, winter: { e: 0.3, snd: 'snow' },
    city: { e: 0.6, snd: 'metal' }, manor: { e: 0.5, snd: 'metal' }, moon: { e: 0.6, snd: 'metal' }, tropical: { e: 0.42, snd: 'palm' },
    komodo: { e: 0.42, snd: 'palm' }, rajaampat: { e: 0.5, snd: 'rock' }, sky: { e: 0.55, snd: 'rock' }, jungle: { e: 0.5, snd: 'stone' },
    pirate: { e: 0.5, snd: 'crate' }, toyroom: { e: 0.7, snd: null }, autumn: { e: 0.45, snd: 'rock' }, reef: { e: 0.4, snd: 'rock' } };

  // The outline of a hole: everything but the height map and the Goofy helpers. Cheap, used for maps and cards.
  function shapeHole(def, pack, index) {
    const kind = def.kind || 'mini';
    const L = {
      id: (pack ? pack.id : 'x') + '-' + (index + 1), pack: pack ? pack.id : null, index,
      name: def.name, par: def.par, hint: def.hint || '', kind,
      tee: def.tee.slice(), cup: def.cup.slice(),
      walls: [], logs: [], bumpers: [], zones: [], movers: (def.movers || []).map(m => ({ ...m })),
      pipes: (def.pipes || []).map(p => ({ ...p })),
      decor: def.decor || {}, def,
      gravity: def.gravity ?? (pack && pack.gravity) ?? 1,
      art: { greens: [], collars: [], lanePoly: null, walls: [], logs: [], posts: [], rocks: [], zones: [], bridges: [], belts: [], planks: [] },
    };
    if (kind === 'mini') {
      if (def.lane) {
        L.boundary = lanePoly(def.lane);
        L.art.lane = def.lane;
      } else L.boundary = shapePoly(def.boundary);
      L.base = def.surface || 'carpet';
      L.art.lanePoly = L.boundary;
    } else {
      L.base = 'rough';
      const greens = (def.greens || []).map(shapePoly);
      const collarW = def.collar ?? 34;
      for (const g of greens) {
        const c = grow(g, collarW);
        L.zones.push({ type: 'collar', poly: c });
        L.art.collars.push(c);
      }
      for (const g of greens) { L.zones.push({ type: 'green', poly: g }); L.art.greens.push(g); }
      if (def.fence) L.boundary = shapePoly(def.fence);
      else {
        const bb = polyBBox([...greens.flat(), def.tee, def.cup]);
        const m = def.margin ?? 90;
        L.boundary = roundRect(bb.minx - m, bb.miny - m, bb.maxx - bb.minx + 2 * m, bb.maxy - bb.miny + 2 * m, 60);
      }
      L.art.lanePoly = L.boundary;
    }
    for (const z of def.zones || []) {
      if (!ZONE_TYPES.has(z.type)) throw new Error(L.id + ': unknown zone ' + z.type);
      const out = { type: z.type };
      if (z.type === 'tide') out.band = { ...z.band };
      else if (z.circle && (z.type === 'funnel' || z.type === 'vent' || z.type === 'whirl')) out.circle = z.circle;
      else out.poly = shapePoly(z);
      if (z.dir) out.dir = z.dir;
      if (z.grade != null) out.grade = z.grade;
      if (z.v) out.v = z.v;
      if (z.pivot) { out.pivot = z.pivot; out.axis = z.axis; }
      if (z.kind) out.kind = z.kind;
      if (z.look) out.look = z.look;
      if (z.dry) out.dry = z.dry;
      if (z.rake) out.rake = z.rake;
      if (z.type === 'vent') { out.period = z.period; out.on = z.on; out.phase = z.phase; out.push = z.push; }
      if (z.type === 'surf') { out.period = z.period; out.phase = z.phase; out.push = z.push; out.reach = z.reach; }
      if (z.sway) out.sway = { ...z.sway };
      if (z.move) out.move = { ...z.move };
      if (z.type === 'whirl') { out.spin = z.spin; out.pull = z.pull; out.eye = z.eye; }
      if (z.type === 'gust') { out.period = z.period; out.on = z.on; out.phase = z.phase; out.push = z.push; out.rise = z.rise; out.fall = z.fall; }
      L.zones.push(out);
      L.art.zones.push({ ...out, look: z.look, src: z });
    }
    for (const w of def.walls || []) {
      const pts = shapePoly(w);
      L.walls.push({ pts, e: w.e ?? WALL_E[w.look], snd: WALL_SND.has(w.look) ? w.look : WALL_SND_AS[w.look] || null });
      L.art.walls.push({ pts, look: w.look || 'stone', h: w.h });
    }
    for (const g of def.logs || []) { L.logs.push({ a: g.a, b: g.b, r: g.r || 6, e: g.look === 'pipe' ? 0.6 : g.look === 'bamboo' ? 0.62 : 0.5, snd: g.look === 'bamboo' ? 'bamboo' : null }); L.art.logs.push({ ...g, r: g.r || 6 }); }
    const th = pack && POST[pack.theme];   // stone lanterns, basalt and snowmen are not rubber
    for (const p of def.posts || []) { L.bumpers.push([p[0], p[1], p[2], th ? th.e : 0.75, th ? th.snd : null]); L.art.posts.push(p); }
    // update 5: springy toy bumpers kick the ball away
    for (const p of def.springs || []) { L.bumpers.push([p[0], p[1], p[2], 0.8, 'spring', p[3] ?? 115]); (L.art.springs = L.art.springs || []).push(p); }
    for (const p of def.rocks || []) { L.bumpers.push([p[0], p[1], p[2], 0.55]); L.art.rocks.push(p); }
    L.bbox = polyBBox(L.boundary);
    // the ball can take off over crests and ramps: low gravity, or holes with jump ramps
    L.hops = def.hops ?? (pack && pack.hops) ?? (L.gravity < 1 || (def.terrain || []).some(f => f.f === 'kicker'));
    // path length from tee to cup along the lane, for the HUD and the checker
    L.length = def.len ? def.len : def.lane ? denseCurve(def.lane.pts, 4).total : Math.hypot(L.cup[0] - L.tee[0], L.cup[1] - L.tee[1]);
    return L;
  }

  function buildHole(def, pack, index) {
    const L = shapeHole(def, pack, index);
    L.height = buildHeight(def, L.bbox);

    // Goofy helpers: decoy spots, the shy hole's groove, how far the wandering hole may go
    const W = new World(L);
    L.decoys = def.decoys || autoDecoys(W, L);
    L.groove = def.groove || autoGroove(W, L);
    L.wander = def.wander || { r: freeRadius(W, L.cup, 70) > 45 ? Math.min(70, freeRadius(W, L.cup, 70) - 14) : 0 };
    L.movesParts = L.movers.length > 0 || L.zones.some(z => z.type === 'tide' || z.type === 'vent' || z.type === 'surf' || z.type === 'gust' || z.sway || z.move);
    return L;
  }

  function freeRadius(W, p, max) {
    let r = 0;
    for (let d = 6; d <= max; d += 4) {
      let ok = true;
      for (let k = 0; k < 16 && ok; k++) {
        const a = k / 16 * TAU, x = p[0] + Math.cos(a) * d, y = p[1] + Math.sin(a) * d;
        if (!W.isOpen(x, y, 4) || W.isWater(x, y)) ok = false;
      }
      if (!ok) break;
      r = d;
    }
    return r;
  }

  function autoDecoys(W, L) {
    const [cx, cy] = L.cup, [tx, ty] = L.tee;
    const ux = tx - cx, uy = ty - cy, ul = Math.hypot(ux, uy) || 1;
    const out = [];
    for (const side of [-1, 1]) {
      let best = null;
      for (let d = 70; d >= 26 && !best; d -= 6) {
        for (const lean of [0.35, 0, 0.7]) {
          const px = -uy / ul * side, py = ux / ul * side;
          const x = cx + (px + ux / ul * lean) * d, y = cy + (py + uy / ul * lean) * d;
          if (W.isOpen(x, y, 12) && !W.isWater(x, y) && W.surfaceAt(x, y, {}).kind !== 'sand') { best = [Math.round(x), Math.round(y)]; break; }
        }
      }
      if (best) out.push(best);
    }
    return out.length === 2 ? out : null;
  }

  function autoGroove(W, L) {
    const [cx, cy] = L.cup, [tx, ty] = L.tee;
    const ux = tx - cx, uy = ty - cy, ul = Math.hypot(ux, uy) || 1;
    const dir = [-uy / ul, ux / ul];
    let range = 0;
    for (let d = 8; d <= 60; d += 4) {
      const ok = [-1, 1].every(s => W.isOpen(cx + dir[0] * d * s, cy + dir[1] * d * s, 10) && !W.isWater(cx + dir[0] * d * s, cy + dir[1] * d * s));
      if (!ok) break;
      range = d;
    }
    return range >= 24 ? { dir, range } : null;
  }

  /* ---------- packs ---------- */
  MG.PACKS = MG.PACKS || [];
  MG.addPack = function (p) {
    const i = MG.PACKS.findIndex(q => q.id === p.id);
    if (i >= 0) MG.PACKS[i] = p; else MG.PACKS.push(p);
  };
  MG.packById = id => MG.PACKS.find(p => p.id === id);
  const cache = new Map();
  MG.hole = function (packId, index) {
    const key = packId + ':' + index;
    if (!cache.has(key)) {
      const pack = MG.packById(packId);
      if (!pack || !pack.holes[index]) throw new Error('No hole ' + key);
      cache.set(key, buildHole(pack.holes[index], pack, index));
      if (cache.size > 24) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  };
  MG.holeFromDef = (def, pack, index) => buildHole(def, pack, index);
  const shapes = new Map();
  MG.holeShape = function (packId, index) {
    const key = packId + ':' + index;
    if (cache.has(key)) return cache.get(key);
    if (!shapes.has(key)) {
      const pack = MG.packById(packId);
      if (!pack || !pack.holes[index]) throw new Error('No hole ' + key);
      shapes.set(key, shapeHole(pack.holes[index], pack, index));
    }
    return shapes.get(key);
  };
  /* ---------- long holes: a route of straight legs with round corners ---------- */
  // MG.route(x, y, 'U700 R500 U500', w): legs go Up (towards -y), Down, Left or Right, in cm. Things are then placed by
  // how far along the route they are (s, in cm from the start) and how far to the right of the line of travel (off).
  MG.route = function (x0, y0, legs, w, rad = 110) {
    const DIR = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
    const segs = []; let x = x0, y = y0, s = 0;
    for (const tok of legs.trim().split(/\s+/)) {
      const d = DIR[tok[0]], len = +tok.slice(1);
      segs.push({ x, y, d, len, s0: s }); x += d[0] * len; y += d[1] * len; s += len;
    }
    const pts = [[x0, y0]];
    segs.forEach((g, i) => {
      const ex = g.x + g.d[0] * g.len, ey = g.y + g.d[1] * g.len, n = segs[i + 1];
      if (g.len > 2.6 * rad + 300) pts.push([g.x + g.d[0] * g.len / 2, g.y + g.d[1] * g.len / 2]);
      if (!n) { pts.push([ex, ey]); return; }
      const ox = ex - g.d[0] * rad + n.d[0] * rad, oy = ey - g.d[1] * rad + n.d[1] * rad, k = rad * Math.SQRT1_2;
      pts.push([ex - g.d[0] * rad * 2, ey - g.d[1] * rad * 2], [ex - g.d[0] * rad, ey - g.d[1] * rad],
        [r2(ox + (g.d[0] - n.d[0]) * k), r2(oy + (g.d[1] - n.d[1]) * k)], [ex + n.d[0] * rad, ey + n.d[1] * rad], [ex + n.d[0] * rad * 2, ey + n.d[1] * rad * 2]);
    });
    const seg = q => segs.find(g => q <= g.s0 + g.len) || segs[segs.length - 1];
    const R = { lane: { pts, w }, total: s, w, segs };
    // a point: s along, off to the right of travel
    R.at = (q, off = 0) => { const g = seg(q), u = q - g.s0; return [r2(g.x + g.d[0] * u - g.d[1] * off), r2(g.y + g.d[1] * u + g.d[0] * off)]; };
    R.dir = q => seg(q).d;
    // a box on one leg: from s, `along` cm long, `across` cm wide, centred `off` to the right; returns [x, y, w, h]
    R.box = (q, along, across, off = 0) => {
      const a = R.at(q, off - across / 2), b = R.at(q + along, off + across / 2), g = seg(q + along / 2), e = seg(q);
      if (g !== e) throw new Error('route box crosses a corner at ' + q);
      return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
    };
    // a band right across the lane (and `pad` beyond each side)
    R.band = (q, along, pad = 12) => R.box(q, along, w + 2 * pad, 0);
    R.tee = R.at(44); R.cup = R.at(s - 64);
    return R;
  };

  // The order a course is played in: a long hole after every third short one.
  MG.playOrder = n => {
    const out = [];
    for (let i = 0; i < Math.min(n, 9); i++) { out.push(i); if (i % 3 === 2 && 9 + ((i / 3) | 0) < n) out.push(9 + ((i / 3) | 0)); }
    for (let i = 12; i < n; i++) out.push(i);
    return out;
  };

  MG.geo = { denseCurve, lanePoly, blobPts, roundRect, circlePts, bandPts, shapePoly, grow, heightFn, buildHeight, fbm, vn, segDist, simplify, widthAt };
})();

if (typeof module !== 'undefined') module.exports = MG;

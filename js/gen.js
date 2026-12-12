/*
 * Mini Golf, gen.js: the hole generator behind Endless (and Random in Custom).
 *
 * gen.hole(ref) turns a small recipe { gen: seed, pack, slot, diff, length, slopes, kinds, mechanics }
 * into a full hole. Same recipe, same hole, on every device: rooms only share the seed.
 * Every hole is checked before it is used: tee and hole on open ground, the hole on
 * the green, and a dry way from one to the other. If a try fails, the next one is made.
 */
'use strict';

(() => {
  const MG = (typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : global).MG;
  const TAU = Math.PI * 2, D2R = Math.PI / 180;

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const between = (R, a, b) => a + (b - a) * R();
  const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
  const r1 = v => Math.round(v * 10) / 10;

  const WORDS = {
    parkland: [['Oak', 'Willow', 'Hedge', 'Mill', 'Bramble', 'Clover', 'Meadow', 'Brook', 'Orchard', 'Thistle', 'Rook', 'Elder'], ['Bend', 'Run', 'Lane', 'Hollow', 'Corner', 'Walk', 'Rise', 'Dell', 'Green', 'Reach', 'Gate', 'Path']],
    seaside: [['Gull', 'Dune', 'Marram', 'Shell', 'Harbour', 'Tide', 'Spray', 'Kelp', 'Pier', 'Shingle', 'Tern', 'Salt'], ['Links', 'Bank', 'Hollow', 'Ridge', 'Point', 'Strand', 'Cove', 'Green', 'Flats', 'Reach', 'Spit', 'Head']],
    canyon: [['Mesa', 'Coyote', 'Rattler', 'Sage', 'Dust', 'Ochre', 'Gulch', 'Cactus', 'Ember', 'Copper', 'Hawk', 'Flint'], ['Run', 'Wash', 'Ridge', 'Draw', 'Bluff', 'Pass', 'Bend', 'Flats', 'Shaft', 'Trail', 'Arch', 'Rim']],
    alpine: [['Glacier', 'Edel', 'Pine', 'Chalet', 'Larch', 'Cowbell', 'Summit', 'Lake', 'Snow', 'Gentian', 'Marmot', 'Alder'], ['Shelf', 'Meadow', 'Hollow', 'Saddle', 'Ridge', 'Pass', 'Basin', 'Terrace', 'Green', 'Col', 'Spur', 'Tarn']],
    classic: [['Lucky', 'Corner', 'Twin', 'Spin', 'Zig', 'Loop', 'Bumper', 'Rocket', 'Garden', 'Penny', 'Daisy', 'Ticket'], ['Shot', 'Lane', 'Alley', 'Run', 'Gate', 'Turn', 'Bend', 'Green', 'Way', 'Drop', 'Trick', 'Spot']],
  };
  const LENS = { short: [420, 600], medium: [580, 900], long: [880, 1180] };
  const SLOPES = { gentle: [0.3, 1.0], medium: [0.6, 1.8], wild: [1.3, 2.8] };

  /* ---------- mini golf lanes ---------- */
  function lanePath(R, len, w, dogleg) {
    // walk upwards, turning a little each step, with at most one big turn
    const n = 3 + Math.floor(R() * 3), seg = len / n;
    let h = -90 + between(R, -12, 12), x = 0, y = 0;
    const pts = [[0, 0]];
    const bigAt = dogleg ? 1 + Math.floor(R() * (n - 1)) : -1, bigDir = R() < 0.5 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      if (i === bigAt) h += bigDir * between(R, 65, 95);
      else h += between(R, -24, 24);
      h = Math.max(-178, Math.min(-2, h));          // never turn back down the screen
      const sl = i === bigAt ? Math.max(seg, w * 1.6) : seg;
      x += Math.cos(h * D2R) * sl; y += Math.sin(h * D2R) * sl;
      pts.push([x, y]);
    }
    return pts;
  }
  function along(pts, t) {
    // point and heading at fraction t of the polyline length
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(l); total += l; }
    let d = t * total;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i] || i === segs.length - 1) {
        const k = segs[i] ? Math.min(1, d / segs[i]) : 0, a = pts[i], b = pts[i + 1];
        return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, h: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }
      d -= segs[i];
    }
    return { x: pts[0][0], y: pts[0][1], h: -Math.PI / 2 };
  }

  function genMini(R, o, theme) {
    const len = between(R, ...LENS[o.length || 'medium']);
    const w = r1(between(R, 104, 142));
    const dogleg = R() < (o.slot === 2 ? 0.85 : 0.3);
    const raw = lanePath(R, len, w, dogleg);
    // shift so the tee end is at the bottom
    const pts = raw.map(([x, y]) => [r1(x), r1(y - raw[raw.length - 1][1] + 40)]);
    const P0 = along(pts, 0), Pn = along(pts, 1);
    const tee = [r1(P0.x + Math.cos(P0.h) * 40), r1(P0.y + Math.sin(P0.h) * 40)];
    const cup = [r1(Pn.x - Math.cos(Pn.h) * 46), r1(Pn.y - Math.sin(Pn.h) * 46)];
    const def = { kind: 'mini', lane: { pts, w }, tee, cup, terrain: [], zones: [], movers: [], posts: [], rocks: [] };
    const [s0, s1] = SLOPES[o.slopes || 'medium'];
    def.terrain.push({ f: 'tilt', down: Math.round(R() * 360), grade: r1(between(R, s0, s1) * 10) / 10 });
    def.terrain.push({ f: 'noise', amp: 0.5, scale: 160, seed: Math.floor(R() * 99) });
    const hard = o.diff === 'hard', easy = o.diff === 'easy';
    const feats = [];
    const nF = easy ? 1 : hard ? 3 : 2;
    const menu = ['ridge', 'bowl', 'tier', 'water', 'sand', 'obstacles', 'mover', 'saucer'];
    while (feats.length < nF) {
      const f = pick(R, menu);
      if (feats.includes(f)) continue;
      if ((f === 'mover') && (!o.mechanics || len < 520)) continue;
      if (f === 'saucer' && !hard) continue;
      if (f === 'water' && (easy || len < 560)) continue;
      feats.push(f);
    }
    for (const f of feats) {
      const p = along(pts, between(R, 0.35, 0.7)), nx = -Math.sin(p.h), ny = Math.cos(p.h);
      if (f === 'ridge') def.terrain.push({ f: 'ridge', a: [r1(p.x - nx * w), r1(p.y - ny * w)], b: [r1(p.x + nx * w), r1(p.y + ny * w)], h: r1(between(R, 1.0, 2.0)), w: r1(between(R, 14, 24)) });
      if (f === 'bowl') def.terrain.push({ f: 'bowl', at: cup.slice(), r: r1(between(R, 90, 140)), depth: r1(between(R, 1.2, 2.4)) });
      if (f === 'saucer') def.terrain.push({ f: 'mound', at: cup.slice(), r: r1(between(R, 100, 140)), h: r1(between(R, 2.4, 3.4)) });
      if (f === 'tier') {
        const up = along(pts, 1);
        def.terrain.push({ f: 'tier', a: [r1(p.x - nx * w * 1.2), r1(p.y - ny * w * 1.2)], b: [r1(p.x + nx * w * 1.2), r1(p.y + ny * w * 1.2)], up: [r1(up.x), r1(up.y)], h: r1(between(R, 2.4, 3.8)), w: 24 });
      }
      if (f === 'water') {
        // a stream across the lane where it runs up the screen, with a footbridge
        let q = null;
        for (let k = 0; k < 8 && !q; k++) { const c = along(pts, between(R, 0.3, 0.7)); if (Math.abs(Math.cos(c.h)) < 0.45) q = c; }
        if (q) {
          const bw = r1(hard ? between(R, 40, 56) : between(R, 60, 84)), ww = r1(between(R, 60, 90));
          def.zones.push({ type: 'water', band: { x0: r1(q.x - 500), x1: r1(q.x + 500), y: r1(q.y), w: ww, amp: 8, k: 0.02, seed: r1(R() * 6) } });
          def.zones.push({ type: 'bridge', rect: [r1(q.x - bw / 2 + between(R, -w * 0.2, w * 0.2)), r1(q.y - ww / 2 - 24), bw, r1(ww + 48)] });
          def.waterName = 'stream';
        }
      }
      if (f === 'sand') {
        const side = R() < 0.5 ? -1 : 1, q = along(pts, between(R, 0.55, 0.85));
        const sx = q.x + -Math.sin(q.h) * side * w * 0.32, sy = q.y + Math.cos(q.h) * side * w * 0.32;
        def.zones.push({ type: 'sand', blob: [r1(sx), r1(sy), r1(between(R, 20, 30)), r1(between(R, 26, 38)), Math.round(R() * 180), 0.12, Math.floor(R() * 50)] });
      }
      if (f === 'obstacles') {
        const n = 1 + Math.floor(R() * (hard ? 3 : 2)), list = theme === 'canyon' || theme === 'alpine' ? def.rocks : def.posts;
        for (let i = 0; i < n; i++) {
          const q = along(pts, between(R, 0.25, 0.75)), off = between(R, -0.3, 0.3) * w;
          const r = theme === 'canyon' || theme === 'alpine' ? r1(between(R, 10, 16)) : r1(between(R, 6, 9));
          list.push([r1(q.x - Math.sin(q.h) * off), r1(q.y + Math.cos(q.h) * off), r]);
        }
      }
      if (f === 'mover') {
        const q = along(pts, between(R, 0.45, 0.7));
        if (R() < 0.5) def.movers.push({ type: 'turnstile', x: r1(q.x), y: r1(q.y), len: r1(w * 0.44), width: 6, arms: 4, speed: r1(between(R, 0.32, 0.55) * 100) / 100 * (R() < 0.5 ? 1 : -1) });
        else {
          const ang = q.h + Math.PI / 2;
          def.movers.push({ type: 'gate', x: r1(q.x), y: r1(q.y), w: r1(w * 0.5), h: 9, dx: r1(Math.cos(ang) * w * 0.26), dy: r1(Math.sin(ang) * w * 0.26), period: r1(between(R, 2.8, 4)), hold: 0.5 });
        }
      }
    }
    return def;
  }

  /* ---------- putting greens ---------- */
  function genGreen(R, o, theme) {
    const len = between(R, ...LENS[o.length || 'medium']);
    const rx = r1(between(R, 120, 190)), ry = r1(len / 2 + 70);
    const tilt = between(R, -10, 10);
    const def = { kind: 'green', greens: [{ blob: [0, r1(len / 2), rx, ry, r1(tilt), r1(between(R, 0.05, 0.1) * 100) / 100, Math.floor(R() * 90)] }], terrain: [], zones: [], walls: [] };
    def.tee = [r1(between(R, -0.3, 0.3) * rx), r1(len - 10)];
    def.cup = [r1(between(R, -0.4, 0.4) * rx), r1(between(R, 40, 80))];
    const [s0, s1] = SLOPES[o.slopes || 'medium'];
    def.terrain.push({ f: 'tilt', down: Math.round(R() * 360), grade: r1(between(R, s0, s1) * 10) / 10 });
    def.terrain.push({ f: 'noise', amp: 0.7, scale: 180, seed: Math.floor(R() * 99) });
    const hard = o.diff === 'hard', easy = o.diff === 'easy';
    const feat = pick(R, easy ? ['bowl', 'saddle', 'none'] : ['tier', 'saddle', 'mound', 'ridge', 'bowl']);
    const mid = [0, len / 2];
    if (feat === 'tier') def.terrain.push({ f: 'tier', a: [r1(-rx * 0.8), r1(mid[1] + between(R, -60, 60))], b: [r1(rx * 0.8), r1(mid[1] + between(R, -60, 60))], up: def.cup.slice(), h: r1(between(R, 2.6, hard ? 4.2 : 3.4)), w: 30, len: true, fade: 50 });
    if (feat === 'saddle') def.terrain.push({ f: 'saddle', at: [0, r1(mid[1])], r: r1(rx), h: r1(between(R, 1.2, hard ? 3 : 2)), rot: Math.round(R() * 90) });
    if (feat === 'mound') def.terrain.push({ f: 'mound', at: [r1(between(R, -0.5, 0.5) * rx), r1(mid[1])], r: r1(between(R, 100, 150)), h: r1(between(R, 1.5, 3)) });
    if (feat === 'ridge') def.terrain.push({ f: 'spine', a: [r1(-rx - 30), r1(mid[1] + 40)], b: [r1(rx + 30), r1(mid[1] - 40)], h: r1(between(R, 1.4, 2.2)), w: 28, hollow: 0.5 });
    if (feat === 'bowl') def.terrain.push({ f: 'bowl', at: def.cup.slice(), r: r1(between(R, 120, 170)), depth: r1(between(R, 1.5, 3)) });
    const pots = easy ? Math.floor(R() * 2) : hard ? 2 + Math.floor(R() * 2) : 1 + Math.floor(R() * 2);
    for (let i = 0; i < pots; i++) {
      const a = R() * TAU, d = between(R, 70, 120), x = r1(def.cup[0] + Math.cos(a) * d), y = r1(def.cup[1] + Math.sin(a) * d);
      def.zones.push({ type: 'sand', look: theme === 'seaside' ? 'pot' : undefined, blob: [x, y, r1(between(R, 26, 36)), r1(between(R, 24, 34)), 0, 0.14, Math.floor(R() * 50)] });
      def.terrain.push({ f: 'bowl', at: [x, y], r: 40, depth: 2.2 });
    }
    if (!easy && R() < (hard ? 0.7 : 0.4)) {
      const side = R() < 0.5 ? -1 : 1;
      def.zones.push({ type: 'water', blob: [r1(side * (rx + between(R, 30, 90))), r1(between(R, 0.3, 0.7) * len), r1(between(R, 60, 110)), r1(between(R, 80, 150)), 0, 0.1, Math.floor(R() * 50)] });
      def.waterName = theme === 'alpine' ? 'lake' : 'water';
    }
    return def;
  }

  /* ---------- checks ---------- */
  function ok(L) {
    const W = new World(L);
    const free = (x, y, m) => W.isOpen(x, y, m) && !W.isWater(x, y);
    if (!free(L.tee[0], L.tee[1], PHYS.BALL_R + 2) || !free(L.cup[0], L.cup[1], PHYS.CUP_R + 2)) return false;
    if (L.kind === 'green' && W.surfaceAt(L.cup[0], L.cup[1], {}).kind !== 'green') return false;
    for (const m of L.movers) {
      if (Math.hypot(m.x - L.cup[0], m.y - L.cup[1]) < 80 || Math.hypot(m.x - L.tee[0], m.y - L.tee[1]) < 80) return false;
      if (!W.isOpen(m.x, m.y, 0)) return false;
    }
    for (const b of L.bumpers) if (Math.hypot(b[0] - L.cup[0], b[1] - L.cup[1]) < 50 || Math.hypot(b[0] - L.tee[0], b[1] - L.tee[1]) < 50) return false;
    // a dry way from the tee to the hole (moving parts ignored, they open up)
    const st = 8, bb = L.bbox, x0 = bb.minx, y0 = bb.miny, nx = Math.ceil((bb.maxx - bb.minx) / st) + 1, ny = Math.ceil((bb.maxy - bb.miny) / st) + 1;
    const seen = new Uint8Array(nx * ny), q = [];
    const idx = (x, y) => { const i = Math.round((x - x0) / st), j = Math.round((y - y0) / st); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
    const s = idx(L.tee[0], L.tee[1]), goal = idx(L.cup[0], L.cup[1]);
    if (s < 0 || goal < 0) return false;
    q.push(s); seen[s] = 1;
    while (q.length) {
      const k = q.pop();
      if (k === goal) return true;
      const i = k % nx, j = (k / nx) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const kk = jj * nx + ii; if (seen[kk]) continue;
        seen[kk] = 1;
        if (free(x0 + ii * st, y0 + jj * st, PHYS.BALL_R)) q.push(kk);
      }
    }
    return false;
  }

  function parFor(L, def) {
    const hz = (def.zones || []).some(z => z.type === 'water') + (L.movers.length > 0) + (def.terrain || []).some(t => t.f === 'tier' || t.f === 'mound');
    let par = L.length < 540 ? 2 : L.length < 920 ? 3 : 4;
    if (hz >= 2 && L.length >= 640) par += 1;
    return Math.max(2, Math.min(5, par));
  }

  function hintFor(L, def, theme) {
    const t = (def.terrain || []).find(f => f.f === 'tilt'), bits = [];
    if (t && t.grade >= 0.8) {
      const dx = L.cup[0] - L.tee[0], dy = L.cup[1] - L.tee[1], l = Math.hypot(dx, dy) || 1;
      const a = t.down * D2R, cross = (dx * Math.sin(a) - dy * Math.cos(a)) / l, run = (dx * Math.cos(a) + dy * Math.sin(a)) / l;
      if (Math.abs(cross) > 0.45) bits.push(cross > 0 ? 'It breaks to the left.' : 'It breaks to the right.');
      if (run > 0.6) bits.push('Downhill, so go gently.'); else if (run < -0.6) bits.push('Uphill, so give it a bit more.');
    }
    if ((def.zones || []).some(z => z.type === 'water')) bits.push('Water costs a stroke.');
    if (L.movers.length) bits.push('Time the moving part.');
    if ((def.terrain || []).some(f => f.f === 'tier')) bits.push('There is a step up on the way.');
    if ((def.terrain || []).some(f => f.f === 'mound' && Math.hypot(f.at[0] - L.cup[0], f.at[1] - L.cup[1]) < 10)) bits.push('The hole sits on a crown.');
    return bits.join(' ') || 'Read the slope, then pick your line.';
  }

  const cache = new Map();
  function hole(ref) {
    const P = MG.packById(ref.pack) || MG.PACKS.find(p => !p.hidden) || { id: 'parkland', theme: 'parkland' };
    const theme = P.theme || 'parkland';
    const key = [ref.gen, theme, ref.slot, ref.diff, ref.length, ref.slopes, ref.kinds, ref.mechanics].join('|');
    if (cache.has(key)) return cache.get(key);
    const R = rng((ref.gen >>> 0) ^ 0x9e3779b9);
    let L = null;
    for (let tries = 0; tries < 24 && !L; tries++) {
      const kinds = ref.kinds || 'both';
      const kind = kinds === 'mini' ? 'mini' : kinds === 'green' ? 'green' : (theme === 'seaside' || theme === 'alpine' ? (R() < 0.75 ? 'green' : 'mini') : (R() < 0.75 ? 'mini' : 'green'));
      const o = { diff: ref.diff || 'medium', length: ref.length || 'medium', slopes: ref.slopes || 'medium', mechanics: ref.mechanics !== false, slot: ref.slot || 0 };
      const def = kind === 'mini' ? genMini(R, o, theme) : genGreen(R, o, theme);
      const W1 = WORDS[theme] || WORDS.parkland;
      def.name = pick(R, W1[0]) + ' ' + pick(R, W1[1]);
      def.par = 3;
      let cand;
      try { cand = MG.holeFromDef(def, { id: P.id }, 0); } catch (e) { continue; }
      if (!ok(cand)) continue;
      def.par = parFor(cand, def);
      def.hint = hintFor(cand, def, theme);
      cand.par = def.par; cand.hint = def.hint;
      cand.id = 'gen-' + (ref.gen >>> 0);
      cand.defKey = 'gen|' + key;
      cand.generated = true;
      L = cand;
    }
    if (!L) L = MG.hole(P.id, (ref.slot || 0) % P.holes.length);   // never happens in practice; a safe fallback
    cache.set(key, L);
    if (cache.size > 30) cache.delete(cache.keys().next().value);
    return L;
  }

  MG.gen = { hole, rng };
})();

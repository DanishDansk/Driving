/* Alpine Lakes: big mountain greens. Steep slopes, stone walls, a windmill, an island green. Hard. */
MG.addPack({ id: 'alpine', name: 'Alpine Lakes', theme: 'alpine', difficulty: 'Hard', kindLabel: 'putting greens', blurb: 'Big slopes, a windmill and an island green', holes: [
  { name: 'Edelweiss', par: 2, kind: 'green', hint: 'Downhill and breaking left. Less than you think.',
    greens: [{ blob: [0, 280, 150, 300, 0, 0.08, 21] }], tee: [0, 520], cup: [30, 62],
    terrain: [{ f: 'tilt', down: 160, grade: 1.8 }, { f: 'noise', amp: 0.8, scale: 180, seed: 31 }] },

  { name: 'Glacier Shelf', par: 2, kind: 'green', hint: 'Two tiers. The hole is on the top shelf, close to the step.',
    greens: [{ blob: [0, 330, 160, 360, 0, 0.08, 22] }], tee: [0, 640], cup: [-30, 120],
    terrain: [{ f: 'tier', a: [-170, 294], b: [170, 246], up: [0, 100], h: 4.2, w: 30, len: true, fade: 70 }, { f: 'tilt', down: 20, grade: 1.0 }, { f: 'noise', amp: 0.6, scale: 170, seed: 32 }] },

  { name: 'Lakeside Bend', par: 4, kind: 'green', hint: 'The green wraps round the lake and leans towards it. Do not cut the corner.',
    greens: [{ blob: [-20, 470, 110, 240, 0, 0.08, 23] }, { blob: [180, 140, 220, 118, -12, 0.08, 24] }], tee: [-20, 650], cup: [330, 124], fence: { rect: [-220, -20, 660, 770, 60] },
    terrain: [{ f: 'tilt', down: 30, grade: 1.4 }, { f: 'noise', amp: 0.7, scale: 170, seed: 33 }],
    zones: [{ type: 'water', blob: [270, 440, 196, 150, 0, 0.1, 25] }] },

  { name: 'The Saddle', par: 2, kind: 'green', hint: 'High on the sides, low in the middle. Read it twice.',
    greens: [{ blob: [0, 220, 160, 250, 0, 0.1, 26] }], tee: [0, 430], cup: [-44, 46],
    terrain: [{ f: 'saddle', at: [0, 220], r: 150, h: 3, rot: 15 }, { f: 'noise', amp: 0.5, scale: 150, seed: 34 }] },

  { name: 'Long Valley', par: 2, kind: 'green', hint: 'Uphill all the way with a valley down the middle. The hole is up on the left bank.',
    greens: [{ blob: [0, 520, 170, 560, 0, 0.06, 27] }], tee: [40, 1020], cup: [-80, 50], cupFlat: 50,
    terrain: [{ f: 'ridge', a: [20, 1060], b: [10, -40], h: -3, w: 60 }, { f: 'tilt', down: 90, grade: 1.1 }, { f: 'noise', amp: 0.8, scale: 220, seed: 35 }] },

  { name: 'Stone Walls', par: 4, kind: 'green', hint: 'A dry stone wall with two gaps. Left is narrow and straight at the hole, right is wide but the green falls away.',
    greens: [{ blob: [0, 430, 220, 460, 0, 0.06, 28] }], tee: [60, 820], cup: [-60, 84],
    walls: [{ rect: [-320, 420, 240, 18, 4], look: 'stone' }, { rect: [-40, 420, 80, 18, 4], look: 'stone' }, { rect: [104, 420, 220, 18, 4], look: 'stone' }],
    terrain: [{ f: 'tilt', down: 0, grade: 1.3 }, { f: 'mound', at: [-80, 220], h: 1.4, r: 150 }, { f: 'noise', amp: 0.6, scale: 180, seed: 36 }] },

  { name: 'The Windmill', par: 3, kind: 'green', hint: 'The only way through the wall is the tunnel under the windmill. Watch the sails, then go.',
    greens: [{ blob: [0, 480, 170, 520, 0, 0.06, 29] }], tee: [0, 930], cup: [30, 62],
    walls: [{ rect: [-423, 440, 410, 22, 3], look: 'stone' }, { rect: [13, 440, 410, 22, 3], look: 'stone' }],
    movers: [{ type: 'blade', x: 0, y: 451, len: 64, mouth: 26, arms: 4, speed: 0.8, thick: 6 }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.8 }, { f: 'ridge', a: [-200, 640], b: [200, 640], h: -1.5, w: 40 }, { f: 'ridge', a: [0, 900], b: [0, 480], h: -1.2, w: 70 }, { f: 'noise', amp: 0.6, scale: 180, seed: 37 }],
    zones: [{ type: 'water', blob: [-170, 700, 60, 90, 0, 0.1, 30] }, { type: 'water', blob: [160, 250, 56, 80, 0, 0.1, 31] }] },

  { name: 'Pine Hollow', par: 2, kind: 'green', hint: 'The hole sits in a hollow. Everything feeds towards it.',
    greens: [{ blob: [0, 320, 190, 340, 0, 0.1, 29] }], tee: [0, 640], cup: [20, 84],
    terrain: [{ f: 'bowl', at: [20, 84], r: 170, depth: 3 }, { f: 'noise', amp: 0.6, scale: 160, seed: 38 }] },

  { name: 'Island Green', par: 4, kind: 'green', hint: 'The island is only reached by the stone bridge on the left. Straight at it is straight in the lake.',
    greens: [{ blob: [-40, 980, 170, 140, 0, 0.08, 30] }], tee: [-96, 1024], cup: [24, 210],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'mound', at: [10, 240], h: 2, r: 150 }],
    zones: [{ type: 'water', blob: [0, 450, 440, 360, 0, 0.05, 31] },
      { type: 'land', kind: 'collar', blob: [10, 250, 190, 150, 0, 0.08, 32] },
      { type: 'land', kind: 'green', blob: [10, 250, 156, 118, 0, 0.08, 32] },
      { type: 'bridge', rect: [-148, 352, 88, 548] }],
    fence: { rect: [-340, -30, 680, 1180, 70] } },
] });

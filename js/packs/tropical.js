/* Tropical Island: easy putting greens on a beach. Waves run up the sand and wash a resting ball inland, then draw back towards
   the sea (the sea costs a stroke like water). Rope bridges cross the lagoon, crabs scuttle sideways, palms stand on the
   greens. Easy. */
(() => {
  // a natural shoreline: x wobbles round x0 as y runs; the sea lies to `side` (+1 right, -1 left)
  const shoreX = (x0, y, amp, seed) => x0 + amp * Math.sin(y * 0.012 + seed) + amp * 0.45 * Math.sin(y * 0.031 + seed * 2.3);
  const sea = (x0, y0, y1, side, amp, seed) => {
    const P = [];
    for (let y = y0; y <= y1; y += 20) P.push([Math.round(shoreX(x0, y, amp, seed)), y]);
    P.push([x0 + side * 900, y1], [x0 + side * 900, y0]);
    return { poly: P };
  };
  // the strip of beach the waves run up: from just past the waterline to w inland
  const beach = (x0, y0, y1, side, w, amp, seed) => {
    const P = [];
    for (let y = y0; y <= y1; y += 20) P.push([Math.round(shoreX(x0, y, amp, seed) + side * 8), y]);
    for (let y = y1; y >= y0; y -= 20) P.push([Math.round(shoreX(x0, y, amp, seed) - side * w), y]);
    return { poly: P };
  };
MG.addPack({ id: 'tropical', name: 'Tropical Island', short: 'Tropical', theme: 'tropical', difficulty: 'Easy', kindLabel: 'putting greens', blurb: 'Waves, rope bridges and crabs on the beach', holes: [
  { name: 'Palm Beach', par: 3, kind: 'green', hint: 'A palm stands on the green. Go either side of it, and keep out of the sand on the left.',
    greens: [{ blob: [0, 340, 124, 300, 0, 0.06, 601] }], tee: [0, 600], cup: [10, 96],
    zones: [{ type: 'sand', blob: [-118, 250, 44, 70, 0, 0.2, 602] }],
    posts: [[14, 360, 9]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.5, scale: 150, seed: 601 }],
    decor: { umbrellas: 2, shells: 12 } },

  { name: 'Lagoon Bridge', par: 3, kind: 'green', hint: 'The lagoon cuts the green in two. The rope bridge is the way over: it is narrow, so start straight.',
    greens: [{ blob: [0, 470, 130, 430, 0, 0.05, 603] }], tee: [0, 840], cup: [-14, 110],
    zones: [{ type: 'water', blob: [0, 470, 260, 70, 0, 0.1, 604] }, { type: 'bridge', rect: [-20, 380, 40, 180, 2] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.4, scale: 150, seed: 603 }],
    decor: { umbrellas: 1, shells: 10 } },

  { name: 'Tide Line', par: 2, kind: 'green', hint: 'Waves run up the beach on the right and wash back down to the sea. Cross between waves, and stay left of the wet sand.',
    greens: [{ blob: [-30, 470, 120, 420, 0, 0.05, 605] }], tee: [-40, 860], cup: [26, 120],
    fence: { poly: [[-240, 960], [260, 960], [260, 20], [-240, 20]] },
    zones: [{ type: 'surf', ...beach(196, -300, 1300, 1, 130, 14, 1), dir: [-1, 0], period: 7, reach: 0.95 }, { type: 'water', ...sea(196, -300, 1300, 1, 14, 1) }],
    terrain: [{ f: 'tilt', down: 0, grade: 0.8 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 150, seed: 605 }],
    decor: { umbrellas: 1, shells: 14 } },

  { name: 'Crab Walk', par: 2, kind: 'green', hint: 'Crabs scuttle sideways across the front of the hole. Time it so you reach their line when they are out of the way.',
    greens: [{ blob: [0, 330, 120, 290, 0, 0.06, 606] }], tee: [0, 590], cup: [0, 100],
    movers: [{ type: 'slider', look: 'crab', x: 0, y: 210, w: 18, h: 14, dx: 80, dy: 0, period: 5 },
      { type: 'slider', look: 'crab', x: 0, y: 330, w: 18, h: 14, dx: 70, dy: 0, period: 6.5, phase: 2 }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.4, scale: 150, seed: 606 }],
    decor: { umbrellas: 2, shells: 12 } },

  { name: 'Coconut Grove', par: 3, kind: 'green', hint: 'Palms all over the green. Pick a gap and trust it, the trunks bounce dead.',
    greens: [{ blob: [0, 450, 160, 410, 0, 0.05, 607] }], tee: [20, 820], cup: [-20, 100],
    posts: [[-40, 640, 9], [50, 560, 9], [-60, 450, 10], [30, 400, 9], [-10, 280, 9], [70, 220, 9]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'mound', at: [10, 480], h: 2, r: 120 }, { f: 'noise', amp: 0.5, scale: 150, seed: 607 }],
    decor: { shells: 10 } },

  { name: 'Reef Break', par: 2, kind: 'green', hint: 'Two levels, and the surf runs along the left side. The waves push you up the slope, then pull you back.',
    greens: [{ blob: [30, 480, 130, 420, 0, 0.05, 608] }], tee: [40, 860], cup: [-24, 120],
    fence: { poly: [[-270, 960], [230, 960], [230, 20], [-270, 20]] },
    zones: [{ type: 'surf', ...beach(-196, -300, 1300, -1, 130, 14, 2), dir: [1, 0], period: 6.5, phase: 2, reach: 0.95 }, { type: 'water', ...sea(-196, -300, 1300, -1, 14, 2) }],
    terrain: [{ f: 'tier', a: [-260, 420], b: [240, 400], up: [0, 200], h: 4, w: 9 }, { f: 'tilt', down: 180, grade: 0.6 }, { f: 'noise', amp: 0.4, scale: 150, seed: 608 }],
    decor: { umbrellas: 1, shells: 12 } },

  { name: 'Sandbar', par: 2, kind: 'green', hint: 'A long green out on the sandbar, with water on both sides and waves on the right. Down the middle.',
    greens: [{ blob: [0, 500, 90, 460, 0, 0.05, 609] }], tee: [0, 920], cup: [0, 100],
    fence: { poly: [[-250, 1010], [250, 1010], [250, 20], [-250, 20]] },
    zones: [{ type: 'wetsand', ...beach(-118, -300, 1400, -1, 26, 8, 3) }, { type: 'water', ...sea(-118, -300, 1400, -1, 8, 3) },
      { type: 'surf', ...beach(176, -300, 1400, 1, 96, 10, 4), dir: [-1, 0], period: 7, phase: 1, reach: 0.9 }, { type: 'water', ...sea(176, -300, 1400, 1, 10, 4) }],
    terrain: [{ f: 'ridge', a: [0, 960], b: [0, 60], h: 1.4, w: 50 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 150, seed: 609 }],
    decor: { shells: 8 } },

  { name: 'Driftwood', par: 3, kind: 'green', hint: 'Driftwood washed up across the green. Roll through the gap between the logs.',
    greens: [{ blob: [0, 340, 130, 300, 0, 0.06, 610] }], tee: [0, 600], cup: [-10, 96],
    logs: [{ a: [-130, 330], b: [-18, 300], r: 7 }, { a: [24, 290], b: [130, 270], r: 7 }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'tilt', down: 0, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 150, seed: 610 }],
    decor: { umbrellas: 2, shells: 12 } },

  { name: 'Sunset Point', par: 3, kind: 'green', hint: 'Over the lagoon on the rope bridge, past the crab, then along the beach while the waves come in. The hole is on the point.',
    greens: [{ blob: [-20, 640, 130, 600, 0, 0.04, 611] }], tee: [-20, 1200], cup: [-10, 110],
    fence: { poly: [[-250, 1300], [250, 1300], [250, 20], [-250, 20]] },
    zones: [{ type: 'water', blob: [-20, 860, 280, 60, 0, 0.1, 612] }, { type: 'bridge', rect: [-40, 780, 40, 160, 2] },
      { type: 'surf', ...beach(196, -300, 700, 1, 124, 12, 5), dir: [-1, 0], period: 7, phase: 3, reach: 0.95 }, { type: 'water', ...sea(196, -300, 1600, 1, 12, 5) },
      { type: 'sand', blob: [-130, 420, 40, 60, 0, 0.2, 613] }],
    movers: [{ type: 'slider', look: 'crab', x: -20, y: 620, w: 18, h: 14, dx: 70, dy: 0, period: 6 }],
    posts: [[-90, 260, 9]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'tilt', down: 0, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 160, seed: 611 }],
    decor: { umbrellas: 2, shells: 14 } },
]});
})();

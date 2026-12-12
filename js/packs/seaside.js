/* Seaside Links: real putting greens on the dunes. Pot bunkers, a tide channel, a boardwalk. Medium. */
MG.addPack({ id: 'seaside', name: 'Seaside Links', theme: 'seaside', difficulty: 'Medium', kindLabel: 'putting greens', blurb: 'Pot bunkers, a tide channel and a boardwalk', holes: [
  { name: 'Marram', par: 2, kind: 'green', hint: 'The green runs gently towards the sea, down and to the right.',
    greens: [{ blob: [0, 280, 135, 300, 4, 0.08, 1] }], tee: [0, 520], cup: [-24, 64],
    terrain: [{ f: 'tilt', down: 30, grade: 1.2 }, { f: 'noise', amp: 0.8, scale: 180, seed: 11 }] },

  { name: 'Dune Ridge', par: 2, kind: 'green', hint: 'A ridge crosses the green with a hollow on each side. Get over it, then let the slope take it.',
    greens: [{ blob: [0, 330, 150, 360, -6, 0.1, 2] }], tee: [10, 640], cup: [-6, 46],
    terrain: [{ f: 'spine', a: [-150, 372], b: [150, 308], h: 1.9, w: 30, hollow: 0.5 }, { f: 'tilt', down: 0, grade: 0.9 }, { f: 'noise', amp: 0.6, scale: 160, seed: 12 }] },

  { name: 'Harbour Bend', par: 3, kind: 'green', hint: 'The green bends right round a pot bunker. Cut across the rough, or play round on the short grass.',
    greens: [{ blob: [0, 420, 120, 250, 0, 0.08, 3] }, { blob: [190, 150, 220, 105, -8, 0.08, 4] }, { blob: [-6, 196, 112, 110, 0, 0.06, 14] }], tee: [0, 620], cup: [336, 128],
    terrain: [{ f: 'bowl', at: [122, 300], r: 58, depth: 3 }, { f: 'tilt', down: 0, grade: 0.7 }, { f: 'noise', amp: 0.7, scale: 170, seed: 13 }],
    zones: [{ type: 'sand', look: 'pot', blob: [122, 300, 44, 38, 0, 0.15, 5] }] },

  { name: 'Pot Luck', par: 3, kind: 'green', hint: 'Short, but three pot bunkers guard the hole and the green runs back towards you.',
    greens: [{ blob: [0, 210, 150, 250, 0, 0.12, 6] }], tee: [0, 420], cup: [40, 34],
    terrain: [{ f: 'tilt', down: 90, grade: 1.6 }, { f: 'bowl', at: [-40, 150], r: 42, depth: 3 }, { f: 'bowl', at: [96, 104], r: 38, depth: 3 }, { f: 'bowl', at: [24, -52], r: 42, depth: 3 }],
    zones: [{ type: 'sand', look: 'pot', blob: [-40, 150, 32, 28, 0, 0.14, 7] }, { type: 'sand', look: 'pot', blob: [96, 104, 28, 26, 0, 0.14, 8] }, { type: 'sand', look: 'pot', blob: [24, -52, 34, 26, 0, 0.14, 9] }] },

  { name: 'Long Strand', par: 2, kind: 'green', hint: 'Ten metres on a green that leans hard to the left, with a bunker on the low side by the hole.',
    greens: [{ blob: [0, 520, 140, 560, 3, 0.07, 7] }], tee: [0, 1020], cup: [14, 30],
    terrain: [{ f: 'tilt', down: 180, grade: 2.2 }, { f: 'saddle', at: [0, 520], r: 160, h: 1.4, rot: 30 }, { f: 'bowl', at: [-118, 120], r: 44, depth: 3 }, { f: 'noise', amp: 0.8, scale: 220, seed: 14 }],
    zones: [{ type: 'sand', look: 'pot', blob: [-118, 120, 32, 42, 0, 0.14, 10] }] },

  { name: 'Low Tide', par: 3, kind: 'green', hint: 'The channel floods and drains. Go straight across when the tide is out, or take the boardwalk on the left.',
    greens: [{ blob: [0, 660, 150, 160, 0, 0.08, 8] }, { blob: [0, 160, 170, 160, 0, 0.08, 9] }], tee: [30, 720], cup: [34, 118],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.6, scale: 160, seed: 15 }],
    zones: [{ type: 'tide', band: { x0: -420, x1: 420, y: 410, wmax: 100, amp: 14, k: 0.012, seed: 1, period: 9, phase: 0 } },
      { type: 'bridge', rect: [-172, 330, 64, 170] }] },

  { name: 'Tide Race', par: 3, kind: 'green', hint: 'The tide channel crosses the whole green. Time it, or use the boardwalk on the right. The top tier is above the hole.',
    greens: [{ blob: [0, 480, 165, 520, 0, 0.06, 10] }], tee: [-40, 930], cup: [24, 70],
    terrain: [{ f: 'tilt', down: 90, grade: 0.9 }, { f: 'tier', a: [-170, 196], b: [170, 164], up: [0, 60], h: 3, w: 30, len: true, fade: 70 }, { f: 'bowl', at: [-110, 120], r: 40, depth: 3 }],
    zones: [{ type: 'tide', band: { x0: -420, x1: 420, y: 470, wmax: 116, amp: 18, k: 0.01, seed: 2, period: 8, phase: 1 } },
      { type: 'bridge', rect: [100, 380, 72, 180] }, { type: 'sand', look: 'pot', blob: [-110, 120, 30, 32, 0, 0.14, 11] }] },

  { name: 'Sea Breeze', par: 2, kind: 'green', hint: 'A wide, friendly green with a gentle saddle in the middle.',
    greens: [{ blob: [0, 320, 200, 340, 8, 0.1, 11] }], tee: [-60, 640], cup: [62, 44],
    terrain: [{ f: 'saddle', at: [0, 320], r: 200, h: 1.2, rot: 45 }, { f: 'noise', amp: 0.6, scale: 190, seed: 16 }] },

  { name: 'Lighthouse', par: 3, kind: 'green', hint: 'Across the tide channel, up onto the top tier, and past the pot bunkers.',
    greens: [{ blob: [0, 1000, 150, 150, 0, 0.08, 12] }, { blob: [0, 330, 180, 380, -4, 0.07, 13] }], tee: [0, 1080], cup: [-40, 10],
    terrain: [{ f: 'tier', a: [-180, 448], b: [180, 422], up: [0, 200], h: 3.4, w: 32, len: true, fade: 70 }, { f: 'tilt', down: 0, grade: 1.0 }, { f: 'bowl', at: [100, 240], r: 40, depth: 3 }, { f: 'bowl', at: [-150, 120], r: 40, depth: 3 }],
    zones: [{ type: 'tide', band: { x0: -420, x1: 420, y: 760, wmax: 110, amp: 16, k: 0.012, seed: 3, period: 10, phase: 2 } },
      { type: 'bridge', rect: [-200, 680, 60, 160] },
      { type: 'sand', look: 'pot', blob: [100, 240, 30, 30, 0, 0.14, 12] }, { type: 'sand', look: 'pot', blob: [-150, 120, 30, 28, 0, 0.14, 13] }] },
] });

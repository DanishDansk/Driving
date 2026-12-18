/* Autumn Forest: putting greens in a beech and maple wood in October. The wind blows drifts of dry leaves to and fro across
   the greens on the course clock: a ball that runs into a drift dies in it. Wet leaves pressed flat on the paths are as quick
   as ice, old stumps stand on the greens, and the creek costs a stroke like water. Medium. */
(() => {
  // a drift of dry leaves that the wind pushes `dx` cm either way and back, one round every `period` seconds
  const drift = (cx, cy, rx, ry, dx, period, phase, seed, dy = 0) => ({ type: 'leaves', blob: [cx, cy, rx, ry, 0, 0.25, seed], move: { dx, dy, period, phase } });
  const pile = (cx, cy, rx, ry, rot, seed) => ({ type: 'leaves', blob: [cx, cy, rx, ry, rot, 0.25, seed] });
  const wet = (cx, cy, rx, ry, rot, seed) => ({ type: 'wetleaves', blob: [cx, cy, rx, ry, rot, 0.2, seed] });
  const creek = (y, w, x0 = -500, x1 = 500, amp = 14, seed = 1) => ({ type: 'water', band: { x0, x1, y, w, amp, k: 0.012, seed } });
MG.addPack({ id: 'autumn', name: 'Autumn Forest', short: 'Autumn', theme: 'autumn', difficulty: 'Medium', kindLabel: 'putting greens', blurb: 'Leaves on the wind, wet paths and a creek', holes: [
  { name: 'First Leaves', par: 2, kind: 'green', hint: 'The wind blows a drift of leaves to and fro across the green. A ball that runs into it stops dead: putt when your line is clear.',
    greens: [{ blob: [0, 300, 120, 270, 0, 0.06, 1301] }], tee: [0, 530], cup: [0, 96],
    zones: [drift(0, 300, 40, 26, 90, 10, 0, 1302)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1301 }],
    decor: {} },

  { name: 'Wet Path', par: 2, kind: 'green', hint: 'Rain has pressed wet leaves flat across the green, and they are slippery. The ball runs on and on over them: putt softly.',
    greens: [{ blob: [0, 300, 120, 280, 0, 0.06, 1303] }], tee: [0, 540], cup: [10, 96],
    zones: [wet(0, 320, 110, 70, 0.1, 1304)],
    terrain: [{ f: 'tilt', down: 270, grade: 0.8 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1303 }],
    decor: {} },

  { name: 'Old Beech', par: 3, kind: 'green', hint: 'The stump of an old beech stands right on your line, with leaves piled at its foot. Curl it round the side.',
    greens: [{ blob: [0, 410, 130, 380, 0, 0.06, 1305] }], tee: [0, 760], cup: [0, 92],
    zones: [pile(-10, 360, 60, 34, 0.2, 1306), pile(70, 560, 40, 30, 0, 1324)], posts: [[0, 300, 16]],
    terrain: [{ f: 'tilt', down: 0, grade: 0.8 }, { f: 'noise', amp: 0.6, scale: 150, seed: 1305 }],
    decor: {} },

  { name: 'Creekside', par: 3, kind: 'green', hint: 'The green leans towards the creek on the right. Aim up the left and let the slope bring it down to the hole.',
    greens: [{ blob: [-20, 440, 120, 410, 0, 0.06, 1307] }], tee: [-20, 820], cup: [10, 96],
    zones: [{ type: 'water', poly: [[150, -40], [170, 200], [160, 420], [180, 700], [165, 940], [600, 940], [600, -40]] }, wet(-40, 560, 50, 50, 0, 1308)],
    terrain: [{ f: 'tilt', down: 0, grade: 1.6 }, { f: 'noise', amp: 0.6, scale: 150, seed: 1307 }],
    decor: {} },

  { name: 'Windy Glade', par: 2, kind: 'green', hint: 'Two drifts of leaves blow back and forth, each in its own time. Find the moment when both are out of your way.',
    greens: [{ blob: [0, 510, 130, 480, 0, 0.06, 1309] }], tee: [0, 950], cup: [0, 92],
    zones: [drift(-30, 690, 48, 30, 80, 9, 0, 1310), drift(30, 330, 48, 30, -80, 12, 3, 1311), pile(-80, 500, 40, 40, 0, 1325)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'noise', amp: 0.6, scale: 150, seed: 1309 }],
    decor: {} },

  { name: 'Root Ridge', par: 2, kind: 'green', hint: 'Tree roots have pushed up a ridge across the green. Hit it firmly enough to climb over, but the far side runs downhill.',
    greens: [{ blob: [0, 440, 130, 410, 0, 0.06, 1312] }], tee: [0, 820], cup: [-20, 96],
    zones: [pile(70, 230, 40, 30, 0, 1313)],
    terrain: [{ f: 'ridge', a: [-160, 470], b: [160, 420], h: 7, w: 24 }, { f: 'tilt', down: 270, grade: 0.6 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1312 }],
    decor: {} },

  { name: 'Log Bridge', par: 3, kind: 'green', hint: 'The creek runs across the wood. Two greens, with a fallen log laid as a bridge between them: straight over it.',
    greens: [{ blob: [0, 790, 110, 140, 0, 0.06, 1314] }, { blob: [0, 190, 120, 170, 0, 0.06, 1315] }], tee: [0, 900], cup: [0, 110],
    zones: [creek(500, 150, -500, 500, 12, 1.3), { type: 'bridge', rect: [-17, 405, 34, 190, 4] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1314 }],
    decor: {} },

  { name: 'Leaf Hollow', par: 2, kind: 'green', hint: 'The hole sits in a hollow where the leaves gather. A drift blows across its mouth: use the slope, not power.',
    greens: [{ blob: [0, 340, 140, 300, 0, 0.06, 1316] }], tee: [0, 620], cup: [0, 150],
    zones: [drift(0, 260, 34, 24, 70, 8, 1, 1317), pile(-90, 180, 40, 40, 0, 1318), pile(90, 200, 40, 40, 0, 1319)],
    terrain: [{ f: 'bowl', at: [0, 160], r: 150, depth: 6 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1316 }],
    decor: {} },

  { name: 'Harvest Moon', par: 3, kind: 'green', hint: 'The long one home: over the wet path, past the stumps, round the drifting leaves and up to the last green.',
    greens: [{ blob: [0, 1000, 120, 300, 0, 0.06, 1320] }, { blob: [70, 330, 130, 300, -0.2, 0.06, 1321] }], tee: [0, 1260], cup: [80, 96],
    zones: [wet(0, 960, 80, 70, 0, 1322), drift(60, 440, 48, 32, 90, 10, 2, 1323)], posts: [[-40, 690, 14], [100, 660, 14]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'noise', amp: 0.6, scale: 160, seed: 1320 }],
    decor: {} },
]});
})();

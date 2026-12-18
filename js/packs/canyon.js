/* Red Canyon: desert mini golf. Red rock rails, drain pipes, a tilting plank, a mine conveyor. Medium to hard. */
MG.addPack({ id: 'canyon', name: 'Red Canyon', short: 'Canyon', theme: 'canyon', difficulty: 'Hard', kindLabel: 'mini golf', blurb: 'Drain pipes, a mine conveyor and a plank bridge', holes: [
  { name: 'Dry Wash', par: 2, kind: 'mini', hint: 'One rock in the way and a gentle lean to the right.',
    lane: { pts: [[0, 560], [12, 300], [0, 40]], w: 112 }, tee: [0, 520], cup: [0, 88],
    rocks: [[22, 300, 13]],
    terrain: [{ f: 'tilt', down: 0, grade: 0.9 }, { f: 'noise', amp: 0.5, scale: 140, seed: 21 }] },

  { name: 'Mesa', par: 3, kind: 'mini', hint: 'The hole is up on the mesa. Give it enough to climb the step, but not so much it runs off the back.',
    lane: { pts: [[0, 660], [0, 40]], w: 120 }, tee: [0, 620], cup: [22, 112],
    rocks: [[-34, 470, 15]],
    terrain: [{ f: 'tier', a: [-120, 300], b: [120, 300], up: [0, 200], h: 4, w: 24 }, { f: 'mound', at: [10, 150], h: 1.2, r: 160 }] },

  { name: 'Switchback', par: 3, kind: 'mini', hint: 'A hairpin. Bank it round the top, the rock on the outside can help or hurt.',
    lane: { pts: [[0, 470], [0, 210], [50, 116], [160, 116], [210, 210], [210, 390]], w: 102 }, tee: [0, 430], cup: [210, 346],
    rocks: [[105, 84, 12]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.5, scale: 140, seed: 22 }] },

  { name: 'Drain Pipe', par: 3, kind: 'mini', hint: 'A rock wall with one narrow gap on the right. Or drop it in the drain pipe and see where it comes out.',
    lane: { pts: [[0, 520], [0, 50]], w: 112 }, tee: [0, 480], cup: [16, 104],
    walls: [{ rect: [-58, 288, 94, 24, 6], look: 'rock' }],
    pipes: [{ a: [-30, 392], b: [-34, 230], dir: 300, keep: 0.75 }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }] },

  { name: 'Big Slide', par: 3, kind: 'mini', hint: 'Ten metres on a steep side slope. The low side has a bank to catch you.',
    lane: { pts: [[0, 1060], [40, 700], [0, 350], [-20, 60]], w: 140 }, tee: [0, 1020], cup: [-20, 106],
    rocks: [[-30, 620, 14], [30, 330, 12]],
    terrain: [{ f: 'tilt', down: 0, grade: 2.6 }, { f: 'ridge', a: [80, 980], b: [60, 160], h: 2.2, w: 26 }, { f: 'noise', amp: 0.8, scale: 200, seed: 23 }] },

  { name: 'Two Shafts', par: 3, kind: 'mini', hint: 'A rock shelf blocks the way. Go through the gap on the right, or pick a drain. One drain is kind, the other is not.',
    boundary: { rect: [-130, 0, 260, 860, 46] }, tee: [10, 800], cup: [-44, 88],
    walls: [{ rect: [-132, 370, 196, 40, 10], look: 'rock' }],
    pipes: [{ a: [-84, 520], b: [-70, 190], dir: 290, keep: 0.6 }, { a: [70, 620], b: [-96, 760], dir: 80, keep: 0.6 }],
    rocks: [[86, 250, 14]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.7 }, { f: 'noise', amp: 0.6, scale: 160, seed: 24 }] },

  { name: 'Mine Cart', par: 4, kind: 'mini', hint: 'The conveyor carries you to the right, so aim left. Then cross the gully on the plank. It tips you forward once you pass the middle.',
    lane: { pts: [[0, 1060], [0, 780], [-30, 620], [0, 400], [30, 100]], w: 124 }, tee: [0, 1020], cup: [30, 120],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }],
    zones: [{ type: 'belt', rect: [-160, 700, 320, 70], v: [64, 0] },
      { type: 'water', band: { x0: -400, x1: 400, y: 410, w: 110, amp: 10, k: 0.02, seed: 4 } },
      { type: 'plank', rect: [-33, 330, 56, 160], pivot: [-5, 410], axis: [0, 1], grade: 5 }] },

  { name: 'The Arch', par: 3, kind: 'mini', hint: 'Two rocks make an arch. Through the middle is straight to the hole.',
    lane: { pts: [[0, 660], [22, 350], [0, 60]], w: 132 }, tee: [0, 620], cup: [0, 104],
    rocks: [[-38, 336, 21], [52, 336, 21]],
    terrain: [{ f: 'bowl', at: [0, 104], r: 120, depth: 1.4 }, { f: 'noise', amp: 0.6, scale: 160, seed: 25 }] },

  { name: 'Canyon Run', par: 3, kind: 'mini', hint: 'A long run down the canyon: rocks, a step up, and the mine door at the top.',
    lane: { pts: [[0, 1160], [0, 920], [80, 770], [80, 570], [-40, 430], [-40, 230], [20, 60]], w: 122 },
    tee: [0, 1120], cup: [16, 104],
    rocks: [[50, 840, 15], [100, 660, 13], [-4, 560, 14]],
    terrain: [{ f: 'tier', a: [-160, 480], b: [140, 520], up: [-40, 330], h: 3, w: 22 }, { f: 'tilt', down: 0, grade: 0.6 }],
    movers: [{ type: 'gate', x: -32, y: 260, w: 56, h: 10, dx: 30, period: 3.2, hold: 0.55 }] },
] });

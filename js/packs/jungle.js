/* Jungle Temple: mini golf through an overgrown temple. Stone serpents spit jets of water across the lanes on the course clock,
   boulders roll back and forth, stone slabs grind across the doorways, and open pits in the floor cost a stroke like water.
   Steps to climb, moss and mud to slow you. Medium. */
(() => {
  const jet = (x, y, len, dir, period, on, phase, push = 620) => ({ type: 'gust', look: 'jet', rect: dir > 0 ? [x, y - 12, len, 24] : [x - len, y - 12, len, 24], dir: [dir, 0], period, on, phase, push, rise: 0.15, fall: 0.25 });
  const boulder = (x, y, ax, ay, period, phase = 0, r = 18) => ({ type: 'drift', look: 'boulder', x, y, ax, ay, py: 0, period, phase, r });
  const slab = (x, y, w, dx, period, phase = 0) => ({ type: 'slider', look: 'stonedoor', x, y, w, h: 14, dx, dy: 0, period, phase, hold: 0.5 });
  // the two stone posts either side of a doorway the slab slides across
  const frame = (x0, x1, y) => [{ rect: [x0, y - 9, 24, 18, 2], look: 'temple' }, { rect: [x1 - 24, y - 9, 24, 18, 2], look: 'temple' }];
MG.addPack({ id: 'jungle', name: 'Jungle Temple', short: 'Jungle', theme: 'jungle', difficulty: 'Medium', kindLabel: 'mini golf', blurb: 'Serpent jets, rolling boulders and pits', holes: [
  { name: 'Temple Steps', par: 2, kind: 'mini', hint: 'Two stone steps up to the hole. Give it enough to climb both, the stone floor is quick once you are up.',
    lane: { pts: [[0, 580], [0, 40]], w: 130 }, tee: [0, 540], cup: [0, 100], surface: 'temple',
    zones: [{ type: 'moss', blob: [-48, 200, 22, 34, 0.2, 0.3, 1001] }, { type: 'moss', blob: [52, 470, 20, 30, -0.2, 0.3, 1002] }],
    terrain: [{ f: 'tier', a: [-100, 410], b: [100, 410], up: [0, 0], h: 3.5, w: 5 }, { f: 'tier', a: [-100, 260], b: [100, 260], up: [0, 0], h: 3.5, w: 5 },
      { f: 'noise', amp: 0.3, scale: 140, seed: 1001 }],
    decor: { ruins: 3 } },

  { name: 'Serpent Spout', par: 2, kind: 'mini', hint: 'A stone serpent on the left wall spits water across the lane every few seconds. It knocks a passing ball to the right: go between spits.',
    lane: { pts: [[0, 680], [0, 40]], w: 140 }, tee: [0, 640], cup: [0, 100], surface: 'temple',
    zones: [jet(-70, 370, 140, 1, 4, 1.5, 0), { type: 'moss', blob: [50, 200, 22, 30, 0, 0.3, 1003] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1003 }],
    decor: { ruins: 3 } },

  { name: 'Rolling Stone', par: 2, kind: 'mini', hint: 'A boulder rolls back and forth across the lane. It is heavy and it does not stop: time your putt to cross behind it.',
    lane: { pts: [[0, 780], [0, 420], [80, 300], [80, 60]], w: 140 }, tee: [0, 740], cup: [80, 110], surface: 'temple',
    zones: [{ type: 'mud', blob: [96, 230, 30, 26, 0.3, 0.3, 1004] }],
    movers: [boulder(0, 540, 52, 0, 5)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1004 }],
    decor: { ruins: 3 } },

  { name: 'Stone Doors', par: 3, kind: 'mini', hint: 'Two doorways, each with a stone slab grinding from side to side. There is always a gap on one side: line them up.',
    lane: { pts: [[0, 480], [0, 40]], w: 160 }, tee: [0, 440], cup: [0, 90], surface: 'temple',
    walls: [...frame(-80, 80, 310), ...frame(-80, 80, 190)],
    movers: [slab(0, 310, 56, 28, 5), slab(0, 190, 56, 28, 5, 2.4)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1005 }],
    decor: { ruins: 3 } },

  { name: 'Vine Bridge', par: 3, kind: 'mini', hint: 'A pit across the lane, and a bridge of planks and vines over it. Straight over the bridge, then round the bend to the hole.',
    lane: { pts: [[0, 1060], [0, 680], [-70, 500], [-70, 300], [0, 160], [0, 40]], w: 150 }, tee: [0, 1020], cup: [0, 108], surface: 'temple',
    zones: [{ type: 'gap', rect: [-75, 760, 150, 74] }, { type: 'bridge', rect: [-23, 752, 46, 90, 2] },
      { type: 'moss', blob: [-120, 420, 30, 50, 0, 0.3, 1006] }, { type: 'moss', blob: [40, 250, 24, 40, 0, 0.3, 1007] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1006 }],
    decor: { ruins: 4 } },

  { name: 'The Pit', par: 3, kind: 'mini', hint: 'A pit in the middle of the courtyard. Round either side: the mud at its edge will slow you down before you drop in, but not always.',
    lane: { pts: [[0, 860], [0, 600], [0, 300], [0, 60]], w: [130, 250, 250, 130] }, tee: [0, 820], cup: [0, 110], surface: 'temple',
    zones: [{ type: 'mud', blob: [0, 450, 96, 116, 0, 0.12, 1008] }, { type: 'gap', blob: [0, 450, 62, 84, 0, 0.1, 1009] },
      { type: 'moss', blob: [-100, 620, 26, 40, 0, 0.3, 1010] }, { type: 'moss', blob: [100, 280, 26, 40, 0, 0.3, 1011] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1008 }],
    decor: { ruins: 4 } },

  { name: 'Twin Serpents', par: 3, kind: 'mini', hint: 'Two serpents spit across the lane from opposite walls, one after the other, with a step up between them. Find the beat.',
    lane: { pts: [[0, 960], [0, 40]], w: 150 }, tee: [0, 920], cup: [0, 100], surface: 'temple',
    zones: [jet(-75, 620, 150, 1, 4, 1.6, 0), jet(75, 330, 150, -1, 4, 1.6, 2)],
    terrain: [{ f: 'tier', a: [-100, 470], b: [100, 470], up: [0, 0], h: 3.5, w: 5 }, { f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1012 }],
    decor: { ruins: 4 } },

  { name: 'Moss Court', par: 2, kind: 'mini', hint: 'Moss covers the court and takes the pace off. Round the corner, then past the boulder that rolls along the back.',
    lane: { pts: [[0, 660], [0, 380], [-60, 250], [-60, 60]], w: 160 }, tee: [0, 620], cup: [-60, 108], surface: 'temple',
    zones: [{ type: 'moss', blob: [-40, 470, 50, 60, 0.3, 0.3, 1013] }, { type: 'moss', blob: [50, 380, 40, 70, 0, 0.3, 1014] }, { type: 'moss', blob: [-110, 300, 40, 50, 0, 0.3, 1015] }],
    movers: [boulder(-60, 200, 58, 0, 6, 1.2, 17)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1013 }],
    decor: { ruins: 3 } },

  { name: 'Inner Sanctum', par: 4, kind: 'mini', hint: 'Up the steps, round the pit, through the stone door, and past the last serpent to the hole in the sanctum.',
    lane: { pts: [[0, 1160], [0, 820], [100, 680], [100, 420], [0, 280], [0, 60]], w: 160 }, tee: [0, 1120], cup: [0, 104], surface: 'temple',
    zones: [{ type: 'gap', blob: [70, 800, 36, 40, 0, 0.1, 1016] }, jet(-80, 200, 160, 1, 4.5, 1.6, 1),
      { type: 'moss', blob: [140, 600, 24, 40, 0, 0.3, 1017] }],
    walls: frame(20, 180, 540),
    movers: [slab(100, 540, 56, 28, 5.5)],
    terrain: [{ f: 'tier', a: [-100, 960], b: [100, 960], up: [0, 0], h: 3.5, w: 5 }, { f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1016 }],
    decor: { ruins: 4 } },
]});
})();

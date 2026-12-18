/* Komodo Island: putting greens in the dry hills of a national park island. Komodo dragons walk slow rounds on the course
   clock: they are solid and they do not stop for you. Pink sand beaches, savanna grass that kills the pace, lontar palms on
   the greens and the sea, which costs a stroke like water. Medium. */
(() => {
  // the sea along one side of a green: x0 is the shoreline, it wobbles as y runs; the sea lies to `side` (+1 right, -1 left)
  const shoreX = (x0, y, amp, seed) => x0 + amp * Math.sin(y * 0.011 + seed) + amp * 0.5 * Math.sin(y * 0.029 + seed * 1.7);
  const sea = (x0, y0, y1, side, amp, seed) => {
    const P = [];
    for (let y = y0; y <= y1; y += 20) P.push([Math.round(shoreX(x0, y, amp, seed)), y]);
    P.push([x0 + side * 900, y1], [x0 + side * 900, y0]);
    return { poly: P };
  };
  // the pink beach just above the waterline
  const beach = (x0, y0, y1, side, w, amp, seed) => {
    const P = [];
    for (let y = y0; y <= y1; y += 20) P.push([Math.round(shoreX(x0, y, amp, seed) + side * 6), y]);
    for (let y = y1; y >= y0; y -= 20) P.push([Math.round(shoreX(x0, y, amp, seed) - side * w), y]);
    return { poly: P };
  };
  // a dragon on its round: an oval about (x, y), ax across and ay up and down, one lap every `period` seconds
  const dragon = (x, y, ax, ay, period, phase = 0, r = 16) => ({ type: 'drift', look: 'dragon', x, y, ax, ay, period, phase, r });
MG.addPack({ id: 'komodo', name: 'Komodo Island', short: 'Komodo', theme: 'komodo', difficulty: 'Medium', kindLabel: 'putting greens', blurb: 'Dragons on patrol, pink sand and savanna hills', holes: [
  { name: 'Loh Liang', par: 2, kind: 'green', hint: 'A dragon walks a slow round across the green. It is solid and it will not stop for you: putt once it has gone by.',
    greens: [{ blob: [0, 300, 120, 270, 0, 0.06, 701] }], tee: [0, 530], cup: [10, 92],
    zones: [{ type: 'savanna', blob: [-150, 330, 46, 130, 0.1, 0.3, 702] }],
    movers: [dragon(0, 300, 76, 30, 20)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'noise', amp: 0.5, scale: 150, seed: 701 }],
    decor: {} },

  { name: 'Pink Beach', par: 3, kind: 'green', hint: 'The green leans towards the pink sand on the right, and the sea is just past it. Aim up the left side and let it drift.',
    greens: [{ blob: [-20, 390, 108, 340, 0.06, 0.06, 703] }], tee: [-44, 700], cup: [24, 88],
    fence: { poly: [[-260, 800], [300, 800], [300, -10], [-260, -10]] },
    zones: [{ type: 'sand', ...beach(184, -300, 1100, 1, 90, 12, 1) }, { type: 'water', ...sea(184, -300, 1100, 1, 12, 1) },
      { type: 'sand', blob: [-56, 168, 28, 22, 0.3, 0.2, 704] }],
    terrain: [{ f: 'tilt', down: 0, grade: 1.3 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 150, seed: 703 }],
    decor: {} },

  { name: 'Savanna Ridge', par: 2, kind: 'green', hint: 'A ridge runs across the middle of the green. Give it enough to get over the top, but the long grass either side kills the pace.',
    greens: [{ blob: [0, 410, 132, 360, 0, 0.05, 705] }], tee: [0, 750], cup: [-24, 100],
    zones: [{ type: 'savanna', blob: [-118, 440, 50, 100, 0.3, 0.3, 706] }, { type: 'savanna', blob: [122, 370, 50, 100, -0.3, 0.3, 707] }],
    terrain: [{ f: 'ridge', a: [-220, 440], b: [220, 400], h: 9, w: 40 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.5, scale: 150, seed: 705 }],
    decor: {} },

  { name: 'Dragon Crossing', par: 2, kind: 'green', hint: 'Two dragons cross the green, one each way. Watch their pace, then send it through the gap between them.',
    greens: [{ blob: [0, 270, 112, 236, 0, 0.06, 708] }], tee: [0, 480], cup: [0, 70],
    movers: [dragon(0, 190, 120, 12, 15, 0, 15), dragon(0, 340, 120, 12, 17, 3.1, 15)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'noise', amp: 0.4, scale: 140, seed: 708 }],
    decor: {} },

  { name: 'Lontar Grove', par: 3, kind: 'green', hint: 'A long green through the lontar palms, bending left. The trunks bounce dead, so pick your gaps.',
    greens: [{ blob: [40, 780, 120, 240, 0.1, 0.06, 709] }, { blob: [-50, 360, 130, 320, -0.15, 0.06, 710] }], tee: [60, 1000], cup: [-80, 100],
    posts: [[-4, 640, 10], [86, 560, 10], [-100, 470, 10], [-10, 330, 10], [-130, 250, 10], [40, 200, 9]],
    zones: [{ type: 'savanna', blob: [170, 420, 50, 120, 0.2, 0.3, 711] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'mound', at: [20, 520], h: 2.5, r: 140 }, { f: 'noise', amp: 0.5, scale: 160, seed: 709 }],
    decor: {} },

  { name: 'Padar Lookout', par: 3, kind: 'green', hint: 'The sea bites into both sides of the green, and the top half sits up a step. Climb the step firmly, but straight.',
    greens: [{ blob: [0, 460, 140, 400, 0, 0.06, 712] }], tee: [0, 840], cup: [6, 110],
    fence: { poly: [[-330, 940], [330, 940], [330, 10], [-330, 10]] },
    zones: [{ type: 'sand', blob: [-176, 440, 110, 96, 0.2, 0.15, 713] }, { type: 'water', blob: [-226, 440, 110, 90, 0.2, 0.15, 714] },
      { type: 'sand', blob: [180, 300, 110, 96, -0.2, 0.15, 715] }, { type: 'water', blob: [230, 300, 110, 90, -0.2, 0.15, 716] }],
    terrain: [{ f: 'tier', a: [-300, 560], b: [300, 540], up: [0, 200], h: 8, w: 18 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.5, scale: 150, seed: 712 }],
    decor: {} },

  { name: 'Water Hole', par: 3, kind: 'green', hint: 'A dragon walks round the watering hole in the middle. Go either side of the water, and mind the mud on its banks.',
    greens: [{ blob: [0, 490, 176, 420, 0, 0.05, 717] }], tee: [0, 920], cup: [0, 100],
    zones: [{ type: 'mud', blob: [0, 500, 104, 124, 0, 0.15, 718] }, { type: 'water', blob: [0, 500, 70, 92, 0, 0.18, 719] }],
    movers: [dragon(0, 500, 126, 146, 30, 0, 17)],
    terrain: [{ f: 'bowl', at: [0, 500], r: 220, depth: 4 }, { f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.5, scale: 150, seed: 717 }],
    decor: {} },

  { name: 'Rinca Valley', par: 2, kind: 'green', hint: 'A valley runs from the tee towards the hole between two hills. Keep up on its right side: anything you leave on a hillside comes back down to the bottom.',
    greens: [{ blob: [0, 360, 144, 330, 0, 0.06, 720] }], tee: [-96, 660], cup: [104, 130],
    zones: [{ type: 'savanna', blob: [-180, 230, 50, 90, 0.4, 0.3, 721] }, { type: 'savanna', blob: [186, 460, 50, 90, -0.3, 0.3, 722] }],
    terrain: [{ f: 'ridge', a: [-120, 680], b: [10, 300], h: -3.5, w: 56 }, { f: 'mound', at: [-150, 250], r: 160, h: 4.5 }, { f: 'mound', at: [170, 430], r: 160, h: 4 },
      { f: 'noise', amp: 0.5, scale: 150, seed: 720 }],
    decor: {} },

  { name: 'Kanawa Sunset', par: 3, kind: 'green', hint: 'A channel of sea cuts the hole in two: the old jetty is the only way over. Then up past the palms, where a dragon walks by the hole.',
    greens: [{ blob: [30, 920, 132, 220, 0.1, 0.06, 723] }, { blob: [-40, 340, 140, 300, -0.1, 0.06, 724] }], tee: [50, 1110], cup: [-60, 100],
    fence: { poly: [[-300, 1210], [300, 1210], [300, 10], [-300, 10]] },
    zones: [{ type: 'sand', blob: [0, 664, 380, 70, 0, 0.1, 725] }, { type: 'water', blob: [0, 664, 380, 40, 0, 0.12, 726] }, { type: 'bridge', rect: [-16, 610, 72, 110, 2] }],
    posts: [[60, 470, 10], [-110, 420, 10]],
    movers: [dragon(-40, 230, 100, 24, 18, 1.5, 16)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'tilt', down: 180, grade: 0.3 }, { f: 'noise', amp: 0.5, scale: 160, seed: 723 }],
    decor: {} },
]});
})();

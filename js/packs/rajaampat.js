/* Raja Ampat: easy mini golf on the jetties of a lagoon among limestone islets. Shallow currents cross the boards and carry a
   slow ball with them, canoes paddle up and down the channels, limestone karsts stand in the way, and the deep water off the
   boardwalks costs a stroke like water. Easy. */
(() => {
  const canoe = (x, y, dx, period, phase = 0, w = 84, h = 22) => ({ type: 'slider', look: 'canoe', x, y, w, h, dx, dy: 0, period, phase, hold: 0.25 });
MG.addPack({ id: 'rajaampat', name: 'Raja Ampat', short: 'Raja Ampat', theme: 'rajaampat', difficulty: 'Easy', kindLabel: 'mini golf', blurb: 'Jetties, currents and canoes on a clear lagoon', holes: [
  { name: 'Jetty Welcome', par: 2, kind: 'mini', hint: 'A straight run down the jetty, with one old pile in the way. Just off the middle either side.',
    lane: { pts: [[0, 560], [0, 40]], w: 110 }, tee: [0, 520], cup: [0, 100],
    posts: [[6, 310, 8]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 801 }],
    decor: { karsts: 4 } },

  { name: 'Driftwood Bend', par: 3, kind: 'mini', hint: 'The jetty bends right, then back. A driftwood log lies across the inside of the second bend: go round its end.',
    lane: { pts: [[0, 690], [0, 540], [90, 400], [90, 250], [0, 130], [0, 40]], w: 130 }, tee: [0, 650], cup: [6, 108],
    logs: [{ a: [30, 298], b: [92, 314], r: 7 }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 802 }],
    decor: { karsts: 5 } },

  { name: 'Lagoon Current', par: 2, kind: 'mini', hint: 'Shallow water runs across the boards from the left and carries a slow ball to the right. Aim left of the hole, or roll it firmly.',
    lane: { pts: [[0, 760], [0, 40]], w: 150 }, tee: [0, 720], cup: [20, 104],
    zones: [{ type: 'flow', rect: [-90, 380, 150, 64], v: [100, 0] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 803 }],
    decor: { karsts: 5 } },

  { name: 'Canoe Pass', par: 2, kind: 'mini', hint: 'A channel crosses the jetty, flowing back towards you, and a canoe paddles from side to side in it. Go through the side it has just left, and firmly.',
    lane: { pts: [[0, 480], [0, 40]], w: 150 }, tee: [0, 440], cup: [0, 90],
    zones: [{ type: 'flow', rect: [-85, 236, 170, 60], v: [0, 50] }],
    movers: [canoe(0, 266, 45, 6, 0, 58)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 804 }],
    decor: { karsts: 4 } },

  { name: 'Karst Gate', par: 3, kind: 'mini', hint: 'The jetty bends left between two limestone karsts. The gap between them is the way through. Then back right to the hole, but do not cut the corner: the boards are missing there.',
    lane: { pts: [[0, 1060], [0, 720], [-60, 540], [-60, 320], [0, 150], [0, 40]], w: 160 }, tee: [0, 1020], cup: [4, 106],
    walls: [{ blob: [-156, 470, 62, 48, 0.2, 0.2, 805], look: 'karst' }, { blob: [40, 462, 70, 52, -0.2, 0.2, 806], look: 'karst' }],
    zones: [{ type: 'water', blob: [22, 236, 28, 46, 0.2, 0.2, 807] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 805 }],
    decor: { karsts: 6 } },

  { name: 'Wayag Lookout', par: 3, kind: 'mini', hint: 'Up the steps to the lookout deck, then right to the hole. Give the step enough, it is steep.',
    lane: { pts: [[0, 860], [0, 420], [90, 290], [90, 60]], w: 140 }, tee: [0, 820], cup: [90, 110],
    terrain: [{ f: 'tier', a: [-200, 500], b: [200, 500], up: [0, 200], h: 6, w: 14 }, { f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 808 }],
    walls: [{ blob: [-30, 250, 46, 40, 0.3, 0.2, 808], look: 'karst' }],
    decor: { karsts: 7 } },

  { name: 'Two Currents', par: 3, kind: 'mini', hint: 'Two channels cross the jetty, one flowing each way, each with a canoe on it. Cross them firmly and between the canoes.',
    lane: { pts: [[0, 920], [0, 40]], w: 170 }, tee: [0, 880], cup: [-10, 104],
    zones: [{ type: 'flow', rect: [-100, 600, 150, 64], v: [70, 0] }, { type: 'flow', rect: [-50, 320, 150, 64], v: [-70, 0] }],
    movers: [canoe(-24, 632, 26, 7, 0, 76), canoe(24, 352, 26, 8, 2, 76)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 809 }],
    decor: { karsts: 6 } },

  { name: 'Pearl Farm', par: 3, kind: 'mini', hint: 'Rows of mooring posts from the pearl farm. Find a clear line between them: there is one.',
    lane: { pts: [[0, 660], [0, 40]], w: 210 }, tee: [0, 620], cup: [0, 100],
    posts: [[-56, 440, 7], [0, 440, 7], [56, 440, 7], [-28, 290, 7], [28, 290, 7]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 810 }],
    decor: { karsts: 5 } },

  { name: 'Homestay Jetty', par: 3, kind: 'mini', hint: 'Over the deep water on the boardwalk, round the karst, across the canoe channel, then up to the homestay deck.',
    lane: { pts: [[0, 1160], [0, 860], [-90, 660], [-90, 420], [0, 250], [0, 40]], w: 150 }, tee: [0, 1120], cup: [0, 100],
    zones: [{ type: 'water', rect: [-140, 930, 280, 70] }, { type: 'bridge', rect: [-24, 922, 48, 86, 2] },
      { type: 'flow', rect: [-170, 480, 160, 64], v: [0, 60] }],
    walls: [{ blob: [40, 690, 50, 44, 0.4, 0.2, 811], look: 'karst' }],
    movers: [canoe(-90, 512, 30, 6.5, 1, 76)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 811 }],
    decor: { karsts: 6 } },
]});
})();

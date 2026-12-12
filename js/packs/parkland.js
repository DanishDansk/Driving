/* Parkland: mini golf in an old town park. Oaks, a millstream, footbridges. Easy. */
MG.addPack({ id: 'parkland', name: 'Parkland', theme: 'parkland', difficulty: 'Easy', kindLabel: 'mini golf', blurb: 'Oaks, a millstream and footbridges', holes: [
  { name: 'Front Lawn', par: 2, kind: 'mini', hint: 'A straight one to start. The lawn leans a little to the left.',
    lane: { pts: [[0, 560], [0, 40]], w: 110 }, tee: [0, 520], cup: [8, 90],
    terrain: [{ f: 'tilt', down: 180, grade: 0.8 }, { f: 'noise', amp: 0.5, scale: 150, seed: 1 }] },

  { name: 'Oak Roots', par: 2, kind: 'mini', hint: 'A root runs across the lane and the whole hole falls to the right. Aim left of the flag.',
    lane: { pts: [[0, 660], [0, 430], [34, 270], [34, 60]], w: 120 }, tee: [0, 620], cup: [34, 105],
    terrain: [{ f: 'tilt', down: 0, grade: 1.3 }, { f: 'ridge', a: [-90, 390], b: [110, 300], h: 1.5, w: 16 }, { f: 'noise', amp: 0.5, scale: 160, seed: 2 }] },

  { name: 'Hedge Corner', par: 3, kind: 'mini', hint: 'A sharp right turn. The corner is banked, so a firm putt off the far rail swings back in.',
    lane: { pts: [[0, 640], [0, 250], [18, 140], [100, 72], [330, 62]], w: 112 }, tee: [0, 600], cup: [292, 64],
    terrain: [{ f: 'mound', at: [-30, 40], h: 3.2, r: 150 }, { f: 'tilt', down: 0, grade: 0.4 }],
    zones: [{ type: 'sand', blob: [360, 62, 26, 34, 0, 0.12, 3] }] },

  { name: 'The Saucer', par: 2, kind: 'mini', hint: 'The hole sits on top of a saucer. Too soft rolls back, too firm runs off the back.',
    lane: { pts: [[0, 520], [0, -60]], w: 120 }, tee: [0, 480], cup: [0, 70],
    terrain: [{ f: 'mound', at: [0, 70], h: 3.4, r: 130 }] },

  { name: 'Long Meadow', par: 2, kind: 'mini', hint: 'Ten metres with the whole lawn falling to the right. Start it well left and let it ride down.',
    lane: { pts: [[0, 1060], [-30, 720], [-30, 360], [10, 60]], w: 140 }, tee: [0, 1020], cup: [8, 105],
    terrain: [{ f: 'tilt', down: 0, grade: 2.0 }, { f: 'ridge', a: [-120, 560], b: [80, 560], h: -1.2, w: 40 }, { f: 'noise', amp: 0.8, scale: 200, seed: 5 }] },

  { name: 'Two Bridges', par: 3, kind: 'mini', hint: 'Left is the wide bridge and the long way round. Right is the plank: shorter, but there is nothing to stop you falling in.',
    boundary: { rect: [-130, 0, 260, 860, 50] }, tee: [-66, 800], cup: [72, 100],
    walls: [{ rect: [-36, 300, 72, 330, 34], look: 'hedge' }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.5 }, { f: 'noise', amp: 0.5, scale: 170, seed: 6 }],
    zones: [{ type: 'water', band: { x0: -400, x1: 400, y: 470, w: 84, amp: 10, k: 0.02, seed: 1 } },
      { type: 'bridge', rect: [-128, 404, 92, 132] }, { type: 'bridge', rect: [70, 404, 34, 132] }] },

  { name: 'Mill Race', par: 4, kind: 'mini', hint: 'Over the hump, across the footbridge, then time the turnstile. The bridge has no sides.',
    lane: { pts: [[0, 1012], [0, 690], [-14, 610], [-14, 410], [14, 300], [44, 205], [48, 130]], w: 116 },
    tee: [0, 975], cup: [47, 122],
    terrain: [{ f: 'tilt', down: 90, grade: 0.4 }, { f: 'ridge', a: [-80, 880], b: [80, 880], h: 1.6, w: 22 }],
    zones: [{ type: 'water', band: { x0: -420, x1: 420, y: 510, w: 88, amp: 20, k: 0.009, seed: 0.2 } },
      { type: 'bridge', rect: [-52, 420, 76, 180] }],
    movers: [{ type: 'turnstile', x: 14, y: 300, len: 54, width: 6, arms: 4, speed: 0.39 }] },

  { name: 'Lily Pond', par: 2, kind: 'mini', hint: 'Stay right of the pond. The ground dips gently towards the hole.',
    lane: { pts: [[0, 660], [24, 420], [0, 190], [0, 60]], w: 150 }, tee: [10, 620], cup: [0, 110],
    terrain: [{ f: 'bowl', at: [0, 110], r: 120, depth: 1.6 }, { f: 'tilt', down: 180, grade: 0.5 }],
    zones: [{ type: 'water', blob: [-42, 380, 30, 64, 0, 0.12, 3] }] },

  { name: 'Homeward', par: 3, kind: 'mini', hint: 'Over the stream, up the step, through the gate, and into the punchbowl.',
    lane: { pts: [[0, 1160], [0, 880], [-60, 720], [-60, 540], [40, 380], [56, 220], [56, 50]], w: 120 },
    tee: [0, 1120], cup: [56, 96],
    terrain: [{ f: 'tier', a: [-160, 610], b: [80, 610], up: [-60, 500], h: 3.2, w: 22 }, { f: 'bowl', at: [56, 96], r: 130, depth: 2.4 }, { f: 'tilt', down: 0, grade: 0.4 }],
    zones: [{ type: 'water', band: { x0: -400, x1: 400, y: 960, w: 60, amp: 8, k: 0.03, seed: 2 } }, { type: 'bridge', rect: [-30, 900, 60, 120] }],
    movers: [{ type: 'gate', x: 48, y: 300, w: 58, h: 9, dx: 30, period: 3.6, hold: 0.5 }] },
] });

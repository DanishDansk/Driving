/*
 * Mini Golf — levels.js
 *
 * Courses and holes as plain data. All measurements are in centimetres,
 * x → right, y → down. The ball is 4.27 cm across and the hole 10.8 cm, like
 * the real thing; the camera scales each hole to fit the screen.
 * Put the tee near the bottom and the cup near the top: on a phone you pull
 * down towards yourself to shoot up the screen.
 *
 * Hole fields
 *   name, par, hint        hint is shown when the hole starts
 *   tee: [x, y]   cup: [x, y]
 *   boundary: [[x,y],...]  outer rail polygon; the ball stays inside it
 *   walls: [poly, ...]     solid blocks inside the course
 *   bumpers: [[x, y, r]]   round posts
 *   zones: [...]  shape: poly | rect: [x, y, w, h] | circle: [x, y, r]
 *     { type: 'sand' }            heavy rolling resistance
 *     { type: 'ice' }             almost none
 *     { type: 'water' }           +1 stroke, ball goes back to where it was hit from
 *     { type: 'bridge' }          planks over water (list after the water)
 *     { type: 'land' }            grass over water, e.g. an island (list after the water)
 *     { type: 'slope', dir: [dx, dy], grade }   tilted ground, grade in % (10% ≈ steepest a ball can rest on)
 *     { type: 'funnel', circle, grade }         cone: + slopes down to the centre, − is a mound
 *   movers: [...]
 *     { type: 'spinner', x, y, len, width, arms, speed (rad/s, − = anticlockwise), phase }
 *     { type: 'slider', x, y, w, h, dx, dy (travel each way), period (s), phase (rad) }
 *     Leave ≥ 6 cm between a mover's furthest reach and any wall.
 *   portals: [{ a: [x, y], b: [x, y] }]   the ball keeps its speed and direction
 *
 * After editing run `node tools/check-levels.js`. Open index.html?course=lakeside&hole=3 to jump to a hole.
 */
'use strict';

const COURSES = (() => {
  const r2 = v => Math.round(v * 100) / 100;
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  // Points along an arc. Angles in degrees: 0 = right, 90 = down.
  const arc = (cx, cy, r, a0, a1, steps = 6) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = (a0 + (a1 - a0) * i / steps) * Math.PI / 180;
      pts.push([r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))]);
    }
    return pts;
  };
  const roundRect = (x, y, w, h, r, steps = 5) => [
    ...arc(x + r, y + r, r, 180, 270, steps),
    ...arc(x + w - r, y + r, r, 270, 360, steps),
    ...arc(x + w - r, y + h - r, r, 0, 90, steps),
    ...arc(x + r, y + h - r, r, 90, 180, steps),
  ];
  // Organic closed shape (sand, ponds). Same seed = same shape.
  const blob = (cx, cy, rx, ry, wobble = 0.12, seed = 1, steps = 30) => {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const a = i / steps * Math.PI * 2;
      const k = 1 + wobble * (0.6 * Math.sin(3 * a + seed) + 0.4 * Math.sin(5 * a + seed * 2.3));
      pts.push([r2(cx + rx * k * Math.cos(a)), r2(cy + ry * k * Math.sin(a))]);
    }
    return pts;
  };
  // Horizontal band with wavy edges (rivers).
  const band = (x0, x1, yTop, yBot, amp = 2, seed = 0, steps = 14) => {
    const top = [], bot = [];
    for (let i = 0; i <= steps; i++) {
      const x = x0 + (x1 - x0) * i / steps;
      top.push([r2(x), r2(yTop + amp * Math.sin(i * 1.3 + seed))]);
      bot.push([r2(x), r2(yBot + amp * Math.sin(i * 1.1 + seed + 2))]);
    }
    return [...top, ...bot.reverse()];
  };
  // Straight corridor with narrow "waists" (for spinners): waists = [[yCentre, halfHeight, inset]]
  const corridor = (w, h, r, waists) => {
    const right = [], left = [];
    for (const [yc, hh, inset] of [...waists].sort((a, b) => a[0] - b[0])) {
      right.push([w, yc - hh - 10], [w - inset, yc - hh], [w - inset, yc + hh], [w, yc + hh + 10]);
    }
    for (const [yc, hh, inset] of [...waists].sort((a, b) => b[0] - a[0])) {
      left.push([0, yc + hh + 10], [inset, yc + hh], [inset, yc - hh], [0, yc - hh - 10]);
    }
    return [
      ...arc(r, r, r, 180, 270), ...arc(w - r, r, r, 270, 360), ...right,
      ...arc(w - r, h - r, r, 0, 90), ...arc(r, h - r, r, 90, 180), ...left,
    ];
  };

  const meadow = [
    {
      name: 'First Putt', par: 2, hint: 'Drag anywhere, pull back, let go',
      tee: [40, 200], cup: [40, 45],
      boundary: roundRect(0, 0, 80, 230, 12),
    },
    {
      name: 'Elbow', par: 2, hint: 'Use the angled rail',
      tee: [30, 225], cup: [138, 32],
      boundary: [[60, 238], [48, 250], [12, 250], [0, 238], [0, 70], [70, 0], [158, 0], [170, 12], [170, 53], [158, 65], [60, 65]],
    },
    {
      name: 'Three Posts', par: 3, hint: 'Go round, or bank it',
      tee: [45, 212], cup: [45, 40],
      boundary: roundRect(0, 0, 90, 240, 14),
      bumpers: [[45, 140, 3.5], [31, 116, 3], [59, 116, 3]],
    },
    {
      name: 'Sandbox', par: 3, hint: 'Sand stops a ball dead',
      tee: [55, 212], cup: [55, 40],
      boundary: roundRect(0, 0, 100, 240, 14),
      zones: [{ type: 'sand', poly: blob(42, 95, 26, 16, 0.12, 2) }],
    },
    {
      name: 'Zig Zag', par: 3, hint: 'Weave through the gaps',
      tee: [24, 240], cup: [70, 40],
      boundary: roundRect(0, 0, 100, 270, 14),
      walls: [rect(0, 175, 62, 6), rect(38, 95, 62, 6)],
    },
    {
      name: 'Duck Pond', par: 2, hint: 'Water costs a stroke',
      tee: [72, 220], cup: [58, 45],
      boundary: roundRect(0, 0, 110, 250, 16),
      zones: [{ type: 'water', poly: blob(28, 130, 22, 40, 0.1, 3) }],
    },
    {
      name: 'The Bump', par: 2, hint: 'A mound pushes the ball off line',
      tee: [50, 220], cup: [50, 40],
      boundary: roundRect(0, 0, 100, 250, 16),
      zones: [{ type: 'funnel', circle: [50, 125, 30], grade: -6 }],
    },
    {
      name: 'Gateway', par: 2, hint: 'Pick a gap',
      tee: [50, 210], cup: [50, 45],
      boundary: roundRect(0, 0, 100, 240, 14),
      walls: [rect(0, 117, 24, 6), rect(42, 117, 16, 6), rect(76, 117, 24, 6)],
    },
    {
      name: 'Meadow Bowl', par: 3, hint: 'The green dips towards the hole',
      tee: [65, 240], cup: [65, 55],
      boundary: roundRect(0, 0, 130, 270, 18),
      bumpers: [[40, 160, 3], [90, 160, 3], [65, 122, 3]],
      zones: [
        { type: 'funnel', circle: [65, 55, 24], grade: 5 },
        { type: 'sand', poly: blob(110, 72, 11, 15, 0.14, 5) },
      ],
    },
  ];

  const lakeside = [
    {
      name: 'Two Bridges', par: 3, hint: 'Cross on a bridge',
      tee: [60, 222], cup: [75, 40],
      boundary: roundRect(0, 0, 120, 250, 14),
      zones: [
        { type: 'water', poly: band(-10, 130, 104, 136, 2.5, 1) },
        { type: 'bridge', rect: [14, 98, 22, 44] },
        { type: 'bridge', rect: [86, 98, 18, 44] },
      ],
    },
    {
      name: 'Windmill', par: 3, hint: 'Time it through the blades',
      tee: [55, 222], cup: [55, 36],
      boundary: corridor(110, 250, 15, [[125, 21, 7]]),
      movers: [{ type: 'spinner', x: 55, y: 125, len: 34, width: 3.5, arms: 4, speed: 1.4 }],
    },
    {
      name: 'Pinball', par: 3, hint: 'Thread the posts, or use them',
      tee: [55, 225], cup: [55, 28],
      boundary: roundRect(0, 0, 110, 250, 16),
      bumpers: [
        [18, 75, 3], [42, 75, 3], [68, 75, 3], [92, 75, 3],
        [30, 100, 3], [55, 100, 3], [80, 100, 3],
        [18, 125, 3], [42, 125, 3], [68, 125, 3], [92, 125, 3],
        [30, 150, 3], [55, 150, 3], [80, 150, 3],
        [42, 175, 3], [68, 175, 3],
        [44, 44, 2.5], [66, 44, 2.5],
      ],
    },
    {
      name: 'Sand Trap', par: 3, hint: 'Squeeze past the bunker',
      tee: [65, 200], cup: [86, 41],
      boundary: [
        ...arc(65, 65, 65, 180, 360, 16),
        [130, 85], [117.5, 105], [117.5, 130], [130, 150],
        ...arc(115, 205, 15, 0, 90, 4), ...arc(15, 205, 15, 90, 180, 4),
        [0, 150], [12.5, 130], [12.5, 105], [0, 85],
      ],
      zones: [
        { type: 'sand', poly: blob(65, 117.5, 37.5, 20.5, 0.1, 1) },
        { type: 'sand', poly: blob(100, 17.5, 17.5, 7, 0.12, 4) },
        { type: 'sand', poly: blob(37.5, 47.5, 11.25, 8, 0.15, 6) },
      ],
    },
    {
      name: 'Lakeshore', par: 3, hint: 'Cut the corner at your peril',
      tee: [35, 228], cup: [150, 37],
      boundary: [[70, 238], [58, 250], [12, 250], [0, 238], [0, 80], [80, 0], [168, 0], [180, 12], [180, 63], [168, 75], [70, 75]],
      zones: [{ type: 'water', poly: blob(55, 62, 15, 13, 0.1, 7) }],
    },
    {
      name: 'Rush Hour', par: 3, hint: 'Wait for a gap',
      tee: [52.5, 225], cup: [52.5, 32],
      boundary: roundRect(0, 0, 105, 250, 12),
      movers: [
        { type: 'slider', x: 52.5, y: 175, w: 34, h: 7, dx: 22, period: 2.8, phase: 0 },
        { type: 'slider', x: 52.5, y: 125, w: 34, h: 7, dx: -22, period: 2.2, phase: 1 },
        { type: 'slider', x: 52.5, y: 75, w: 34, h: 7, dx: 22, period: 3.4, phase: 2 },
      ],
    },
    {
      name: 'Side Hill', par: 2, hint: 'The green tilts right. Aim high',
      tee: [40, 222], cup: [72, 40],
      boundary: roundRect(0, 0, 110, 250, 14),
      bumpers: [[45, 130, 3], [75, 108, 3]],
      zones: [
        { type: 'slope', rect: [0, 0, 110, 250], dir: [1, 0], grade: 4 },
        { type: 'sand', poly: blob(96, 66, 9, 16, 0.12, 8) },
      ],
    },
    {
      name: 'Island Green', par: 3, hint: 'One bridge in. Don’t run off the island',
      tee: [60, 235], cup: [60, 58],
      boundary: roundRect(0, 0, 120, 260, 16),
      walls: [[...arc(60, 60, 31.5, 195, 345, 10), ...arc(60, 60, 28.5, 345, 195, 10)]],   // guard rail behind the island
      zones: [
        { type: 'water', poly: blob(60, 72, 54, 48, 0.08, 3) },
        { type: 'land', circle: [60, 60, 28] },
        { type: 'bridge', rect: [51, 82, 18, 46] },
        { type: 'funnel', circle: [60, 60, 25], grade: 3 },
      ],
    },
    {
      name: 'Lakeside Finale', par: 4, hint: 'Two ways round... or find the shortcut',
      tee: [70, 217.5], cup: [70, 55],
      boundary: roundRect(0, 0, 140, 250, 27.5),
      walls: [[
        [42.5, 41.25], [62, 41.25], [62, 45.75], [48.5, 45.75], [48.5, 82.75], [91.5, 82.75], [91.5, 45.75],
        [78, 45.75], [78, 41.25], [97.5, 41.25], [97.5, 88.75], [73.5, 88.75], [73.5, 175], [66.5, 175],
        [66.5, 88.75], [42.5, 88.75],
      ]],
      bumpers: [[95, 117.5, 4.5], [120, 136.25, 4.5], [95, 156.25, 4.5]],
      zones: [
        { type: 'water', poly: blob(5, 140, 15, 33.75, 0.1, 2) },
        { type: 'slope', rect: [17.5, 105, 49, 70], dir: [-1, 0], grade: 3 },
        { type: 'sand', poly: blob(120, 63.75, 10.5, 16.5, 0.14, 3) },
      ],
      portals: [{ a: [120, 233.75], b: [23.75, 25] }],
    },
  ];

  const volcano = [
    {
      name: 'Hill Climb', par: 3, hint: 'Hit it hard enough to make the climb',
      tee: [57.5, 225], cup: [57.5, 35],
      boundary: roundRect(0, 0, 115, 250, 15),
      zones: [
        { type: 'slope', rect: [0, 105, 115, 42], dir: [0, 1], grade: 16 },
        { type: 'funnel', circle: [57.5, 72, 20], grade: -10 },
      ],
    },
    {
      name: 'The Volcano', par: 3, hint: 'The hole is on the summit. Speed is everything',
      tee: [60, 215], cup: [60, 75],
      boundary: roundRect(0, 0, 120, 240, 18),
      zones: [
        { type: 'funnel', circle: [60, 75, 32], grade: -11 },
        { type: 'sand', poly: blob(60, 22, 24, 8, 0.12, 9) },
      ],
    },
    {
      name: 'Snake Pit', par: 3, hint: 'The middle lane tilts away from the gap',
      tee: [22, 240], cup: [78, 42],
      boundary: roundRect(0, 0, 110, 270, 14),
      walls: [rect(0, 185, 70, 6), rect(40, 105, 70, 6)],
      zones: [
        { type: 'slope', rect: [0, 111, 110, 74], dir: [1, 0], grade: 6 },
        { type: 'sand', poly: blob(92, 232, 12, 12, 0.14, 4) },
        { type: 'sand', poly: blob(16, 150, 10, 14, 0.14, 6) },
      ],
    },
    {
      name: 'Twin Mills', par: 3, hint: 'Two windmills, turning opposite ways',
      tee: [55, 252], cup: [55, 34],
      boundary: corridor(110, 280, 15, [[95, 15, 11], [190, 15, 11]]),
      movers: [
        { type: 'spinner', x: 55, y: 190, len: 30, width: 3.5, arms: 4, speed: 1.6 },
        { type: 'spinner', x: 55, y: 95, len: 30, width: 3.5, arms: 3, speed: -1.3 },
      ],
    },
    {
      name: 'Ice Rink', par: 3, hint: 'Tilted ice: the ball keeps sliding right',
      tee: [55, 235], cup: [55, 45],
      boundary: roundRect(0, 0, 110, 260, 14),
      bumpers: [[55, 140, 3.5], [30, 112, 3], [80, 112, 3]],
      zones: [
        { type: 'ice', rect: [0, 80, 110, 110] },
        { type: 'slope', rect: [0, 80, 110, 110], dir: [1, 0], grade: 2 },
        { type: 'sand', poly: blob(55, 14, 40, 10, 0.1, 2) },
      ],
    },
    {
      name: 'Knife Edge', par: 3, hint: 'A narrow causeway that leans right',
      tee: [60, 235], cup: [60, 35],
      boundary: roundRect(0, 0, 120, 260, 14),
      zones: [
        { type: 'water', poly: [[-5, 60], [43, 64], [42, 100], [44, 135], [43, 170], [45, 206], [-5, 210]] },
        { type: 'water', poly: [[77, 62], [125, 58], [125, 212], [76, 208], [78, 170], [76, 135], [78, 100]] },
        { type: 'slope', rect: [40, 60, 40, 150], dir: [1, 0], grade: 4 },
      ],
    },
    {
      name: 'Gauntlet', par: 3, hint: 'Block, windmill, block',
      tee: [50, 280], cup: [50, 30],
      boundary: corridor(100, 300, 14, [[150, 20, 8.25]]),
      movers: [
        { type: 'slider', x: 50, y: 230, w: 30, h: 7, dx: 20, period: 2.6, phase: 0 },
        { type: 'spinner', x: 50, y: 150, len: 28, width: 3.5, arms: 4, speed: 1.5 },
        { type: 'slider', x: 50, y: 80, w: 30, h: 7, dx: -20, period: 3.1, phase: 1.2 },
      ],
    },
    {
      name: 'Portal Maze', par: 3, hint: 'A tiny gap, or a portal',
      tee: [60, 225], cup: [80, 45],
      boundary: roundRect(0, 0, 120, 250, 14),
      walls: [rect(10, 92, 110, 6)],
      bumpers: [[60, 150, 3.5]],
      zones: [{ type: 'sand', poly: blob(100, 20, 12, 8, 0.12, 5) }],
      portals: [{ a: [100, 200], b: [25, 48] }],
    },
    {
      name: 'Summit', par: 3, hint: 'Climb, dodge the mill, find the peak',
      tee: [70, 275], cup: [70, 40],
      boundary: roundRect(0, 0, 140, 300, 20),
      bumpers: [[95, 230, 3.5], [48, 238, 3.5]],
      zones: [
        { type: 'water', poly: blob(22, 212, 16, 20, 0.1, 4) },
        { type: 'slope', rect: [0, 150, 140, 35], dir: [0, 1], grade: 14 },
        { type: 'funnel', circle: [70, 40, 20], grade: -8 },
        { type: 'sand', poly: blob(24, 42, 14, 10, 0.12, 6) },
        { type: 'sand', poly: blob(116, 42, 14, 10, 0.12, 7) },
      ],
      movers: [{ type: 'spinner', x: 70, y: 105, len: 30, width: 3.5, arms: 4, speed: 1.2 }],
    },
  ];

  return [
    { id: 'meadow', name: 'Sunny Meadow', difficulty: 'Easy', blurb: 'Straight putts, gentle bends, a little sand', holes: meadow },
    { id: 'lakeside', name: 'Lakeside', difficulty: 'Medium', blurb: 'Water, bridges, a windmill and traffic', holes: lakeside },
    { id: 'volcano', name: 'Volcano Peak', difficulty: 'Hard', blurb: 'Steep climbs, ice, narrow edges, a summit cup', holes: volcano },
  ];
})();

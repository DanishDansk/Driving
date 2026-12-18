/* Pirate Cove: mini golf on a pirate ship and the beach of its hideout. The decks rock from side to side on the course clock
   and tip a rolling ball with them, cannons fire the ball across the water to the next deck or island, and gangplanks are
   the only dry way over. The sea costs a stroke like water. Medium. */
(() => {
  // a rocking deck: tips to and fro across the lane (dir [1, 0]) by up to `grade` %, one roll every `period` seconds
  const deck = (x, y, w, h, grade, period, phase = 0) => ({ type: 'deck', rect: [x, y, w, h], dir: [1, 0], sway: { grade, period, phase } });
  const sea = (x, y, w, h) => ({ type: 'water', rect: [x, y, w, h] });
  const plank = (x, y, w, h) => ({ type: 'bridge', rect: [x, y, w, h, 1] });
  // a cannon: the ball rolls in at its open back (ax, ay), and it fires the ball out of the muzzle `len` cm on, along `deg`,
  // at `speed` cm/s and `loft` cm/s up, so it flies over the water. The barrel is solid from the sides.
  const cannon = (ax, ay, deg, len, speed, loft) => {
    const a = deg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux, hw = 10;
    const p0 = [ax + ux * 9, ay + uy * 9], p1 = [ax + ux * (len - 5), ay + uy * (len - 5)];
    const poly = [[p0[0] + px * hw, p0[1] + py * hw], [p1[0] + px * hw, p1[1] + py * hw], [p1[0] - px * hw, p1[1] - py * hw], [p0[0] - px * hw, p0[1] - py * hw]].map(q => q.map(v => Math.round(v * 10) / 10));
    return { pipe: { a: [ax, ay], b: [Math.round((ax + ux * len) * 10) / 10, Math.round((ay + uy * len) * 10) / 10], dir: deg, r: 9, speed, loft, look: 'cannon' }, wall: { poly, look: 'wood' } };
  };
  // crates stacked either side of an upright cannon (firing up the screen), wall to wall, so the only way on is into the cannon
  const crates = (C, x0, x1) => { const [ax, ay] = C.pipe.a; return [{ rect: [x0 - 10, ay - 60, ax - 10 - (x0 - 10), 52, 2], look: 'crate' }, { rect: [ax + 10, ay - 60, x1 + 10 - (ax + 10), 52, 2], look: 'crate' }]; };
  const C3 = cannon(0, 430, -90, 44, 140, 700), C6 = cannon(60, 520, -90, 44, 190, 520), C9 = cannon(-60, 580, -90, 44, 200, 600);
MG.addPack({ id: 'pirate', name: 'Pirate Cove', short: 'Pirate', theme: 'pirate', difficulty: 'Medium', kindLabel: 'mini golf', blurb: 'Rocking decks, cannons and gangplanks', holes: [
  { name: 'Gangplank', par: 2, kind: 'mini', waterName: 'sea', hint: 'The sea comes right across the lane. The gangplank is the only dry way over: keep it straight.',
    lane: { pts: [[0, 600], [0, 40]], w: 140 }, tee: [0, 560], cup: [0, 100], surface: 'deck',
    zones: [sea(-80, 300, 160, 90), plank(-18, 292, 36, 106)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1101 }],
    decor: {} },

  { name: 'Rolling Deck', par: 2, kind: 'mini', hint: 'The deck rocks from side to side and tips a rolling ball with it. Putt while it is level, or aim off to let the roll bring it back.',
    lane: { pts: [[0, 640], [0, 40]], w: 150 }, tee: [0, 600], cup: [0, 100], surface: 'deck',
    zones: [deck(-80, 170, 160, 360, 3, 6)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1102 }],
    decor: {} },

  { name: 'Cannonball', par: 3, kind: 'mini', waterName: 'sea', hint: 'Too much sea to roll across. Roll the ball into the back of the cannon, between the crates, and it fires you over to the island.',
    lane: { pts: [[0, 680], [0, 40]], w: 150 }, tee: [0, 640], cup: [30, 124], surface: 'deck',
    zones: [sea(-90, 230, 180, 170)], walls: [C3.wall, ...crates(C3, -75, 75)], pipes: [C3.pipe],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1103 }],
    decor: {} },

  { name: 'Powder Kegs', par: 3, kind: 'mini', hint: 'Barrels of powder stand all over the deck. Find the line between them.',
    lane: { pts: [[0, 620], [0, 40]], w: 170 }, tee: [0, 580], cup: [10, 100], surface: 'deck',
    posts: [[-40, 420, 11], [30, 380, 11], [-10, 300, 11], [50, 250, 11], [-50, 220, 11], [0, 180, 10]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1104 }],
    decor: {} },

  { name: 'Two Decks', par: 3, kind: 'mini', waterName: 'sea', hint: 'Two ships tied together by a gangplank. Each deck rolls in its own time, so the second may be tipping the other way.',
    lane: { pts: [[0, 1000], [0, 40]], w: 150 }, tee: [0, 960], cup: [0, 100], surface: 'deck',
    zones: [deck(-80, 600, 160, 300, 3, 6), sea(-80, 470, 160, 110), plank(-20, 462, 40, 126), deck(-80, 150, 160, 300, 3, 6, 2.4)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 150, seed: 1105 }],
    decor: {} },

  { name: 'Broadside', par: 3, kind: 'mini', waterName: 'sea', hint: 'Round the bend to the cannon on the right. It fires you over the water to the deck where the hole is.',
    lane: { pts: [[-60, 980], [-60, 700], [60, 600], [60, 40]], w: 150 }, tee: [-60, 940], cup: [24, 104], surface: 'deck',
    zones: [sea(-20, 300, 160, 180)], walls: [C6.wall, ...crates(C6, -15, 135)], pipes: [C6.pipe],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 150, seed: 1106 }],
    decor: {} },

  { name: 'Treasure Cave', par: 3, kind: 'mini', hint: 'Round the crates to the sand at the back of the cave, where the treasure was buried. Keep out of the soft sand.',
    lane: { pts: [[0, 900], [0, 560], [-80, 420], [-80, 60]], w: 160 }, tee: [0, 860], cup: [-80, 104], surface: 'wetsand',
    zones: [{ type: 'sand', blob: [-30, 260, 40, 50, 0.3, 0.2, 1107] }, { type: 'sand', blob: [40, 600, 30, 46, 0, 0.2, 1108] }],
    walls: [{ rect: [-40, 640, 60, 34, 2], look: 'crate' }, { rect: [-130, 300, 44, 40, 2], look: 'crate' }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.5, scale: 140, seed: 1107 }],
    decor: {} },

  { name: 'Storm Deck', par: 3, kind: 'mini', hint: 'A storm is coming in and the deck rolls hard. The barrels make it tighter. Wait for it to level out before you go.',
    lane: { pts: [[0, 920], [0, 40]], w: 160 }, tee: [0, 880], cup: [0, 100], surface: 'deck',
    zones: [deck(-85, 160, 170, 640, 4.5, 5)],
    posts: [[-45, 560, 10], [45, 440, 10], [-20, 320, 10]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 150, seed: 1108 }],
    decor: {} },

  { name: "Captain's Escape", par: 3, kind: 'mini', waterName: 'sea', hint: 'Over the gangplank, across the rolling deck, into the cannon, and over the sea to the hole by the captain\'s chest.',
    lane: { pts: [[-60, 1360], [-60, 980], [-60, 640], [-60, 40]], w: 160 }, tee: [-60, 1320], cup: [-60, 100], surface: 'deck',
    zones: [sea(-140, 1120, 160, 100), plank(-80, 1112, 40, 116), deck(-140, 760, 160, 320, 3.5, 6, 1), sea(-140, 330, 160, 200)],
    walls: [C9.wall, ...crates(C9, -140, 20)], pipes: [C9.pipe],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 150, seed: 1109 }],
    decor: {} },
]});
})();

/* Long holes, part 3: Sky Islands, Jungle Temple, Pirate Cove, Toy Room, Autumn Forest, Coral Reef. */
(() => {
  const { add, T, zr, zb, bl, br, wall, P, M, mini, greens, rA, rB, rC } = MG.longKit;

  /* ---------------- Sky Islands: a path of land in the open sky, no rails ---------------- */
  {
    const A = rA(1, 260), B = rB(-1, 280), C = rC(1, 290);
    // the island is the route itself; everything else is air, and the edge costs a stroke
    const isle = (R, o) => {
      const xs = R.lane.pts.map(p => p[0]), ys = R.lane.pts.map(p => p[1]), m = R.w / 2 + 70;
      const x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, x1 = Math.max(...xs) + m, y1 = Math.max(...ys) + m;
      return Object.assign({ kind: 'mini', len: R.total - 108, boundary: { rect: [x0, y0, x1 - x0, y1 - y0, 30] }, surface: 'carpet', tee: R.tee, cup: R.cup, decor: {} }, o,
        { zones: [{ type: 'gap', rect: [x0 - 80, y0 - 80, x1 - x0 + 160, y1 - y0 + 160] }, { type: 'land', kind: 'carpet', lane: R.lane }, ...o.zones] });
    };
    const cloud = (R, s, off, rx, ry, seed) => ({ type: 'cloud', blob: [...R.at(s, off), rx, ry, 0, 0.16, seed] });
    const gust = (R, s, len, dir, period, phase) => zr('gust', R, s, len, { dir, period, on: 2.2, phase, push: 90, rise: 0.5, fall: 0.7 }, 60);
    const rock = (R, s, ax, ay, period, phase = 0) => M(R, s, 0, { type: 'drift', look: 'skyrock', ax, ay, period, phase, r: 15 });
    add('sky',
      isle(A, { name: 'Sky Road', par: 4, hint: 'A long road of rock in the open sky, and no rail anywhere. A gust blows across the first stretch and a bank of cloud softens the corner. Slow and straight.',
        zones: [gust(A, 260, 150, [1, 0], 6, 0), cloud(A, 640, 0, 90, 90, 2301), cloud(A, 1560, 60, 50, 60, 2302)],
        movers: [rock(A, 1460, 50, 0, 7)], terrain: T(2301, 0.2) }),
      isle(B, { name: 'Cloud Nine', par: 5, hint: 'Further up. Clouds lie over both corners and will hold a ball that would have rolled off. Two gusts, and a rock that floats across the last leg.',
        zones: [gust(B, 300, 150, [-1, 0], 6, 1), cloud(B, 700, 0, 100, 100, 2303), cloud(B, 1360, 0, 100, 100, 2304), gust(B, 1620, 150, [1, 0], 7, 3), cloud(B, 2400, 0, 70, 80, 2305)],
        movers: [rock(B, 1900, 50, 0, 7, 2)], terrain: T(2302, 0.2) }),
      isle(C, { name: 'Stairway', par: 6, hint: 'The longest road in the sky. Wind on every straight, clouds at every turn, a floating rock, and a very long way down on both sides.',
        zones: [gust(C, 300, 160, [1, 0], 6, 0), cloud(C, 800, 0, 100, 100, 2306), cloud(C, 1480, 0, 100, 100, 2307), gust(C, 1740, 160, [-1, 0], 7, 2), cloud(C, 2180, 0, 100, 100, 2308), cloud(C, 2860, 0, 100, 100, 2309), gust(C, 3080, 130, [1, 0], 6, 4)],
        movers: [rock(C, 2020, 50, 0, 8, 3)], terrain: T(2303, 0.2) }));
  }

  /* ---------------- Jungle Temple ---------------- */
  {
    const A = rA(-1, 160), B = rB(1, 160), C = rC(-1, 165);
    const jet = (R, s, dir, period, phase) => { const [x, y] = R.at(s); return { type: 'gust', look: 'jet', rect: [x - 80, y - 12, 160, 24], dir: [dir, 0], period, on: 1.4, phase, push: 620, rise: 0.15, fall: 0.25 }; };
    const head = (R, s, dir) => { const [x, y] = R.at(s); return { rect: [x - dir * 104 - 12, y - 14, 24, 28, 3], look: 'serpent' }; };
    const boulder = (R, s, ax, ay, period, phase = 0) => M(R, s, 0, { type: 'drift', look: 'boulder', ax, ay, py: 0, period, phase, r: 18 });
    const slab = (R, s, off) => M(R, s, off, { type: 'slider', look: 'stonedoor', w: 80, h: 14, dx: 36, dy: 0, period: 5, hold: 0.5 });
    add('jungle',
      mini(A, { name: 'Processional Way', par: 4, surface: 'temple', hint: 'The long avenue to the temple. A stone serpent spits water across it every few seconds, a pit has opened at the corner, and a boulder rolls before the hole.',
        zones: [jet(A, 320, 1, 4, 0), zr('gap', A, 960, 54), br(A, 960, 54, 0), bl('moss', A, 1160, 30, 40, 30, 2311)],
        movers: [boulder(A, 1500, 50, 0, 6)], walls: [head(A, 320, 1)], terrain: T(2311, 0.3) }),
      mini(B, { name: 'Inner Courts', par: 5, surface: 'temple', hint: 'Court after court. A sliding stone door, two serpents, a pit with a vine bridge and a boulder on patrol. Watch each one through a full turn before you putt.',
        zones: [jet(B, 560, -1, 4, 1), zr('gap', B, 1020, 54), br(B, 1020, 54, -30), jet(B, 1640, 1, 4.5, 2), bl('moss', B, 2300, -30, 44, 30, 2312)],
        movers: [slab(B, 360, 32), boulder(B, 1920, 50, 0, 6, 2)], walls: [head(B, 560, -1), head(B, 1640, 1)], terrain: T(2312, 0.3) }),
      mini(C, { name: 'Heart of the Temple', par: 6, surface: 'temple', hint: 'All the way in to the inner shrine. Three serpents, two pits, two boulders and a door. The temple was built to keep people out.',
        zones: [jet(C, 340, 1, 4, 0), zr('gap', C, 1120, 54), br(C, 1120, 54, 30), jet(C, 1760, -1, 4.5, 1), bl('moss', C, 1340, -30, 40, 30, 2313), zr('gap', C, 2500, 54), br(C, 2500, 54, 0), jet(C, 3100, 1, 4, 2)],
        movers: [boulder(C, 620, 50, 0, 6), slab(C, 2020, -32), boulder(C, 3300, 50, 0, 6, 3)], walls: [head(C, 340, 1), head(C, 1760, -1), head(C, 3100, 1)], terrain: T(2313, 0.3) }));
  }

  /* ---------------- Pirate Cove ---------------- */
  {
    const A = rA(1, 160), B = rB(-1, 160), C = rC(1, 165);
    const deck = (R, s, len, grade, period, phase = 0) => zr('deck', R, s, len, { dir: [1, 0], sway: { grade, period, phase } }, 0);
    const sea = (R, s, len = 60) => zr('water', R, s, len);
    add('pirate',
      mini(A, { name: 'The Long Deck', par: 4, surface: 'deck', waterName: 'sea', hint: 'From stern to bow of the biggest ship in the cove. The first deck rocks with the swell, the sea shows through at the corner, and powder kegs stand before the hole.',
        zones: [deck(A, 220, 260, 3, 6), sea(A, 960), br(A, 960, 60, 0, 78)],
        posts: [P(A, 1500, -36, 9), P(A, 1580, 30, 9), P(A, 1120, 40, 9)], walls: [wall('crate', A, 540, 40, 40, -52, 2)], terrain: T(2321, 0.2) }),
      mini(B, { name: 'Boarding Party', par: 5, surface: 'deck', waterName: 'sea', hint: 'Ship to ship across the gangplanks. Two crossings, two rocking decks and crates lashed down in the worst places.',
        zones: [sea(B, 330), br(B, 330, 60, 26, 78), deck(B, 1560, 300, 3.5, 6, 1), sea(B, 1020), br(B, 1020, 60, -26, 78), deck(B, 440, 180, 3, 7)],
        posts: [P(B, 1260, 30, 9), P(B, 2300, -36, 9), P(B, 2380, 36, 9)], walls: [wall('crate', B, 1940, 40, 40, 52, 2)], terrain: T(2322, 0.2) }),
      mini(C, { name: 'Round the Fleet', par: 6, surface: 'deck', waterName: 'sea', hint: 'Every ship in the cove, one after another. Three gangplanks, three rocking decks, kegs and crates. Wait for the deck to come level.',
        zones: [deck(C, 240, 300, 3, 6), sea(C, 1120), br(C, 1120, 60, 0, 78), deck(C, 1740, 300, 3.5, 7, 2), sea(C, 2500), br(C, 2500, 60, 26, 78), deck(C, 3080, 200, 3, 6, 1), sea(C, 620), br(C, 620, 60, -26, 78)],
        posts: [P(C, 1320, -36, 9), P(C, 2700, 36, 9), P(C, 3310, -40, 9)], walls: [wall('crate', C, 980, 40, 40, 52, 2), wall('crate', C, 2360, 40, 40, -52, 2)], terrain: T(2323, 0.2) }));
  }

  /* ---------------- Toy Room ---------------- */
  {
    const A = rA(-1, 160), B = rB(1, 160), C = rC(-1, 165);
    const train = (R, s, period, phase = 0) => M(R, s, 0, { type: 'train', rx: 130, ry: 54, period, phase, dir: 1, cars: 3 });
    const blocks = (R, s, along, across, off) => wall('toyblock', R, s, along, across, off, 1);
    add('toyroom',
      mini(A, { name: 'Hallway Dash', par: 4, surface: 'playmat', hint: 'Out of the bedroom and down the hall. Bare floorboards run fast, a rug runs slow, the train crosses once, and springs wait by the hole.',
        zones: [zb('floor', A, 240, 200, 160, 0), zb('rug', A, 900, 150, 120, 0)],
        movers: [train(A, 1480, 9)], springs: [P(A, 560, 40, 9), P(A, 1640, -44, 9)], walls: [blocks(A, 1100, 30, 40, -52)], terrain: T(2331, 0.1) }),
      mini(B, { name: 'Rainy Day', par: 5, surface: 'playmat', hint: 'Somebody built a course through the whole upstairs. Block walls to go round, springs that fire the ball back, rugs, and the train twice.',
        zones: [zb('rug', B, 980, 150, 120, 0), zb('floor', B, 1560, 240, 160, 0), zb('rug', B, 2260, 110, 120, 0)],
        movers: [train(B, 420, 9), train(B, 1900, 8, 3)], springs: [P(B, 620, -40, 9), P(B, 1260, 40, 9), P(B, 2420, 44, 9)],
        walls: [blocks(B, 250, 24, 70, 45), blocks(B, 1700, 24, 70, -45)], terrain: T(2332, 0.1) }),
      mini(C, { name: 'The Whole House', par: 6, surface: 'playmat', hint: 'Bedroom, hall, landing, playroom and back. Three train crossings, springs everywhere, walls of blocks and every kind of floor.',
        zones: [zb('floor', C, 240, 240, 165, 0), zb('rug', C, 1060, 150, 120, 0), zb('floor', C, 1700, 300, 165, 0), zb('rug', C, 2440, 150, 120, 0)],
        movers: [train(C, 600, 9), train(C, 2020, 8, 2), train(C, 3120, 9, 4)], springs: [P(C, 380, -40, 9), P(C, 1320, 40, 9), P(C, 1800, 40, 9), P(C, 2700, -40, 9), P(C, 3320, 44, 9)],
        walls: [blocks(C, 1260, 30, 40, -52), blocks(C, 2640, 30, 40, 52)], terrain: T(2333, 0.1) }));
  }

  /* ---------------- Autumn Forest (greens) ---------------- */
  {
    const A = rA(1, 175), B = rB(1, 175), C = rC(1, 185);
    const pile = (R, s, off, rx, ry, seed) => ({ type: 'leaves', blob: [...R.at(s, off), rx, ry, 0, 0.25, seed] });
    const wet = (R, s, off, rx, ry, seed) => ({ type: 'wetleaves', blob: [...R.at(s, off), rx, ry, 0, 0.2, seed] });
    const drift = (R, s, period, phase, seed) => ({ type: 'leaves', blob: [...R.at(s, -50), 40, 34, 0, 0.25, seed], move: { dx: 100, dy: 0, period, phase } });
    const creek = (R, s, seed) => { const [x, y] = R.at(s); return { type: 'water', band: { x0: x - 240, x1: x + 240, y, w: 50, amp: 10, k: 0.012, seed } }; };
    add('autumn',
      greens(A, { name: 'Long Ride', par: 4, hint: 'A long ride through the wood. The wind pushes a drift of leaves to and fro across the first stretch, wet leaves on the corner are slippery, and a pile waits by the hole.',
        zones: [drift(A, 320, 8, 0, 2341), wet(A, 960, 0, 90, 50, 2342), pile(A, 1560, 50, 40, 44, 2343)],
        terrain: T(2341, 0.4, [{ f: 'mound', at: A.at(1250, -40), h: 2, r: 150 }]) }),
      greens(B, { name: 'Over the Creek', par: 5, hint: 'Down to the creek, over the log bridge and up the far bank. Leaves drift on both straights and the bank leans back towards the water.',
        zones: [creek(B, 420, 31), br(B, 392, 56, 26, 78), drift(B, 240, 8, 2, 2344), pile(B, 1020, -50, 60, 36, 2345), drift(B, 1680, 7, 0, 2346), wet(B, 2300, 0, 70, 50, 2347)],
        terrain: T(2342, 0.4, [{ f: 'mound', at: B.at(620), h: 2.4, r: 150 }, { f: 'mound', at: B.at(1900, 40), h: 2, r: 150 }]) }),
      greens(C, { name: 'The Old Forest Road', par: 6, hint: 'The old road right through the forest. Two creeks, three drifts of leaves on the wind, wet patches that run like ice and piles that stop the ball dead.',
        zones: [drift(C, 330, 8, 0, 2348), creek(C, 560, 32), br(C, 532, 56, -26, 78), wet(C, 1120, 0, 90, 50, 2349), drift(C, 1800, 7, 3, 2350), pile(C, 2020, 50, 40, 40, 2351), pile(C, 2500, -50, 60, 36, 2352), creek(C, 3040, 33), br(C, 3012, 56, 0, 78), drift(C, 3200, 8, 1, 2353)],
        terrain: T(2343, 0.4, [{ f: 'mound', at: C.at(1300, 40), h: 2.2, r: 150 }, { f: 'mound', at: C.at(2700, 40), h: 2, r: 150 }]) }));
  }

  /* ---------------- Coral Reef ---------------- */
  {
    const A = rA(-1, 165), B = rB(-1, 165), C = rC(-1, 170);
    const whirl = (R, s, off, r, spin) => ({ type: 'whirl', circle: [...R.at(s, off), r], spin, pull: 60, eye: 0.3 });
    const jelly = (R, s, ax, ay, period, phase = 0) => M(R, s, 0, { type: 'drift', look: 'jelly', ax, ay, period, phase, r: 12, e: 0.3 });
    const grass = (R, s, off, rx, ry, seed) => ({ type: 'seagrass', blob: [...R.at(s, off), rx, ry, 0, 0.25, seed] });
    const coral = (R, s, along, across, off) => wall('coral', R, s, along, across, off, 6);
    add('reef',
      mini(A, { name: 'The Long Swim', par: 4, surface: 'seabed', hint: 'A long lane of sand over the reef. A whirlpool turns on the first straight, the deep cuts across the corner, and jellyfish drift before the hole.',
        zones: [whirl(A, 340, 20, 62, 240), zr('gap', A, 960, 54), br(A, 960, 54, 0), grass(A, 1140, -40, 40, 30, 2361)],
        movers: [jelly(A, 1500, 50, 14, 7)], walls: [coral(A, 560, 30, 40, 54)], terrain: T(2361, 0.2) }),
      mini(B, { name: 'Current Lines', par: 5, surface: 'seabed', hint: 'Two whirlpools turning opposite ways, the deep twice, sea grass and jellyfish. Use the whirlpools: each one will carry the ball round if you enter on the right side.',
        zones: [whirl(B, 360, -20, 62, -240), zr('gap', B, 1020, 54), br(B, 1020, 54, 30), whirl(B, 1700, 20, 62, 240), grass(B, 1300, 40, 40, 30, 2362), zr('gap', B, 2290, 54), br(B, 2290, 54, -30)],
        movers: [jelly(B, 600, 50, 14, 7), jelly(B, 1940, 50, 14, 8, 3)], walls: [coral(B, 2440, 30, 40, 52)], terrain: T(2362, 0.2) }),
      mini(C, { name: 'The Great Reef', par: 6, surface: 'seabed', hint: 'The whole reef from the shallows to the drop-off. Three whirlpools, three crossings of the deep, sea grass, coral heads and a bloom of jellyfish.',
        zones: [whirl(C, 380, 20, 64, 240), zr('gap', C, 1120, 54), br(C, 1120, 54, -30), grass(C, 1320, 40, 40, 30, 2363), whirl(C, 1820, -20, 64, -240), zr('gap', C, 2500, 54), br(C, 2500, 54, 0), grass(C, 2700, -40, 40, 30, 2364), whirl(C, 3180, 0, 60, 240), zr('gap', C, 660, 54), br(C, 660, 54, 30)],
        movers: [jelly(C, 2040, 50, 14, 7), jelly(C, 3330, 46, 12, 8, 2)], walls: [coral(C, 980, 40, 30, 54), coral(C, 2360, 40, 30, -54)], terrain: T(2363, 0.2) }));
  }
})();

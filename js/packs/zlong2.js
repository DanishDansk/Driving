/* Long holes, part 2: Night City Rooftops, Haunted Manor, Moon Base, Tropical Island, Komodo Island, Raja Ampat. */
(() => {
  const { add, T, zr, zb, bl, br, wall, P, M, mini, greens, rA, rB, rC } = MG.longKit;

  /* ---------------- Night City Rooftops ---------------- */
  {
    const A = rA(1, 160), B = rB(-1, 160), C = rC(1, 165);
    const fan = (R, s, off) => M(R, s, off, { type: 'spinner', look: 'fan', len: 42, width: 7, arms: 3, speed: 0.6, hub: 9 });
    const drone = (R, s, phase = 0) => M(R, s, 0, { type: 'slider', look: 'drone', w: 26, h: 26, dx: 50, dy: 0, period: 3.6, phase });
    const pud = (R, s, off, seed) => bl('puddle', R, s, off, 28, 20, seed);
    add('city',
      mini(A, { name: 'Skyline', par: 4, hint: 'Three roofs in a row. A gap between buildings with one walkway, a skylight that sends the ball skating, and a fan before the hole.',
        zones: [zr('gap', A, 300, 56), br(A, 300, 56, 30), zb('glass', A, 900, 150, 110, 0), pud(A, 1160, -40, 2201)],
        movers: [fan(A, 1520, -34)], walls: [wall('ac', A, 540, 40, 44, -50, 3)], terrain: T(2201, 0.2) }),
      mini(B, { name: 'Night Shift', par: 5, hint: 'Across the block by rooftop. Two gaps, puddles from the rain, a steel deck and a delivery drone that will not get out of your way.',
        zones: [zr('gap', B, 330, 56), br(B, 330, 56, -30), pud(B, 560, 30, 2202), zb('metal', B, 980, 140, 120, 0), zr('gap', B, 1690, 56), br(B, 1690, 56, 30), pud(B, 2300, -30, 2203)],
        movers: [drone(B, 1900)], walls: [wall('brick', B, 1260, 44, 40, 50, 3), wall('ac', B, 2420, 40, 40, 46, 3)], terrain: T(2202, 0.2) }),
      mini(C, { name: 'Uptown Express', par: 6, hint: 'Roof to roof to roof, the length of the avenue. Two gaps, glass, steel, fans, a drone and puddles. Keep the ball on the buildings.',
        zones: [zr('gap', C, 360, 56), br(C, 360, 56, 0), zb('glass', C, 1060, 150, 110, 0), pud(C, 2040, 30, 2204), zb('metal', C, 2440, 140, 120, 0), zr('gap', C, 3120, 56), br(C, 3120, 56, 30), pud(C, 1320, -30, 2205)],
        movers: [fan(C, 620, 34), drone(C, 2000, 1), fan(C, 3300, -36)], walls: [wall('ac', C, 2700, 40, 44, 46, 3)], terrain: T(2203, 0.2) }));
  }

  /* ---------------- Haunted Manor ---------------- */
  {
    const A = rA(-1, 160), B = rB(1, 160), C = rC(-1, 165);
    const ghost = (R, s, ax, ay, period, phase = 0) => M(R, s, 0, { type: 'drift', ax, ay, period, phase, r: 14 });
    const book = (R, s, off) => M(R, s, off, { type: 'slider', look: 'bookcase', w: 96, h: 22, dx: 34, dy: 0, period: 5, hold: 0.6 });
    const rug = (R, s, along, across, off = 0) => zb('rug', R, s, along, across, off);
    add('manor',
      mini(A, { name: 'The Long Gallery', par: 4, surface: 'floor', hint: 'Down the gallery of portraits. A thick rug kills the pace, a ghost drifts across the corner, and a floorboard is missing near the end.',
        zones: [rug(A, 260, 150, 120), zr('gap', A, 1500, 50), br(A, 1500, 50, -30)],
        movers: [ghost(A, 960, 0, 50, 6)], walls: [wall('bookcase', A, 560, 24, 60, 50, 2)], terrain: T(2211, 0.2) }),
      mini(B, { name: 'East Wing', par: 5, surface: 'floor', hint: 'Through the east wing: a sliding bookcase, two holes in the floor, rugs and two ghosts who take their time.',
        zones: [zr('gap', B, 1020, 50), br(B, 1020, 50, 30), rug(B, 1620, 140, 120), zr('gap', B, 2290, 50), br(B, 2290, 50, -30)],
        movers: [book(B, 400, -32), ghost(B, 1900, 50, 0, 6), ghost(B, 1250, 0, 46, 7, 2)], terrain: T(2212, 0.2) }),
      mini(C, { name: 'Midnight Tour', par: 6, surface: 'floor', hint: 'Every room of the manor at the stroke of twelve. Ghosts in every corridor, bookcases that move, rugs, and three places where the floor has gone.',
        zones: [rug(C, 300, 140, 120), zr('gap', C, 1120, 50), br(C, 1120, 50, 0), zr('gap', C, 1800, 50), br(C, 1800, 50, 30), rug(C, 2440, 150, 120), zr('gap', C, 3120, 50), br(C, 3120, 50, -30)],
        movers: [ghost(C, 600, 50, 0, 6), book(C, 2020, 32), ghost(C, 2700, 0, 46, 7, 1), ghost(C, 3300, 46, 0, 5, 3)], walls: [wall('bookcase', C, 1320, 60, 24, -52, 2)], terrain: T(2213, 0.2) }));
  }

  /* ---------------- Moon Base ---------------- */
  {
    const A = rA(1, 165), B = rB(1, 165), C = rC(-1, 170);
    const rover = (R, s, phase = 0) => M(R, s, 0, { type: 'slider', look: 'rover', w: 40, h: 24, dx: 54, dy: 0, period: 6, phase });
    const lock = (R, s, off) => M(R, s, off, { type: 'slider', look: 'airlock', w: 80, h: 30, dx: 36, dy: 0, period: 6, hold: 0.7 });
    const dust = (R, s, off, seed) => bl('dust', R, s, off, 30, 36, seed);
    add('moon',
      mini(A, { name: 'Long Traverse', par: 4, surface: 'regolith', hint: 'A long drive across the plain. In low gravity every bump is a jump: the ball flies off the ridge, so think about where it lands. Deep dust stops it dead.',
        zones: [dust(A, 420, 44, 2221), zb('metal', A, 900, 140, 120, 0), dust(A, 1560, -44, 2222)],
        movers: [rover(A, 1460)], terrain: T(2221, 0.3, [{ f: 'mound', at: A.at(300), h: 2, r: 70 }, { f: 'mound', at: A.at(1140), h: 1.8, r: 70 }]) }),
      mini(B, { name: 'Supply Run', par: 5, surface: 'regolith', hint: 'From the lander to the far dome. A crack in the ground with one gantry over it, an airlock door, dust pits and a rover on its rounds.',
        zones: [zr('gap', B, 1020, 54), br(B, 1020, 54, 0), dust(B, 560, -40, 2223), zb('metal', B, 1620, 150, 120, 0), dust(B, 2300, 40, 2224)],
        movers: [lock(B, 380, 34), rover(B, 1900, 2)], terrain: T(2222, 0.3, [{ f: 'mound', at: B.at(1250), h: 1.8, r: 70 }, { f: 'mound', at: B.at(2180), h: 1.6, r: 70 }]) }),
      mini(C, { name: 'Lunar Marathon', par: 6, surface: 'regolith', hint: 'Right round the base. One crack to cross, jumps, dust, steel decks, an airlock and a rover. The ball hangs in the air a long time up here.',
        zones: [dust(C, 360, 40, 2225), zr('gap', C, 1120, 54), br(C, 1120, 54, 0), zb('metal', C, 1740, 150, 120, 0), dust(C, 2020, -40, 2226), dust(C, 3140, 44, 2227)],
        movers: [rover(C, 600), lock(C, 2000, -34)], terrain: T(2223, 0.3, [{ f: 'mound', at: C.at(480), h: 2, r: 70 }, { f: 'mound', at: C.at(1320), h: 1.8, r: 70 }, { f: 'mound', at: C.at(2700), h: 1.8, r: 70 }]) }));
  }

  /* ---------------- Tropical Island (greens) ---------------- */
  {
    const A = rA(-1, 175), B = rB(-1, 175), C = rC(1, 185);
    const crab = (R, s, period, phase = 0) => M(R, s, 0, { type: 'slider', look: 'crab', w: 18, h: 14, dx: 70, dy: 0, period, phase });
    const pool = (R, s, off, rx, ry, seed) => ({ type: 'water', blob: [...R.at(s, off), rx, ry, 0, 0.14, seed] });
    add('tropical',
      greens(A, { name: 'Coconut Walk', par: 4, hint: 'A long, lazy hole under the palms. A rock pool on the left, a beach bunker on the corner, and a crab that crosses in front of the hole.',
        zones: [pool(A, 300, -78, 44, 70, 2231), bl('sand', A, 960, 50, 50, 34, 2232)],
        movers: [crab(A, 1500, 5)], terrain: T(2231, 0.3, [{ f: 'mound', at: A.at(700, 40), h: 1.8, r: 150 }]) }),
      greens(B, { name: 'Lagoon Loop', par: 5, hint: 'Round the lagoon. The inlet has a rope bridge, the sand is soft, and the green falls away towards the water. Two crabs are out for a walk.',
        zones: [zr('water', B, 330, 60, null, 60), br(B, 330, 60, 30, 64), bl('sand', B, 1020, -50, 50, 34, 2233), pool(B, 1700, 80, 44, 80, 2234), bl('sand', B, 2300, 46, 36, 30, 2235)],
        movers: [crab(B, 560, 5), crab(B, 1920, 4.5, 2)], terrain: T(2232, 0.3, [{ f: 'mound', at: B.at(1750, -50), h: 2.2, r: 150 }]) }),
      greens(C, { name: 'Island Tour', par: 6, hint: 'All the way round the island: two inlets, beach sand, rock pools and crabs. Easy does it, there is no hurry here.',
        zones: [bl('sand', C, 360, 50, 34, 50, 2236), zr('water', C, 560, 60, null, 60), br(C, 560, 60, -30, 64), pool(C, 1120, -80, 80, 44, 2237), bl('sand', C, 1800, -50, 34, 50, 2238), pool(C, 2500, 82, 80, 44, 2239), zr('water', C, 3120, 60, null, 60), br(C, 3120, 60, 0, 64)],
        movers: [crab(C, 2000, 5), crab(C, 3300, 4.5, 1)], terrain: T(2233, 0.3, [{ f: 'mound', at: C.at(1180, 50), h: 2, r: 150 }, { f: 'mound', at: C.at(2560, -50), h: 2, r: 150 }]) }));
  }

  /* ---------------- Komodo Island (greens) ---------------- */
  {
    const A = rA(1, 175), B = rB(1, 175), C = rC(-1, 185);
    const dragon = (R, s, ax, ay, period, phase = 0) => M(R, s, 0, { type: 'drift', look: 'dragon', ax, ay, period, phase, r: 16 });
    const grass = (R, s, off, rx, ry, seed) => bl('savanna', R, s, off, rx, ry, seed);
    add('komodo',
      greens(A, { name: 'Dragon Trail', par: 4, hint: 'A long walk over the savanna hills. Tall dry grass grabs the ball, and a dragon patrols the corner: it will not stop for you.',
        zones: [grass(A, 300, 50, 40, 70, 2241), grass(A, 1540, -50, 40, 60, 2242)],
        movers: [dragon(A, 960, 0, 60, 9)], terrain: T(2241, 0.4, [{ f: 'mound', at: A.at(520, -40), h: 2.4, r: 160 }, { f: 'mound', at: A.at(1300, 40), h: -2, r: 150 }]) }),
      greens(B, { name: 'Pink Beach', par: 5, hint: 'Down to the pink sand and back up the ridge. Soft sand on both corners, grass on the ridge, and two dragons sunning themselves on your line.',
        zones: [bl('sand', B, 620, -40, 50, 40, 2243), grass(B, 1020, 50, 70, 40, 2244), bl('sand', B, 1680, 46, 40, 50, 2245), grass(B, 2300, -50, 50, 36, 2246)],
        movers: [dragon(B, 380, 60, 0, 9), dragon(B, 1900, 60, 0, 8, 3)], terrain: T(2242, 0.4, [{ f: 'ridge', a: B.at(760, -200), b: B.at(1300, -200), h: 2.4, w: 80 }, { f: 'mound', at: B.at(1700, -40), h: 2.2, r: 150 }]) }),
      greens(C, { name: 'The Long Patrol', par: 6, hint: 'Follow the dragons on their rounds, the whole length of the island. Grass, sand, an inlet with an old jetty, and three dragons.',
        zones: [grass(C, 360, -50, 40, 70, 2247), bl('sand', C, 1120, 46, 50, 36, 2248), zr('water', C, 1800, 60, null, 60), br(C, 1800, 60, 0, 64), grass(C, 2500, 50, 70, 40, 2249), bl('sand', C, 3140, -46, 36, 44, 2250)],
        movers: [dragon(C, 620, 60, 0, 9), dragon(C, 1300, 0, 60, 8, 2), dragon(C, 2700, 0, 60, 9, 4)], terrain: T(2243, 0.4, [{ f: 'mound', at: C.at(1000, -40), h: 2.4, r: 160 }, { f: 'mound', at: C.at(2050, 40), h: 2, r: 150 }]) }));
  }

  /* ---------------- Raja Ampat ---------------- */
  {
    const A = rA(-1, 160), B = rB(1, 160), C = rC(1, 165);
    const canoe = (R, s, period, phase = 0) => M(R, s, 0, { type: 'slider', look: 'canoe', w: 84, h: 22, dx: 40, dy: 0, period, phase, hold: 0.25 });
    const cur = (R, s, v) => zr('flow', R, s, 46, { v }, 0);
    add('rajaampat',
      mini(A, { name: 'Long Jetty', par: 4, hint: 'The long jetty out to the homestay. A current runs over the boards and carries a slow ball sideways, the lagoon cuts in at the corner, and a canoe is tied across the last stretch.',
        zones: [cur(A, 300, [90, 0]), zr('water', A, 960, 56), br(A, 960, 56, 0)],
        movers: [canoe(A, 1500, 6)], posts: [P(A, 540, 40, 7), P(A, 1140, -36, 7)], terrain: T(2251, 0.2) }),
      mini(B, { name: 'Island Hopper', par: 5, hint: 'Jetty to jetty between the karst islands. Two channels to cross, two currents to read and a canoe coming and going.',
        zones: [cur(B, 330, [-90, 0]), zr('water', B, 1020, 56), br(B, 1020, 56, -30), cur(B, 1640, [100, 0]), zr('water', B, 2290, 56), br(B, 2290, 56, 30)],
        movers: [canoe(B, 1900, 6, 2)], walls: [{ blob: [...B.at(560, 50), 22, 18, 0.2, 0.2, 2252], look: 'karst' }], posts: [P(B, 1260, 30, 7)], terrain: T(2252, 0.2) }),
      mini(C, { name: 'Four Kings', par: 6, hint: 'Named for the four big islands. Currents, two channels, karst rocks on the boards and a canoe. Read the water before every putt.',
        zones: [cur(C, 360, [60, 0]), zr('water', C, 1120, 56), br(C, 1120, 56, 0), cur(C, 1760, [-60, 0]), zr('water', C, 2500, 56), br(C, 2500, 56, 0)],
        movers: [canoe(C, 2020, 6, 3)], walls: [{ blob: [...C.at(1320, -50), 22, 18, 0.2, 0.2, 2253], look: 'karst' }, { blob: [...C.at(2700, 50), 22, 18, 0.2, 0.2, 2254], look: 'karst' }], terrain: T(2253, 0.2) }));
  }
})();

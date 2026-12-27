/* Long holes, part 1: three for each of the first nine courses. Each is a route of straight legs with round corners
   (MG.route), 17 to 34 m long, par 4, 5 and 6, with several of the course's own hazards one after another.
   They are holes 10, 11 and 12 of their course; a round mixes them in (MG.playOrder in app.js).
   Rule of thumb used throughout: nothing nasty within 2.5 m after a corner, so every hazard can be met square on. */
(() => {
  const K = MG.longKit = {};
  K.add = (id, ...holes) => { const P = MG.packById(id); if (P && P.holes.length === 9) P.holes.push(...holes.map(h => Object.assign({ long: true }, h))); };
  K.T = (seed, grade = 0.3, extra = []) => [{ f: 'tilt', down: 90, grade }, { f: 'noise', amp: 0.4, scale: 160, seed }, ...extra];
  K.zr = (type, R, s, len, extra, pad) => Object.assign({ type, rect: R.band(s, len, pad) }, extra);            // right across the lane
  K.zb = (type, R, s, along, across, off, extra) => Object.assign({ type, rect: [...R.box(s, along, across, off), 3] }, extra);
  K.bl = (type, R, s, off, rx, ry, seed, extra) => Object.assign({ type, blob: [...R.at(s, off), rx, ry, 0, 0.18, seed] }, extra);
  // a bridge covers most of the lane (a narrow plank on a 30 m hole is no fun); `off` only nudges it to one side
  K.br = (R, s, len, off = 0, wd = 84) => ({ type: 'bridge', rect: [...R.box(s - 8, len + 16, Math.max(wd, R.w * 0.72 - Math.abs(off) * 0.4), off * 0.5), 2] });
  K.wall = (look, R, s, along, across, off, r = 4) => ({ rect: [...R.box(s, along, across, off), r], look });
  K.P = (R, s, off, r) => [...R.at(s, off), r];
  K.M = (R, s, off, o) => { const [x, y] = R.at(s, off); return Object.assign({ x, y }, o); };                // a moving part at a spot
  K.mini = (R, o) => Object.assign({ kind: 'mini', lane: R.lane, tee: R.tee, cup: R.cup, decor: {} }, o);
  K.greens = (R, o) => Object.assign({ kind: 'greens', lane: R.lane, greens: [{ lane: R.lane }], tee: R.tee, cup: R.cup, decor: {} }, o);
  // the three standard routes: m = 1 turns right first, m = -1 left first
  K.rA = (m, w) => MG.route(0, 1800, m > 0 ? 'U640 R620 U520' : 'U640 L620 U520', w);                       // 17.8 m: hazard spots near 300, 960, 1540
  K.rB = (m, w) => MG.route(0, 2100, m > 0 ? 'U700 R660 U660 L520' : 'U700 L660 U660 R520', w);             // 25.4 m: 330, 1020, 1680, 2300
  K.rC = (m, w) => MG.route(0, 2100, m > 0 ? 'U800 R680 U700 L680 U560' : 'U800 L680 U700 R680 U560', w);   // 34.2 m: 360, 1120, 1800, 2500, 3140
  const { add, T, zr, zb, bl, br, wall, P, M, mini, greens, rA, rB, rC } = K;

  /* ---------------- Parkland ---------------- */
  {
    const A = rA(1, 160), B = rB(-1, 160), C = rC(1, 170);
    add('parkland',
      mini(A, { name: 'Mill Lane', par: 4, hint: 'A long one. Over the millstream by the footbridge, round the corner, and up past the gate to the hole behind the bunker.',
        zones: [zr('water', A, 300, 66), br(A, 300, 66, -30), bl('sand', A, 960, 40, 44, 30, 2101)],
        movers: [M(A, 1500, 30, { type: 'gate', w: 58, h: 9, dx: 30, period: 3.6, hold: 0.5 })],
        posts: [P(A, 520, -40, 7), P(A, 1100, -30, 7)], terrain: T(2101, 0.3, [{ f: 'mound', at: A.at(1000), h: 1.4, r: 120 }]) }),
      mini(B, { name: 'Three Bridges', par: 5, hint: 'The stream crosses your way three times, and each bridge is in a different place. Plan the legs: you will not get there in two.',
        zones: [zr('water', B, 330, 64), br(B, 330, 64, 20), zr('water', B, 1020, 64), br(B, 1020, 64, -20), zr('water', B, 1690, 64), br(B, 1690, 64, 0), bl('sand', B, 2300, -40, 40, 30, 2102)],
        walls: [wall('hedge', B, 1900, 26, 64, 48, 10)],
        posts: [P(B, 560, 30, 7), P(B, 1260, 20, 7)], terrain: T(2102, 0.3, [{ f: 'mound', at: B.at(2250), h: 1.2, r: 130 }]) }),
      mini(C, { name: 'The Grand Tour', par: 6, hint: 'The whole park in one hole: stream, sand, the gate, hedges, the turnstile and a last bridge. Take it a leg at a time.',
        zones: [zr('water', C, 360, 66), br(C, 360, 66, -36), bl('sand', C, 1120, 0, 44, 30, 2103), bl('sand', C, 2500, -40, 44, 30, 2104), zr('water', C, 3130, 60), br(C, 3130, 60, 30)],
        walls: [wall('hedge', C, 620, 26, 70, 50, 10), wall('hedge', C, 2540, 80, 26, 60, 10)],
        movers: [M(C, 1800, -30, { type: 'gate', w: 58, h: 9, dx: 30, period: 3.6, hold: 0.5 }), M(C, 2640, 0, { type: 'turnstile', len: 54, width: 6, arms: 4, speed: 0.39 })],
        posts: [P(C, 1300, -40, 7), P(C, 2000, 36, 7)], terrain: T(2103, 0.3, [{ f: 'mound', at: C.at(1200), h: 1.6, r: 140 }, { f: 'mound', at: C.at(2050), h: -1.2, r: 140 }]) }));
  }

  /* ---------------- Seaside Links (greens) ---------------- */
  {
    const A = rA(-1, 170), B = rB(1, 170), C = rC(-1, 180);
    const pot = (R, s, off, r, seed) => ({ type: 'sand', look: 'pot', blob: [...R.at(s, off), r, r, 0, 0.1, seed] });
    const tide = (R, s, seed, period, phase = 0) => { const [x, y] = R.at(s); return { type: 'tide', band: { x0: x - 240, x1: x + 240, y, wmax: 92, amp: 12, k: 0.012, seed, period, phase } }; };
    add('seaside',
      greens(A, { name: 'Long Shore', par: 4, hint: 'A long links hole. The tide channel fills and empties: cross on the boardwalk or wait for low water. Pot bunkers guard the corner and the hole.',
        zones: [tide(A, 300, 21, 9), br(A, 262, 76, 0, 78), pot(A, 960, -44, 24, 2111), pot(A, 1560, 46, 22, 2112)],
        terrain: T(2111, 0.4, [{ f: 'mound', at: A.at(1000, 30), h: 1.8, r: 130 }, { f: 'bowl', at: A.cup, r: 150, depth: 2 }]) }),
      greens(B, { name: 'Dune Road', par: 5, hint: 'Up and over the dunes. The fairway rolls, and the pot bunkers sit just where a straight ball wants to go.',
        zones: [pot(B, 330, 40, 26, 2113), pot(B, 1020, -40, 24, 2114), tide(B, 1690, 22, 8, 2), br(B, 1652, 76, 26, 78), pot(B, 2300, 36, 22, 2115)],
        terrain: T(2112, 0.4, [{ f: 'mound', at: B.at(480), h: 2.4, r: 150 }, { f: 'mound', at: B.at(1100, 40), h: 2, r: 140 }, { f: 'mound', at: B.at(1900), h: -1.8, r: 150 }]) }),
      greens(C, { name: 'The Old Course', par: 6, hint: 'Out along the shore and back. Two tide channels, six bunkers and a green in a hollow. Bring patience.',
        zones: [pot(C, 360, -44, 24, 2116), tide(C, 560, 23, 9), br(C, 522, 76, 0, 78), pot(C, 1120, 40, 26, 2117), pot(C, 1800, -40, 24, 2118), pot(C, 1960, 44, 22, 2119), tide(C, 3120, 24, 8, 3), br(C, 3082, 76, -26, 78), pot(C, 2500, 0, 24, 2120)],
        terrain: T(2113, 0.4, [{ f: 'mound', at: C.at(1200), h: 2.2, r: 150 }, { f: 'mound', at: C.at(2000, -30), h: 2, r: 140 }, { f: 'bowl', at: C.cup, r: 150, depth: 2.4 }]) }));
  }

  /* ---------------- Red Canyon ---------------- */
  {
    const A = rA(1, 160), B = rB(1, 160), C = rC(-1, 165);
    const gate = (R, s, off) => M(R, s, off, { type: 'gate', w: 56, h: 10, dx: 30, period: 3.2, hold: 0.55 });
    add('canyon',
      mini(A, { name: 'Dry Gulch', par: 4, hint: 'A long run up the gulch. Boulders have rolled into the lane, a creek cuts across it, and a mine gate guards the last stretch.',
        zones: [zr('water', A, 960, 60), br(A, 960, 60, 0)], rocks: [P(A, 300, -30, 14), P(A, 420, 36, 12), P(A, 1100, 40, 12)],
        movers: [gate(A, 1500, -30)], terrain: T(2121, 0.4, [{ f: 'tier', a: A.at(600, -90), b: A.at(600, 90), up: [0, -100], h: 2.4, w: 40 }]) }),
      mini(B, { name: 'Switchback', par: 5, hint: 'The trail climbs the canyon wall in steps. Every ledge is a slope: leave the ball short and it rolls back down.',
        zones: [bl('sand', B, 1020, 30, 44, 30, 2122), zr('water', B, 2290, 56), br(B, 2290, 56, -30)], rocks: [P(B, 330, 30, 13), P(B, 1260, -36, 12), P(B, 1900, 30, 13)],
        walls: [wall('rock', B, 1640, 40, 70, -45, 12)], movers: [gate(B, 500, 30)],
        terrain: T(2122, 0.4, [{ f: 'tier', a: B.at(250, -90), b: B.at(250, 90), up: [0, -100], h: 3, w: 40 }, { f: 'tier', a: B.at(1560, -90), b: B.at(1560, 90), up: [0, -100], h: 3, w: 40 }]) }),
      mini(C, { name: 'Rim to Rim', par: 6, hint: 'All the way across the canyon: boulders, two creeks, a gate, a climb and a bunker of red sand before the hole.',
        zones: [zr('water', C, 360, 60), br(C, 360, 60, 34), bl('sand', C, 1120, -30, 44, 30, 2123), zr('water', C, 2500, 60), br(C, 2500, 60, 0), bl('sand', C, 3140, 40, 30, 40, 2124)],
        rocks: [P(C, 620, -30, 14), P(C, 1300, 40, 12), P(C, 2000, 36, 13), P(C, 2700, -40, 12)],
        walls: [wall('rock', C, 1700, 40, 70, 46, 12)], movers: [gate(C, 1960, -30)],
        terrain: T(2123, 0.4, [{ f: 'tier', a: C.at(280, -90), b: C.at(280, 90), up: [0, -100], h: 2.6, w: 40 }, { f: 'tier', a: C.at(3050, -90), b: C.at(3050, 90), up: [0, -100], h: 2.6, w: 40 }]) }));
  }

  /* ---------------- Alpine Lakes (greens) ---------------- */
  {
    const A = rA(1, 175), B = rB(-1, 175), C = rC(1, 185);
    const lake = (R, s, off, rx, ry, seed) => ({ type: 'water', blob: [...R.at(s, off), rx, ry, 0, 0.14, seed] });
    const mill = (R, s) => M(R, s, 0, { type: 'blade', len: 64, mouth: 26, arms: 4, speed: 0.8, thick: 6 });
    add('alpine',
      greens(A, { name: 'High Pasture', par: 4, hint: 'A long alpine hole. A tarn bites into the fairway on the right, the corner tips towards it, and the green sits on a shelf above.',
        zones: [lake(A, 300, 70, 50, 70, 2131), lake(A, 960, -76, 70, 44, 2132)],
        terrain: T(2131, 0.5, [{ f: 'mound', at: A.at(700, -40), h: 2.6, r: 170 }, { f: 'tier', a: A.at(1420, -100), b: A.at(1420, 100), up: [0, -100], h: 3.4, w: 40 }]) }),
      greens(B, { name: 'Windmill Valley', par: 5, hint: 'Down the valley, through the windmill and up the far side. The sails turn slowly: time the gap. Everything leans towards the lake.',
        zones: [lake(B, 1020, 80, 80, 46, 2133), lake(B, 1700, -78, 46, 80, 2134)],
        movers: [mill(B, 400)], walls: [wall('stone', B, 388, 24, 50, -62, 4), wall('stone', B, 388, 24, 50, 62, 4)],
        terrain: T(2132, 0.5, [{ f: 'mound', at: B.at(1100, -50), h: 2.8, r: 170 }, { f: 'mound', at: B.at(1750, 50), h: 2.4, r: 160 }, { f: 'bowl', at: B.cup, r: 160, depth: 2.4 }]) }),
      greens(C, { name: 'Three Lakes', par: 6, hint: 'The long walk round three lakes. Each one sits on the low side of the fairway, so the safe line is always the high one.',
        zones: [lake(C, 360, -80, 46, 90, 2135), lake(C, 1120, 84, 90, 46, 2136), lake(C, 1820, 80, 46, 90, 2137), zr('water', C, 3130, 56, null, 60), br(C, 3130, 56, 0, 70)],
        terrain: T(2133, 0.5, [{ f: 'mound', at: C.at(420, 60), h: 2.6, r: 170 }, { f: 'mound', at: C.at(1180, -60), h: 2.6, r: 170 }, { f: 'mound', at: C.at(1880, -60), h: 2.4, r: 170 }, { f: 'tier', a: C.at(2420, -100), b: C.at(2420, 100), up: [-100, 0], h: 3, w: 40 }]) }));
  }

  /* ---------------- Classic ---------------- */
  {
    const A = rA(-1, 150), B = rB(1, 150), C = rC(1, 155);
    const spin = (R, s) => M(R, s, 0, { type: 'spinner', len: 52, width: 6, arms: 4, speed: 0.5, hub: 8 });
    add('classic',
      mini(A, { name: 'The Long Elbow', par: 4, hint: 'Old-school mini golf, stretched out: a chicane of boards, a water trap with a plank, and bumpers round the hole.',
        zones: [zr('water', A, 960, 56), br(A, 960, 56, 0, 78)],
        walls: [wall('board', A, 280, 14, 56, -48, 2), wall('board', A, 460, 14, 56, 48, 2)],
        posts: [P(A, 1560, -36, 7), P(A, 1560, 36, 7), P(A, 1640, 0, 7)], terrain: T(2141, 0.2) }),
      mini(B, { name: 'Loop the Loop', par: 5, hint: 'Boards, a spinner, sand and a gap between two walls. Nothing fancy, just a lot of it.',
        zones: [bl('sand', B, 1020, -30, 44, 28, 2142), zr('water', B, 2290, 54), br(B, 2290, 54, 26, 78)],
        walls: [wall('board', B, 300, 14, 80, 40, 2), wall('board', B, 1640, 14, 44, -56, 2), wall('board', B, 1640, 14, 44, 56, 2)],
        movers: [spin(B, 480)], posts: [P(B, 1900, 0, 7)], terrain: T(2142, 0.2, [{ f: 'mound', at: B.at(1250), h: 1.4, r: 110 }]) }),
      mini(C, { name: 'The Marathon', par: 6, hint: 'Every classic trick in one hole. Chicane, water, sand, the gap, a spinner, and bumpers either side of the cup.',
        zones: [zr('water', C, 1120, 56), br(C, 1120, 56, -26, 78), bl('sand', C, 2500, 30, 44, 28, 2143)],
        walls: [wall('board', C, 340, 14, 56, -50, 2), wall('board', C, 520, 14, 56, 50, 2), wall('board', C, 1780, 14, 36, -60, 2), wall('board', C, 1780, 14, 36, 60, 2)],
        movers: [spin(C, 2020)], posts: [P(C, 2700, -36, 7), P(C, 3300, -44, 7), P(C, 3300, 44, 7)],
        terrain: T(2143, 0.2, [{ f: 'mound', at: C.at(1300), h: 1.4, r: 110 }, { f: 'mound', at: C.at(2640), h: -1.2, r: 110 }]) }));
  }

  /* ---------------- Bali Rice Terraces (greens) ---------------- */
  {
    const A = rA(1, 170), B = rB(1, 170), C = rC(-1, 180);
    const chan = (R, s, v) => zr('flow', R, s, 40, { v }, 70);
    const ducks = (R, s, period, phase = 0) => M(R, s, 0, { type: 'slider', look: 'ducks', w: 56, h: 11, dx: 100, dy: 0, period, phase });
    const paddy = (R, s, off, rx, ry, seed) => ({ type: 'water', blob: [...R.at(s, off), rx, ry, 0, 0.1, seed] });
    const step = (R, s, h, up = [0, -100]) => ({ f: 'tier', a: R.at(s, -110), b: R.at(s, 110), up, h, w: 34 });
    add('bali',
      greens(A, { name: 'Terrace Walk', par: 4, hint: 'Three terraces up the hillside. A water channel runs across the first and carries a slow ball sideways, and a line of ducks crosses the last.',
        zones: [chan(A, 300, [110, 0]), br(A, 292, 40, -30, 50), paddy(A, 960, 76, 60, 40, 2151)],
        movers: [ducks(A, 1500, 9)], terrain: T(2151, 0.3, [step(A, 520, 3), step(A, 1400, 3)]) }),
      greens(B, { name: 'Subak', par: 5, hint: 'Follow the water up the hill. Two channels to cross, a paddy on the corner, and steps between the terraces that send a weak putt back.',
        zones: [chan(B, 330, [-110, 0]), br(B, 322, 40, 30, 50), paddy(B, 1020, -78, 70, 40, 2152), chan(B, 1690, [120, 0]), br(B, 1682, 40, -30, 50), paddy(B, 2300, 76, 50, 40, 2153)],
        walls: [wall('bamboo', B, 560, 14, 60, -50, 4)], terrain: T(2152, 0.3, [step(B, 250, 3), step(B, 1560, 3.2)]) }),
      greens(C, { name: 'Temple Road', par: 6, hint: 'The long road to the temple at the top. Channels, paddies, ducks on parade and a shrine wall to go round.',
        zones: [chan(C, 360, [110, 0]), br(C, 352, 40, 0, 50), paddy(C, 1120, 80, 70, 40, 2154), paddy(C, 2500, -80, 70, 40, 2155), chan(C, 3130, [-120, 0]), br(C, 3122, 40, 30, 50)],
        walls: [wall('shrine', C, 1780, 26, 80, 40, 4)], movers: [ducks(C, 600, 9), ducks(C, 2000, 8, 3)],
        terrain: T(2153, 0.3, [step(C, 280, 3), step(C, 1640, 3), step(C, 3040, 3.2)]) }));
  }

  /* ---------------- Kyoto Garden ---------------- */
  {
    const A = rA(-1, 160), B = rB(-1, 160), C = rC(1, 165);
    const shoji = (R, s, off) => M(R, s, off, { type: 'slider', look: 'shoji', w: 74, h: 7, dx: 40, dy: 0, period: 4.5, hold: 0.6 });
    const pond = (R, s, off, rx, ry, seed) => ({ type: 'water', blob: [...R.at(s, off), rx, ry, 0, 0.12, seed] });
    // a bed of raked gravel over a little more than half the lane: there is always a way round on grass
    const gr = (R, s, len, extra, side) => zb('gravel', R, s, len, R.w * 0.58, side * R.w * 0.21, extra);
    add('kyoto',
      mini(A, { name: 'Garden Path', par: 4, hint: 'A long stroll through the garden. Raked gravel slows the ball, the pond sits inside the corner, and a paper screen slides across before the hole.',
        zones: [gr(A, 280, 110, { rake: { dir: [1, 0] } }, 1), pond(A, 960, 50, 50, 28, 2161), bl('moss', A, 1100, -40, 40, 30, 2162)],
        movers: [shoji(A, 1500, -34)], posts: [P(A, 520, 40, 8), P(A, 1640, 44, 8)], terrain: T(2161, 0.3) }),
      mini(B, { name: 'Moon Viewing', par: 5, hint: 'Gravel, moss and the moon bridge over the stream. The lanterns are stone and bounce dead. Leave yourself a straight line to every bridge.',
        zones: [gr(B, 300, 100, { rake: { dir: [1, 1.2], steer: 1.6 } }, -1), zr('water', B, 1020, 60), br(B, 1020, 60, 0, 78), bl('moss', B, 1700, 30, 50, 40, 2163), gr(B, 2260, 90, { rake: { dir: [0, 1] } }, 1)],
        movers: [shoji(B, 1900, 34)], posts: [P(B, 560, -40, 8), P(B, 1260, 36, 8), P(B, 1560, -40, 8)], terrain: T(2162, 0.3) }),
      mini(C, { name: 'The Long Garden', par: 6, hint: 'From the gate to the tea house, the whole garden: two streams, two beds of gravel, moss, a pond and two sliding screens.',
        zones: [gr(C, 330, 110, { rake: { dir: [1, 0] } }, -1), zr('water', C, 1120, 60), br(C, 1120, 60, -26, 78), bl('moss', C, 1300, 30, 44, 30, 2164), gr(C, 1760, 100, { rake: { dir: [1, -1], steer: 1.4 } }, 1), pond(C, 2500, 52, 50, 28, 2165), zr('water', C, 3120, 56), br(C, 3120, 56, 26, 78)],
        movers: [shoji(C, 620, 34), shoji(C, 2020, -34)], posts: [P(C, 1000, 40, 8), P(C, 2700, -40, 8), P(C, 3300, -44, 8)], terrain: T(2163, 0.3) }));
  }

  /* ---------------- Winter Village ---------------- */
  {
    const A = rA(1, 160), B = rB(1, 160), C = rC(-1, 165);
    const sled = (R, s, period, phase = 0) => M(R, s, 0, { type: 'slider', look: 'sled', w: 34, h: 16, dx: 60, dy: 0, period, phase });
    add('winter',
      mini(A, { name: 'Sleigh Road', par: 4, hint: 'Down the village street. Ice makes the ball run on and on, snow stops it short, and a sled crosses near the end.',
        zones: [zr('ice', A, 260, 150, null, 0), bl('snow', A, 960, -40, 50, 34, 2171), bl('snow', A, 1120, 44, 44, 30, 2172)],
        movers: [sled(A, 1500, 5)], walls: [wall('snow', A, 540, 30, 50, -50, 12)], terrain: T(2171, 0.3) }),
      mini(B, { name: 'Frozen Brook', par: 5, hint: 'The brook has frozen over. Putt across the ice and the ball will not stop until it finds carpet or snow. The carousel guards the last leg.',
        zones: [zr('ice', B, 300, 130, null, 0), bl('snow', B, 560, 0, 60, 30, 2173), zr('ice', B, 1000, 110, null, 0), bl('snow', B, 1700, -40, 50, 40, 2174), bl('snow', B, 2300, 40, 40, 40, 2175)],
        movers: [M(B, 1920, 0, { type: 'spinner', look: 'carousel', len: 60, width: 6, arms: 4, speed: 0.6, hub: 12 })], walls: [wall('snow', B, 1260, 50, 30, -50, 12)], terrain: T(2172, 0.3) }),
      mini(C, { name: 'Round the Village', par: 6, hint: 'Once round the whole village. Ice, snowdrifts, two sleds and snowbanks that swallow the bounce. Soft hands on the ice.',
        zones: [bl('snow', C, 360, 40, 44, 50, 2176), zr('ice', C, 1080, 140, null, 0), bl('snow', C, 1320, 0, 30, 60, 2177), zr('ice', C, 1760, 120, null, 0), bl('snow', C, 2500, -40, 50, 34, 2178), zr('ice', C, 3100, 100, null, 0)],
        movers: [sled(C, 600, 5), sled(C, 2020, 4.5, 2)], walls: [wall('snow', C, 2680, 50, 30, 50, 12), wall('snow', C, 3300, 30, 50, -52, 12)], terrain: T(2173, 0.3) }));
  }

  /* ---------------- Volcano ---------------- */
  {
    const A = rA(-1, 160), B = rB(1, 160), C = rC(1, 165);
    const vent = (R, s, off, phase) => ({ type: 'vent', circle: [...R.at(s, off), 30], period: 4, on: 1.3, phase });
    const lava = (R, s, off, rx, ry, seed) => ({ type: 'lava', blob: [...R.at(s, off), rx, ry, 0, 0.15, seed] });
    add('volcano',
      mini(A, { name: 'Lava Tube', par: 4, hint: 'A long crawl up the mountain. Pools of lava on both sides, a river of it across the corner with one bridge, and steam vents by the hole.',
        zones: [lava(A, 300, -60, 14, 50, 2181), lava(A, 520, 60, 14, 50, 2182), zr('lava', A, 960, 60), br(A, 960, 60, 0), vent(A, 1520, -24, 0), vent(A, 1620, 24, 2)],
        terrain: T(2181, 0.4) }),
      mini(B, { name: 'The Caldera Road', par: 5, hint: 'Ash slows you, obsidian sends you skating, and two rivers of lava cross the road. The vents puff every four seconds.',
        zones: [zr('ash', B, 300, 110, null, 0), zr('lava', B, 1020, 60), br(B, 1020, 60, 16), zr('obsidian', B, 1560, 110, null, 0), zr('lava', B, 2290, 54), br(B, 2290, 54, -20)],
        terrain: T(2182, 0.4) }),
      mini(C, { name: 'To the Summit', par: 6, hint: 'From the foot of the mountain to the crater. Lava left and right, three rivers of it, ash, glass and steam. The summit does not come cheap.',
        zones: [lava(C, 330, 62, 14, 60, 2184), zr('lava', C, 520, 60), br(C, 520, 60, -30), zr('ash', C, 1080, 120, null, 0), vent(C, 1300, 0, 1), zr('lava', C, 1800, 60), br(C, 1800, 60, 30), zr('obsidian', C, 2440, 150, null, 0), lava(C, 2690, 50, 30, 24, 2185), zr('lava', C, 3120, 56), br(C, 3120, 56, 0), vent(C, 3290, -36, 0), vent(C, 3290, 36, 2)],
        terrain: T(2183, 0.4) }));
  }
})();

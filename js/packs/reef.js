/* Coral Reef: hard mini golf on the sea floor. Whirlpools swirl a rolling ball round their eye and fling it out on a new
   line, jellyfish drift across the lanes on the course clock (soft, but they still knock you off line), sea grass slows
   the ball, coral walls are dead to bounce off, and where the reef drops into the deep it costs a stroke like water. Hard. */
(() => {
  // a whirlpool: spin > 0 turns the ball clockwise on screen, pull draws it in towards the eye
  const whirl = (x, y, r, spin, pull = 60, eye) => ({ type: 'whirl', circle: [x, y, r], spin, pull, eye });
  const deep = (poly) => ({ type: 'gap', poly });
  const grass = (cx, cy, rx, ry, rot, seed) => ({ type: 'seagrass', blob: [cx, cy, rx, ry, rot, 0.25, seed] });
  const jelly = (x, y, ax, ay, period, phase = 0, r = 10) => ({ type: 'drift', look: 'jelly', x, y, ax, ay, period, phase, r, e: 0.3 });
  const coral = (x, y, w, h) => ({ rect: [x, y, w, h, 6], look: 'coral' });
MG.addPack({ id: 'reef', name: 'Coral Reef', short: 'Reef', theme: 'reef', difficulty: 'Hard', kindLabel: 'mini golf', blurb: 'Whirlpools, jellyfish and the deep', holes: [
  { name: 'Shallows', par: 2, kind: 'mini', hint: 'Sea grass grows in patches on the sand and slows the ball down. Find the line through the bare sand.',
    lane: { pts: [[0, 600], [0, 40]], w: 150 }, tee: [0, 560], cup: [0, 100], surface: 'seabed',
    zones: [grass(-30, 380, 40, 50, 0.3, 1401), grass(40, 250, 40, 46, -0.2, 1402)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.4, scale: 140, seed: 1401 }],
    decor: {} },

  { name: 'Whirlpool', par: 2, kind: 'mini', hint: 'A whirlpool turns on the left of the lane. It swings a ball round with it: go wide right, or use it to curl in.',
    lane: { pts: [[0, 660], [0, 40]], w: 170 }, tee: [0, 620], cup: [20, 100], surface: 'seabed',
    zones: [whirl(-30, 340, 70, 300)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1403 }],
    decor: {} },

  { name: 'The Drop', par: 3, kind: 'mini', hint: 'The reef ends on the right and drops away into the deep. Lose the ball over the edge and it costs a stroke.',
    lane: { pts: [[-30, 800], [-30, 40]], w: 200 }, tee: [-40, 760], cup: [-20, 100], surface: 'seabed',
    zones: [deep([[20, 700], [40, 560], [10, 420], [36, 280], [14, 150], [40, 0], [200, 0], [200, 840], [30, 840]]), grass(-90, 480, 30, 60, 0, 1404)],
    terrain: [{ f: 'tilt', down: 0, grade: 0.8 }, { f: 'noise', amp: 0.4, scale: 140, seed: 1405 }],
    decor: {} },

  { name: 'Jellyfish', par: 2, kind: 'mini', hint: 'Jellyfish drift across the lane. They are soft but they still bounce the ball away: wait for a clear line.',
    lane: { pts: [[0, 820], [0, 40]], w: 170 }, tee: [0, 780], cup: [0, 100], surface: 'seabed',
    movers: [jelly(0, 600, 70, 14, 7, 0, 12), jelly(0, 420, 70, 18, 9, 2.5, 12), jelly(0, 240, 70, 14, 6, 1.2, 12)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1406 }],
    decor: {} },

  { name: 'Coral Garden', par: 3, kind: 'mini', hint: 'Heads of coral make a maze. Coral is dead to bounce off, so plan your angles: banks come off it slow.',
    lane: { pts: [[0, 860], [0, 560], [-70, 420], [-70, 60]], w: 170 }, tee: [0, 820], cup: [-70, 104], surface: 'seabed',
    walls: [coral(-40, 600, 60, 40), coral(-40, 220, 50, 40)],
    zones: [grass(40, 700, 30, 50, 0, 1407)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.4, scale: 140, seed: 1407 }],
    decor: {} },

  { name: 'Eye of the Storm', par: 3, kind: 'mini', hint: 'The hole sits in the eye of a big whirlpool. Come in slowly and it will curl you round towards the middle.',
    lane: { pts: [[0, 880], [0, 480], [0, 40]], w: [150, 300, 300] }, tee: [0, 840], cup: [0, 260], surface: 'seabed',
    zones: [whirl(0, 260, 150, -220, 90, 0.42)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1408 }],
    decor: {} },

  { name: 'Reef Bridge', par: 3, kind: 'mini', hint: 'The deep cuts right across the reef. Only a narrow arch of rock goes over it: line it up and roll straight.',
    lane: { pts: [[0, 860], [0, 40]], w: 170 }, tee: [0, 820], cup: [0, 100], surface: 'seabed',
    zones: [deep([[-700, 400], [700, 380], [700, 520], [-700, 540]]), { type: 'land', kind: 'seabed', rect: [-20, 360, 40, 200, 6] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1409 }],
    decor: {} },

  { name: 'Twin Whirls', par: 3, kind: 'mini', hint: 'Two whirlpools turning opposite ways. Between them the water pulls straight up the middle: thread it.',
    lane: { pts: [[0, 900], [0, 40]], w: 200 }, tee: [0, 860], cup: [0, 100], surface: 'seabed',
    zones: [whirl(-56, 480, 66, 280), whirl(56, 300, 66, -280), grass(60, 640, 30, 40, 0, 1410)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 1410 }],
    decor: {} },

  { name: 'Sunken Arch', par: 4, kind: 'mini', hint: 'Past the jellyfish, round the whirlpool, over the arch above the deep, and in. The reef saves its hardest for last.',
    lane: { pts: [[0, 1300], [0, 900], [80, 700], [80, 40]], w: 180 }, tee: [0, 1260], cup: [80, 104], surface: 'seabed',
    zones: [whirl(40, 780, 60, 260), deep([[-700, 420], [700, 400], [700, 520], [-700, 540]]), { type: 'land', kind: 'seabed', rect: [52, 380, 56, 180, 6] }],
    movers: [jelly(0, 1040, 70, 14, 8)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 1411 }],
    decor: {} },
]});
})();

/* Sky Islands: hard mini golf on little islands floating above a sea of cloud. Roll off any edge and the ball is gone: it
   costs a stroke and you play again from where you hit, like water. Wooden bridges and cloud banks join the islands (a cloud
   is soft and slow), gusts of wind blow across on the course clock and push a rolling ball off line, and loose rocks drift
   through the air. Hard. */
(() => {
  // the open sky round a hole: an invisible limit, and the drop that covers all of it (islands are laid on top)
  const sky = (x0, y0, x1, y1) => ({ boundary: { rect: [x0, y0, x1 - x0, y1 - y0, 30] }, surface: 'carpet' });
  const air = (x0, y0, x1, y1) => ({ type: 'gap', rect: [x0 - 80, y0 - 80, x1 - x0 + 160, y1 - y0 + 160] });
  const isle = (cx, cy, rx, ry, rot, seed, wob = 0.1) => ({ type: 'land', kind: 'carpet', blob: [cx, cy, rx, ry, rot, wob, seed] });
  const span = (x, y, w, h) => ({ type: 'bridge', rect: [x, y, w, h, 2] });
  const cloud = (cx, cy, rx, ry, rot, seed) => ({ type: 'cloud', blob: [cx, cy, rx, ry, rot, 0.16, seed] });
  const gust = (y, h, dir, period, on, phase, push) => ({ type: 'gust', rect: [-400, y, 800, h], dir, period, on, phase, push, rise: 0.5, fall: 0.7 });
  const rock = (x, y, ax, ay, period, phase, r) => ({ type: 'drift', look: 'skyrock', x, y, ax, ay, period, phase, r });
MG.addPack({ id: 'sky', name: 'Sky Islands', short: 'Sky', theme: 'sky', difficulty: 'Hard', kindLabel: 'mini golf', blurb: 'Islands in the clouds, wind and a long way down', holes: [
  { name: 'First Step', par: 2, kind: 'mini', hint: 'Two islands and one bridge. Off any edge and the ball is gone: that costs a stroke and you play again from where you hit.',
    ...sky(-170, 20, 170, 620), tee: [0, 540], cup: [0, 132],
    zones: [air(-170, 20, 170, 620), isle(0, 524, 78, 66, 0.2, 901), isle(0, 160, 100, 96, -0.3, 902), span(-22, 230, 44, 250)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 901 }],
    decor: { islets: 4 } },

  { name: 'Windy Gap', par: 2, kind: 'mini', hint: 'The wind gusts across the bridge every few seconds. Watch the leaves: when they start to blow, a gust is coming. Go in the calm.',
    ...sky(-200, 20, 200, 720), tee: [0, 640], cup: [10, 140],
    zones: [air(-200, 20, 200, 720), isle(0, 624, 88, 70, 0.3, 903), isle(10, 172, 110, 106, -0.2, 904), span(-32, 262, 64, 310),
      gust(330, 170, [1, 0], 6, 2.2, 0, 150)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 903 }],
    decor: { islets: 5 } },

  { name: 'Cloud Hop', par: 3, kind: 'mini', hint: 'Cloud banks join the islands. You can roll on a cloud, but it is soft and slow: hit it firmly enough to get across.',
    ...sky(-220, 20, 220, 800), tee: [-34, 722], cup: [-16, 150],
    zones: [air(-220, 20, 220, 800), isle(-34, 704, 84, 66, 0.2, 905), isle(18, 440, 98, 80, -0.3, 906), isle(-16, 172, 104, 96, 0.1, 907),
      cloud(-10, 578, 84, 74, 0.2, 908), cloud(4, 312, 84, 68, -0.2, 909)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 905 }],
    decor: { islets: 5 } },

  { name: 'Stepping Isles', par: 3, kind: 'mini', hint: 'Four little islands, just touching. The way across zigzags through the narrow joins: it can be done in one, but two is safer.',
    ...sky(-200, 20, 200, 580), tee: [0, 500], cup: [0, 118],
    zones: [air(-200, 20, 200, 580), isle(0, 484, 78, 64, 0, 910, 0.06), isle(-56, 370, 70, 58, 0.4, 911, 0.06), isle(44, 264, 70, 58, -0.4, 912, 0.06), isle(0, 138, 88, 72, 0, 913, 0.06),
      isle(-28, 428, 46, 32, 0.9, 929, 0.04), isle(-6, 318, 46, 32, -0.9, 930, 0.04), isle(22, 202, 46, 32, 0.9, 931, 0.04)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 910 }],
    decor: { islets: 4 } },

  { name: 'Crosswind', par: 3, kind: 'mini', hint: 'A long thin island with two windy stretches, one blowing each way. Wait for the calm on each, and stop on the wide part between them.',
    ...sky(-210, 20, 210, 1080), tee: [0, 1000], cup: [0, 110],
    zones: [air(-210, 20, 210, 1080), { type: 'land', kind: 'carpet', lane: { pts: [[0, 1050], [0, 800], [50, 620], [50, 400], [0, 220], [0, 60]], w: 124 } },
      isle(50, 510, 110, 96, 0.2, 914), isle(0, 1010, 84, 66, 0, 915), isle(0, 120, 94, 84, 0, 916),
      gust(700, 150, [1, 0], 7, 2.4, 0, 100), gust(240, 150, [-1, 0], 7, 2.4, 3.5, 100)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 914 }],
    decor: { islets: 6 } },

  { name: 'Floating Rocks', par: 3, kind: 'mini', hint: 'Loose rocks drift across the long bridge. They are solid: wait for a gap and go.',
    ...sky(-220, 20, 220, 880), tee: [0, 790], cup: [0, 136],
    zones: [air(-220, 20, 220, 880), isle(0, 774, 90, 72, 0.2, 917), isle(0, 200, 140, 150, -0.2, 918), span(-30, 330, 60, 400)],
    movers: [rock(0, 600, 130, 12, 9, 0, 20), rock(0, 440, 120, 10, 11, 2.2, 18)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 917 }],
    decor: { islets: 5 } },

  { name: 'Waterfall Isle', par: 3, kind: 'mini', hint: 'A spring on the big island runs off its edge to the right. Keep away from the pool, and out of the stream: it carries you over the side.',
    ...sky(-260, 20, 260, 1010), tee: [-70, 920], cup: [-60, 196],
    zones: [air(-260, 20, 260, 1010), isle(-70, 904, 88, 70, 0.3, 919), isle(0, 380, 200, 256, 0.1, 920, 0.08), span(-96, 600, 54, 250),
      { type: 'water', blob: [56, 380, 56, 46, 0.3, 0.15, 921] }, { type: 'flow', rect: [96, 370, 76, 30], v: [130, 0] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 150, seed: 919 }],
    decor: { islets: 5 } },

  { name: 'Long Bridge', par: 2, kind: 'mini', hint: 'Two bridges with a little island between them. The wind blows over the first, a rock drifts over the second. Stop on the island if you like.',
    ...sky(-210, 20, 210, 720), tee: [0, 640], cup: [0, 122],
    zones: [air(-210, 20, 210, 720), isle(0, 626, 80, 64, 0.2, 922), isle(0, 404, 62, 52, 0, 923), isle(0, 146, 100, 90, -0.2, 924),
      span(-21, 430, 42, 170), span(-19, 210, 38, 180), gust(460, 120, [-1, 0], 5.5, 1.8, 1, 120)],
    movers: [rock(0, 290, 110, 10, 8, 0.6, 16)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.3, scale: 140, seed: 922 }],
    decor: { islets: 5 } },

  { name: 'Summit Isle', par: 3, kind: 'mini', hint: 'Over the bridge and the cloud, across the windy bridge, then up to the hole on top of the summit. A rock circles the top.',
    ...sky(-260, 20, 260, 1220), tee: [0, 1120], cup: [0, 196],
    zones: [air(-260, 20, 260, 1220), isle(0, 1104, 90, 70, 0.2, 925), span(-22, 840, 44, 220), cloud(-14, 792, 94, 66, 0.1, 926),
      isle(-40, 650, 130, 112, 0.3, 927), span(-25, 330, 50, 230), isle(0, 210, 150, 136, -0.1, 928),
      gust(380, 150, [1, 0], 6, 2, 2, 130)],
    movers: [rock(0, 210, 104, 92, 14, 0, 16)],
    terrain: [{ f: 'mound', at: [0, 196], r: 130, h: 5 }, { f: 'noise', amp: 0.3, scale: 150, seed: 925 }],
    decor: { islets: 6 } },
]});
})();

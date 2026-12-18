/* Bali Rice Terraces: putting greens stepped up a hillside of paddies. Terraces, irrigation channels with bamboo drains, a duck parade, a split gate. Medium. */
MG.addPack({ id: 'bali', name: 'Bali Rice Terraces', theme: 'bali', difficulty: 'Medium', kindLabel: 'putting greens', blurb: 'Terraces, water channels and a duck parade', holes: [
  { name: 'Subak Steps', par: 2, kind: 'green', hint: 'Three low terrace steps up to the hole. Each step eats a little speed.',
    greens: [{ blob: [0, 360, 128, 330, 0, 0.06, 41] }], tee: [0, 640], cup: [12, 82],
    terrain: [
      { f: 'tier', a: [-220, 486], b: [220, 478], up: [0, 300], h: 3.2, w: 8, len: true, fade: 60 },
      { f: 'tier', a: [-220, 318], b: [220, 310], up: [0, 200], h: 3.2, w: 8, len: true, fade: 60 },
      { f: 'tier', a: [-220, 168], b: [220, 172], up: [0, 60], h: 2.6, w: 8, len: true, fade: 60 },
      { f: 'tilt', down: 0, grade: 0.5 }, { f: 'noise', amp: 0.4, scale: 150, seed: 41 }],
    zones: [{ type: 'water', blob: [214, 420, 58, 210, 0, 0.08, 42] }] },

  { name: 'Paddy Edge', par: 2, kind: 'green', hint: 'The green leans towards the paddy on the left. Start right and let it fall.',
    greens: [{ blob: [40, 370, 124, 300, 0, 0.08, 43] }], tee: [70, 640], cup: [24, 116],
    terrain: [{ f: 'tilt', down: 180, grade: 1.3 }, { f: 'tier', a: [-200, 300], b: [240, 316], up: [0, 150], h: 2.6, w: 8, len: true, fade: 60 }, { f: 'noise', amp: 0.5, scale: 160, seed: 43 }],
    zones: [{ type: 'water', blob: [-140, 330, 74, 250, 0, 0.1, 44] }] },

  { name: 'The Channel', par: 3, kind: 'green', hint: 'Water runs across the green under the terrace. Too soft and it carries you off to the drain. The little bridge is the safe way over.',
    greens: [{ blob: [0, 470, 140, 450, 0, 0.06, 45] }], tee: [0, 870], cup: [-30, 92],
    terrain: [{ f: 'tier', a: [-240, 420], b: [240, 420], up: [0, 200], h: 5.5, w: 9, len: true, fade: 60 }, { f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.4, scale: 150, seed: 45 }],
    zones: [{ type: 'flow', rect: [-250, 438, 452, 36], v: [110, 0] }, { type: 'bridge', rect: [-76, 432, 40, 48] }],
    pipes: [{ a: [192, 456], b: [118, 720], dir: 250, keep: 0.4, r: 18, look: 'bamboo' }] },

  { name: 'Duck Parade', par: 2, kind: 'green', hint: 'The ducks walk the green all day. Let them pass, then go.',
    greens: [{ blob: [0, 330, 130, 300, 0, 0.06, 46] }], tee: [0, 590], cup: [10, 88],
    terrain: [{ f: 'tilt', down: 90, grade: 0.6 }, { f: 'tier', a: [-200, 400], b: [200, 404], up: [0, 200], h: 2.4, w: 8, len: true, fade: 60 }, { f: 'noise', amp: 0.4, scale: 140, seed: 46 }],
    movers: [{ type: 'slider', look: 'ducks', x: 0, y: 240, w: 64, h: 11, dx: 110, dy: 0, period: 9 }] },

  { name: 'Three Channels', par: 2, kind: 'green', hint: 'Two channels flow opposite ways under two terraces. Cross each one firmly, or use the bridges.',
    greens: [{ blob: [20, 560, 150, 530, 0, 0.05, 52] }], tee: [40, 1040], cup: [40, 92],
    terrain: [
      { f: 'tier', a: [-260, 768], b: [300, 768], up: [0, 600], h: 7.5, w: 10, len: true, fade: 60 },
      { f: 'tier', a: [-260, 468], b: [300, 468], up: [0, 300], h: 7.5, w: 10, len: true, fade: 60 },
      { f: 'tilt', down: 150, grade: 1.2 }, { f: 'noise', amp: 0.4, scale: 170, seed: 52 }],
    zones: [{ type: 'water', blob: [-150, 300, 60, 220, 0, 0.1, 57] },
      { type: 'flow', rect: [-220, 786, 440, 50], v: [130, 0] }, { type: 'bridge', rect: [-120, 780, 40, 62] },
      { type: 'flow', rect: [-180, 486, 440, 50], v: [-130, 0] }, { type: 'bridge', rect: [120, 480, 40, 62] }],
    pipes: [{ a: [210, 811], b: [120, 960], dir: 250, keep: 0.4, r: 20, look: 'bamboo' }, { a: [-170, 511], b: [-80, 660], dir: 290, keep: 0.4, r: 20, look: 'bamboo' }],
    movers: [{ type: 'slider', look: 'ducks', x: 40, y: 200, w: 48, h: 11, dx: 90, dy: 0, period: 7, phase: 1.3 }, { type: 'slider', look: 'ducks', x: 30, y: 330, w: 34, h: 11, dx: 100, dy: 0, period: 10, phase: 4 }] },

  { name: 'Water Temple', par: 3, kind: 'green', hint: 'The hole sits on an island in the temple pond. The stone causeway is the only way across.',
    greens: [{ blob: [0, 540, 200, 470, 0, 0.06, 48] }], tee: [0, 950], cup: [0, 214],
    zones: [{ type: 'water', blob: [0, 290, 160, 150, 0, 0.08, 49] },
      { type: 'land', kind: 'collar', blob: [0, 222, 96, 80, 0, 0.06, 50] }, { type: 'land', kind: 'green', blob: [0, 222, 80, 64, 0, 0.06, 50] },
      { type: 'land', kind: 'rock', look: 'stone', rect: [-22, 268, 44, 186, 8] }],
    terrain: [{ f: 'tilt', down: 90, grade: 0.4 }, { f: 'noise', amp: 0.3, scale: 150, seed: 48 }],
    decor: { shrines: 2 } },

  { name: 'Bamboo Flume', par: 3, kind: 'green', hint: 'The hole sits on a narrow shelf. Too soft and you roll back down the wall, too firm and you drop off the back. The bamboo flume on the left takes you up.',
    greens: [{ blob: [0, 500, 160, 460, 0, 0.06, 51] }], tee: [10, 900], cup: [36, 290],
    terrain: [{ f: 'tier', a: [-260, 410], b: [260, 400], up: [0, 300], h: 15, w: 11, len: true, fade: 60 },
      { f: 'tier', a: [-260, 196], b: [260, 196], up: [0, 300], h: 7, w: 9, len: true, fade: 60 }, { f: 'tilt', down: 90, grade: 0.5 }, { f: 'noise', amp: 0.4, scale: 160, seed: 51 }],
    pipes: [{ a: [-104, 470], b: [-86, 300], dir: 345, keep: 0.5, r: 13, look: 'bamboo' }] },

  { name: 'Split Gate', par: 3, kind: 'green', hint: 'A temple gate split down the middle. Go through the gap, or round the end through the long grass.',
    greens: [{ blob: [0, 420, 170, 370, 0, 0.06, 47] }], tee: [0, 740], cup: [-14, 86],
    walls: [{ rect: [-214, 330, 196, 26, 4], look: 'shrine' }, { rect: [18, 330, 196, 26, 4], look: 'shrine' }],
    terrain: [{ f: 'tier', a: [-260, 250], b: [260, 250], up: [0, 120], h: 3.4, w: 8, len: true, fade: 60 }, { f: 'tilt', down: 20, grade: 0.7 }, { f: 'noise', amp: 0.4, scale: 150, seed: 47 }],
    decor: { shrines: 1 } },

  { name: 'Sunset Terraces', par: 3, kind: 'green', hint: 'Across the channel, up two terraces and past the ducks. The paddies on both sides cost a stroke.',
    greens: [{ blob: [-90, 860, 124, 310, 0, 0.06, 53] }, { blob: [150, 330, 130, 300, 0, 0.06, 54] }, { blob: [20, 600, 110, 80, 0.4, 0.06, 58] }], tee: [-100, 1110], cup: [170, 100],
    terrain: [
      { f: 'tier', a: [-280, 600], b: [340, 580], up: [100, 400], h: 6, w: 9, len: true, fade: 60 },
      { f: 'tier', a: [-200, 300], b: [360, 290], up: [100, 150], h: 4.4, w: 8, len: true, fade: 60 },
      { f: 'tilt', down: 0, grade: 0.9 }, { f: 'noise', amp: 0.5, scale: 170, seed: 53 }],
    zones: [{ type: 'water', blob: [-40, 330, 80, 170, 0, 0.1, 55] }, { type: 'water', blob: [130, 860, 76, 170, 0, 0.1, 56] },
      { type: 'flow', rect: [-280, 618, 550, 34], v: [110, 0] }, { type: 'bridge', rect: [-110, 612, 40, 46] }],
    pipes: [{ a: [256, 635], b: [-40, 930], dir: 300, keep: 0.4, r: 18, look: 'bamboo' }],
    movers: [{ type: 'slider', look: 'ducks', x: 150, y: 210, w: 48, h: 11, dx: 110, dy: 0, period: 9, phase: 2 }],
    decor: { shrines: 2 } },
]});

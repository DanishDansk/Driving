/* Toy Room: easy mini golf on the floor of a child's bedroom. Springy bumpers kick the ball away faster than it came, a
   wooden train runs round its track on the course clock, building blocks make the walls, and the rugs slow you down
   while the bare floorboards are quick. Easy. */
(() => {
  const train = (x, y, rx, ry, period, phase = 0, dir = 1, cars = 3) => ({ type: 'train', x, y, rx, ry, period, phase, dir, cars });
  const rug = (x, y, w, h) => ({ type: 'rug', rect: [x, y, w, h, 3] });
  const boards = (x, y, w, h) => ({ type: 'floor', rect: [x, y, w, h] });
  const blocks = (x, y, w, h) => ({ rect: [x, y, w, h, 1], look: 'toyblock' });
MG.addPack({ id: 'toyroom', name: 'Toy Room', short: 'Toys', theme: 'toyroom', difficulty: 'Easy', kindLabel: 'mini golf', blurb: 'Springy bumpers, a toy train and building blocks', holes: [
  { name: 'Play Mat', par: 2, kind: 'mini', hint: 'A soft play mat straight to the hole. The rug near the end slows the ball: give it a little extra.',
    lane: { pts: [[0, 560], [0, 40]], w: 140 }, tee: [0, 520], cup: [0, 100], surface: 'playmat',
    zones: [rug(-60, 180, 120, 110)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1201 }],
    decor: {} },

  { name: 'Boing', par: 2, kind: 'mini', hint: 'A springy bumper sits just left of the middle. It kicks the ball away faster than it came: go round it, not into it.',
    lane: { pts: [[0, 600], [0, 40]], w: 150 }, tee: [0, 560], cup: [0, 100], surface: 'playmat',
    springs: [[-28, 330, 9]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1202 }],
    decor: {} },

  { name: 'Level Crossing', par: 2, kind: 'mini', hint: 'The toy train goes round its track across the lane. Wait for it to pass, then go.',
    lane: { pts: [[0, 640], [0, 40]], w: 150 }, tee: [0, 600], cup: [0, 100], surface: 'playmat',
    movers: [train(0, 340, 150, 60, 9)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1203 }],
    decor: {} },

  { name: 'Block Tower', par: 3, kind: 'mini', hint: 'Walls of building blocks zigzag across the lane. Bank it off the blocks or thread the gaps.',
    lane: { pts: [[0, 640], [0, 40]], w: 160 }, tee: [0, 600], cup: [0, 100], surface: 'playmat',
    walls: [blocks(-80, 430, 84, 24), blocks(-4, 280, 84, 24)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1204 }],
    decor: {} },

  { name: 'Pinball', par: 3, kind: 'mini', hint: 'Bumpers all the way up. Every one you touch sends the ball flying somewhere new: a soft, straight putt is best.',
    lane: { pts: [[0, 820], [0, 40]], w: 170 }, tee: [0, 780], cup: [0, 100], surface: 'floor',
    springs: [[-45, 560, 10], [45, 560, 10], [0, 440, 10], [-50, 320, 10], [50, 320, 10], [0, 210, 9]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1205 }],
    decor: {} },

  { name: 'Round the Track', par: 2, kind: 'mini', hint: 'The hole is inside the train track. Cross the rails behind the train, and stop before the far side.',
    lane: { pts: [[0, 820], [0, 420], [0, 40]], w: [150, 320, 320] }, tee: [0, 780], cup: [0, 250], surface: 'playmat',
    movers: [train(0, 250, 120, 110, 10, 1.5)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1206 }],
    decor: {} },

  { name: 'Rug Rally', par: 3, kind: 'mini', hint: 'Rugs and bare boards in turns. The ball dies on the rugs and runs away on the boards: read each one.',
    lane: { pts: [[0, 900], [0, 560], [80, 420], [80, 60]], w: 160 }, tee: [0, 860], cup: [80, 104], surface: 'floor',
    zones: [rug(-80, 620, 160, 120), rug(10, 300, 150, 110)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1207 }],
    decor: {} },

  { name: 'Toy Box', par: 3, kind: 'mini', hint: 'Round the toy box, past the bumpers at the corner. Use them: a bank off a bumper turns you up to the hole.',
    lane: { pts: [[-70, 900], [-70, 500], [70, 380], [70, 60]], w: 160 }, tee: [-70, 860], cup: [70, 104], surface: 'playmat',
    walls: [blocks(-20, 560, 70, 70)], springs: [[-130, 420, 10], [130, 470, 10]],
    terrain: [{ f: 'tilt', down: 90, grade: 0.3 }, { f: 'noise', amp: 0.2, scale: 140, seed: 1208 }],
    decor: {} },

  { name: 'Bedtime', par: 3, kind: 'mini', hint: 'Over the rug, past the bumpers, and over the train line to the hole by the bed. Last one, then lights out.',
    lane: { pts: [[0, 1120], [0, 40]], w: 170 }, tee: [0, 1080], cup: [0, 100], surface: 'playmat',
    zones: [rug(-85, 820, 170, 140)], springs: [[-45, 640, 10], [45, 600, 10]],
    movers: [train(0, 360, 160, 70, 9, 0.5, -1)],
    terrain: [{ f: 'tilt', down: 90, grade: 0.2 }, { f: 'noise', amp: 0.2, scale: 150, seed: 1209 }],
    decor: {} },
]});
})();

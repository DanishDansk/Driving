/* The practice green for first-time players. Hidden from the course list. */
MG.addPack({ id: 'practice', name: 'Practice green', theme: 'parkland', hidden: true, difficulty: 'Easy', kindLabel: 'putting green', holes: [
  { name: 'Practice green', par: 2, kind: 'green', hint: 'A gentle slope from left to right. Try a few putts.',
    greens: [{ blob: [0, 250, 190, 300, 0, 0.06, 4] }], tee: [-20, 470], cup: [20, 90],
    terrain: [{ f: 'tilt', down: 0, grade: 1.2 }, { f: 'noise', amp: 0.4, scale: 160, seed: 3 }] },
] });

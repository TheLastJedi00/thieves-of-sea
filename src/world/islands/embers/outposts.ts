import type { IslandData } from '../../islands';

/** Os três postos do Mar das Brasas, todos apagados. */
export const EMBER_OUTPOSTS: readonly IslandData[] = [
  {
    // Cone velho aberto para a baía do sul, com um rochedo em forma de bigorna no alto: o corpo comprido e o chifre a leste.
    id: 'porto-bigorna', name: 'Porto Bigorna', kind: 'outpost', x: 1900, z: 1200, radius: 170, height: 60,
    rise: 14, ground: 3, shoal: 20,
    coast: [[-4, -169], [53, -154], [96, -135], [149, -73], [161, -33], [161, 22], [137, 89], [89, 117], [40, 98], [14, 76], [-26, 72], [-48, 90], [-78, 106], [-138, 73], [-164, 30], [-165, -38], [-150, -73], [-111, -121], [-53, -155]],
    forms: [
      { kind: 'cone', x: -5, z: -70, radius: 92, top: 0.36, height: 42 },
      { kind: 'plateau', x: -14, z: -70, radius: 32, across: 14, turn: 82, top: 0.76, height: 60 },
      { kind: 'ridge', x: 22, z: -75, radius: 30, across: 9, turn: 82, height: 55 },
      { kind: 'ridge', x: -112, z: 20, radius: 75, across: 38, turn: 15, height: 30 },
      { kind: 'ridge', x: 112, z: 15, radius: 70, across: 36, turn: -12, height: 24 },
    ],
    berth: { x: -11, z: 130, heading: 5 },
    plaza: { x: -6, z: 41, turn: 180, width: 62, depth: 40, height: 3, bank: 1 },
    channels: [
      { path: [[-11, 130, -9]], width: 86 },
      { path: [[-11, 130, -9], [-30, 345, -9]], width: 46 },
    ],
    // Liso também em volta da esplanada.
    trails: [{ path: [[-20, 44], [8, 44]], width: 46 }],
    soils: [
      { kind: 'cinder', color: 'scoria', tone: 0.55, x: -5, z: -66, radius: 78, across: 60, turn: 80, above: 12 },
      { kind: 'basalt', x: 0, z: -72, radius: 54, across: 18, turn: 82, above: 40 },
      { kind: 'grass', x: 60, z: -20, radius: 48, across: 22, turn: 140 },
      { kind: 'grass', x: -66, z: -10, radius: 44, across: 20, turn: 200 },
    ],
  },
  {
    // Três degraus de lava fria, cada um com a beira a pique.
    id: 'cais-da-fuligem', name: 'Cais da Fuligem', kind: 'outpost', x: 3500, z: 3550, radius: 160, height: 55,
    rise: 12, ground: 3, shoal: 20,
    coast: [[14, -155], [69, -131], [113, -101], [134, -43], [138, 0], [132, 56], [96, 111], [72, 136], [15, 158], [-64, 141], [-95, 101], [-102, 43], [-98, 0], [-104, -53], [-91, -93], [-46, -144]],
    forms: [
      { kind: 'plateau', x: 85, z: -20, radius: 62, across: 42, turn: 10, top: 0.62, height: 55 },
      { kind: 'plateau', x: 58, z: -8, radius: 98, across: 74, turn: 5, top: 0.8, height: 33 },
      { kind: 'plateau', x: 35, z: 0, radius: 128, across: 90, turn: 0, top: 0.86, height: 15 },
    ],
    berth: { x: -153, z: -5, heading: 92 },
    plaza: { x: -68, z: -4, turn: 270, width: 72, depth: 36, height: 3 },
    channels: [
      { path: [[-153, -5, -9]], width: 86 },
      { path: [[-153, -5, -9], [-360, -14, -9]], width: 46 },
    ],
    trails: [{ path: [[-99, -5], [-68, -4]], width: 6 }],
    soils: [
      { kind: 'lava', x: 45, z: 0, radius: 125, across: 88, above: 10 },
      { kind: 'cinder', tone: 0.75, x: 58, z: -8, radius: 78, across: 56, turn: 5, above: 30 },
      { kind: 'lava', x: 85, z: -20, radius: 56, across: 36, turn: 10, above: 40 },
      { kind: 'cinder', tone: 0.9, x: 85, z: -20, radius: 40, across: 25, turn: 10, above: 50 },
      { kind: 'grass', x: 20, z: 100, radius: 60, across: 26, turn: 100 },
    ],
  },
  {
    // Areia preta ao pé de um paredão de escória, com um cone em cada ponta da enseada.
    id: 'porto-cinabrio', name: 'Porto Cinábrio', kind: 'outpost', x: 4150, z: -900, radius: 160, height: 50,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[1, -149], [43, -153], [94, -114], [127, -77], [146, -17], [147, 18], [131, 81], [94, 119], [47, 145], [-3, 153], [-42, 142], [-92, 102], [-86, 58], [-70, 34], [-68, 0], [-86, -26], [-112, -66], [-91, -125], [-51, -143]],
    forms: [
      { kind: 'plateau', x: 66, z: -6, radius: 122, across: 56, turn: 4, top: 0.62, height: 46 },
      { kind: 'ridge', x: 72, z: -18, radius: 90, across: 40, turn: 4, height: 50 },
      { kind: 'cone', x: -22, z: -104, radius: 50, top: 0.08, height: 34 },
      { kind: 'cone', x: -28, z: 106, radius: 44, top: 0.08, height: 26 },
    ],
    berth: { x: -125, z: 12, heading: 86 },
    plaza: { x: -30, z: 12, turn: 266, width: 62, depth: 40, height: 2.5, bank: 1.6 },
    channels: [
      { path: [[-125, 12, -9]], width: 86 },
      { path: [[-125, 12, -9], [-340, 27, -9]], width: 46 },
    ],
    trails: [{ path: [[-68, 16], [-30, 12]], width: 6 }],
    soils: [
      { kind: 'cinder', color: 'scoria', tone: 0.65, x: 66, z: -6, radius: 124, across: 58, turn: 4, above: 8 },
      { kind: 'cinder', color: 'scoria', tone: 0.45, x: 72, z: -18, radius: 88, across: 15, turn: 4, above: 38 },
      { kind: 'cinder', color: 'scoria', tone: 0.8, x: -22, z: -104, radius: 30, above: 8 },
      { kind: 'cinder', color: 'scoria', tone: 0.8, x: -28, z: 106, radius: 28, above: 6 },
      { kind: 'sand', x: -30, z: 12, radius: 48, across: 34, turn: 356 },
    ],
  },
];

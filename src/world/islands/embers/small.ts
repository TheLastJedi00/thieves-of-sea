import type { IslandData } from '../../islands';

/** As treze pequenas do Mar das Brasas. */
export const EMBER_SMALL: readonly IslandData[] = [
  {
    // Duas pedras a pique, com um vão que se atravessa andando.
    id: 'faisca', name: 'Ilhota da Faísca', kind: 'small', x: 4300, z: 4450, radius: 50, height: 22,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-1, -41], [19, -40], [43, -24], [45, 7], [27, 27], [13, 37], [-6, 42], [-36, 33], [-47, 7], [-43, -18], [-22, -33]],
    forms: [
      { kind: 'spire', x: 14, z: -6, radius: 24, across: 17, turn: 20, top: 0.2, height: 22 },
      { kind: 'spire', x: -19, z: 8, radius: 20, across: 14, turn: 15, top: 0.3, height: 14 },
    ],
    channels: [{ path: [[-12, -30, 2.2], [1, 2, 2.4], [6, 32, 2.2]], width: 6, bank: 4 }],
    trails: [{ path: [[-12, -30], [1, 2], [6, 32]], width: 3 }],
    soils: [
      { kind: 'lava', x: 14, z: -6, radius: 25, across: 18, turn: 20, above: 3 },
      { kind: 'lava', x: -19, z: 8, radius: 21, across: 15, turn: 15, above: 3 },
      { kind: 'cinder', color: 'scoria', tone: 0.6, x: 14, z: -6, radius: 13, across: 9, turn: 20, above: 15 },
      { kind: 'cinder', color: 'scoria', tone: 0.6, x: -19, z: 8, radius: 12, across: 8, turn: 15, above: 10 },
    ],
  },
  {
    id: 'ticao', name: 'Tição', kind: 'small', x: 1850, z: 350, radius: 65, height: 27,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-6, -61], [36, -49], [58, -26], [63, -3], [53, 36], [23, 56], [-6, 63], [-28, 57], [-54, 31], [-62, -4], [-54, -24], [-29, -56]],
    forms: [
      { kind: 'cone', x: -10, z: 4, radius: 40, top: 0.05, height: 27 },
      { kind: 'hill', x: 30, z: -4, radius: 34, across: 24, turn: 10, height: 5 },
    ],
    soils: [
      { kind: 'lava', x: -26, z: 8, radius: 34, across: 14, turn: 260 },
      { kind: 'forest', x: 28, z: -4, radius: 32, across: 22, turn: 10 },
    ],
  },
  {
    // A única clara: degraus de pedra-pomes, com a praia da mesma cor.
    id: 'pedra-pomes', name: 'Pedra-Pomes', kind: 'small', x: 4350, z: -1950, radius: 60, height: 24,
    rise: 8, ground: 2, shoal: 15,
    coast: [[2, -49], [25, -34], [36, -25], [42, 3], [42, 25], [24, 50], [6, 53], [-20, 38], [-31, 21], [-46, -2], [-47, -30], [-35, -48]],
    forms: [
      { kind: 'plateau', x: -16, z: -18, radius: 20, across: 14, turn: 150, top: 0.7, height: 24 },
      { kind: 'plateau', x: -4, z: -8, radius: 32, across: 21, turn: 145, top: 0.74, height: 15 },
      { kind: 'plateau', x: 10, z: 8, radius: 38, across: 24, turn: 140, top: 0.8, height: 8 },
    ],
    soils: [
      { kind: 'cinder', color: 'pumice', tone: 0.8, x: 0, z: 0, radius: 62 },
      { kind: 'cinder', color: 'pumice', tone: 1, x: 0, z: 0, radius: 60, above: 7 },
    ],
  },
  {
    // Laje preta de beira a pique. A praia do leste é do carvoeiro encalhado.
    id: 'carvao', name: 'Ilhota do Carvão', kind: 'small', x: 1250, z: 4050, radius: 80, height: 19,
    rise: 9, ground: 2, shoal: 15,
    coast: [[1, -52], [24, -47], [57, -39], [75, -17], [75, 13], [43, 40], [19, 42], [-4, 52], [-18, 51], [-48, 45], [-76, 23], [-67, -20], [-47, -30], [-17, -46]],
    forms: [
      { kind: 'plateau', x: -28, z: 1, radius: 44, across: 30, turn: 80, top: 0.5, height: 19 },
      { kind: 'plateau', x: 4, z: 0, radius: 34, across: 24, turn: 85, top: 0.7, height: 8 },
    ],
    soils: [
      { kind: 'lava', x: -14, z: 0, radius: 60, across: 32, turn: 82, above: 3 },
      { kind: 'cinder', tone: 0.6, x: -28, z: 2, radius: 26, across: 18, turn: 80, above: 14 },
    ],
  },
  {
    // Anel baixo e largo; um cordão de cinza a oeste separa a lagoa do mar e é a saída dela.
    id: 'caldeirinha', name: 'Caldeirinha', kind: 'small', x: 4400, z: 3000, radius: 90, height: 13,
    rise: 9, ground: 2, shoal: 15,
    coast: [[0, -88], [38, -75], [65, -58], [85, -25], [83, 13], [61, 59], [34, 79], [9, 85], [-42, 73], [-66, 55], [-83, 15], [-87, -12], [-72, -52], [-34, -80]],
    forms: [
      { kind: 'cone', x: 0, z: 0, radius: 85, top: 0.7, height: 13 },
      { kind: 'crater', x: 0, z: 0, radius: 58, top: 0.62, height: -1.8 },
    ],
    channels: [{ path: [[-36, 1, -1.2], [-52, 1, 1], [-78, 1, 1.4]], width: 14, bank: 0.35 }],
    trails: [{ path: [[-52, 1], [-80, 1]], width: 6 }],
    soils: [
      { kind: 'grass', x: 50, z: 38, radius: 40, across: 14, turn: 140 },
      { kind: 'cinder', color: 'scoria', tone: 0.6, x: 40, z: -50, radius: 44, across: 16, turn: 55, above: 5 },
    ],
  },
  {
    // Par do Pico Rubro, com a cratera entornada para o sul.
    id: 'escoria', name: 'Ilhota da Escória', kind: 'small', x: 2150, z: 2800, radius: 75, height: 32,
    rise: 9, ground: 2, shoal: 15,
    coast: [[-6, -74], [26, -64], [53, -42], [67, -2], [63, 20], [49, 48], [24, 64], [-24, 65], [-47, 51], [-67, 19], [-65, -15], [-56, -36], [-26, -67]],
    forms: [
      { kind: 'cone', x: 2, z: -6, radius: 62, top: 0.26, height: 32 },
      { kind: 'crater', x: 2, z: -6, radius: 13, top: 0.4, height: 21 },
    ],
    channels: [{ path: [[2, -6, 21], [2, 14, 17], [4, 40, 5]], width: 5, bank: 0.7 }],
    soils: [
      { kind: 'cinder', color: 'scoria', tone: 0.7, x: 0, z: -2, radius: 62, above: 2.4 },
      { kind: 'lava', x: 4, z: 26, radius: 26, across: 7, turn: 176, above: 2 },
    ],
  },
  {
    // Garra de lava: três cristas em arco, cada vez mais baixas, até a ponta que entra no mar ao sul.
    id: 'unha-de-lava', name: 'Unha de Lava', kind: 'small', x: 500, z: 900, radius: 85, height: 18,
    rise: 9, ground: 2, shoal: 15,
    coast: [[-22, -66], [8, -80], [38, -74], [60, -52], [68, -22], [62, 12], [44, 42], [18, 64], [-18, 80], [-24, 72], [2, 50], [18, 26], [22, 2], [16, -18], [0, -30], [-24, -32], [-40, -44]],
    forms: [
      { kind: 'ridge', x: 10, z: -54, radius: 48, across: 20, turn: 100, height: 18 },
      { kind: 'ridge', x: 42, z: -20, radius: 46, across: 18, turn: 165, height: 14 },
      { kind: 'ridge', x: 26, z: 34, radius: 42, across: 12, turn: 212, height: 8 },
    ],
    soils: [
      { kind: 'lava', x: 10, z: -54, radius: 46, across: 15, turn: 100, above: 3 },
      { kind: 'lava', x: 42, z: -20, radius: 46, across: 14, turn: 165, above: 3 },
      { kind: 'lava', x: 26, z: 34, radius: 48, across: 10, turn: 212, above: 2 },
      { kind: 'cinder', tone: 0.8, x: 12, z: -56, radius: 34, across: 7, turn: 100, above: 9 },
      { kind: 'cinder', tone: 0.8, x: 42, z: -20, radius: 30, across: 7, turn: 165, above: 7 },
    ],
  },
  {
    // Anel alto de um lado e quase rente à água do outro, por onde se entra na cratera.
    id: 'vapor', name: 'Ilhota do Vapor', kind: 'small', x: 3300, z: 1200, radius: 75, height: 17,
    rise: 8, ground: 2, shoal: 15,
    coast: [[7, -66], [35, -60], [63, -39], [73, -12], [68, 19], [54, 49], [12, 69], [-17, 65], [-43, 53], [-69, 22], [-70, -10], [-56, -44], [-26, -63]],
    forms: [
      { kind: 'cone', x: 0, z: 0, radius: 66, top: 0.62, height: 17 },
      { kind: 'crater', x: 2, z: 0, radius: 36, top: 0.6, height: -1.5 },
    ],
    channels: [{ path: [[12, 18, -1], [18, 30, 1.2], [28, 56, 1.4]], width: 12, bank: 0.32 }],
    trails: [{ path: [[18, 30], [29, 58]], width: 5 }],
    soils: [
      { kind: 'cinder', color: 'sulfur', tone: 0.7, x: 2, z: 0, radius: 34, above: 1.2 },
      { kind: 'grass', x: -40, z: -26, radius: 30, across: 12, turn: 40 },
    ],
    vents: [[-10, -6], [6, -12], [4, 8]],
  },
  {
    id: 'fagulha', name: 'Fagulha', kind: 'small', x: 450, z: 2850, radius: 55, height: 35,
    rise: 7, ground: 2, shoal: 15,
    coast: [[6, -53], [22, -47], [44, -27], [52, 12], [37, 36], [16, 49], [-14, 52], [-45, 30], [-54, 2], [-47, -20], [-26, -44]],
    forms: [
      { kind: 'cone', x: 2, z: -2, radius: 42, top: 0.07, height: 35 },
    ],
    soils: [
      { kind: 'cinder', color: 'scoria', tone: 0.55, x: 2, z: -2, radius: 9, above: 20 },
      { kind: 'grass', x: 8, z: 30, radius: 26, across: 10, turn: 100 },
    ],
  },
  {
    // Rachada de ponta a ponta, e morna por inteiro.
    id: 'pedra-morna', name: 'Pedra Morna', kind: 'small', x: 1300, z: 1200, radius: 50, height: 22,
    rise: 8, ground: 2, shoal: 15,
    coast: [[7, -46], [24, -39], [39, -12], [41, 18], [24, 38], [-6, 47], [-32, 37], [-40, 17], [-36, -18], [-30, -30]],
    forms: [
      { kind: 'hill', x: 12, z: -6, radius: 34, across: 24, turn: 20, top: 0.25, height: 22 },
      { kind: 'hill', x: -14, z: 8, radius: 28, across: 20, turn: 30, top: 0.3, height: 13 },
    ],
    channels: [{ path: [[-20, -30, 2.4], [-4, -8, 3], [2, 6, 3], [12, 38, 2.4]], width: 4, bank: 5 }],
    trails: [{ path: [[-20, -30], [-4, -8], [2, 6], [12, 38]], width: 2 }],
    soils: [
      { kind: 'lava', heat: 0.2, x: 0, z: 0, radius: 60, above: 1.5 },
      { kind: 'cinder', tone: 0.9, x: 12, z: -6, radius: 16, across: 10, turn: 20, above: 12 },
      { kind: 'cinder', tone: 0.9, x: -14, z: 8, radius: 14, across: 9, turn: 30, above: 8 },
    ],
  },
  {
    // A parede caiu a leste, e o mar enche a cratera.
    id: 'fole', name: 'Ilhota do Fole', kind: 'small', x: 3300, z: -450, radius: 70, height: 19,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-8, -68], [37, -56], [58, -32], [66, -7], [40, -6], [26, -20], [4, -28], [-20, -20], [-28, 2], [-20, 22], [2, 30], [24, 22], [38, 6], [66, 7], [57, 29], [38, 55], [-3, 68], [-39, 56], [-54, 40], [-64, 5], [-52, -38], [-33, -55]],
    forms: [
      { kind: 'cone', x: -4, z: 0, radius: 62, top: 0.72, height: 14 },
      { kind: 'ridge', x: -44, z: 2, radius: 52, across: 16, turn: 2, height: 19 },
    ],
  },
  {
    // Alto arredondado, verde de samambaias.
    id: 'rescaldo', name: 'Rescaldo', kind: 'small', x: 800, z: 3750, radius: 55, height: 26,
    rise: 7, ground: 2, shoal: 15,
    coast: [[-3, -47], [20, -43], [41, -20], [50, 8], [41, 35], [18, 47], [-12, 45], [-36, 31], [-51, 5], [-46, -21], [-34, -40]],
    forms: [
      { kind: 'hill', x: -6, z: 2, radius: 42, across: 36, turn: 70, top: 0.22, height: 26 },
      { kind: 'hill', x: 26, z: -16, radius: 18, across: 14, turn: 160, height: 8 },
    ],
    soils: [
      { kind: 'grass', x: -6, z: 2, radius: 18, across: 14, turn: 70 },
      { kind: 'grass', x: 26, z: -16, radius: 12, across: 9, turn: 160 },
    ],
  },
  {
    id: 'fumaca', name: 'Ilhota da Fumaça', kind: 'small', x: 3000, z: 2800, radius: 60, height: 18,
    rise: 8, ground: 2, shoal: 15,
    coast: [[6, -53], [26, -52], [46, -19], [45, -3], [38, 19], [27, 39], [-3, 59], [-24, 49], [-44, 22], [-47, 5], [-43, -19], [-25, -41]],
    forms: [
      { kind: 'spire', x: 6, z: -26, radius: 24, across: 14, turn: 70, top: 0.2, height: 18 },
      { kind: 'plateau', x: 0, z: 8, radius: 36, across: 28, turn: 170, top: 0.7, height: 5 },
    ],
    soils: [
      { kind: 'cinder', color: 'sulfur', tone: 0.6, x: -8, z: 4, radius: 13, across: 10, turn: 40 },
      { kind: 'cinder', color: 'sulfur', tone: 0.6, x: 8, z: 24, radius: 11, across: 9, turn: 100 },
      { kind: 'lava', heat: 0.2, x: -8, z: 4, radius: 6 },
      { kind: 'lava', heat: 0.2, x: 8, z: 24, radius: 5 },
    ],
    vents: [[-8, 4], [8, 24]],
  },
];

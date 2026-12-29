import type { IslandData } from '../../islands';

/** Ilhas pequenas do Mar dos Rochedos. */
export const CRAG_SMALL: readonly IslandData[] = [
  {
    id: 'agulha-do-sal', name: 'Agulha do Sal', kind: 'small', x: -4400, z: -4350, radius: 80, height: 57,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-3, -68], [29, -61], [70, -37], [66, 4], [51, 36], [31, 48], [-10, 59], [-23, 62], [-60, 42], [-70, -11], [-47, -27], [-25, -56]],
    forms: [
      { kind: 'spire', x: 6, z: -4, radius: 17, height: 57 },
      { kind: 'plateau', x: -14, z: 12, radius: 40, across: 30, turn: 50, top: 0.8, height: 6 },
    ],
  },
  {
    id: 'gaivota', name: 'Ilhota da Gaivota', kind: 'small', x: -4350, z: -3750, radius: 70, height: 7,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-6, -44], [17, -43], [58, -25], [69, -2], [60, 24], [27, 41], [-2, 50], [-18, 43], [-38, 32], [-62, -8], [-60, -32], [-37, -44]],
    forms: [
      { kind: 'plateau', x: -10, z: -6, radius: 76, across: 52, turn: 100, top: 0.86, height: 7 },
    ],
  },
  {
    id: 'o-punho', name: 'O Punho', kind: 'small', x: 4400, z: -4350, radius: 55, height: 34,
    rise: 6, ground: 3, shoal: 25,
    coast: [[5, -48], [32, -44], [46, -18], [40, -7], [35, 19], [23, 33], [-2, 44], [-24, 42], [-38, 24], [-41, -2], [-45, -18], [-21, -45]],
    forms: [
      { kind: 'plateau', x: 10, z: -24, radius: 22, across: 18, turn: 30, top: 0.66, height: 34 },
      { kind: 'plateau', x: -24, z: -14, radius: 18, top: 0.66, height: 25 },
      { kind: 'plateau', x: -16, z: 20, radius: 19, top: 0.66, height: 20 },
      { kind: 'plateau', x: 15, z: 22, radius: 17, top: 0.66, height: 27 },
      { kind: 'plateau', x: 34, z: -2, radius: 13, top: 0.6, height: 15 },
    ],
  },
  {
    id: 'pedra-rachada', name: 'Pedra Rachada', kind: 'small', x: 4400, z: -3850, radius: 65, height: 31,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[6, -53], [24, -51], [47, -26], [51, -6], [40, 17], [29, 44], [-8, 63], [-22, 48], [-38, 29], [-51, 5], [-42, -34], [-30, -48]],
    forms: [
      { kind: 'plateau', x: -32, z: 0, radius: 62, across: 29, turn: 12, top: 0.82, height: 31 },
      { kind: 'plateau', x: 32, z: -2, radius: 60, across: 29, turn: 12, top: 0.82, height: 27 },
    ],
  },
  {
    id: 'limo', name: 'Ilhota do Limo', kind: 'small', x: 2900, z: -2250, radius: 65, height: 5,
    rise: 6, ground: 1.8, shoal: 25,
    coast: [[-8, -53], [32, -36], [39, -11], [47, 5], [40, 35], [25, 55], [-6, 50], [-35, 29], [-45, 4], [-50, -13], [-26, -59]],
    forms: [
      { kind: 'plateau', x: 6, z: -8, radius: 66, across: 46, turn: 160, top: 0.86, height: 5 },
    ],
  },
  {
    id: 'tres-irmas', name: 'Três Irmãs', kind: 'small', x: 1300, z: -2000, radius: 75, height: 23,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-1, -40], [19, -31], [32, -31], [58, -10], [63, 16], [46, 42], [27, 47], [-1, 45], [-17, 40], [-36, 22], [-43, 16], [-73, -14], [-45, -48], [-15, -42]],
    forms: [
      { kind: 'plateau', x: -42, z: -16, radius: 25, across: 20, turn: 115, top: 0.66, height: 23 },
      { kind: 'plateau', x: 2, z: 2, radius: 22, across: 18, turn: 100, top: 0.66, height: 19 },
      { kind: 'plateau', x: 42, z: 20, radius: 19, across: 17, turn: 120, top: 0.6, height: 14 },
    ],
  },
  {
    id: 'dedo-do-capitao', name: 'Dedo do Capitão', kind: 'small', x: 650, z: -3600, radius: 55, height: 49,
    rise: 6, ground: 3, shoal: 25,
    coast: [[8, -51], [26, -42], [39, -18], [42, -2], [35, 32], [15, 52], [-5, 47], [-42, 26], [-48, 0], [-45, -15], [-30, -42]],
    forms: [
      { kind: 'spire', x: -4, z: -5, radius: 15, height: 49 },
      { kind: 'hill', x: 14, z: 14, radius: 20, height: 7 },
    ],
  },
  {
    id: 'foca', name: 'Ilhota da Foca', kind: 'small', x: -300, z: -1550, radius: 70, height: 11,
    rise: 7, ground: 2, shoal: 25,
    coast: [[0, -48], [24, -41], [43, -32], [60, -2], [54, 21], [17, 30], [6, 32], [-17, 43], [-65, 25], [-65, 4], [-47, -17], [-24, -38]],
    forms: [
      { kind: 'plateau', x: 0, z: -26, radius: 80, across: 46, turn: 75, top: 0.84, height: 11 },
    ],
  },
  {
    id: 'laje-fria', name: 'Laje Fria', kind: 'small', x: -1800, z: -1750, radius: 80, height: 6,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[7, -66], [40, -56], [56, -35], [54, -8], [51, 11], [31, 41], [16, 50], [-6, 55], [-45, 65], [-58, 25], [-53, -14], [-41, -27], [-18, -46]],
    forms: [
      { kind: 'plateau', x: 30, z: -38, radius: 52, across: 50, turn: 40, top: 0.9, height: 6 },
      { kind: 'plateau', x: -32, z: 38, radius: 52, across: 48, turn: 40, top: 0.9, height: 5 },
    ],
  },
  {
    id: 'o-degrau', name: 'O Degrau', kind: 'small', x: -3300, z: -4100, radius: 70, height: 8,
    rise: 6, ground: 3, shoal: 25,
    coast: [[2, -49], [24, -47], [43, -36], [59, 10], [56, 32], [27, 46], [2, 44], [-28, 41], [-48, 37], [-69, 1], [-43, -32], [-21, -44]],
    forms: [
      { kind: 'plateau', x: 36, z: -4, radius: 50, across: 46, turn: 90, top: 0.9, height: 8 },
    ],
  },
  {
    id: 'pedra-do-sino', name: 'Pedra do Sino', kind: 'small', x: 900, z: -4400, radius: 60, height: 6,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-3, -56], [28, -42], [44, -13], [46, 5], [32, 39], [8, 56], [-5, 59], [-38, 34], [-43, -1], [-37, -16], [-25, -37]],
    forms: [
      { kind: 'plateau', x: 4, z: -6, radius: 58, across: 46, turn: 20, top: 0.87, height: 6 },
    ],
  },
  {
    id: 'bruma', name: 'Ilhota da Bruma', kind: 'small', x: -700, z: -850, radius: 70, height: 33,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-7, -48], [29, -61], [54, -27], [67, -18], [46, 26], [36, 44], [16, 50], [-19, 52], [-37, 50], [-57, 31], [-56, -1], [-52, -28], [-17, -45]],
    forms: [
      { kind: 'plateau', x: 12, z: -14, radius: 22, across: 18, turn: 60, top: 0.6, height: 33 },
      { kind: 'plateau', x: -24, z: -10, radius: 17, top: 0.6, height: 22 },
      { kind: 'plateau', x: -14, z: 20, radius: 16, top: 0.6, height: 17 },
      { kind: 'plateau', x: 30, z: 14, radius: 14, top: 0.6, height: 10 },
    ],
  },
  {
    id: 'quebra-quilha', name: 'Quebra-Quilha', kind: 'small', x: -600, z: -2350, radius: 50, height: 18,
    rise: 5, ground: 1.5, shoal: 25,
    coast: [[1, -39], [15, -28], [34, -19], [47, 4], [43, 24], [17, 40], [5, 31], [-10, 28], [-32, 19], [-39, -6], [-31, -24], [-21, -35]],
    forms: [
      { kind: 'spire', x: 8, z: -10, radius: 10, height: 18 },
      { kind: 'spire', x: -18, z: -6, radius: 9, height: 13 },
      { kind: 'spire', x: -6, z: 14, radius: 8, height: 11 },
      { kind: 'spire', x: 20, z: 10, radius: 8, height: 9 },
    ],
  },
];

import type { IslandData } from '../../islands';

/** As treze pequenas do Mar das Palmeiras. */
export const PALM_SMALL: readonly IslandData[] = [
  {
    id: 'banco-da-concha', name: 'Banco da Concha', kind: 'small', x: -2450, z: 450, radius: 70, height: 5,
    rise: 18, ground: 1.5, shoal: 35,
    coast: [[-3, -46], [29, -50], [57, -38], [65, 1], [38, 28], [25, 32], [-5, 47], [-27, 45], [-54, 35], [-57, -5], [-35, -26], [-19, -39]],
    forms: [
      { kind: 'hill', x: -10, z: 2, radius: 48, across: 30, turn: 65, height: 5 },
    ],
  },
  {
    id: 'siri', name: 'Ilhota do Siri', kind: 'small', x: -2950, z: 4150, radius: 70, height: 5,
    rise: 10, ground: 2.2, shoal: 35,
    coast: [[5, -68], [29, -58], [52, -40], [62, 8], [60, 31], [27, 62], [3, 67], [-32, 56], [-51, 37], [-65, -4], [-55, -39], [-39, -57]],
    forms: [
      { kind: 'hill', x: -40, z: -28, radius: 32, across: 26, turn: 150, height: 5 },
      { kind: 'hill', x: 35, z: 36, radius: 27, across: 22, turn: 41, height: 4 },
      { kind: 'lagoon', x: 0, z: 0, radius: 36, top: 0.6, height: -1.5 },
    ],
  },
  {
    id: 'recife-manso', name: 'Recife Manso', kind: 'small', x: -3050, z: -1250, radius: 50, height: 3,
    rise: 8, ground: 1.6, shoal: 35,
    coast: [[2, -49], [27, -35], [38, -22], [45, -3], [35, 23], [25, 34], [-4, 48], [-24, 41], [-41, 23], [-48, 2], [-40, -25], [-26, -37]],
    forms: [
      { kind: 'hill', x: 22, z: -28, radius: 21, across: 17, turn: 17, height: 3 },
      { kind: 'lagoon', x: 0, z: 2, radius: 27, top: 0.65, height: -2.5 },
    ],
  },
  {
    id: 'sesta', name: 'Ilhota da Sesta', kind: 'small', x: -750, z: 600, radius: 85, height: 6,
    rise: 20, ground: 1.8, shoal: 35,
    coast: [[4, -55], [17, -48], [57, -39], [68, -14], [77, 13], [60, 56], [24, 60], [0, 65], [-32, 52], [-52, 34], [-68, 21], [-83, -12], [-56, -49], [-36, -58]],
    forms: [
      { kind: 'hill', x: 12, z: 4, radius: 60, across: 42, turn: 110, height: 6 },
    ],
  },
  {
    id: 'atol-da-lua', name: 'Atol da Lua', kind: 'small', x: -4050, z: -1900, radius: 55, height: 5,
    rise: 7, ground: 2, shoal: 35,
    coast: [[-40, 33], [-52, 8], [-50, -20], [-31, -41], [-5, -50], [22, -48], [43, -30], [53, -4], [48, 24], [29, 45], [1, 53], [-25, 45], [-14, 33], [7, 32], [22, 15], [20, -7], [3, -21], [-19, -19], [-33, -2], [-30, 20]],
    forms: [
      { kind: 'hill', x: 26, z: -32, radius: 19, across: 16, turn: 111, height: 5 },
      { kind: 'hill', x: -37, z: -16, radius: 15, across: 12, turn: 2, height: 3.2 },
    ],
  },
  {
    id: 'coqueiro-so', name: 'Coqueiro Só', kind: 'small', x: -2450, z: -50, radius: 50, height: 14,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-4, -46], [24, -34], [39, -22], [42, 0], [33, 15], [20, 36], [-5, 49], [-20, 37], [-33, 20], [-38, 0], [-35, -20], [-19, -34]],
    forms: [
      { kind: 'hill', x: 2, z: -4, radius: 46, across: 37, turn: 158, height: 14 },
    ],
  },
  {
    id: 'naufrago', name: 'Ilhota do Náufrago', kind: 'small', x: -350, z: 3200, radius: 45, height: 4,
    rise: 12, ground: 1.3, shoal: 35,
    coast: [[0, -35], [22, -23], [26, -11], [32, 6], [22, 38], [-2, 34], [-20, 23], [-26, 9], [-32, -5], [-19, -36]],
    forms: [
      { kind: 'hill', x: 4, z: -3, radius: 32, across: 24, turn: 150, height: 4 },
    ],
  },
  {
    id: 'areal-do-pelicano', name: 'Areal do Pelicano', kind: 'small', x: -750, z: 3500, radius: 75, height: 5,
    rise: 14, ground: 1.5, shoal: 35,
    coast: [[3, -31], [23, -40], [47, -44], [53, -13], [31, 9], [24, 17], [12, 21], [0, 27], [-18, 37], [-61, 42], [-53, 9], [-33, -9], [-22, -16], [-12, -20]],
    forms: [
      { kind: 'hill', x: 10, z: -6, radius: 50, across: 19, turn: 60, height: 5 },
      { kind: 'hill', x: -42, z: 24, radius: 24, across: 15, turn: 60, height: 3.2 },
    ],
  },
  {
    id: 'atol-do-colar', name: 'Atol do Colar', kind: 'small', x: -3250, z: -350, radius: 65, height: 4,
    rise: 9, ground: 1.1, shoal: 35,
    coast: [[-3, -52], [25, -49], [37, -35], [57, -26], [50, -1], [55, 26], [46, 44], [23, 56], [4, 50], [-25, 58], [-43, 45], [-53, 18], [-58, 1], [-54, -29], [-42, -38], [-20, -47]],
    forms: [
      { kind: 'hill', x: -32, z: -34, radius: 21, across: 17, turn: 119, height: 4 },
      { kind: 'hill', x: 40, z: -22, radius: 18, across: 15, turn: 10, height: 3.4 },
      { kind: 'hill', x: 22, z: 41, radius: 19, across: 16, turn: 81, height: 3.6 },
      { kind: 'hill', x: -40, z: 24, radius: 17, across: 14, turn: 152, height: 3 },
      { kind: 'lagoon', x: 0, z: 0, radius: 34, top: 0.6, height: -1.8 },
    ],
  },
  {
    id: 'jangada', name: 'Ilhota da Jangada', kind: 'small', x: -2200, z: 3400, radius: 70, height: 5,
    rise: 16, ground: 1.6, shoal: 35,
    coast: [[3, -64], [34, -52], [51, -31], [44, 0], [32, 12], [25, 46], [-5, 65], [-38, 58], [-48, 36], [-47, -2], [-38, -19], [-30, -44]],
    forms: [
      { kind: 'hill', x: -6, z: -12, radius: 42, across: 28, turn: 20, height: 5 },
    ],
  },
  {
    id: 'pedra-do-lagarto', name: 'Pedra do Lagarto', kind: 'small', x: -3550, z: 2450, radius: 75, height: 10,
    rise: 13, ground: 1.8, shoal: 35,
    coast: [[0, -44], [21, -36], [34, -30], [56, -14], [64, 12], [51, 32], [17, 41], [-4, 41], [-15, 38], [-41, 32], [-70, 11], [-72, -18], [-42, -37], [-19, -40]],
    forms: [
      { kind: 'ridge', x: -6, z: 0, radius: 58, across: 27, turn: 100, height: 10 },
      { kind: 'hill', x: 42, z: 6, radius: 25, across: 20, turn: 104, height: 5 },
    ],
  },
  {
    id: 'canoa', name: 'Ilhota da Canoa', kind: 'small', x: -2900, z: 3300, radius: 60, height: 12,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-2, -55], [28, -45], [47, -31], [52, -8], [51, 12], [39, 35], [22, 45], [-1, 35], [-9, 26], [-30, 27], [-50, 15], [-57, -13], [-44, -33], [-18, -49]],
    forms: [
      { kind: 'hill', x: 4, z: -20, radius: 40, across: 33, turn: 95, height: 12 },
      { kind: 'hill', x: -33, z: 12, radius: 23, across: 19, turn: 151, height: 5 },
    ],
  },
  {
    id: 'sombra-curta', name: 'Sombra Curta', kind: 'small', x: -4350, z: 3250, radius: 60, height: 5,
    rise: 16, ground: 1.5, shoal: 35,
    coast: [[-5, -56], [21, -43], [47, -15], [51, 13], [45, 38], [10, 57], [-17, 51], [-44, 29], [-48, 9], [-50, -17], [-31, -44]],
    forms: [
      { kind: 'hill', x: -3, z: 4, radius: 38, across: 28, turn: 135, height: 5 },
    ],
  },
];

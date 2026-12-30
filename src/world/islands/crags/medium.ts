import type { IslandData } from '../../islands';

/** Ilhas médias do Mar dos Rochedos. */
export const CRAG_MEDIUM: readonly IslandData[] = [
  {
    id: 'eco', name: 'Ilha do Eco', kind: 'medium', x: -100, z: -4350, radius: 135, height: 62,
    rise: 8, ground: 3, shoal: 35,
    coast: [[3, -99], [46, -97], [78, -66], [115, -40], [129, 10], [114, 71], [39, 120], [-1, 107], [-55, 84], [-99, 65], [-120, 31], [-126, -38], [-92, -98], [-47, -102]],
    forms: [
      { kind: 'plateau', x: 14, z: -22, radius: 165, across: 112, turn: 110, top: 0.88, height: 62 },
      { kind: 'plateau', x: -70, z: 70, radius: 75, across: 52, turn: 60, top: 0.78, height: 20 },
    ],
  },
  {
    id: 'escadaria', name: 'Escadaria', kind: 'medium', x: -850, z: -1400, radius: 120, height: 64,
    rise: 8, ground: 3, shoal: 35,
    coast: [[17, -113], [46, -95], [75, -78], [94, -33], [86, 30], [62, 65], [35, 79], [-11, 95], [-46, 105], [-91, 77], [-102, 25], [-79, -14], [-62, -53], [-34, -82]],
    forms: [
      { kind: 'plateau', x: 54, z: -78, radius: 74, across: 78, turn: 35, top: 0.82, height: 64 },
      { kind: 'plateau', x: 48, z: -68, radius: 112, across: 100, turn: 35, top: 0.88, height: 46 },
      { kind: 'plateau', x: 30, z: -40, radius: 140, across: 115, turn: 35, top: 0.9, height: 30 },
      { kind: 'plateau', x: 8, z: -8, radius: 150, across: 120, turn: 35, top: 0.92, height: 16 },
    ],
  },
  {
    id: 'corvo', name: 'Ilha do Corvo', kind: 'medium', x: 1900, z: -2000, radius: 145, height: 63,
    rise: 8, ground: 3, shoal: 35,
    coast: [[13, -141], [39, -134], [98, -78], [118, -50], [128, 8], [133, 55], [83, 96], [44, 120], [13, 123], [-38, 124], [-85, 79], [-80, 37], [-60, 0], [-88, -46], [-93, -90], [-48, -124]],
    forms: [
      { kind: 'plateau', x: 88, z: 0, radius: 165, across: 96, turn: 0, top: 0.86, height: 63 },
      { kind: 'plateau', x: -46, z: -98, radius: 100, across: 66, turn: 80, top: 0.8, height: 50 },
      { kind: 'plateau', x: -46, z: 100, radius: 97, across: 64, turn: 100, top: 0.8, height: 44 },
    ],
  },
  {
    id: 'penhasco-gemeo', name: 'Penhasco Gêmeo', kind: 'medium', x: 850, z: -1200, radius: 190, height: 80,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-16, -92], [35, -144], [80, -130], [146, -98], [163, -61], [180, -15], [168, 63], [121, 96], [81, 120], [41, 101], [6, 69], [-37, 126], [-93, 136], [-160, 100], [-168, 59], [-172, 10], [-157, -59], [-118, -98], [-86, -114], [-41, -100]],
    forms: [
      { kind: 'plateau', x: -122, z: -14, radius: 150, across: 112, turn: 10, top: 0.86, height: 80 },
      { kind: 'plateau', x: 124, z: -10, radius: 145, across: 108, turn: -5, top: 0.86, height: 68 },
    ],
  },
  {
    id: 'arco-do-vento', name: 'Arco do Vento', kind: 'medium', x: -1500, z: -4300, radius: 190, height: 70,
    rise: 8, ground: 3, shoal: 35,
    coast: [[7, -88], [23, -94], [95, -97], [162, -75], [181, -55], [146, 9], [76, 57], [44, 66], [23, 72], [-5, 81], [-30, 86], [-98, 92], [-120, 90], [-168, 40], [-133, -23], [-77, -49], [-52, -62], [-27, -80]],
    forms: [
      { kind: 'ridge', x: -15, z: 6, radius: 185, across: 88, turn: 70, height: 70 },
      { kind: 'plateau', x: 128, z: -46, radius: 90, across: 60, turn: 70, top: 0.78, height: 52 },
      { kind: 'plateau', x: -120, z: 50, radius: 85, across: 62, turn: 65, top: 0.78, height: 36 },
    ],
  },
  {
    id: 'sentinela', name: 'Ilha da Sentinela', kind: 'medium', x: -2800, z: -2300, radius: 185, height: 56,
    rise: 8, ground: 3, shoal: 35,
    coast: [[10, -156], [64, -153], [111, -113], [145, -71], [165, -22], [154, 39], [150, 73], [87, 123], [54, 162], [-14, 183], [-66, 146], [-103, 104], [-119, 83], [-92, 21], [-75, -3], [-114, -57], [-103, -109], [-66, -143]],
    forms: [
      { kind: 'plateau', x: 105, z: -10, radius: 210, across: 112, turn: 4, top: 0.88, height: 56 },
      { kind: 'plateau', x: -54, z: -130, radius: 115, across: 84, turn: 75, top: 0.82, height: 46 },
      { kind: 'plateau', x: -52, z: 130, radius: 112, across: 84, turn: 105, top: 0.82, height: 38 },
    ],
  },
  {
    id: 'lombo-de-pedra', name: 'Lombo de Pedra', kind: 'medium', x: -300, z: -3200, radius: 170, height: 67,
    rise: 8, ground: 3, shoal: 35,
    coast: [[10, -106], [30, -92], [57, -54], [75, -38], [91, -7], [113, 14], [113, 57], [120, 115], [72, 144], [-4, 103], [-32, 83], [-39, 53], [-66, 32], [-91, 11], [-106, -22], [-120, -79], [-116, -123], [-33, -127]],
    forms: [
      { kind: 'plateau', x: 28, z: -18, radius: 125, across: 80, turn: 140, top: 0.82, height: 67 },
      { kind: 'plateau', x: -78, z: -98, radius: 92, across: 70, turn: 125, top: 0.8, height: 52 },
      { kind: 'plateau', x: 96, z: 96, radius: 92, across: 68, turn: 155, top: 0.8, height: 46 },
    ],
  },
];

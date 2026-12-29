import type { IslandData } from '../../islands';

/** As sete médias do Mar das Palmeiras. */
export const PALM_MEDIUM: readonly IslandData[] = [
  {
    id: 'coco-torto', name: 'Ilha do Coco Torto', kind: 'medium', x: -2100, z: -650, radius: 165, height: 39,
    rise: 35, ground: 2.5, shoal: 55,
    coast: [[-14, -163], [51, -154], [98, -109], [141, -66], [155, 15], [132, 44], [102, 114], [53, 129], [-15, 160], [-58, 144], [-91, 110], [-125, 61], [-133, -7], [-123, -45], [-97, -81], [-45, -133]],
    forms: [
      { kind: 'hill', x: 15, z: -10, radius: 115, across: 102, turn: 30, height: 39 },
      { kind: 'hill', x: -70, z: 60, radius: 63, across: 51, turn: 25, height: 10 },
    ],
  },
  {
    id: 'areia-mansa', name: 'Areia Mansa', kind: 'medium', x: -500, z: 4300, radius: 190, height: 30,
    rise: 26, ground: 2, shoal: 55,
    coast: [[-6, -183], [50, -168], [104, -125], [118, -93], [108, -43], [81, 3], [86, 35], [100, 69], [87, 128], [50, 166], [12, 186], [-65, 178], [-95, 132], [-119, 91], [-104, 34], [-73, -6], [-78, -29], [-90, -62], [-89, -115], [-49, -146]],
    forms: [
      { kind: 'hill', x: 20, z: -110, radius: 91, across: 74, turn: 1, height: 30 },
      { kind: 'hill', x: -15, z: 118, radius: 82, across: 67, turn: 72, height: 18 },
    ],
  },
  {
    id: 'baia-da-tartaruga', name: 'Baía da Tartaruga', kind: 'medium', x: -450, z: 1700, radius: 150, height: 37,
    rise: 26, ground: 2, shoal: 55,
    coast: [[-10, -134], [51, -140], [87, -120], [117, -81], [145, -19], [135, 12], [123, 72], [79, 100], [42, 123], [-8, 142], [-33, 121], [-43, 44], [-44, 31], [-96, 12], [-133, -24], [-114, -55], [-79, -103], [-49, -123]],
    forms: [
      { kind: 'hill', x: 45, z: -35, radius: 100, across: 95, turn: 140, height: 37 },
      { kind: 'hill', x: 50, z: 75, radius: 63, across: 51, turn: 119, height: 9 },
    ],
  },
  {
    id: 'rede', name: 'Ilha da Rede', kind: 'medium', x: -4300, z: 4200, radius: 165, height: 37,
    rise: 30, ground: 2.5, shoal: 55,
    coast: [[1, -124], [51, -109], [93, -81], [124, -60], [134, -3], [155, 54], [124, 103], [53, 120], [5, 140], [-53, 119], [-92, 108], [-129, 57], [-134, 9], [-143, -54], [-110, -93], [-46, -128]],
    forms: [
      { kind: 'hill', x: 25, z: -5, radius: 120, across: 98, turn: 95, height: 37 },
      { kind: 'plateau', x: -45, z: 5, radius: 85, across: 70, turn: 120, top: 0.55, height: 14 },
    ],
  },
  {
    id: 'mangue-fundo', name: 'Mangue Fundo', kind: 'medium', x: -4350, z: 2250, radius: 140, height: 27,
    rise: 20, ground: 1.2, shoal: 55,
    coast: [[8, -114], [28, -93], [37, -64], [94, -80], [122, -58], [134, -18], [121, 22], [122, 55], [84, 82], [33, 56], [32, 94], [-9, 126], [-33, 133], [-79, 108], [-89, 76], [-100, 39], [-80, 7], [-89, -8], [-124, -60], [-110, -85], [-70, -95], [-42, -117]],
    forms: [
      { kind: 'hill', x: -12, z: 2, radius: 87, across: 71, turn: 142, height: 27 },
    ],
  },
  {
    id: 'ponta-do-caju', name: 'Ponta do Caju', kind: 'medium', x: -1200, z: 150, radius: 170, height: 34,
    rise: 26, ground: 2.2, shoal: 55,
    coast: [[13, -151], [40, -125], [68, -84], [98, -56], [90, -17], [71, 13], [78, 47], [65, 78], [43, 136], [-2, 162], [-38, 118], [-60, 72], [-73, 44], [-93, 16], [-105, -16], [-102, -37], [-90, -103], [-60, -158]],
    forms: [
      { kind: 'hill', x: -5, z: -55, radius: 95, across: 70, turn: 175, height: 34 },
      { kind: 'hill', x: 8, z: 70, radius: 75, across: 32, turn: 173, height: 12 },
    ],
  },
  {
    id: 'violeiro', name: 'Ilha do Violeiro', kind: 'medium', x: -2650, z: 2250, radius: 200, height: 34,
    rise: 38, ground: 2.5, shoal: 55,
    coast: [[-12, -173], [63, -161], [118, -160], [123, -102], [181, -57], [167, 3], [151, 62], [114, 93], [92, 124], [50, 139], [-1, 133], [-22, 126], [-117, 139], [-144, 103], [-166, 56], [-176, 14], [-155, -47], [-131, -103], [-111, -135], [-56, -139]],
    forms: [
      { kind: 'hill', x: 5, z: -15, radius: 171, across: 140, turn: 56, height: 34, top: 0.18 },
      { kind: 'hill', x: -95, z: 75, radius: 74, across: 60, turn: 127, height: 13 },
    ],
  },
];

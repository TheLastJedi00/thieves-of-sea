import type { IslandData } from '../../islands';

/** As sete médias do Mar das Brasas. */
export const EMBER_MEDIUM: readonly IslandData[] = [
  {
    id: 'cinzeiro', name: 'Cinzeiro', kind: 'medium', x: 2100, z: -650, radius: 125, height: 94,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[-12, -122], [38, -111], [80, -85], [118, -39], [122, 4], [110, 42], [89, 87], [36, 117], [-10, 119], [-38, 116], [-83, 91], [-114, 37], [-124, -1], [-106, -54], [-84, -87], [-41, -112]],
    forms: [
      { kind: 'cone', x: 0, z: -4, radius: 117, top: 0.29, height: 94 },
      { kind: 'crater', x: 0, z: -4, radius: 29, top: 0.52, height: 71 },
    ],
  },
  {
    id: 'brasa', name: 'Ilha da Brasa', kind: 'medium', x: 750, z: 1900, radius: 165, height: 75,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[9, -149], [57, -146], [98, -131], [141, -72], [154, -24], [139, 32], [118, 57], [85, 108], [45, 131], [-9, 146], [-46, 149], [-109, 123], [-127, 75], [-155, 16], [-135, -14], [-121, -65], [-93, -103], [-57, -122]],
    forms: [
      { kind: 'cone', x: -42, z: 48, radius: 98, top: 0.08, height: 75 },
      { kind: 'plateau', x: 55, z: -50, radius: 92, across: 60, turn: 40, top: 0.8, height: 6 },
      { kind: 'ridge', x: 44, z: -59, radius: 52, across: 10, turn: 40, height: 18 },
      { kind: 'ridge', x: 66, z: -41, radius: 44, across: 9, turn: 40, height: 14 },
    ],
    channels: [
      { path: [[25, -14, 3.2], [100, -104, 3.2]], width: 8, bank: 1.4 },
      { path: [[2, -30, 3.2], [73, -115, 3.2]], width: 8, bank: 1.4 },
      { path: [[48, 2, 3.2], [116, -80, 3.2]], width: 8, bank: 1.4 },
      { path: [[2, -30, 3.2], [48, 2, 3.2]], width: 8, bank: 1.4 },
    ],
  },
  {
    id: 'costa-negra', name: 'Costa Negra', kind: 'medium', x: 1250, z: 150, radius: 185, height: 109,
    rise: 16, ground: 2.5, shoal: 20,
    coast: [[-12, -184], [69, -162], [105, -137], [142, -92], [152, -33], [157, 22], [150, 72], [102, 125], [38, 142], [2, 158], [-56, 161], [-101, 136], [-144, 79], [-157, 34], [-152, -33], [-136, -94], [-120, -125], [-70, -167]],
    forms: [
      { kind: 'cone', x: -5, z: -48, radius: 128, top: 0.24, height: 109 },
      { kind: 'ridge', x: -92, z: 14, radius: 70, across: 32, turn: 12, height: 32 },
    ],
    channels: [{ path: [[-1, -34, 44], [4, 14, 12], [8, 70, 3.2]], width: 28, bank: 2.6 }],
  },
  {
    id: 'enxofre', name: 'Ilha do Enxofre', kind: 'medium', x: 2800, z: 300, radius: 190, height: 68,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[9, -151], [40, -138], [86, -119], [130, -83], [147, -58], [171, 4], [167, 59], [137, 110], [98, 136], [49, 150], [12, 159], [-52, 135], [-82, 128], [-124, 94], [-142, 53], [-166, 5], [-174, -64], [-147, -119], [-106, -135], [-56, -149]],
    forms: [
      { kind: 'cone', x: 70, z: 30, radius: 105, top: 0.2, height: 68 },
      { kind: 'plateau', x: -66, z: -30, radius: 105, across: 78, turn: 120, top: 0.8, height: 7 },
      { kind: 'crater', x: 70, z: 30, radius: 15, top: 0.4, height: 57 },
    ],
  },
  {
    id: 'boca-quente', name: 'Boca Quente', kind: 'medium', x: 3050, z: -1250, radius: 130, height: 70,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[8, -108], [50, -103], [82, -85], [110, -43], [129, -4], [110, 48], [88, 75], [37, 100], [-6, 110], [-46, 101], [-85, 82], [-108, 55], [-125, 0], [-114, -49], [-72, -86], [-39, -107]],
    forms: [
      { kind: 'cone', x: -20, z: -8, radius: 95, top: 0.26, height: 70 },
      { kind: 'crater', x: -20, z: -8, radius: 19, top: 0.6, height: 56 },
      { kind: 'plateau', x: 58, z: 24, radius: 58, across: 46, turn: 20, top: 0.75, height: 7 },
    ],
  },
  {
    id: 'obsidiana', name: 'Ilha da Obsidiana', kind: 'medium', x: 650, z: 4300, radius: 135, height: 87,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[11, -119], [43, -123], [94, -80], [116, -41], [115, 9], [103, 38], [77, 77], [49, 112], [3, 129], [-57, 113], [-93, 97], [-111, 36], [-117, -1], [-95, -50], [-81, -69], [-52, -91]],
    forms: [
      { kind: 'cone', x: 14, z: 20, radius: 96, top: 0.2, height: 80 },
      { kind: 'ridge', x: 30, z: 28, radius: 70, across: 16, turn: 25, height: 87 },
    ],
    channels: [{ path: [[4, 8, 34], [-30, -34, 10], [-52, -62, 3.2]], width: 18, bank: 2.6 }],
  },
  {
    id: 'pico-rubro', name: 'Pico Rubro', kind: 'medium', x: 2350, z: 2250, radius: 130, height: 101,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[1, -124], [39, -117], [83, -91], [121, -39], [126, -8], [117, 45], [80, 92], [57, 116], [3, 122], [-44, 121], [-94, 78], [-111, 54], [-123, -4], [-113, -59], [-88, -92], [-36, -116]],
    forms: [
      { kind: 'cone', x: 4, z: 2, radius: 112, top: 0.24, height: 101 },
      { kind: 'crater', x: 4, z: 2, radius: 21, top: 0.52, height: 84 },
    ],
  },
];

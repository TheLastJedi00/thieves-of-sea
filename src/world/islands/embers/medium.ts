import type { IslandData } from '../../islands';
import { bench } from './bench';

/** Subidas das médias, da praia ao alto acessível. */
const ASHTRAY = bench([[0, 114, 1.2], [3, 97, 6], [15, 86, 14], [27, 76, 21.5], [37, 63, 29], [46, 50, 36.5], [52, 35, 44], [54, 19, 52], [53, 4, 59.5], [48, -12, 67], [40, -25, 74], [28, -18, 74]], 6, [[30, -14], [31, -1], [27, 12], [18, 22], [6, 27], [-7, 27], [-19, 21], [-28, 11]]);
const EMBER = bench([[-60, 142, 1], [-54, 126, 6.5], [-42, 115, 13.5], [-30, 104, 21], [-20, 92, 28], [-13, 78, 35.5], [-11, 62, 43], [-15, 46, 50], [-26, 35, 57], [-34, 32, 60.5], [-42, 33, 64.2], [-48, 38, 67.8], [-50, 45, 71.5], [-45, 49, 74.5]]);
const BLACK = bench([
  [110, 100, 1.5], [93, 49, 2.6], [86, 32, 4], [79, 22, 7.5], [77, 6, 15.5], [76, -10, 23.5], [73, -26, 32], [69, -41, 40], [62, -56, 48], [53, -68, 56], [40, -79, 64], [26, -86, 72.5], [10, -89, 80.5], [-5, -86, 88.5],
  [-18, -80, 96], [-29, -71, 103], [-32, -59, 109],
], 6, [[-32, -59], [-26, -61], [-20, -67], [-10, -71], [0, -73], [9, -73], [19, -66]]);
const SULFUR = bench([[-18, 130, 1.4], [-9, 105, 2.6], [0, 90, 4], [5, 73, 11], [8, 55, 19], [13, 38, 27], [21, 22, 34.5], [34, 9, 42.5], [50, 2, 50], [66, 2, 57], [68, 14, 57]], 6, [[77, 11], [84, 16], [89, 24], [90, 33], [87, 41], [80, 47], [72, 50]]);
const HOT = bench([[-40, 98, 1.4], [-42, 78, 2.6], [-46, 64, 8], [-55, 50, 15], [-62, 36, 22], [-65, 30, 24], [-69, 20, 24], [-69, 7, 30.5], [-65, -8, 38.2], [-57, -22, 46], [-44, -31, 54], [-37, -29, 56]], 6, [[-25, -28], [-15, -32], [-5, -28], [2, -20], [5, -9], [3, 1], [-3, 10], [-12, 16], [-23, 17]]);
const GLASS = bench([[85, 57, 1.4], [70, 67, 9.5], [55, 72, 17], [39, 74, 23.5], [23, 75, 30], [8, 70, 37], [-4, 60, 43.8], [-14, 47, 51.2], [-16, 38, 55], [-11, 30, 59], [-3, 28, 62.6], [6, 32, 67], [16, 32, 71.7], [25, 31, 76], [33, 36, 80.3], [30, 43, 84], [22, 46, 86]]);
const RED = bench([[20, 116, 1.4], [17, 99, 5], [3, 90, 13], [-10, 81, 20.5], [-22, 71, 28], [-32, 59, 35.5], [-40, 45, 43], [-45, 30, 51], [-46, 14, 58.5], [-42, -2, 66], [-33, -15, 73.5], [-21, -25, 80.7], [-13, -29, 84], [-7, -18, 84]], 6, [[-8, -18], [2, -21], [13, -20], [22, -13], [27, -3], [27, 8], [21, 18], [18, 23.5]]);

/** As sete médias do Mar das Brasas. */
export const EMBER_MEDIUM: readonly IslandData[] = [
  {
    id: 'cinzeiro', name: 'Cinzeiro', kind: 'medium', x: 2100, z: -650, radius: 125, height: 94,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[-12, -122], [38, -111], [80, -85], [118, -39], [122, 4], [110, 42], [89, 87], [36, 117], [-10, 119], [-38, 116], [-83, 91], [-114, 37], [-124, -1], [-106, -54], [-84, -87], [-41, -112]],
    forms: [
      { kind: 'cone', x: 0, z: -4, radius: 117, top: 0.29, height: 94 },
      { kind: 'crater', x: 0, z: -4, radius: 29, top: 0.52, height: 74 },
    ],
    channels: [ASHTRAY.cut, { path: [[0, -4, 74], [34, -22, 74]], width: 9, bank: 0.55 }],
    // Pela borda até o alto, e o chão da torre de vigia, no fundo da cratera.
    trails: [ASHTRAY.trail, { path: [[28, -18], [2, -5]], width: 12 }],
    soils: [
      { kind: 'cinder', tone: 1, x: 0, z: -4, radius: 120, above: 3 },
      { kind: 'cinder', tone: 3, x: 0, z: -4, radius: 54 },
      { kind: 'basalt', x: -70, z: 40, radius: 50, across: 11, turn: 240, above: 3 },
      { kind: 'basalt', x: 30, z: -84, radius: 46, across: 10, turn: 20, above: 3 },
      { kind: 'basalt', x: -44, z: -74, radius: 50, across: 9, turn: 330, above: 3 },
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
      EMBER.cut,
      // Boca do Tubo da Brasa, rumo 90.
      { path: [[-130, 48, 2.8], [-112, 48, 3.4]], width: 10, bank: 3 },
      // Onde o teto dele caiu.
      { path: [[-98, 52, 15]], width: 5, bank: 1.7 },
      { path: [[-88, 60, 20.5]], width: 5, bank: 1.7 },
      { path: [[-77.5, 68, 26.5]], width: 6, bank: 1.7 },
      // Corredores de cinza entre as línguas do campo. As fendas atravessam os três e barram a passagem.
      { path: [[25, -14, 3.2], [100, -104, 3.2]], width: 8, bank: 1.4 },
      { path: [[2, -30, 3.2], [73, -115, 3.2]], width: 8, bank: 1.4 },
      { path: [[48, 2, 3.2], [116, -80, 3.2]], width: 8, bank: 1.4 },
      { path: [[2, -30, 3.2], [48, 2, 3.2]], width: 8, bank: 1.4 },
    ],
    trails: [
      EMBER.trail,
      { path: [[-138, 44], [-128, 48], [-113, 48]], width: 3 },
      { path: [[2, -30], [48, 2]], width: 3 },
    ],
    lava: [
      { points: [[56, -68], [72, -54]], width: 3 },
      { points: [[22, -70], [37, -57]], width: 2 },
      { points: [[46, -97], [60, -85]], width: 1 },
      { points: [[80, -52], [96, -39]], width: 2.5 },
    ],
    vents: [[67, -43], [61, -79], [89, -69], [35, -48]],
    soils: [
      { kind: 'lava', x: 55, z: -50, radius: 96, across: 64, turn: 40, above: 4 },
      { kind: 'lava', x: -100, z: 70, radius: 46, across: 14, turn: 250, above: 3 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -42, z: 48, radius: 44, above: 24 },
      { kind: 'cinder', tone: 2, x: -42, z: 48, radius: 16 },
      { kind: 'cinder', tone: 1, x: -10, z: 90, radius: 50, across: 20, turn: 140, above: 3 },
      { kind: 'grass', x: 60, z: 72, radius: 50, across: 26, turn: 30 },
      { kind: 'grass', x: -94, z: -50, radius: 34, across: 16, turn: 30 },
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
    channels: [
      BLACK.cut,
      // O lado que tombou, por onde a lava desceu até a praia.
      { path: [[1, -30, 44], [4, 14, 12], [8, 70, 3.2]], width: 28, bank: 2.9 },
      // Boca da Furna Negra, atrás da praia, rumo 0.
      { path: [[-104, 100, 2.6], [-102, 78, 3.4]], width: 10, bank: 3 },
    ],
    trails: [BLACK.trail, { path: [[-104, 118], [-104, 100], [-102, 79]], width: 4 }, { path: [[8, 72], [6, 40], [4, 14]], width: 4 }],
    soils: [
      { kind: 'lava', x: 4, z: 50, radius: 100, across: 17, turn: 176 },
      { kind: 'sand', x: 6, z: 128, radius: 120, across: 34, turn: 95 },
      { kind: 'lava', x: 8, z: 100, radius: 50, across: 13, turn: 174 },
      { kind: 'cinder', tone: 1, x: -5, z: -60, radius: 60, above: 70 },
      { kind: 'cinder', tone: 1, x: 40, z: -120, radius: 60, across: 22, turn: 40, above: 4 },
      { kind: 'cinder', tone: 1, x: -70, z: -90, radius: 60, across: 20, turn: 300, above: 4 },
      { kind: 'grass', x: -120, z: -30, radius: 60, across: 20, turn: 170 },
      { kind: 'grass', x: 112, z: 20, radius: 60, across: 24, turn: 170 },
    ],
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
    channels: [
      SULFUR.cut,
      { path: [[70, 30, 57], [68, 8, 57]], width: 7, bank: 0.55 },
      // O chão da mina e os corredores que levam a ele.
      { path: [[-50, 8, 3.4], [-42, 14, 3.4]], width: 26, bank: 2 },
      { path: [[-150, -46, 3.2], [-96, -28, 3.4], [-50, 8, 3.4], [-22, 32, 3.6], [-16, 54, 4], [-12, 84, 4]], width: 8, bank: 2 },
      { path: [[-104, -122, 3.2], [-72, -74, 3.4], [-60, -34, 3.4], [-50, 8, 3.4]], width: 8, bank: 2 },
      { path: [[-140, 26, 3.2], [-100, 20, 3.4], [-50, 8, 3.4]], width: 8, bank: 2 },
    ],
    trails: [
      SULFUR.trail,
      { path: [[-162, -50], [-96, -28], [-50, 8], [-22, 32], [-16, 54], [-12, 84], [-7, 100]], width: 3 },
      { path: [[-52, 6], [-42, 14]], width: 20 },
    ],
    vents: [[-104, -52], [-78, -16], [-40, -48], [-92, -6], [46, 20], [94, 44]],
    soils: [
      { kind: 'lava', x: -66, z: -30, radius: 109, across: 82, turn: 120, above: 4.4 },
      { kind: 'cinder', cinder: 'sulfur', tone: 0, x: -92, z: -30, radius: 34, across: 20, turn: 20 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: -44, z: -46, radius: 24, across: 15, turn: 110 },
      { kind: 'cinder', cinder: 'sulfur', tone: 0, x: -46, z: 10, radius: 22, across: 16, turn: 125 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: 70, z: 30, radius: 44, across: 30, turn: 130 },
      { kind: 'cinder', cinder: 'sulfur', tone: 0, x: 108, z: 52, radius: 40, across: 14, turn: 120 },
      { kind: 'cinder', cinder: 'sulfur', tone: 0, x: 60, z: -16, radius: 40, across: 13, turn: 350 },
      { kind: 'lava', heat: 0.2, x: -78, z: -16, radius: 7 },
      { kind: 'lava', heat: 0.2, x: -40, z: -48, radius: 7 },
      { kind: 'grass', x: 30, z: 122, radius: 60, across: 20, turn: 80 },
    ],
  },
  {
    id: 'boca-quente', name: 'Boca Quente', kind: 'medium', x: 3050, z: -1250, radius: 130, height: 70,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[8, -108], [50, -103], [82, -85], [110, -43], [129, -4], [110, 48], [88, 75], [37, 100], [-6, 110], [-46, 101], [-85, 82], [-108, 55], [-125, 0], [-114, -49], [-72, -86], [-39, -107]],
    forms: [
      { kind: 'cone', x: -20, z: -8, radius: 95, top: 0.3, height: 70 },
      { kind: 'crater', x: -20, z: -8, radius: 19, top: 0.6, height: 56 },
      { kind: 'plateau', x: 58, z: 24, radius: 58, across: 46, turn: 20, top: 0.75, height: 7 },
    ],
    channels: [
      HOT.cut,
      // A borda se abre ao noroeste, e do mar se vê a poça.
      { path: [[-20, -8, 56], [-46, -42, 56]], width: 10, bank: 0.58 },
      { path: [[40, -18, 3.2], [60, 16, 3.4], [92, 40, 3.2]], width: 7, bank: 2 },
      { path: [[60, 16, 3.4], [44, 78, 3.2]], width: 7, bank: 2 },
      // Patamar de cavar, na encosta.
      { path: [[-64, 26, 24]], width: 13, bank: 2 },
    ],
    trails: [HOT.trail, { path: [[40, -18], [60, 16], [100, 44]], width: 3 }],
    lava: [{ points: [[-20, -8]], width: 12 }],
    vents: [[2, 6], [-24, 17], [52, 44], [80, 12]],
    soils: [
      { kind: 'lava', x: 58, z: 24, radius: 62, across: 50, turn: 20, above: 4.4 },
      { kind: 'lava', x: 40, z: -58, radius: 52, across: 12, turn: 50 },
      { kind: 'lava', x: -8, z: 66, radius: 46, across: 12, turn: 172 },
      { kind: 'cinder', tone: 2, x: -20, z: -8, radius: 42 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -20, z: -8, radius: 26 },
      { kind: 'lava', x: -62, z: -58, radius: 46, across: 10, turn: 320, above: 3 },
      { kind: 'grass', x: -76, z: 44, radius: 34, across: 16, turn: 30 },
    ],
  },
  {
    id: 'obsidiana', name: 'Ilha da Obsidiana', kind: 'medium', x: 650, z: 4300, radius: 135, height: 87,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[11, -119], [43, -123], [94, -80], [116, -41], [115, 9], [103, 38], [77, 77], [49, 112], [3, 129], [-57, 113], [-93, 97], [-111, 36], [-117, -1], [-95, -50], [-81, -69], [-52, -91]],
    forms: [
      { kind: 'cone', x: 14, z: 20, radius: 96, top: 0.2, height: 80 },
      { kind: 'ridge', x: 34, z: 26, radius: 66, across: 15, turn: 25, height: 78 },
      { kind: 'hill', x: 24, z: 42, radius: 75, across: 55, turn: 25, height: 87 },
    ],
    channels: [
      GLASS.cut,
      { path: [[0, 3, 34], [-30, -34, 10], [-52, -62, 3.2]], width: 17, bank: 2.8 },
      // Boca da Galeria de Vidro, rumo 0.
      { path: [[0, 116, 2.4], [0, 93, 3.4]], width: 10, bank: 3 },
      // Um chão de cinza na crista, onde se cava.
      { path: [[22, 45, 86]], width: 13, bank: 1.2 },
    ],
    trails: [GLASS.trail, { path: [[4, 122], [0, 114], [0, 94]], width: 3 }, { path: [[-52, -62], [-42, -49]], width: 3 }],
    soils: [
      { kind: 'lava', x: -28, z: -30, radius: 60, across: 12, turn: 318 },
      { kind: 'cinder', tone: 2, x: 22, z: 45, radius: 6 },
      { kind: 'basalt', x: 34, z: 26, radius: 70, across: 9, turn: 25, above: 20 },
      { kind: 'cinder', tone: 2, x: 26, z: 32, radius: 13, across: 9, turn: 25 },
      { kind: 'cinder', cinder: 'pumice', tone: 1, x: -30, z: 70, radius: 60, across: 15, turn: 225, above: 3 },
      { kind: 'cinder', cinder: 'pumice', tone: 1, x: 74, z: -10, radius: 50, across: 13, turn: 60, above: 3 },
      { kind: 'grass', x: -70, z: 30, radius: 46, across: 20, turn: 10 },
    ],
  },
  {
    id: 'pico-rubro', name: 'Pico Rubro', kind: 'medium', x: 2350, z: 2250, radius: 130, height: 101,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[1, -124], [39, -117], [83, -91], [121, -39], [126, -8], [117, 45], [80, 92], [57, 116], [3, 122], [-44, 121], [-94, 78], [-111, 54], [-123, -4], [-113, -59], [-88, -92], [-36, -116]],
    forms: [
      { kind: 'cone', x: 4, z: 2, radius: 112, top: 0.24, height: 101 },
      { kind: 'crater', x: 4, z: 2, radius: 21, top: 0.52, height: 84 },
    ],
    channels: [RED.cut, { path: [[13.5, 26.5, 95]], width: 12, bank: 1.2 }, { path: [[4, 2, 84], [-12, -24, 84]], width: 9, bank: 0.55 }],
    // A borda leva ao santuário, no alto.
    trails: [RED.trail],
    soils: [
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: 0, z: 0, radius: 125, above: 3 },
      { kind: 'cinder', cinder: 'scoria', tone: -2, x: 60, z: -30, radius: 60, across: 14, turn: 60, above: 3 },
      { kind: 'cinder', cinder: 'scoria', tone: -2, x: 20, z: 70, radius: 50, across: 12, turn: 165, above: 3 },
      { kind: 'cinder', cinder: 'scoria', tone: -2, x: -60, z: -40, radius: 50, across: 13, turn: 300, above: 3 },
      { kind: 'cinder', cinder: 'scoria', tone: 3, x: 4, z: 2, radius: 40 },
    ],
  },
];

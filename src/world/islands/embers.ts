import type { IslandData } from '../islands';

/** Ilhas do Mar das Brasas: cones íngremes, costa redonda e baixio estreito. */
export const EMBERS: readonly IslandData[] = [
  {
    id: 'porto-bigorna', name: 'Porto Bigorna', kind: 'outpost', x: 1900, z: 1200, radius: 170, height: 60,
    rise: 14, ground: 3, shoal: 20,
    coast: [[-4, -169], [53, -154], [96, -135], [149, -73], [161, -33], [161, 22], [137, 89], [89, 117], [25, 90], [-5, 58], [-37, 81], [-72, 100], [-138, 73], [-164, 30], [-165, -38], [-150, -73], [-111, -121], [-53, -155]],
    forms: [
      { kind: 'cone', x: -5, z: -62, radius: 102, top: 0.12, height: 60 },
      { kind: 'ridge', x: -105, z: 20, radius: 75, across: 38, turn: 15, height: 30 },
      { kind: 'ridge', x: 105, z: 15, radius: 70, across: 36, turn: -12, height: 24 },
    ],
    harbor: { x: -11, z: 130, heading: 5 },
  },
  {
    id: 'cais-da-fuligem', name: 'Cais da Fuligem', kind: 'outpost', x: 3500, z: 3550, radius: 160, height: 55,
    rise: 12, ground: 3, shoal: 20,
    coast: [[14, -155], [69, -131], [113, -101], [134, -43], [138, 0], [132, 56], [96, 111], [72, 136], [15, 158], [-64, 141], [-95, 101], [-102, 43], [-98, 0], [-104, -53], [-91, -93], [-46, -144]],
    forms: [
      { kind: 'plateau', x: 85, z: -20, radius: 62, across: 42, turn: 10, top: 0.55, height: 55 },
      { kind: 'plateau', x: 60, z: -10, radius: 95, across: 72, turn: 5, top: 0.7, height: 32 },
      { kind: 'plateau', x: 35, z: 0, radius: 125, across: 92, turn: 0, top: 0.8, height: 14 },
    ],
    harbor: { x: -153, z: -5, heading: 92 },
  },
  {
    id: 'porto-cinabrio', name: 'Porto Cinábrio', kind: 'outpost', x: 4150, z: -900, radius: 160, height: 50,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[1, -149], [43, -153], [94, -114], [127, -77], [146, -17], [147, 18], [131, 81], [94, 119], [47, 145], [-3, 153], [-42, 142], [-87, 91], [-76, 42], [-55, 8], [-81, -13], [-107, -66], [-91, -125], [-51, -143]],
    forms: [
      { kind: 'ridge', x: 72, z: -10, radius: 120, across: 58, turn: 8, height: 50 },
      { kind: 'cone', x: 10, z: -95, radius: 58, top: 0.1, height: 34 },
      { kind: 'cone', x: 5, z: 98, radius: 52, top: 0.1, height: 26 },
    ],
    harbor: { x: -125, z: 18, heading: 82 },
  },
  {
    id: 'monte-trovao', name: 'Monte Trovão', kind: 'large', x: 3700, z: 1900, radius: 350, height: 220,
    rise: 22, ground: 3, shoal: 30,
    coast: [[-20, -329], [94, -335], [151, -302], [247, -230], [305, -169], [312, -99], [334, 18], [322, 85], [306, 156], [229, 235], [161, 282], [88, 298], [0, 319], [-74, 307], [-169, 275], [-252, 228], [-299, 150], [-323, 75], [-342, -7], [-315, -93], [-282, -168], [-228, -258], [-152, -305], [-75, -327]],
    forms: [
      { kind: 'cone', x: 0, z: -22, radius: 318, top: 0.145, height: 220 },
      { kind: 'ridge', x: -165, z: 90, radius: 120, across: 45, turn: 60, height: 42 },
      { kind: 'ridge', x: 185, z: -70, radius: 110, across: 48, turn: 105, height: 48 },
      { kind: 'ridge', x: 95, z: 190, radius: 95, across: 40, turn: 155, height: 30 },
      { kind: 'crater', x: 0, z: -22, radius: 45, top: 0.45, height: 168 },
    ],
  },
  {
    id: 'caldeira-partida', name: 'Caldeira Partida', kind: 'large', x: 1500, z: 3300, radius: 330, height: 150,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-310, -41], [-255, -172], [-153, -271], [-16, -313], [129, -295], [245, -204], [312, -73], [313, 74], [235, 196], [131, 300], [-17, 328], [-155, 274], [-265, 179], [-310, 41], [-164, 43], [-120, 104], [-47, 123], [25, 100], [68, 38], [68, -38], [24, -98], [-47, -123], [-119, -102], [-164, -43]],
    forms: [
      { kind: 'ridge', x: 190, z: 0, radius: 300, across: 125, turn: 0, height: 150 },
      { kind: 'ridge', x: 30, z: -220, radius: 265, across: 105, turn: 84, height: 118 },
      { kind: 'ridge', x: 30, z: 220, radius: 265, across: 105, turn: 96, height: 104 },
      { kind: 'cone', x: -190, z: -170, radius: 100, top: 0.1, height: 52 },
      { kind: 'cone', x: -185, z: 180, radius: 95, top: 0.1, height: 44 },
    ],
  },
  {
    id: 'garganta-do-diabo', name: 'Garganta do Diabo', kind: 'large', x: 4150, z: 350, radius: 300, height: 180,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-9, -272], [63, -270], [139, -245], [209, -181], [256, -107], [273, -50], [273, 56], [262, 99], [192, 178], [147, 232], [89, 256], [5, 262], [-75, 252], [-153, 238], [-225, 181], [-266, 137], [-279, 59], [-288, -34], [-253, -114], [-205, -169], [-127, -227], [-69, -257]],
    forms: [
      { kind: 'cone', x: -90, z: -50, radius: 205, top: 0.13, height: 180 },
      { kind: 'cone', x: 80, z: 95, radius: 180, top: 0.08, height: 135 },
      { kind: 'plateau', x: 165, z: -95, radius: 115, across: 85, turn: 60, top: 0.6, height: 16 },
      { kind: 'ridge', x: 185, z: -75, radius: 95, across: 24, turn: 75, height: 26 },
      { kind: 'crater', x: -90, z: -50, radius: 25, top: 0.4, height: 148 },
    ],
  },
  {
    id: 'forja-velha', name: 'Forja Velha', kind: 'large', x: 2500, z: 4200, radius: 300, height: 130,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-19, -276], [76, -257], [135, -240], [216, -184], [264, -117], [295, -22], [291, 30], [269, 131], [233, 181], [147, 229], [88, 265], [12, 269], [-89, 264], [-148, 224], [-228, 174], [-261, 124], [-278, 49], [-286, -43], [-263, -134], [-222, -190], [-152, -246], [-79, -258]],
    forms: [
      { kind: 'cone', x: 5, z: -10, radius: 275, top: 0.18, height: 130 },
      { kind: 'ridge', x: -150, z: 95, radius: 115, across: 42, turn: 55, height: 38 },
      { kind: 'ridge', x: 165, z: 80, radius: 100, across: 40, turn: 125, height: 34 },
    ],
  },
  {
    id: 'cinzeiro', name: 'Cinzeiro', kind: 'medium', x: 2100, z: -650, radius: 125, height: 94,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[-12, -122], [38, -111], [80, -85], [118, -39], [122, 4], [110, 42], [89, 87], [36, 117], [-10, 119], [-38, 116], [-83, 91], [-114, 37], [-124, -1], [-106, -54], [-84, -87], [-41, -112]],
    forms: [
      { kind: 'cone', x: 0, z: -4, radius: 116, top: 0.24, height: 94 },
      { kind: 'crater', x: 0, z: -4, radius: 28, top: 0.4, height: 62 },
      { kind: 'ridge', x: 62, z: 58, radius: 48, across: 20, turn: 135, height: 20 },
    ],
  },
  {
    id: 'brasa', name: 'Ilha da Brasa', kind: 'medium', x: 750, z: 1900, radius: 165, height: 75,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[9, -149], [57, -146], [98, -131], [141, -72], [154, -24], [139, 32], [118, 57], [85, 108], [45, 131], [-9, 146], [-46, 149], [-109, 123], [-127, 75], [-155, 16], [-135, -14], [-121, -65], [-93, -103], [-57, -122]],
    forms: [
      { kind: 'cone', x: -40, z: 45, radius: 100, top: 0.1, height: 75 },
      { kind: 'plateau', x: 55, z: -50, radius: 85, across: 62, turn: 40, top: 0.7, height: 12 },
      { kind: 'ridge', x: 70, z: -70, radius: 75, across: 18, turn: 35, height: 20 },
      { kind: 'ridge', x: 40, z: -25, radius: 95, across: 20, turn: 55, height: 24 },
      { kind: 'ridge', x: 85, z: 10, radius: 60, across: 16, turn: 20, height: 16 },
    ],
  },
  {
    id: 'costa-negra', name: 'Costa Negra', kind: 'medium', x: 1250, z: 150, radius: 185, height: 109,
    rise: 16, ground: 2.5, shoal: 20,
    coast: [[-12, -184], [69, -162], [105, -137], [142, -92], [152, -33], [157, 22], [150, 72], [102, 125], [38, 142], [2, 158], [-56, 161], [-101, 136], [-144, 79], [-157, 34], [-152, -33], [-136, -94], [-120, -125], [-70, -167]],
    forms: [
      { kind: 'cone', x: -5, z: -50, radius: 130, top: 0.2, height: 109 },
      { kind: 'ridge', x: 10, z: 75, radius: 95, across: 50, turn: 172, height: 20 },
      { kind: 'ridge', x: -85, z: 20, radius: 75, across: 34, turn: 15, height: 34 },
      { kind: 'crater', x: 5, z: -18, radius: 44, across: 34, turn: 172, top: 0.3, height: 34 },
    ],
  },
  {
    id: 'enxofre', name: 'Ilha do Enxofre', kind: 'medium', x: 2800, z: 300, radius: 190, height: 68,
    rise: 14, ground: 2.5, shoal: 20,
    coast: [[9, -151], [40, -138], [86, -119], [130, -83], [147, -58], [171, 4], [167, 59], [137, 110], [98, 136], [49, 150], [12, 159], [-52, 135], [-82, 128], [-124, 94], [-142, 53], [-166, 5], [-174, -64], [-147, -119], [-106, -135], [-56, -149]],
    forms: [
      { kind: 'cone', x: 70, z: 30, radius: 105, top: 0.14, height: 68 },
      { kind: 'plateau', x: -60, z: -35, radius: 105, across: 80, turn: 120, top: 0.7, height: 14 },
      { kind: 'ridge', x: -80, z: -50, radius: 85, across: 22, turn: 130, height: 26 },
      { kind: 'ridge', x: -55, z: 10, radius: 80, across: 20, turn: 100, height: 22 },
      { kind: 'crater', x: 70, z: 30, radius: 14, top: 0.3, height: 52 },
    ],
  },
  {
    id: 'boca-quente', name: 'Boca Quente', kind: 'medium', x: 3050, z: -1250, radius: 130, height: 70,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[8, -108], [50, -103], [82, -85], [110, -43], [129, -4], [110, 48], [88, 75], [37, 100], [-6, 110], [-46, 101], [-85, 82], [-108, 55], [-125, 0], [-114, -49], [-72, -86], [-39, -107]],
    forms: [
      { kind: 'cone', x: -20, z: -8, radius: 92, top: 0.17, height: 70 },
      { kind: 'plateau', x: 58, z: 22, radius: 55, across: 45, turn: 20, top: 0.65, height: 11 },
      { kind: 'ridge', x: 62, z: 30, radius: 52, across: 16, turn: 110, height: 18 },
      { kind: 'crater', x: -20, z: -8, radius: 15, top: 0.4, height: 54 },
    ],
  },
  {
    id: 'obsidiana', name: 'Ilha da Obsidiana', kind: 'medium', x: 650, z: 4300, radius: 135, height: 87,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[11, -119], [43, -123], [94, -80], [116, -41], [115, 9], [103, 38], [77, 77], [49, 112], [3, 129], [-57, 113], [-93, 97], [-111, 36], [-117, -1], [-95, -50], [-81, -69], [-52, -91]],
    forms: [
      { kind: 'cone', x: 12, z: 18, radius: 98, top: 0.2, height: 87 },
      { kind: 'ridge', x: -32, z: -52, radius: 58, across: 36, turn: 325, height: 15 },
      { kind: 'crater', x: -6, z: -4, radius: 32, across: 24, turn: 320, top: 0.3, height: 30 },
    ],
  },
  {
    id: 'pico-rubro', name: 'Pico Rubro', kind: 'medium', x: 2350, z: 2250, radius: 130, height: 101,
    rise: 12, ground: 2.5, shoal: 20,
    coast: [[1, -124], [39, -117], [83, -91], [121, -39], [126, -8], [117, 45], [80, 92], [57, 116], [3, 122], [-44, 121], [-94, 78], [-111, 54], [-123, -4], [-113, -59], [-88, -92], [-36, -116]],
    forms: [
      { kind: 'cone', x: 4, z: 2, radius: 121, top: 0.2, height: 101 },
      { kind: 'crater', x: 4, z: 2, radius: 24, top: 0.4, height: 72 },
      { kind: 'ridge', x: -68, z: -48, radius: 50, across: 22, turn: 305, height: 24 },
    ],
  },
  {
    id: 'faisca', name: 'Ilhota da Faísca', kind: 'small', x: 4300, z: 4450, radius: 50, height: 22,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-1, -41], [19, -40], [43, -24], [45, 7], [27, 27], [13, 37], [-6, 42], [-36, 33], [-47, 7], [-43, -18], [-22, -33]],
    forms: [
      { kind: 'plateau', x: 4, z: 0, radius: 30, across: 21, turn: 60, top: 0.3, height: 22 },
      { kind: 'ridge', x: -16, z: 10, radius: 24, across: 12, turn: 70, height: 11 },
    ],
  },
  {
    id: 'ticao', name: 'Tição', kind: 'small', x: 1850, z: 350, radius: 65, height: 27,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-6, -61], [36, -49], [58, -26], [63, -3], [53, 36], [23, 56], [-6, 63], [-28, 57], [-54, 31], [-62, -4], [-54, -24], [-29, -56]],
    forms: [
      { kind: 'cone', x: -2, z: 2, radius: 58, top: 0.1, height: 27 },
      { kind: 'ridge', x: 28, z: -26, radius: 24, across: 10, turn: 45, height: 8 },
    ],
  },
  {
    id: 'pedra-pomes', name: 'Pedra-Pomes', kind: 'small', x: 4350, z: -1950, radius: 60, height: 24,
    rise: 8, ground: 2, shoal: 15,
    coast: [[2, -49], [25, -34], [36, -25], [42, 3], [42, 25], [24, 50], [6, 53], [-20, 38], [-31, 21], [-46, -2], [-47, -30], [-35, -48]],
    forms: [
      { kind: 'plateau', x: -6, z: -10, radius: 34, across: 25, turn: 150, top: 0.35, height: 24 },
      { kind: 'plateau', x: 14, z: 24, radius: 22, across: 17, turn: 140, top: 0.5, height: 10 },
    ],
  },
  {
    id: 'carvao', name: 'Ilhota do Carvão', kind: 'small', x: 1250, z: 4050, radius: 80, height: 19,
    rise: 9, ground: 2, shoal: 15,
    coast: [[1, -52], [24, -47], [57, -39], [75, -17], [75, 13], [43, 40], [19, 42], [-4, 52], [-18, 51], [-48, 45], [-76, 23], [-67, -20], [-47, -30], [-17, -46]],
    forms: [
      { kind: 'plateau', x: -18, z: 3, radius: 42, across: 28, turn: 80, top: 0.5, height: 19 },
      { kind: 'ridge', x: 32, z: -4, radius: 36, across: 15, turn: 85, height: 12 },
    ],
  },
  {
    id: 'caldeirinha', name: 'Caldeirinha', kind: 'small', x: 4400, z: 3000, radius: 90, height: 13,
    rise: 9, ground: 2, shoal: 15,
    coast: [[0, -88], [38, -75], [65, -58], [85, -25], [83, 13], [61, 59], [34, 79], [9, 85], [-42, 73], [-66, 55], [-83, 15], [-87, -12], [-72, -52], [-34, -80]],
    forms: [
      { kind: 'cone', x: 0, z: 0, radius: 85, top: 0.72, height: 13 },
      { kind: 'crater', x: 0, z: 0, radius: 56, top: 0.65, height: -1.8 },
    ],
  },
  {
    id: 'escoria', name: 'Ilhota da Escória', kind: 'small', x: 2150, z: 2800, radius: 75, height: 32,
    rise: 9, ground: 2, shoal: 15,
    coast: [[-6, -74], [26, -64], [53, -42], [67, -2], [63, 20], [49, 48], [24, 64], [-24, 65], [-47, 51], [-67, 19], [-65, -15], [-56, -36], [-26, -67]],
    forms: [
      { kind: 'cone', x: 3, z: -3, radius: 66, top: 0.13, height: 32 },
      { kind: 'ridge', x: -34, z: 28, radius: 28, across: 13, turn: 225, height: 9 },
    ],
  },
  {
    id: 'unha-de-lava', name: 'Unha de Lava', kind: 'small', x: 500, z: 900, radius: 85, height: 18,
    rise: 9, ground: 2, shoal: 15,
    coast: [[-4, -55], [33, -77], [61, -40], [63, -19], [46, 13], [33, 27], [22, 44], [2, 65], [-32, 76], [-62, 54], [-57, 18], [-35, -12], [-29, -20], [-16, -39]],
    forms: [
      { kind: 'ridge', x: 4, z: -4, radius: 72, across: 24, turn: 35, height: 18 },
      { kind: 'plateau', x: -26, z: 30, radius: 26, across: 16, turn: 30, top: 0.5, height: 8 },
    ],
  },
  {
    id: 'vapor', name: 'Ilhota do Vapor', kind: 'small', x: 3300, z: 1200, radius: 75, height: 17,
    rise: 8, ground: 2, shoal: 15,
    coast: [[7, -66], [35, -60], [63, -39], [73, -12], [68, 19], [54, 49], [12, 69], [-17, 65], [-43, 53], [-69, 22], [-70, -10], [-56, -44], [-26, -63]],
    forms: [
      { kind: 'cone', x: 0, z: 0, radius: 68, top: 0.66, height: 17 },
      { kind: 'crater', x: 2, z: 0, radius: 42, top: 0.6, height: -1.5 },
    ],
  },
  {
    id: 'fagulha', name: 'Fagulha', kind: 'small', x: 450, z: 2850, radius: 55, height: 35,
    rise: 7, ground: 2, shoal: 15,
    coast: [[6, -53], [22, -47], [44, -27], [52, 12], [37, 36], [16, 49], [-14, 52], [-45, 30], [-54, 2], [-47, -20], [-26, -44]],
    forms: [
      { kind: 'cone', x: 1, z: 0, radius: 50, top: 0.1, height: 35 },
    ],
  },
  {
    id: 'pedra-morna', name: 'Pedra Morna', kind: 'small', x: 1300, z: 1200, radius: 50, height: 22,
    rise: 8, ground: 2, shoal: 15,
    coast: [[7, -46], [24, -39], [39, -12], [41, 18], [24, 38], [-6, 47], [-32, 37], [-40, 17], [-36, -18], [-30, -30]],
    forms: [
      { kind: 'plateau', x: 2, z: 4, radius: 31, across: 24, turn: 10, top: 0.6, height: 14 },
      { kind: 'hill', x: 4, z: -6, radius: 22, across: 16, turn: 100, height: 22 },
    ],
  },
  {
    id: 'fole', name: 'Ilhota do Fole', kind: 'small', x: 3300, z: -450, radius: 70, height: 19,
    rise: 8, ground: 2, shoal: 15,
    coast: [[-8, -68], [37, -56], [58, -32], [66, 3], [57, 29], [38, 55], [-3, 68], [-39, 56], [-54, 40], [-64, 5], [-52, -38], [-33, -55]],
    forms: [
      { kind: 'cone', x: 0, z: 0, radius: 64, top: 0.66, height: 19 },
      { kind: 'crater', x: -2, z: 2, radius: 40, top: 0.6, height: -1.6 },
    ],
  },
  {
    id: 'rescaldo', name: 'Rescaldo', kind: 'small', x: 800, z: 3750, radius: 55, height: 26,
    rise: 7, ground: 2, shoal: 15,
    coast: [[-3, -47], [20, -43], [41, -20], [50, 8], [41, 35], [18, 47], [-12, 45], [-36, 31], [-51, 5], [-46, -21], [-34, -40]],
    forms: [
      { kind: 'cone', x: -5, z: 3, radius: 47, top: 0.12, height: 26 },
      { kind: 'hill', x: 24, z: -18, radius: 17, across: 14, turn: 160, height: 7 },
    ],
  },
  {
    id: 'fumaca', name: 'Ilhota da Fumaça', kind: 'small', x: 3000, z: 2800, radius: 60, height: 18,
    rise: 8, ground: 2, shoal: 15,
    coast: [[6, -53], [26, -52], [46, -19], [45, -3], [38, 19], [27, 39], [-3, 59], [-24, 49], [-44, 22], [-47, 5], [-43, -19], [-25, -41]],
    forms: [
      { kind: 'plateau', x: 0, z: -8, radius: 34, across: 26, turn: 15, top: 0.35, height: 18 },
      { kind: 'ridge', x: 4, z: 26, radius: 24, across: 12, turn: 100, height: 9 },
    ],
  },
];

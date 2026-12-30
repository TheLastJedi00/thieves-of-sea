import type { IslandData } from '../../islands';
import { bench } from './bench';

/** Da praia do sul à borda do Monte Trovão, pelo leste. Os quatro patamares são o de cavar, o do pórtico, o de cavar e o da gruta. */
const THUNDER = bench([
  [20, 306, 1.6], [22, 257, 11], [30, 237, 21], [43, 219, 31], [48, 212, 34], [66, 208, 34], [77, 189, 44.5], [88, 170, 55.5], [98, 150, 66],
  [115, 137, 66], [121, 117, 77.5], [126, 96, 88.5], [129, 74, 99.5], [131, 66, 104], [140, 46, 104], [138, 24, 115], [132, 3, 126],
  [124, -17, 137], [113, -36, 148.5], [111, -40, 150], [107, -57, 150], [90, -71, 161], [71, -82, 172], [50, -89, 183], [30, -90, 193], [20, -78, 195], [12, -70, 195],
], 10);
/** Pela borda, do lado baixo ao ponto mais alto. */
const RIM = bench([[7, -74, 195], [23, -70, 195.2], [33, -64, 200.5], [41, -56, 205.5], [47, -47, 210.5], [52, -37, 215.5], [55, -26, 220], [55, -15, 222]], 8);
/** Da praia da lagoa ao alto do anel da Caldeira Partida. */
const RING = bench([
  [-60, 121, 1], [-56, 134, 3], [-43, 145, 5.2], [-30, 152, 10], [-12, 154, 17], [10, 151, 27], [32, 147, 37], [52, 140, 47], [73, 131, 57.5], [93, 121, 67.5], [110, 107, 78], [126, 92, 88],
  [142, 74, 98.5], [154, 55, 108.5], [166, 37, 119], [175, 17, 129], [181, 2, 135.5], [182, -14, 141.5], [182, -27, 147], [185, -36, 150],
], 10);
/** Da outra boca da Sela Oca, por cima da língua, ao campo do leste. */
const DESCENT = bench([[-34, 54, 51], [-10, 54, 47], [4, 52, 41], [24, 50, 31.3], [44, 47, 22.3], [70, 38, 10.5], [94, 34, 3.6], [100, 34, 3.5]], 12);
/** Do vale do oeste à sela da Garganta do Diabo, e dela à cratera do pico maior. */
const SADDLE = bench([
  [-262, 74, 1.5], [-226, 70, 4.5], [-187, 60, 13.5], [-158, 56, 27.5], [-132, 55, 41], [-118, 52, 48.5], [-106, 41, 54], [-92, 40, 61], [-60, 43, 62], [-49, 42, 62],
  [-27, 24, 73.5], [-14, 7, 84], [-6, -12, 95], [-2, -32, 105], [-3, -53, 115], [-10, -72, 125], [-22, -89, 135], [-40, -99, 145], [-59, -102, 155], [-76, -99, 163], [-74, -92, 164],
], 12);
/** Da praia do sul ao alto da Forja Velha, com o patamar da gruta. */
const FORGE = bench([
  [0, 264, 1.2], [7, 234, 3.4], [7, 210, 11], [16, 188, 20], [30, 168, 29.5], [44, 149, 39], [57, 129, 48.5], [69, 108, 58], [79, 86, 67.5], [85, 63, 77], [88, 39, 86.5],
  [86, 18, 95], [88, -4, 95], [75, -24, 106], [57, -39, 117], [38, -46, 126.5], [26, -34, 129.5],
], 10);

/** As quatro grandes do Mar das Brasas. */
export const EMBER_LARGE: readonly IslandData[] = [
  {
    // O vulcão do mapa. A borda da cratera desce a 195 m ao norte, por onde a trilha entra.
    id: 'monte-trovao', name: 'Monte Trovão', kind: 'large', x: 3700, z: 1900, radius: 350, height: 220, reach: 5000,
    rise: 22, ground: 3, shoal: 30,
    coast: [[-20, -329], [94, -335], [151, -302], [247, -230], [305, -169], [312, -99], [334, 18], [322, 85], [306, 156], [229, 235], [161, 282], [88, 298], [0, 319], [-74, 307], [-169, 275], [-252, 228], [-299, 150], [-323, 75], [-342, -7], [-315, -93], [-282, -168], [-228, -258], [-152, -305], [-75, -327]],
    forms: [
      { kind: 'cone', x: 0, z: -22, radius: 318, top: 0.18, height: 220 },
      { kind: 'ridge', x: -165, z: 90, radius: 120, across: 45, turn: 60, height: 42 },
      { kind: 'ridge', x: 185, z: -70, radius: 110, across: 48, turn: 105, height: 48 },
      { kind: 'ridge', x: -40, z: 262, radius: 45, across: 28, height: 17 },
      { kind: 'crater', x: 0, z: -22, radius: 45, top: 0.5, height: 164 },
    ],
    channels: [
      THUNDER.cut,
      RIM.cut,
      // O lado baixo da borda, e a rampa de pedra que sai do lago, passa pela sacada da gruta, 10 m acima dele, e chega a ele.
      { path: [[8, -58, 195], [14, -86, 195]], width: 11, bank: 0.45 },
      { path: [[1, 6, 164.2], [11, 7, 167.8], [21, 3, 171.5], [26, -1, 174.0], [31, -10, 174.0], [35, -19, 176.9], [35, -29, 180.6], [33, -39, 184.2], [28, -48, 187.9], [21, -55, 191.5], [12, -60, 195.0]], width: 12, bank: 4, ramp: true },
      // Boca da Garganta do Trovão, no quarto patamar, rumo 270.
      { path: [[112, -46, 150], [100, -46, 150]], width: 11, bank: 3 },
      // Saída dela, na sacada.
      { path: [[33, -4, 174]], width: 11, bank: 7 },
      // Boca do Tubo do Sal, no espigão da praia do sul, rumo 0.
      { path: [[-40, 308, 2.4], [-40, 294, 3.6]], width: 12, bank: 3 },
      // Patamares largos: o do pórtico e, sobre as duas fendas, onde se salta.
      { path: [[122, 56, 104]], width: 24, bank: 2 },
      { path: [[-79, 196, 33]], width: 22, bank: 1 },
      { path: [[-130, 170, 33]], width: 22, bank: 1 },
    ],
    trails: [
      THUNDER.trail,
      RIM.trail,
      { path: [[-20, 302], [-40, 304], [-40, 294]], width: 4 },
      { path: [[108, -46], [100, -46]], width: 4 },
    ],
    lava: [
      { points: [[0, -22]], width: 36 },
      { points: [[-73, 177], [-86, 213]], width: 2 },
      { points: [[-117, 152], [-138, 182]], width: 2 },
    ],
    vents: [[-43, 8], [-50, -35], [-48, -91], [-141, 29], [-89, 161], [-138, 131]],
    soils: [
      // Línguas de lava fria, da borda à praia.
      { kind: 'lava', x: -60, z: 165, radius: 150, across: 24, turn: 200, above: 4 },
      { kind: 'lava', x: -165, z: -110, radius: 150, across: 22, turn: 298, above: 4 },
      { kind: 'lava', x: 80, z: -190, radius: 140, across: 20, turn: 25 },
      { kind: 'lava', x: 190, z: 40, radius: 120, across: 18, turn: 108, above: 4 },
      // Cinza clara escorrida do alto.
      { kind: 'cinder', tone: 2, x: 0, z: -22, radius: 78 },
      { kind: 'cinder', tone: 2, x: -20, z: -120, radius: 95, across: 24, turn: 350 },
      { kind: 'cinder', tone: 2, x: 88, z: 10, radius: 90, across: 26, turn: 112 },
      { kind: 'cinder', tone: 2, x: -95, z: -12, radius: 100, across: 28, turn: 264 },
      { kind: 'cinder', tone: 2, x: 24, z: 80, radius: 100, across: 22, turn: 166 },
      { kind: 'cinder', cinder: 'scoria', tone: -1, x: 0, z: -22, radius: 46 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: -51, z: -13, radius: 34, across: 10 },
      { kind: 'grass', x: -150, z: 200, radius: 80, across: 30, turn: 235 },
      { kind: 'grass', x: 215, z: 130, radius: 80, across: 30, turn: 150 },
      { kind: 'grass', x: -40, z: -285, radius: 90, across: 26, turn: 95 },
      { kind: 'sand', x: -20, z: 304, radius: 90, across: 15, turn: 92 },
    ],
  },
  {
    id: 'caldeira-partida', name: 'Caldeira Partida', kind: 'large', x: 1500, z: 3300, radius: 330, height: 150,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-312, -54], [-255, -172], [-153, -271], [-16, -313], [129, -295], [245, -204], [312, -73], [313, 74], [235, 196], [131, 300], [-17, 328], [-155, 274], [-265, 179], [-312, 54], [-176, 54], [-140, 92], [-60, 120], [18, 94], [56, 42], [56, -42], [18, -94], [-60, -120], [-140, -92], [-176, -54]],
    forms: [
      { kind: 'cone', x: 4, z: 4, radius: 322, top: 0.5, height: 177 },
      { kind: 'hill', x: 186, z: -36, radius: 130, across: 85, height: 152 },
      { kind: 'cone', x: -220, z: -135, radius: 80, top: 0.1, height: 62 },
      { kind: 'cone', x: -220, z: 138, radius: 78, top: 0.1, height: 50 },
    ],
    channels: [
      { ...RING.cut, bank: 2.2 },
      // Boca da Caldeira, na parede do norte, a nado, rumo 0.
      { path: [[-60, -88, -2.6], [-60, -113, -2.6]], width: 12, bank: 3 },
      // Prateleira de areia na costa leste.
      { path: [[300, -14, 2.2], [300, 18, 2.2]], width: 20, bank: 2.5 },
      // O fundo da lagoa: 14 m no meio e 8 m até 80 m dele.
      { path: [[-60, 0, -14.2]], width: 104 },
      { path: [[-60, 0, -8.3]], width: 165 },
      { path: [[-60, 0, -8.8], [-420, 0, -8.8]], width: 88 },
      // A parede de dentro do anel: com praia ao pé a leste e ao sul, e caindo na água ao norte.
      { path: [[58, -63, 3], [72, -26, 3], [73, 14, 3], [63, 52, 3], [43, 86, 3], [13, 112, 3], [-23, 129, 3], [-62, 134, 3], [-101, 127, 3], [-137, 110, 3], [-166, 82, 3]], width: 24, bank: 1.5 },
      { path: [[-159, -77, 3], [-133, -101, 3], [-102, -118, 3], [-67, -125, 3], [-32, -122, 3], [1, -109, 3], [29, -87, 3], [50, -59, 3]], width: 4, bank: 1.5 },
    ],
    trails: [RING.trail, { path: [[-46, 135], [20, 108], [68, 40], [66, -30]], width: 4 }],
    soils: [
      { kind: 'cinder', tone: 1, x: 190, z: 10, radius: 130, across: 26, turn: 0, above: 60 },
      { kind: 'cinder', tone: 1, x: 20, z: -205, radius: 150, across: 24, turn: 80, above: 60 },
      { kind: 'cinder', tone: 1, x: 20, z: 212, radius: 150, across: 24, turn: 100, above: 60 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: 118, z: -40, radius: 90, across: 26, turn: 15, above: 12 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -120, z: 170, radius: 70, across: 22, turn: 70, above: 8 },
      { kind: 'cinder', cinder: 'scoria', tone: 1, x: 255, z: 70, radius: 90, across: 20, turn: 170, above: 8 },
      { kind: 'cinder', cinder: 'scoria', tone: 1, x: 60, z: -270, radius: 90, across: 18, turn: 80, above: 8 },
      { kind: 'lava', x: 60, z: 275, radius: 60, across: 18, turn: 175, above: 3 },
      { kind: 'lava', x: -150, z: -210, radius: 60, across: 16, turn: 320, above: 3 },
    ],
  },
  {
    id: 'garganta-do-diabo', name: 'Garganta do Diabo', kind: 'large', x: 4150, z: 350, radius: 300, height: 180,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-9, -272], [63, -270], [139, -245], [209, -181], [256, -107], [273, -50], [273, 56], [262, 99], [192, 178], [147, 232], [89, 256], [5, 262], [-75, 252], [-153, 238], [-225, 181], [-266, 137], [-279, 59], [-288, -34], [-253, -114], [-205, -169], [-127, -227], [-69, -257]],
    forms: [
      { kind: 'cone', x: -70, z: -62, radius: 200, top: 0.17, height: 180 },
      { kind: 'cone', x: -62, z: 118, radius: 147, top: 0.07, height: 140 },
      { kind: 'plateau', x: 170, z: 30, radius: 112, across: 82, turn: 0, top: 0.8, height: 6.2 },
      { kind: 'crater', x: -70, z: -62, radius: 24, top: 0.5, height: 164 },
    ],
    channels: [
      SADDLE.cut,
      DESCENT.cut,
      // A cratera se abre para a trilha.
      { path: [[-70, -62, 164], [-74, -92, 164]], width: 9, bank: 0.55 },
      // A sela aplainada, com a fenda no meio, e por baixo dela a Sela Oca, de boca a boca, rumo 90.
      { path: [[-88, 54, 62], [-44, 54, 62]], width: 20, bank: 2 },
      { path: [[-116, 54, 49.5], [-98, 54, 51]], width: 11, bank: 3 },
      { path: [[-34, 54, 51], [-20, 54, 51]], width: 11, bank: 3 },
      // Os dois estreitos da língua, em patamares de onde se salta.
      { path: [[32, 72, 19]], width: 16, bank: 1.3 },
      { path: [[57, 78, 6.8]], width: 16, bank: 1.3 },
      // Corredores de cinza entre as línguas frias do campo. O do meio se abre para o naufrágio.
      { path: [[96, -14, 3.4], [248, -14, 3.2]], width: 10, bank: 1.2 },
      { path: [[98, 34, 3.5], [252, 34, 3.2]], width: 10, bank: 1.2 },
      { path: [[96, 86, 3.4], [240, 86, 3.2]], width: 10, bank: 1.2 },
      { path: [[118, -56, 3.4], [112, 34, 3.4], [122, 118, 3.4]], width: 10, bank: 1.2 },
      { path: [[186, 34, 3.4], [198, 34, 3.4]], width: 28, bank: 1.2 },
    ],
    trails: [
      SADDLE.trail,
      { path: [[-118, 52], [-114, 54], [-98, 54]], width: 3 },
      DESCENT.trail,
      { path: [[100, 34], [258, 34]], width: 3 },
    ],
    lava: [
      { points: [[-83, 54], [-49, 54]], width: 3 },
      // A língua, do pé da sela ao campo.
      { points: [[10, 66], [23.5, 69.6]], width: 6 },
      { points: [[23.5, 69.6], [40, 73.9]], width: 3 },
      { points: [[40, 73.9], [48.7, 76.2]], width: 6 },
      { points: [[48.7, 76.2], [65.1, 80.6]], width: 3 },
      { points: [[65.1, 80.6], [74.8, 83.2]], width: 6 },
    ],
    vents: [[-96, -76], [-92, -46], [128, 60], [150, 8]],
    soils: [
      { kind: 'lava', x: 170, z: 30, radius: 116, across: 86, above: 4.5 },
      { kind: 'lava', x: 40, z: 92, radius: 70, across: 26, turn: 105 },
      { kind: 'lava', x: -150, z: -120, radius: 110, across: 20, turn: 305, above: 4 },
      { kind: 'cinder', tone: 2, x: -70, z: -62, radius: 62 },
      { kind: 'cinder', tone: 2, x: -40, z: -140, radius: 80, across: 24, turn: 20 },
      { kind: 'cinder', tone: 2, x: -130, z: -20, radius: 80, across: 24, turn: 240 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -62, z: 118, radius: 46 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -40, z: 170, radius: 60, across: 22, turn: 160 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: -120, z: 130, radius: 60, across: 20, turn: 260 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: -94, z: -60, radius: 24, across: 9, turn: 10 },
      { kind: 'grass', x: -190, z: 150, radius: 70, across: 28, turn: 40 },
      { kind: 'grass', x: 70, z: -170, radius: 80, across: 34, turn: 60 },
    ],
  },
  {
    id: 'forja-velha', name: 'Forja Velha', kind: 'large', x: 2500, z: 4200, radius: 300, height: 130,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-19, -276], [76, -257], [135, -240], [216, -184], [264, -117], [295, -22], [291, 30], [269, 131], [233, 181], [147, 229], [88, 265], [12, 269], [-89, 264], [-148, 224], [-228, 174], [-261, 124], [-278, 49], [-286, -43], [-263, -134], [-222, -190], [-152, -246], [-79, -258]],
    forms: [
      { kind: 'cone', x: 5, z: -10, radius: 262, top: 0.185, height: 130 },
      { kind: 'ridge', x: -150, z: 95, radius: 115, across: 42, turn: 55, height: 38 },
      { kind: 'ridge', x: 165, z: 80, radius: 100, across: 40, turn: 125, height: 34 },
    ],
    channels: [
      FORGE.cut,
      // Boca da Fornalha, no patamar, rumo 270.
      { path: [[88, 8, 95], [76, 8, 95]], width: 11, bank: 3 },
    ],
    trails: [
      FORGE.trail,
      { path: [[86, 8], [76, 8]], width: 4 },
      // O alto, aplainado para os fornos.
      { path: [[26, -34], [5, -10]], width: 12 },
      { path: [[5, -10]], width: 60 },
    ],
    vents: [[-28, -30], [-34, 4], [-12, 30], [22, 30], [44, -2], [4, -46]],
    soils: [
      { kind: 'lava', x: -110, z: -120, radius: 130, across: 24, turn: 318, above: 4 },
      { kind: 'lava', x: 150, z: -90, radius: 120, across: 22, turn: 60, above: 4 },
      { kind: 'lava', x: -50, z: 150, radius: 110, across: 20, turn: 200, above: 4 },
      { kind: 'cinder', cinder: 'scoria', tone: 0, x: 5, z: -10, radius: 92, above: 70 },
      { kind: 'cinder', tone: 2, x: 5, z: -10, radius: 52 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: -31, z: -12, radius: 24, across: 9, turn: 350 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: 6, z: 32, radius: 24, across: 8, turn: 90 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: 42, z: -4, radius: 10 },
      { kind: 'cinder', cinder: 'sulfur', tone: 1, x: 4, z: -46, radius: 9 },
      { kind: 'grass', x: -170, z: 50, radius: 90, across: 40, turn: 160 },
      { kind: 'grass', x: 170, z: 40, radius: 80, across: 36, turn: 20 },
      { kind: 'grass', x: 30, z: -220, radius: 80, across: 30, turn: 95 },
    ],
  },
];

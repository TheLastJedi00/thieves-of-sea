import type { IslandData } from '../../islands';

/** As quatro grandes do Mar das Brasas. */
export const EMBER_LARGE: readonly IslandData[] = [
  {
    // O vulcão do mapa. A borda da cratera desce a 195 m ao norte-nordeste, por onde a trilha entra.
    id: 'monte-trovao', name: 'Monte Trovão', kind: 'large', x: 3700, z: 1900, radius: 350, height: 220,
    rise: 22, ground: 3, shoal: 30,
    coast: [[-20, -329], [94, -335], [151, -302], [247, -230], [305, -169], [312, -99], [334, 18], [322, 85], [306, 156], [229, 235], [161, 282], [88, 298], [0, 319], [-74, 307], [-169, 275], [-252, 228], [-299, 150], [-323, 75], [-342, -7], [-315, -93], [-282, -168], [-228, -258], [-152, -305], [-75, -327]],
    forms: [
      { kind: 'cone', x: 0, z: -22, radius: 318, top: 0.18, height: 220 },
      { kind: 'ridge', x: -165, z: 90, radius: 120, across: 45, turn: 60, height: 42 },
      { kind: 'ridge', x: 185, z: -70, radius: 110, across: 48, turn: 105, height: 48 },
      { kind: 'ridge', x: -120, z: -215, radius: 95, across: 40, turn: 30, height: 34 },
      { kind: 'crater', x: 0, z: -22, radius: 45, top: 0.5, height: 168 },
    ],
  },
  {
    id: 'caldeira-partida', name: 'Caldeira Partida', kind: 'large', x: 1500, z: 3300, radius: 330, height: 150,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-312, -54], [-255, -172], [-153, -271], [-16, -313], [129, -295], [245, -204], [312, -73], [313, 74], [235, 196], [131, 300], [-17, 328], [-155, 274], [-265, 179], [-312, 54], [-176, 54], [-140, 92], [-60, 120], [18, 94], [56, 42], [56, -42], [18, -94], [-60, -120], [-140, -92], [-176, -54]],
    forms: [
      { kind: 'cone', x: 4, z: 4, radius: 322, top: 0.5, height: 188 },
      { kind: 'cone', x: -220, z: -135, radius: 80, top: 0.1, height: 62 },
      { kind: 'cone', x: -220, z: 138, radius: 78, top: 0.1, height: 50 },
    ],
    channels: [
      { path: [[-60, 0, -8.8], [-420, 0, -8.8]], width: 88 },
      // A parede de dentro do anel: com praia ao pé a leste e ao sul, e caindo na água ao norte.
      { path: [[58, -63, 3], [72, -26, 3], [73, 14, 3], [63, 52, 3], [43, 86, 3], [13, 112, 3], [-23, 129, 3], [-62, 134, 3], [-101, 127, 3], [-137, 110, 3], [-166, 82, 3]], width: 24, bank: 1.5 },
      { path: [[-159, -77, 3], [-133, -101, 3], [-102, -118, 3], [-67, -125, 3], [-32, -122, 3], [1, -109, 3], [29, -87, 3], [50, -59, 3]], width: 4, bank: 1.5 },
    ],
  },
  {
    id: 'garganta-do-diabo', name: 'Garganta do Diabo', kind: 'large', x: 4150, z: 350, radius: 300, height: 180,
    rise: 18, ground: 3, shoal: 30,
    coast: [[-9, -272], [63, -270], [139, -245], [209, -181], [256, -107], [273, -50], [273, 56], [262, 99], [192, 178], [147, 232], [89, 256], [5, 262], [-75, 252], [-153, 238], [-225, 181], [-266, 137], [-279, 59], [-288, -34], [-253, -114], [-205, -169], [-127, -227], [-69, -257]],
    forms: [
      { kind: 'cone', x: -90, z: -40, radius: 205, top: 0.16, height: 180 },
      { kind: 'cone', x: 60, z: 105, radius: 165, top: 0.07, height: 135 },
      { kind: 'plateau', x: 165, z: -110, radius: 120, across: 85, turn: 60, top: 0.8, height: 6.2 },
      { kind: 'crater', x: -90, z: -40, radius: 24, top: 0.5, height: 164 },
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
  },
];

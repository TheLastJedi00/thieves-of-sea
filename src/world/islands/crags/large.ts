import { beside } from '../../cliffs';
import type { IslandData, Point } from '../../islands';

const onPlan = ([x, z]: readonly [number, number, number]): Point => [x, z];

/** Muralha do Gigante: do ombro de oeste ao alto, ao longo da muralha. */
const WALL_STAIRS = beside([[-160, 69.4, 96], [-242, 43, 140]]);
/** Serra Calada: os dois últimos degraus da crista. */
const LOW_STAIRS = beside([[122, 108.4, 66], [66, 98.2, 92]]);
const HIGH_STAIRS = beside([[108, 14.7, 92], [60, 10.9, 110]]);

/** Ilhas grandes do Mar dos Rochedos. */
export const CRAG_LARGE: readonly IslandData[] = [
  {
    // Uma parede só, a pique de ponta a ponta no norte; ao sul, dois ombros mais baixos e o vale entre eles.
    id: 'muralha-do-gigante', name: 'Muralha do Gigante', kind: 'large', x: 1900, z: -3600, radius: 340, height: 140,
    rise: 14, ground: 3, shoal: 45,
    coast: [[-150, -262], [-40, -290], [70, -268], [168, -268], [236, -196], [290, -120], [334, -36], [330, 70], [262, 140], [214, 206], [150, 262], [78, 250], [44, 206], [-36, 206], [-70, 250], [-150, 270], [-236, 226], [-300, 150], [-262, 104], [-262, 56], [-334, -10], [-286, -120]],
    forms: [{ kind: 'hill', x: 0, z: 70, radius: 135, height: 50 }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, 5, 6, [262, 20], [150, 60], [-150, 72.6], [-262, 36.6], 20, 21], height: 140 },
      { outline: [6, 7, 8, 9, 10, 11, [58, 170], [62, 40], [240, -10]], height: 112 },
      { outline: [14, 15, 16, 17, 18, [-236, 60], [-220, 30], [-66, 40], [-36, 186]], height: 96 },
    ],
    valleys: [
      { path: [[4, 190, 3], [-22, 110, 34], [40, 20, 76], [-10, -80, 118], [-20, -136, 140]], width: 12 },
      { path: [[-254, 82, 2], [-150, 104, 44], [-130, 225, 96]], width: 12 },
    ],
    walkways: [{ path: WALL_STAIRS }],
    climbs: [
      { path: [[4, 209], [4, 190], [-22, 110], [40, 20], [-10, -80], [-20, -140], [20, -190]] },
      { path: [[-265, 80], [-254, 82], [-150, 104], [-130, 225], [-130, 240], [-100, 226], [-100, 90], ...WALL_STAIRS.map(onPlan), [-243, 20], [-200, -40]] },
    ],
  },
  {
    // Mandíbula em arco com nove agulhas, das quais duas nascem numa laje rasa a leste.
    id: 'dentes-da-baleia', name: 'Dentes da Baleia', kind: 'large', x: -1500, z: -2900, radius: 320, height: 120,
    rise: 14, ground: 3, shoal: 45,
    coast: [[-20, -196], [60, -206], [150, -246], [232, -214], [300, -110], [276, -20], [212, 46], [150, 84], [110, 76], [66, 90], [40, 150], [-30, 196], [-110, 222], [-210, 206], [-286, 138], [-296, 100], [-262, 30], [-206, -30], [-160, -84], [-96, -120]],
    forms: [{ kind: 'hill', x: 0, z: 0, radius: 60, height: 14 }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, [230, -50], [160, 10], [140, 64], [40, 70], 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], height: 30 },
      { outline: [[-130, 10], [-60, -80], [60, -130], [150, -150], [176, -90], [60, -6], [-40, 60], [-110, 80]], height: 60 },
    ],
    needles: [
      { x: -84, z: 14, radius: 14, height: 104, lean: 5, toward: 250 },
      { x: -26, z: -62, radius: 17, height: 120, lean: 3, toward: 300 },
      { x: 52, z: -92, radius: 13, height: 98, lean: 6, toward: 40 },
      { x: 122, z: -116, radius: 12, height: 84, lean: 4, toward: 90 },
      { x: 214, z: -126, radius: 12, height: 70, lean: 7, toward: 80 },
      { x: -168, z: 60, radius: 13, height: 82, lean: 6, toward: 220 },
      { x: -222, z: 118, radius: 11, height: 62, lean: 8, toward: 240 },
      { x: 236, z: -12, radius: 9, height: 52, lean: 6, toward: 120 },
      { x: 180, z: 38, radius: 8, height: 45, lean: 7, toward: 160 },
    ],
    valleys: [{ path: [[92, 78, 2], [84, 20, 22], [0, -18, 60]], width: 12 }],
    arches: [{ from: [81.27, 55.03], to: [96.13, 52.97], depth: 6, spring: 15, clear: 22, top: 30 }],
    climbs: [{ path: [[93, 85], [92, 78], [84, 20], [4, -16], [-24, -24]] }],
  },
  {
    // Bloco partido de norte a sul por um desfiladeiro: o encosto alto a oeste, o assento a leste.
    id: 'trono-partido', name: 'Trono Partido', kind: 'large', x: 3900, z: -3000, radius: 310, height: 130,
    rise: 14, ground: 3, shoal: 45,
    coast: [[0, -246], [42, -280], [120, -262], [204, -232], [250, -150], [282, -70], [272, 20], [288, 104], [214, 180], [150, 252], [78, 272], [44, 256], [0, 262], [-34, 288], [-110, 270], [-196, 214], [-250, 110], [-262, 20], [-238, -90], [-206, -190], [-132, -262], [-48, -286]],
    forms: [{ kind: 'hill', x: 0, z: 0, radius: 60, height: 14 }],
    bluffs: [
      { outline: [21, [-12, -240], [-18.5, -109], [5, 20], [-12, 150], [8, 256], 13, 14, 15, 16, 17, [-190, -60], [-110, -220]], height: 130 },
      { outline: [16, 17, 18, 19, 20, 21, [-32, -255], [-40, -215], [-90, -200], [-170, -50]], height: 92 },
      { outline: [1, 2, 3, 4, 5, 6, [204, 50], [140, 170], 9, 10, [28, 256], [5, 150], [22, 20], [-1.5, -109], [6, -240]], height: 95 },
      { outline: [5, 6, 7, 8, 9, 10, [120, 180], [180, 30]], height: 56 },
    ],
    valleys: [
      { path: [[18, 252, 2], [-3.5, 150, 24], [13.5, 20, 48], [2.6, -40, 54], [-10, -109, 34], [-3, -240, 2]], width: 14 },
      { path: [[2.6, -40, 54], [-80, -40, 82], [-150, -20, 106], [-150, 66, 131]], width: 12 },
      { path: [[2.6, -40, 54], [80, -56, 78], [144, -20, 95]], width: 12 },
    ],
    climbs: [
      { path: [[20, 264], [18, 252], [-3.5, 150], [13.5, 20], [2.6, -40], [-80, -40], [-150, -20], [-150, 68], [-150, 100]] },
      { path: [[-3, -249], [-3, -240], [-10, -109], [2.6, -40], [80, -56], [144, -20], [190, -10]] },
    ],
  },
  {
    // Crista em degraus que sobe do sul e do norte para o meio, com um vale fundo aberto a oeste.
    id: 'serra-calada', name: 'Serra Calada', kind: 'large', x: -3900, z: -3150, radius: 300, height: 110,
    rise: 14, ground: 3, shoal: 45,
    coast: [[6, -270], [70, -262], [150, -228], [204, -150], [196, -80], [220, -10], [206, 70], [150, 140], [120, 212], [60, 280], [-20, 298], [-100, 278], [-150, 214], [-206, 150], [-200, 84], [-130, 50], [-112, 0], [-130, -50], [-186, -96], [-176, -160], [-120, -206], [-60, -250]],
    forms: [{ kind: 'hill', x: -20, z: -30, radius: 90, height: 16 }],
    bluffs: [
      { outline: [0, 1, 2, [130, -180], [-10, -170], 21], height: 58 },
      { outline: [1, 2, 3, [150, -90], [40, -110], [40, -200]], height: 84 },
      { outline: [3, 4, 5, [160, 18.8], [50, 10.1], [40, -130], [120, -150]], height: 110 },
      { outline: [5, 6, [140, 111.7], [30, 91.6], [40, -20], [150, -20]], height: 92 },
      { outline: [6, 7, 8, [20, 210], [-4, 80], [60, 60], [150, 60]], height: 66 },
      { outline: [8, 9, 10, 11, 12, [-90, 160], [-10, 152], [60, 180]], height: 40 },
      { outline: [18, 19, 20, 21, 0, [10, -200], [-30, -130], [-96, -96]], height: 36 },
    ],
    valleys: [{ path: [[-108, 8, 3], [-60, 70, 22], [-6, 118, 40], [46, 136, 54], [88, 162, 66]], width: 12 }],
    walkways: [{ path: LOW_STAIRS }, { path: HIGH_STAIRS }],
    climbs: [{ path: [[-116, 6], [-108, 8], [-60, 70], [-6, 118], [46, 136], [88, 162], [123, 135], ...LOW_STAIRS.map(onPlan), [66, 80], [109, 40], ...HIGH_STAIRS.map(onPlan), [61, -10], [120, -80]] }],
  },
];

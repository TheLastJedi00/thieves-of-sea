import { beside } from '../../cliffs';
import type { IslandData, Point } from '../../islands';
import type { GrottoStation } from '../../pieces/grotto';
import { area, grass, heath, kelp, pines, stones } from './growth';

const onPlan = ([x, z]: readonly [number, number, number]): Point => [x, z];

/** Muralha do Gigante: do ombro de oeste ao alto, ao longo da muralha. */
const WALL_STAIRS = beside([[-160, 69.4, 96], [-242, 43, 140]]);
/** Serra Calada: os dois últimos degraus da crista. */
const LOW_STAIRS = beside([[122, 108.4, 66], [66, 98.2, 92]]);
const HIGH_STAIRS = beside([[108, 14.7, 92], [60, 10.9, 110]]);

/** Gruta marinha: a água acaba numa praia de seixo, 29 m para dentro. */
const SEA_CAVE: readonly GrottoStation[] = [
  { ahead: 0, half: 4, roof: 6, floor: -2.3 },
  { ahead: 10, half: 3.8, roof: 5.4, floor: -2.4 },
  { ahead: 19, side: -1, half: 4.6, roof: 5, floor: -1.6 },
  { ahead: 29, side: -2, half: 3.8, roof: 3.8, floor: 0.8 },
];
/** Gruta seca: um corredor e, depois da curva, o salão. */
const DRY_CAVE: readonly GrottoStation[] = [
  { ahead: 0, half: 1.5, roof: 3 },
  { ahead: 8, half: 1.3, roof: 2.8 },
  { ahead: 13, side: 1, half: 3, roof: 3.7 },
  { ahead: 20, side: 3, half: 3.6, roof: 4 },
  { ahead: 24, side: 3, half: 2.4, roof: 3.3 },
];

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
      { outline: [6, 7, 8, 9, 10, 11, [60, 196], [60, 40], [240, -10]], height: 112 },
      { outline: [14, 15, 16, 17, 18, [-236, 60], [-220, 30], [-66, 40], [-36, 186]], height: 96 },
    ],
    valleys: [
      { path: [[4, 190, 3], [-22, 110, 34], [40, 20, 76], [-10, -80, 118], [-20, -136, 141.5]], width: 12 },
      { path: [[-254, 82, 2], [-150, 104, 44], [-130, 225, 96]], width: 12 },
    ],
    walkways: [{ path: WALL_STAIRS }],
    climbs: [
      { path: [[4, 209], [4, 190], [-22, 110], [40, 20], [-10, -80], [-20, -140], [20, -190]] },
      { path: [[-265, 80], [-254, 82], [-150, 104], [-130, 225], [-130, 240], [-100, 226], [-100, 90], ...WALL_STAIRS.map(onPlan), [-243, 20], [-200, -40]] },
    ],
    channels: [{ path: [[119, -330, -3], [119, -269, -2.6]], width: 10, bank: 3 }],
    soils: [{ kind: 'heath', ...area(-90, -110, 90, 110) }, { kind: 'heath', ...area(130, -110, 80, 100, 20) }, { kind: 'heath', ...area(-180, 190, 40, 60) }, { kind: 'heath', ...area(180, 130, 70, 90, 40) }],
    pieces: [
      { kind: 'grotto', id: 'gruta-do-mar', x: 119, z: -271.4, heading: 180, path: SEA_CAVE },
      { kind: 'grotto', id: 'gruta', x: 60, z: 180, heading: 90, path: DRY_CAVE },
      {
        // O portal dos vigias, na boca do vale, com o que resta do muro dos dois lados.
        kind: 'ruin', id: 'portal', symbol: 'watch', x: -20, z: -160, heading: 180, skyline: true,
        parts: [
          { part: 'portal', at: [0, 0], width: 3, height: 3.5 },
          { part: 'corner', at: [2.625, 0], height: 3 },
          { part: 'wall', at: [5.875, 0], length: 5.75, height: 2.75, end: 2 },
          { part: 'corner', at: [-2.625, 0], height: 2.25 },
          { part: 'wall', at: [-5.625, 0], turn: 180, length: 5.25, height: 2, end: 0.25 },
          { part: 'block', at: [-10, 2.5], size: 1.25, symbol: true },
          { part: 'fallen-column', at: [6, 5], length: 4 },
        ],
      },
      {
        // O muro que fechava o platô a leste, de frente para o mar de onde vinham as ondas.
        kind: 'ruin', id: 'muro', symbol: 'watch', x: 170, z: -130, heading: 90,
        parts: [
          { part: 'wall', at: [-6, 0], turn: 180, length: 8, height: 2.75, end: 1.5 },
          { part: 'corner', at: [-1.625, 0], height: 3 },
          { part: 'corner', at: [4, 0], height: 2.5 },
          { part: 'wall', at: [8.5, 0], length: 8, height: 2.25, end: 0.25 },
          { part: 'block', at: [1.5, 5], size: 1.25, symbol: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -16, z: 200, heading: 180 },
      { id: 'gruta-do-mar.1', kind: 'grotto', x: 121, z: -243.5, y: 0.7, heading: 0 },
      { id: 'gruta.1', kind: 'grotto', x: 82, z: 183, y: 3, heading: 270 },
      { id: 'portal.1', kind: 'ruin', x: -20, z: -163, heading: 180 },
      { id: 'muro.1', kind: 'ruin', x: 167.5, z: -128.5, heading: 90 },
      { id: 'mirante.1', kind: 'landmark', x: -40, z: -274, heading: 0 },
    ],
    digs: [[-16, 194], [-200, -70], [-110, -190], [-90, -40], [90, -60], [210, -60], [60, -190], [-190, 190]],
    plants: {
      patches: [
        ...pines(area(8, 130, 40, 34, 80)), heath(area(-90, -110, 76, 100)), heath(area(130, -110, 66, 90, 20)), heath(area(-180, 190, 36, 56)), heath(area(180, 130, 60, 80, 40)),
        grass(area(-190, -40, 60, 50)), grass(area(230, -70, 60, 40)), stones(area(-60, -120, 90, 130)), stones(area(160, -110, 100, 80)), stones(area(10, 120, 60, 50, 80)), stones(area(-90, 180, 50, 40)), kelp(area(4, 206, 10, 40)),
      ],
    },
    animals: [{ kind: 'gull', x: 0, z: 190, radius: 100, count: 12 }],
  },
  {
    // Mandíbula em arco com nove agulhas, das quais duas nascem numa laje rasa a leste.
    id: 'dentes-da-baleia', name: 'Dentes da Baleia', kind: 'large', x: -1500, z: -2900, radius: 320, height: 120,
    rise: 14, ground: 3, shoal: 45,
    coast: [[-20, -204], [60, -204], [150, -246], [232, -214], [300, -110], [276, -20], [212, 46], [150, 84], [110, 76], [66, 90], [40, 150], [-30, 196], [-110, 222], [-210, 206], [-286, 138], [-296, 100], [-262, 30], [-206, -30], [-160, -84], [-96, -120]],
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
      { x: 222, z: 15, radius: 8, height: 45, lean: 7, toward: 160 },
    ],
    valleys: [{ path: [[92, 78, 2], [84, 20, 22], [0, -18, 60]], width: 12 }],
    arches: [{ from: [81.27, 55.03], to: [96.13, 52.97], depth: 6, spring: 15, clear: 22, top: 30 }],
    climbs: [{ path: [[93, 85], [92, 78], [84, 20], [4, -16], [-24, -24]] }],
    channels: [{ path: [[20, -260, -3], [20, -205, -2.6]], width: 10, bank: 3 }],
    soils: [{ kind: 'slab', ...area(226, 0, 60, 90, 50) }, { kind: 'heath', ...area(-10, -40, 44, 100, 330) }, { kind: 'heath', ...area(-190, 90, 50, 70, 60) }],
    pieces: [
      { kind: 'grotto', id: 'gruta-do-mar', x: 20, z: -207.4, heading: 180, path: SEA_CAVE },
      {
        // Bergantim partido em dois: a proa entalada entre os dois dentes da laje, e a popa na água rasa.
        kind: 'wreck', id: 'proa', x: 229, z: 1.5, heading: 298, skyline: true,
        hull: { ship: 'brigantine', from: 0.52, to: 1, buried: 0.8, roll: 9, pitch: 9, wedged: true, deck: [0.72, 1], gaps: 3 },
        parts: [{ part: 'spar', at: [-9, 9], turn: 40, length: 8, radius: 0.24 }],
      },
      {
        kind: 'wreck', id: 'popa', x: 264, z: 30, heading: 235,
        hull: { ship: 'brigantine', from: 0, to: 0.45, buried: 1.1, roll: -24, pitch: -6, gaps: 3 },
        parts: [{ part: 'crate', at: [7, 3], turn: 20 }],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 70, z: 85, heading: 160 },
      { id: 'gruta-do-mar.1', kind: 'grotto', x: 22, z: -179.5, y: 0.7, heading: 0 },
      { id: 'naufragio.1', kind: 'wreck', x: 218, z: -4, heading: 118 },
      { id: 'naufragio.2', kind: 'wreck', x: 250, z: 14, heading: 120 },
      { id: 'arco.1', kind: 'landmark', x: 88.7, z: 50, heading: 170 },
      { id: 'colo.1', kind: 'landmark', x: -30, z: -26, heading: 120 },
    ],
    digs: [[58, 90], [130, 72], [-64, -12], [34, -60], [110, -80]],
    plants: {
      patches: [
        heath(area(-10, -40, 40, 100, 330)), heath(area(-190, 90, 44, 64, 60)), grass(area(130, -170, 40, 90, 340)), grass(area(-80, 150, 40, 90)), grass(area(170, -30, 40, 50, 40)),
        ...pines(area(56, 96, 24, 12)), stones(area(190, 10, 40, 70, 50)), stones(area(-150, 100, 60, 90, 60)), stones(area(100, -150, 60, 110)), kelp(area(230, 20, 50, 90, 50)),
      ],
    },
    animals: [{ kind: 'gull', x: 180, z: 0, radius: 100, count: 12 }, { kind: 'cormorant', x: 272, z: -40, radius: 22, count: 6 }],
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
      { path: [[2.6, -40, 54], [80, -56, 78], [144, -20, 96.5]], width: 12 },
      // O recuo da gruta seca, ao lado da subida do sul.
      { path: [[12, 218, 9.3], [44, 218, 9.3]], width: 12 },
    ],
    climbs: [
      { path: [[20, 264], [18, 252], [-3.5, 150], [13.5, 20], [2.6, -40], [-80, -40], [-150, -20], [-150, 68], [-150, 100]] },
      { path: [[-3, -249], [-3, -240], [-10, -109], [2.6, -40], [80, -56], [144, -20], [190, -10]] },
    ],
    soils: [{ kind: 'heath', ...area(-100, 60, 70, 110) }, { kind: 'heath', ...area(-70, -140, 34, 60) }, { kind: 'heath', ...area(140, -140, 80, 80) }, { kind: 'heath', ...area(90, 110, 60, 80) }],
    pieces: [
      // Os vigias, frente a frente sobre o desfiladeiro.
      { kind: 'tower', id: 'torre-alta', x: -30, z: 60, heading: 90 },
      { kind: 'tower', id: 'torre-baixa', x: 42, z: 60, heading: 270 },
      { kind: 'grotto', id: 'gruta', x: 44, z: 218, heading: 90, path: DRY_CAVE },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 21, z: 257, heading: 180 },
      { id: 'gruta.1', kind: 'grotto', x: 66, z: 221, y: 9.4, heading: 270 },
      { id: 'torre.1', kind: 'ruin', x: -30, z: 60, heading: 90 },
      { id: 'torre.2', kind: 'ruin', x: 42, z: 60, heading: 270 },
      { id: 'desfiladeiro.1', kind: 'landmark', x: 2.6, z: -40, heading: 180 },
      { id: 'mirante.1', kind: 'landmark', x: -190, z: 160, heading: 225 },
    ],
    digs: [[15, 252], [-100, 40], [-200, 60], [-100, 130], [-60, -130], [100, 110], [170, -120]],
    plants: {
      patches: [
        heath(area(-100, 60, 60, 100)), heath(area(-70, -140, 30, 54)), heath(area(140, -140, 70, 70)), heath(area(90, 110, 50, 70)), grass(area(-180, 80, 90, 44)), grass(area(200, -40, 60, 40)), grass(area(210, 130, 60, 34, 30)), grass(area(-180, -150, 60, 24, 25)),
        ...pines(area(8, 120, 60, 12)), ...pines(area(-4, -170, 60, 10)), stones(area(-110, 40, 170, 90)), stones(area(130, -20, 180, 90)),
      ],
    },
    animals: [{ kind: 'gull', x: 10, z: 200, radius: 110, count: 12 }],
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
      { outline: [8, 9, 10, 11, 12, [-90, 156], [-10, 156], [60, 180]], height: 40 },
      { outline: [18, 19, 20, 21, 0, [10, -200], [-30, -130], [-96, -96]], height: 36 },
    ],
    valleys: [{ path: [[-108, 8, 3], [-60, 70, 22], [-6, 118, 40], [46, 136, 54], [88, 162, 66]], width: 12 }],
    walkways: [{ path: LOW_STAIRS }, { path: HIGH_STAIRS }],
    climbs: [{ path: [[-116, 6], [-108, 8], [-60, 70], [-6, 118], [46, 136], [88, 162], [123, 135], ...LOW_STAIRS.map(onPlan), [66, 80], [109, 40], ...HIGH_STAIRS.map(onPlan), [61, -10], [120, -80]] }],
    soils: [{ kind: 'forest', ...area(-60, -50, 74, 80) }, { kind: 'forest', ...area(-140, 125, 40, 46) }, { kind: 'heath', ...area(120, -60, 60, 60) }, { kind: 'heath', ...area(110, 60, 34, 70) }, { kind: 'heath', ...area(-20, 220, 44, 80) }, { kind: 'heath', ...area(110, -190, 34, 50) }],
    pieces: [
      { kind: 'grotto', id: 'gruta', x: -64, z: 156, heading: 180, path: DRY_CAVE },
      {
        // O primeiro muro, à beira do terraço em que o vale acaba.
        kind: 'ruin', id: 'muro-baixo', symbol: 'watch', x: 88, z: 188, heading: 0,
        parts: [
          { part: 'wall', at: [-6, 0], turn: 180, length: 8, height: 2.5, end: 0.25 },
          { part: 'corner', at: [-1.625, 0], height: 2.75 },
          { part: 'corner', at: [2, 0], height: 3 },
          { part: 'wall', at: [6, 0], length: 7, height: 2.75, end: 1.5 },
          { part: 'block', at: [0, 4], size: 1.25, symbol: true },
        ],
      },
      {
        // O segundo, em quina, um degrau acima.
        kind: 'ruin', id: 'muro-alto', symbol: 'watch', x: 150, z: 60, heading: 90,
        parts: [
          { part: 'corner', at: [0, 0], height: 3.25 },
          { part: 'wall', at: [4.5, 0], length: 8, height: 3, end: 1.5 },
          { part: 'wall', at: [0, 4.5], turn: 90, length: 8, height: 2.75, end: 0.25 },
          { part: 'block', at: [5, 5], size: 1.25, symbol: true },
          { part: 'fallen-column', at: [-4, -3], length: 4 },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -118, z: 14, heading: 270 },
      { id: 'gruta.1', kind: 'grotto', x: -67, z: 178, y: 3.6, heading: 0 },
      { id: 'muro.1', kind: 'ruin', x: 88, z: 185, heading: 0 },
      { id: 'muro.2', kind: 'ruin', x: 146, z: 64, heading: 90 },
      { id: 'bosque.1', kind: 'landmark', x: -40, z: -60, heading: 270 },
      { id: 'crista.1', kind: 'landmark', x: 130, z: -120, heading: 0 },
    ],
    digs: [[-115, 40], [-190, 104], [-110, 110], [-90, -40], [0, -100], [48, 188], [110, 60], [110, -60]],
    plants: {
      patches: [
        ...pines(area(-50, -50, 74, 80)), ...pines(area(-140, 125, 40, 50)), ...pines(area(-10, 50, 24, 30)), heath(area(120, -60, 56, 60)), heath(area(110, 60, 30, 66)), heath(area(-20, 220, 40, 80)), heath(area(110, -190, 30, 46)), grass(area(-90, -160, 40, 60)), grass(area(90, 150, 40, 40)), grass(area(20, -220, 26, 30)),
        stones(area(-20, -20, 110, 60)), stones(area(110, -20, 160, 60)), stones(area(-30, 220, 40, 90)), kelp(area(-160, 70, 100, 50)),
      ],
    },
    animals: [{ kind: 'seal', x: -196, z: 112, radius: 28, count: 6 }, { kind: 'gull', x: -120, z: 40, radius: 90, count: 10 }],
  },
];

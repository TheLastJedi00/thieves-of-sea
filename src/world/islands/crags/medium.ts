import { beside } from '../../cliffs';
import type { IslandData, Point } from '../../islands';

/** O caminho visto de cima, sem as alturas: o trecho de um `climbs` que passa por uma escada. */
const flat = (path: readonly (readonly [x: number, z: number, y: number])[]): Point[] => path.map(([x, z]) => [x, z]);

const ECO_STAIRS = beside([[-58, 62, 3], [6.5, 62, 26], [-4, 34, 35.5], [-8, -4, 47.5], [-30, -44, 62]]);

const LADDER = {
  second: beside([[34, 24, 16], [8, -2, 32]]),
  third: beside([[45, -15.8, 32], [23, -41.5, 48]]),
  fourth: beside([[63, -47.7, 48], [43, -72.3, 64]]),
};

const HEAD_STAIRS = beside([[86, -65.36, 50], [54, -60.24, 63]]);

const TWIN_STAIRS = beside([[-106, -19.2, 56], [-150, -28.3, 80]]);
const LESSER_STAIRS = beside([[120, 12, 56], [96, -7.2, 68]]);
/** Da enseada ao alto do maciço oeste, antes de se dividir para os dois cumes. */
const TWIN_RAMP: readonly Point[] = [[-6, 64], [-14, 74], [-36, 76], [-100, 84], [-146, 40], [-148, 22], [-138, 4]];

const WIND_STAIRS = beside([[8, -47.5, 60], [-14, -46.5, 70]]);

const WATCH_STAIRS = beside([[2, 84, 3], [10, 60, 13], [14, -10, 44]]);
const KEEP_STAIRS = beside([[70, -89.7, 44], [36, -88.5, 56]]);

const HUMP_STAIRS = beside([[62, 45.9, 32], [24, 44.2, 50]]);
const CREST_STAIRS = beside([[50, 17.5, 50], [16, 14.5, 67]]);

/** Ilhas médias do Mar dos Rochedos. */
export const CRAG_MEDIUM: readonly IslandData[] = [
  {
    // Anfiteatro: a escada dá a volta pela parede da enseada, do terraço ao alto.
    id: 'eco', name: 'Ilha do Eco', kind: 'medium', x: -100, z: -4350, radius: 135, height: 62,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-30, -116], [8, -113], [28, -126], [42, -105], [76, -94], [74, -72], [110, -42], [130, -8], [116, 42], [85, 63], [80, 84], [34, 104], [-3, 108], [-18, 128], [-48, 107], [-72, 110], [-108, 74], [-84, 52], [-58, 30], [-52, -6], [-78, -32], [-118, -44], [-112, -70], [-78, -98]],
    forms: [{ kind: 'hill', x: -36, z: 20, radius: 18, height: 4 }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, 5, 6, [96, -20], [94, 8], [40, 22], [-5.47, 20], [-8, -4], [-30, -44], [-52, -70]], height: 62 },
      { outline: [[90, -10], [92, 36], 10, 11, [8, 66], [-4, 34], [-5.47, 20], [10, 0]], height: 50 },
      { outline: [21, 22, 23, 0, [0, -80], [-20, -48]], height: 44 },
      { outline: [11, 12, 13, 14, 15, 16, [-66, 62], [40, 62]], height: 26 },
      { outline: [6, 7, 8, 9, 10, [70, 40], [80, -30]], height: 8 },
    ],
    walkways: [{ path: ECO_STAIRS }],
    climbs: [{ path: [[-60, 31.7], [-60, 50], ...flat(ECO_STAIRS), [-14, -52], [20, -60], [60, -50]] }],
    needles: [{ x: -116, z: -104, radius: 5.5, height: 36, lean: 4, toward: 285 }],
    blowholes: [[121, -10]],
    channels: [{ path: [[-165, -66, -3], [-119, -57.8, -2.6]], width: 10 }],
    soils: [{ kind: 'heath', x: 10, z: 0, radius: 135, above: 20 }],
    pieces: [{
      // Gruta do Eco: a mais funda do mar, 45 m por baixo do braço do norte.
      kind: 'grotto', id: 'gruta', x: -118.3, z: -57.8, heading: 103,
      path: [
        { ahead: 0, half: 4, roof: 6, floor: -2.3 },
        { ahead: 10, half: 3.8, roof: 5.4, floor: -2.4 },
        { ahead: 20, side: -4, half: 5, roof: 5.6, floor: -2 },
        { ahead: 29, side: -9, half: 4.2, roof: 4.8, floor: -0.8 },
        { ahead: 36, side: -13, half: 4.6, roof: 4.6, floor: 0.9 },
        { ahead: 44, side: -15, half: 3.2, roof: 3.6, floor: 1.4 },
      ],
    }],
    plants: {
      patches: [
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 34, z: -52, radius: 66, every: 6, lean: 285 },
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: -4, z: 86, radius: 60, across: 20, turn: 90, every: 6, lean: 285 },
        { kinds: 'pine', x: 62, z: -72, radius: 26, every: 70, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 160, every: 14 },
      ],
      spots: [{ kind: 'block', x: -24, z: 4 }, { kind: 'slate', x: -38, z: 36 }],
    },
    animals: [
      { kind: 'gull', x: -40, z: 10, radius: 45, count: 7 },
      { kind: 'cormorant', x: -46, z: 12, radius: 18, count: 3 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -46, z: 14, heading: 90 },
      { id: 'gruta.1', kind: 'grotto', x: -75, z: -63, y: 1.3, heading: 283 },
      { id: 'mirante.1', kind: 'landmark', x: 72, z: -54, heading: 90 },
    ],
    digs: [[-34, -6], [-36, 24], [10, -84], [60, -30]],
  },
  {
    id: 'escadaria', name: 'Escadaria', kind: 'medium', x: -850, z: -1400, radius: 120, height: 64,
    rise: 8, ground: 3, shoal: 35,
    coast: [[20, -112], [31, -101], [58, -100], [66, -78], [92, -62], [89, -33], [100, -20], [91, -6], [96, 20], [79, 42], [82, 58], [58, 68], [50, 84], [31, 82], [12, 98], [-30, 108], [-78, 88], [-104, 50], [-98, 10], [-78, -20], [-62, -52], [-42, -66], [-40, -82], [-12, -104]],
    forms: [{ kind: 'hill', x: -72, z: 60, radius: 20, height: 4 }],
    bluffs: [
      { outline: [19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, [-35, 62], [-62, 30]], height: 16 },
      { outline: [20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, [40, 30], [5, -5], [-25, -30]], height: 32 },
      { outline: [22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8, [50, -10], [20, -45]], height: 48 },
      { outline: [23, 0, 1, 2, 3, 4, 5, 6, [66, -44], [40, -76]], height: 64 },
    ],
    valleys: [{ path: [[-62, 60, 3], [-52, 50, 3], [-24, 22, 16.2]], width: 6 }],
    walkways: [{ path: LADDER.second }, { path: LADDER.third }, { path: LADDER.fourth }],
    climbs: [{
      path: [[-62, 94.6], [-62, 60], [-52, 50], [-18, 18], [20, 34], ...flat(LADDER.second), [14, -14], [44, 6], ...flat(LADDER.third), [28, -52], [55, -34], ...flat(LADDER.fourth), [50, -80]],
    }],
    soils: [{ kind: 'heath', x: 0, z: -10, radius: 125, above: 12 }],
    pieces: [{
      // O portal dos vigias, no último degrau, de frente para quem chega.
      kind: 'ruin', id: 'portal', symbol: 'watch', skyline: true, x: 54, z: -84, heading: 200,
      parts: [
        { part: 'portal', at: [0, 0], width: 2, height: 3 },
        { part: 'corner', at: [2.125, 0], height: 2.75 },
        { part: 'wall', at: [5, 0], length: 5, height: 2.5, end: 0.5 },
        { part: 'corner', at: [-2.125, 0], height: 2.25 },
        { part: 'wall', at: [-4.125, 0], turn: 180, length: 3.25, height: 2, end: 0.25 },
        { part: 'block', at: [3.5, 3], size: 1, symbol: true },
      ],
    }],
    plants: {
      patches: [
        { kinds: { moorHeather: 7, heathGrass: 5 }, x: 0, z: -4, radius: 112, across: 88, every: 5, lean: 285 },
        { kinds: 'pine', x: -72, z: 64, radius: 22, every: 60, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 150, every: 14 },
      ],
      spots: [{ kind: 'block', x: -84, z: 40 }, { kind: 'block', x: -18, z: 92 }],
    },
    animals: [
      { kind: 'gull', x: 40, z: -50, radius: 50, count: 6 },
      { kind: 'seal', x: -88, z: 72, radius: 18, count: 2 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -78, z: 76, heading: 45 },
      { id: 'plato.1', kind: 'landmark', x: 76, z: -20, heading: 120 },
      { id: 'portal.1', kind: 'ruin', x: 54, z: -84, heading: 200 },
    ],
    digs: [[-82, 58], [-34, 84], [-4, 56], [60, 52], [-10, -42]],
  },
  {
    // Cabeça, bico e cauda, com o desfiladeiro da subida entre elas.
    id: 'corvo', name: 'Ilha do Corvo', kind: 'medium', x: 1900, z: -2000, radius: 145, height: 63,
    rise: 8, ground: 3, shoal: 35,
    coast: [[20, -138], [72, -118], [112, -78], [110, -51], [130, -20], [116, 17], [122, 42], [91, 66], [86, 92], [49, 104], [36, 126], [-4, 121], [-22, 136], [-70, 112], [-84, 74], [-52, 52], [-46, 16], [-64, -14], [-100, -30], [-138, -40], [-112, -66], [-73, -77], [-60, -100], [-26, -103]],
    forms: [{ kind: 'hill', x: -34, z: 40, radius: 16, height: 4 }],
    bluffs: [
      { outline: [22, 23, 0, 1, 2, [90, -66], [40, -58], [-14, -60], [-50, -50]], height: 63 },
      { outline: [2, 3, 4, 5, 6, 7, 8, [30, 84], [-10, 50], [-14, -20], [-30, -70], [60, -100]], height: 50 },
      { outline: [18, 19, 20, 21, 22, [-30, -90], [-30, -36]], height: 40 },
      { outline: [8, 9, 10, 11, 12, 13, 14, [-40, 66], [10, 60], [60, 80]], height: 34 },
    ],
    valleys: [{ path: [[-34, 16, 3], [-22, 16, 3], [62, 14, 30], [84, -28, 50.2]], width: 6 }],
    arches: [{ from: [25.107, 19.38], to: [24.893, 10.382], depth: 8, spring: 28, clear: 36, top: 50 }],
    walkways: [{ path: HEAD_STAIRS }],
    needles: [{ x: -108, z: 24, radius: 5, height: 30, lean: 5, toward: 285 }],
    climbs: [{ path: [[-46.7, 20], [-34, 16], [-22, 16], [62, 14], [84, -28], [90, -48], ...flat(HEAD_STAIRS), [42, -72], [10, -95]] }],
    soils: [{ kind: 'heath', x: 10, z: 0, radius: 150, above: 28 }],
    pieces: [{ kind: 'tower', id: 'torre', x: -22, z: -84, heading: 110 }],
    plants: {
      patches: [
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 20, z: -96, radius: 60, across: 32, turn: 90, every: 6, lean: 285 },
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 90, z: 10, radius: 50, every: 6, lean: 285 },
        { kinds: 'heathGrass', x: 10, z: 94, radius: 50, across: 24, turn: 90, every: 8, lean: 285 },
        { kinds: 'pine', x: 0, z: -30, radius: 24, every: 60, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 175, every: 14 },
      ],
      spots: [{ kind: 'block', x: -38, z: -6 }, { kind: 'slate', x: -44, z: 56 }],
    },
    animals: [
      { kind: 'cormorant', x: -42, z: 34, radius: 24, count: 8 },
      { kind: 'gull', x: -70, z: 20, radius: 50, count: 6 },
    ],
    finds: [
      { id: 'enseada.1', kind: 'beach', x: -44, z: 34, heading: 80 },
      { id: 'arco.1', kind: 'landmark', x: 25, z: 15, y: 50, heading: 285 },
      { id: 'torre.1', kind: 'ruin', x: -22, z: -84, heading: 290 },
    ],
    digs: [[-36, 52], [22, -28], [104, -4], [60, -92]],
  },
  {
    id: 'penhasco-gemeo', name: 'Penhasco Gêmeo', kind: 'medium', x: 850, z: -1200, radius: 190, height: 80,
    rise: 8, ground: 3, shoal: 35,
    coast: [[28, -38], [22, -58], [22, -118], [62, -150], [120, -128], [168, -80], [184, -20], [170, 50], [126, 104], [72, 122], [42, 84], [16, 62], [-18, 66], [-44, 104], [-92, 138], [-150, 108], [-161, 58], [-182, 40], [-178, -34], [-146, -96], [-92, -132], [-22, -116], [-22, -58], [-28, -38]],
    forms: [{ kind: 'hill', x: 4, z: 14, radius: 24, height: 5 }],
    bluffs: [
      { outline: [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, [-32, 5], [-44, 50]], height: 56 },
      { outline: [18, 19, 20, [-62, -100], [-60, -40], [-100, -18]], height: 80 },
      { outline: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, [46, 60], [30, 10]], height: 56 },
      { outline: [3, 4, 5, 6, [130, 20], [80, -20], [70, -90]], height: 68 },
    ],
    valleys: [{ path: [[-14, 74, 3], [-36, 76, 3], [-100, 84, 28], [-146, 40, 53.5], [-148, 22, 56.3]], width: 6 }],
    arches: [{ from: [-22, -75], to: [22, -75], depth: 7, spring: 34, clear: 48, top: 56 }],
    needles: [{ x: 6, z: -152, radius: 6, height: 40, lean: 4, toward: 285 }],
    walkways: [{ path: TWIN_STAIRS }, { path: LESSER_STAIRS }],
    climbs: [
      { path: [...TWIN_RAMP, [-90, -8], ...flat(TWIN_STAIRS), [-146, -44], [-110, -70]] },
      { path: [...TWIN_RAMP, [-80, 4], [-42, -24], [-38, -75], [40, -75], [56, -10], [128, 32], ...flat(LESSER_STAIRS), [100, -24], [120, -70]] },
    ],
    channels: [{ path: [[0, -200, -3], [0, -78, -3], [-18.6, -75, -2.6]], width: 10 }],
    soils: [{ kind: 'heath', x: 0, z: 0, radius: 200, above: 40 }],
    pieces: [{
      // Gruta da ponte: a boca fica na parede do oeste, logo abaixo do arco.
      kind: 'grotto', id: 'gruta', x: -18.6, z: -75, heading: 270,
      path: [
        { ahead: 0, half: 4, roof: 6, floor: -2.3 },
        { ahead: 10, half: 3.8, roof: 5.4, floor: -2.4 },
        { ahead: 19, side: 1, half: 4.6, roof: 5, floor: -1.6 },
        { ahead: 29, side: 4, half: 4, roof: 4, floor: 0.8 },
        { ahead: 35, side: 5, half: 2.8, roof: 3.4, floor: 1.2 },
      ],
    }],
    plants: {
      patches: [
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: -110, z: 20, radius: 100, across: 62, every: 7, lean: 285 },
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 110, z: -20, radius: 105, across: 62, every: 7, lean: 285 },
        { kinds: 'pine', x: -72, z: 30, radius: 30, every: 60, lean: 285 },
        { kinds: 'pine', x: 128, z: -96, radius: 28, every: 70, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 220, every: 16 },
      ],
      spots: [{ kind: 'block', x: 14, z: -10 }, { kind: 'slate', x: -12, z: 44 }],
    },
    animals: [
      { kind: 'gull', x: 0, z: -80, radius: 60, count: 8 },
      { kind: 'seal', x: 4, z: 52, radius: 20, count: 2 },
    ],
    finds: [
      { id: 'enseada.1', kind: 'beach', x: 6, z: 50, heading: 0 },
      { id: 'gruta.1', kind: 'grotto', x: -48, z: -79, y: 0.9, heading: 90 },
      { id: 'macico.1', kind: 'landmark', x: 124, z: -84, heading: 45 },
    ],
    digs: [[-4, 48], [-78, 112], [-122, -62], [92, 72], [132, -52]],
  },
  {
    id: 'arco-do-vento', name: 'Arco do Vento', kind: 'medium', x: -1500, z: -4300, radius: 190, height: 70,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-60, -90], [-17, -75], [6, -84], [24, -62], [70, -46], [70, 8], [60, 32], [48, 37], [34, 64], [1, 64], [-16, 78], [-62, 70], [-92, 86], [-140, 84], [-172, 48], [-170, 11], [-186, -4], [-165, -30], [-166, -48], [-127, -56], [-116, -76], [-78, -73]],
    forms: [{ kind: 'hill', x: -100, z: 62, radius: 22, height: 4 }],
    // O pilar no mar, do outro lado do vão.
    islets: [{ coast: [[129, -34], [160, -40], [182, -14], [174, 20], [150, 32], [129, 22]], bluffs: [{ outline: [0, 1, 2, 3, 4, 5], height: 60 }] }],
    bluffs: [
      { outline: [20, 21, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, [-34, 46], [-80, 30], [-106, 10], [-112, -20]], height: 60 },
      { outline: [0, 1, 2, [20, -48], [-70, -44]], height: 70 },
      { outline: [14, 15, 16, 17, 18, 19, 20, [-100, -40], [-96, 20], [-118, 34]], height: 28 },
    ],
    valleys: [{ path: [[-142, 76, 3], [-140, 52, 3], [-132, 18, 16], [-88, -22, 38], [-30, -24, 60.3]], width: 6 }],
    walkways: [{ path: WIND_STAIRS }],
    arches: [{ from: [70, -9.5], to: [129, -9.5], depth: 8, spring: 24, clear: 48, top: 60, ship: true }],
    channels: [{ path: [[99.5, -200, -12], [99.5, 200, -12]], width: 20 }],
    climbs: [
      { path: [[-142, 84], [-140, 52], [-132, 18], [-88, -22], [-22, -24], [16, -34], ...flat(WIND_STAIRS), [-20, -62]] },
      { path: [[-142, 84], [-140, 52], [-132, 18], [-88, -22], [-22, -24], [40, -9.5], [150, -9.5]] },
    ],
    soils: [{ kind: 'heath', x: 0, z: 0, radius: 200, above: 24 }],
    plants: {
      patches: [
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: -8, z: 2, radius: 80, across: 60, turn: 90, every: 6, lean: 285 },
        { kinds: 'heathGrass', x: 154, z: -4, radius: 26, every: 8, lean: 285 },
        { kinds: 'heathGrass', x: -142, z: -10, radius: 34, every: 8, lean: 285 },
        { kinds: 'pine', x: -30, z: 22, radius: 28, every: 60, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 220, every: 16 },
      ],
      spots: [{ kind: 'block', x: -70, z: 48 }, { kind: 'shard', x: -156, z: 62 }],
    },
    animals: [
      { kind: 'gull', x: 100, z: -10, radius: 55, count: 12 },
      { kind: 'seal', x: -112, z: 80, radius: 18, count: 2 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -116, z: 78, heading: 0 },
      { id: 'crista.1', kind: 'landmark', x: -34, z: -66, heading: 330 },
      { id: 'pilar.1', kind: 'landmark', x: 152, z: -9.5, y: 60, heading: 90 },
    ],
    digs: [[-80, 68], [-122, 66], [6, 22], [-54, 6]],
  },
  {
    // Forte: um muro reto para o leste, dois baluartes, a torre de menagem no alto e as sentinelas na entrada.
    id: 'sentinela', name: 'Ilha da Sentinela', kind: 'medium', x: -2800, z: -2300, radius: 185, height: 56,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-40, -150], [-7, -151], [30, -176], [92, -150], [138, -100], [132, -69], [150, -30], [143, 1], [160, 40], [142, 104], [100, 126], [84, 150], [49, 152], [10, 180], [-13, 161], [-62, 160], [-112, 112], [-96, 72], [-58, 44], [-44, 0], [-62, -42], [-104, -66], [-126, -104], [-92, -142]],
    forms: [{ kind: 'hill', x: -24, z: 40, radius: 20, height: 4 }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, 5, 6, 7, [90, 30], [50, 44], [11.14, 40], [14, -10], [-6, -70]], height: 44 },
      { outline: [7, 8, 9, 10, 11, 12, 13, [-10, 120], [10, 60], [11.14, 40], [40, 20], [100, 0]], height: 34 },
      { outline: [21, 22, 23, 0, [10, -90], [-2, -58]], height: 30 },
      { outline: [13, 14, 15, 16, [-70, 104], [10, 100]], height: 22 },
      { outline: [[12, -150], [72, -146], [80, -90], [20, -88]], height: 56 },
    ],
    walkways: [{ path: WATCH_STAIRS }, { path: KEEP_STAIRS }],
    needles: [
      { x: -108, z: -26, radius: 6, height: 34, lean: 2, toward: 20 },
      { x: -112, z: 34, radius: 5, height: 25, lean: 3, toward: 170 },
    ],
    climbs: [{ path: [[-51, 22], [-24, 40], [-10, 86], ...flat(WATCH_STAIRS), [32, -18], [90, -70], ...flat(KEEP_STAIRS), [40, -104]] }],
    soils: [{ kind: 'heath', x: 20, z: 0, radius: 200, above: 18 }],
    pieces: [
      // De porta para o norte, onde fica o farol.
      { kind: 'tower', id: 'torre', x: 46, z: -122, heading: 0 },
      {
        // Casa da guarda: seca, no pé do muro.
        kind: 'grotto', id: 'gruta', x: 6, z: -34, heading: 71.6,
        path: [
          { ahead: 0, half: 1.4, roof: 2.9 },
          { ahead: 9, half: 1.2, roof: 2.7 },
          { ahead: 14, side: 1, half: 3, roof: 3.7 },
          { ahead: 21, side: 3, half: 3.4, roof: 3.9 },
          { ahead: 24, side: 3, half: 2.2, roof: 3.2 },
        ],
      },
    ],
    plants: {
      patches: [
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 84, z: -50, radius: 100, across: 60, every: 7, lean: 285 },
        { kinds: { moorHeather: 5, heathGrass: 6 }, x: 70, z: 88, radius: 62, every: 7, lean: 285 },
        { kinds: 'heathGrass', x: -78, z: -100, radius: 38, every: 8, lean: 285 },
        { kinds: 'pine', x: -66, z: 74, radius: 24, every: 60, lean: 285 },
        { kinds: 'pine', x: 104, z: -14, radius: 28, every: 70, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 215, every: 16 },
      ],
      spots: [{ kind: 'block', x: -30, z: -36 }, { kind: 'block', x: -36, z: 78 }],
    },
    animals: [
      { kind: 'gull', x: -60, z: 0, radius: 60, count: 7 },
      { kind: 'cormorant', x: -40, z: 20, radius: 24, count: 4 },
    ],
    finds: [
      { id: 'enseada.1', kind: 'beach', x: -46, z: 32, heading: 90 },
      { id: 'gruta.1', kind: 'grotto', x: 25.9, z: -37.5, heading: 251 },
      { id: 'torre.1', kind: 'ruin', x: 46, z: -122, heading: 180 },
    ],
    digs: [[-20, -20], [-64, 72], [84, -26], [88, 92]],
  },
  {
    // Lombo de baleia: sobe e desce em degraus ao longo do arco.
    id: 'lombo-de-pedra', name: 'Lombo de Pedra', kind: 'medium', x: -300, z: -3200, radius: 170, height: 67,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-112, -126], [-89, -119], [-60, -134], [-28, -114], [-8, -120], [15, -92], [38, -88], [44, -62], [74, -44], [82, -9], [100, 6], [99, 45], [116, 60], [110, 80], [122, 114], [84, 142], [55, 124], [36, 128], [6, 96], [-20, 64], [-48, 34], [-84, 6], [-116, -30], [-130, -80]],
    forms: [{ kind: 'hill', x: 6, z: 74, radius: 16, height: 4 }],
    bluffs: [
      { outline: [23, 0, 1, 2, 3, 4, 5, 6, 7, 8, [85, 18], 11, 12, 13, 14, 15, 16, 17, [24, 62], [-46, 14], [-100, -34]], height: 32 },
      { outline: [2, 3, 4, 5, 6, 7, 8, [83, 13], [64, 46], [20, 44], [-30, 0], [-70, -44], [-74, -100]], height: 50 },
      { outline: [4, 5, 6, 7, 8, [79, -6], [56, 18], [10, 14], [-24, -14], [-44, -50], [-36, -104]], height: 67 },
      { outline: [8, 9, 10, 11, [78, 40], [64, -20]], height: 8 },
    ],
    valleys: [{ path: [[4, 82, 3], [22, 78, 3], [60, 92, 17], [80, 90, 24.5], [90, 74, 32.3]], width: 6 }],
    walkways: [{ path: HUMP_STAIRS }, { path: CREST_STAIRS }],
    climbs: [{ path: [[-2, 86.2], [22, 78], [60, 92], [80, 90], [90, 74], [90, 60], [74, 56], ...flat(HUMP_STAIRS), [20, 34], [58, 32], ...flat(CREST_STAIRS), [10, 4], [20, -40]] }],
    // A cauda, que afunda no mar.
    needles: [
      { x: 118, z: 148, radius: 6, height: 24, lean: 4, toward: 150 },
      { x: 135, z: 128, radius: 4.5, height: 14, lean: 6, toward: 130 },
    ],
    blowholes: [[95, 14]],
    soils: [{ kind: 'heath', x: 0, z: 0, radius: 180, above: 14 }],
    pieces: [{
      // O posto de vigia que olhava o canal do oeste.
      kind: 'ruin', id: 'muros', symbol: 'watch', skyline: true, x: -54, z: -84, heading: 260,
      parts: [
        { part: 'corner', at: [-5, 0], height: 2.75 },
        { part: 'wall', at: [-2.9, 0], length: 3.4, height: 2.5, end: 0.5 },
        { part: 'wall', at: [2.9, 0], turn: 180, length: 3.4, height: 2.25, end: 0.25 },
        { part: 'corner', at: [5, 0], height: 3.25 },
        { part: 'wall', at: [5, 3], turn: 90, length: 5, height: 2.5, end: 0.75 },
        { part: 'block', at: [-3, 4.5], size: 1, symbol: true },
      ],
    }],
    plants: {
      patches: [
        { kinds: { moorHeather: 8, heathGrass: 4 }, x: 0, z: -14, radius: 150, across: 74, turn: 325, every: 5, lean: 285 },
        { kinds: 'pine', x: -96, z: -86, radius: 24, every: 70, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 200, every: 16 },
      ],
      spots: [{ kind: 'block', x: -60, z: 14 }, { kind: 'slate', x: -36, z: 30 }],
    },
    animals: [
      { kind: 'gull', x: 40, z: -30, radius: 55, count: 7 },
      { kind: 'seal', x: -24, z: 52, radius: 16, count: 2 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -14, z: 60, heading: 45 },
      { id: 'muros.1', kind: 'ruin', x: -51, z: -84, heading: 260 },
      { id: 'mirante.1', kind: 'landmark', x: 34, z: -56, heading: 60 },
    ],
    digs: [[-30, 38], [4, 66], [-62, -18], [-92, -84], [2, -60], [50, -20]],
  },
];

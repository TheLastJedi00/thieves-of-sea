import type { IslandData, Point } from '../../islands';
import type { PieceData } from '../../pieces';
import type { PlantSpot } from '../../plants';

/** Coqueiros tortos, quase todos para o rumo `turn`, com tamanhos em volta de `size`. */
const leaning = (turn: number, size: number, points: readonly Point[]): PlantSpot[] =>
  points.map(([x, z], i) => ({ kind: 'bentPalm', x, z, turn: turn + 14 * ((i % 3) - 1), size: size * (1 - 0.08 * (i % 3)) }));

/** Arquibancada do anfiteatro: degraus retos, cada um mais alto e mais longe do palco, que é a origem. */
const stand = (id: string, heading: number, x: number, z: number): PieceData => ({
  kind: 'ruin', id, x, z, heading,
  parts: [0, 1, 2, 3].map((k) => ({ part: 'slab', at: [0, -10.5 - 1.25 * k], width: 5 + 0.8 * k, depth: 1.25, rise: 0.5 * (k + 1) })),
});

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
    // Entrada da gruta, cortada no pé do morro.
    channels: [{ path: [[-100, -32, 3], [-52, -26, 3.4]], width: 7, bank: 2 }],
    pieces: [
      {
        kind: 'grotto', id: 'gruta', x: -52, z: -26, heading: 83,
        path: [
          { ahead: 0, half: 1.3, roof: 3 },
          { ahead: 10, half: 1.3, roof: 2.8 },
          { ahead: 18, side: 4, half: 1.4, roof: 2.9 },
          { ahead: 23, side: 5, half: 3.6, roof: 4 },
          { ahead: 32, side: 4, half: 4.4, roof: 4.8 },
          { ahead: 39, side: 0, half: 1.4, roof: 2.8 },
          { ahead: 46, side: -3, half: 3, roof: 3.8 },
          { ahead: 52, side: -4, half: 2, roof: 3.2 },
        ],
      },
    ],
    trails: [
      { path: [[30, 126], [15, 81], [27, 57], [18, 54], [33, 36], [39, 21], [36, 3], [21, -9]], width: 2.4 },
      { path: [[-122, -26], [-100, -32], [-52, -26]], width: 3 },
    ],
    soils: [
      { kind: 'forest', x: 15, z: -10, radius: 92, across: 78, turn: 30 },
      { kind: 'grass', x: 18, z: -10, radius: 30 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 118, z: 72, heading: 120 },
      { id: 'gruta.1', kind: 'grotto', x: -4.7, z: -35, y: 3.4, heading: 263 },
      { id: 'topo.1', kind: 'landmark', x: 21, z: -9, heading: 75 },
    ],
    digs: [[-6, 138], [112, 20], [-104, 20], [-70, 60], [-30, -128], [90, -84]],
    plants: {
      patches: [
        // A mata sobe a encosta e deixa o alto para os coqueiros.
        { kinds: 'tree', x: 37, z: -65, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 37, z: -65, radius: 30, every: 16 },
        { kinds: 'tree', x: 70, z: -35, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 70, z: -35, radius: 30, every: 16 },
        { kinds: 'tree', x: 72, z: 10, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 72, z: 10, radius: 30, every: 16 },
        { kinds: 'tree', x: 42, z: 43, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 42, z: 43, radius: 30, every: 16 },
        { kinds: 'tree', x: -3, z: 45, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -3, z: 45, radius: 30, every: 16 },
        { kinds: 'tree', x: -36, z: 15, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -36, z: 15, radius: 30, every: 16 },
        { kinds: 'tree', x: -38, z: -30, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -38, z: -30, radius: 30, every: 16 },
        { kinds: 'tree', x: -8, z: -63, radius: 30, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -8, z: -63, radius: 30, every: 16 },
        { kinds: { grass: 6, flowers: 1 }, x: -70, z: 62, radius: 45, every: 7 },
        { kinds: { grass: 5, flowers: 2 }, x: 18, z: -9, radius: 28, every: 5 },
        { kinds: { boulder: 2, flatRock: 1 }, x: -72, z: -30, radius: 26, every: 60 },
        { kinds: { boulder: 2, flatRock: 2, crag: 1 }, x: 20, z: -154, radius: 34, across: 14, turn: 98, every: 60 },
        { kinds: 'coral', x: 0, z: 0, radius: 210, every: 200 },
      ],
      // O vento de sempre entortou todos para o mesmo lado: os da praia, em toda a volta, e os grandes, no alto.
      spots: [
        ...leaning(78, 1.9, [[14, -20], [30, -20], [29, 4], [12, 4], [6, -8], [21, -30], [38, -8], [-2, -22], [0, 8], [4, -34], [20, 16], [38, -30], [-12, -8]]),
        ...leaning(78, 1.45, [[-2, -146], [28, -141], [52, -138], [70, -122], [92, -92], [112, -74], [126, -54], [131, -30], [136, -6], [136, 14], [118, 40], [104, 62], [98, 84], [84, 104], [58, 112], [14, 134], [-22, 142], [-44, 136], [-70, 118], [-88, 92], [-106, 68], [-114, 44], [-119, 6], [-112, -46], [-96, -62], [-80, -84], [-58, -102], [-38, -122], [-20, -140]]),
        ...leaning(78, 1.25, [[14, -132], [62, -112], [88, -76], [108, -50], [118, -18], [118, 4], [88, 62], [74, 90], [40, 110], [-6, 120], [-36, 122], [-62, 104], [-92, 60], [-104, 34], [-98, -44], [-66, -78], [-42, -100], [-22, -118]]),
        ...leaning(78, 1.15, [[-30, 104], [2, 104], [52, 94], [-50, 88], [-86, 40], [-92, 14], [-86, -58], [-60, -92], [0, -116], [36, -124], [74, -92], [96, -58], [104, -30], [106, 24], [96, 44], [-58, 36], [-84, 78], [-40, 62]]),
      ],
    },
    animals: [
      { kind: 'crab', x: 118, z: 72, radius: 34, count: 6 },
      { kind: 'crab', x: -10, z: 146, radius: 30, count: 5 },
      { kind: 'pig', x: -72, z: 62, radius: 30, count: 4 },
      { kind: 'pig', x: 70, z: 84, radius: 24, count: 2 },
    ],
  },
  {
    id: 'areia-mansa', name: 'Areia Mansa', kind: 'medium', x: -500, z: 4300, radius: 190, height: 30,
    rise: 26, ground: 2, shoal: 55,
    // Duas enseadas, uma de costas para a outra, apertam a cintura de areia.
    coast: [[-6, -183], [50, -168], [104, -125], [118, -93], [104, -54], [62, -28], [46, 0], [54, 28], [94, 62], [87, 128], [50, 166], [12, 186], [-65, 178], [-95, 132], [-110, 82], [-88, 48], [-46, 26], [-36, 2], [-46, -22], [-86, -48], [-96, -84], [-89, -115], [-49, -146]],
    forms: [
      { kind: 'hill', x: 14, z: -102, radius: 91, across: 80, turn: 90, height: 30 },
      { kind: 'hill', x: -10, z: 112, radius: 82, across: 67, turn: 72, height: 18 },
    ],
    trails: [
      { path: [[42, 2], [36, -42], [9, -57], [0, -66], [-9, -84], [-6, -96], [12, -104]], width: 2.4 },
      { path: [[-24, 14], [-28, 36], [-24, 66], [-27, 75], [-12, 84], [-15, 93], [-10, 111]], width: 2.4 },
    ],
    // A cintura é só areia, de uma praia à outra.
    soils: [
      { kind: 'sand', x: 3, z: 2, radius: 62, across: 42, turn: 90 },
      { kind: 'forest', x: 14, z: -104, radius: 62, across: 54, turn: 90 },
      { kind: 'forest', x: -10, z: 112, radius: 52, across: 44, turn: 72 },
    ],
    pieces: [
      {
        // Um bergantim partido em dois: a proa na areia e a popa na água rasa, com o mastro entre elas.
        kind: 'wreck', id: 'proa', x: -27, z: 2, heading: 78,
        hull: { ship: 'brigantine', from: 0.44, to: 1, buried: 1.7, roll: 18, pitch: 4, deck: [0.7, 1], gaps: 1 },
        parts: [
          { part: 'spar', at: [-6, 5], turn: 25, length: 9, radius: 0.24 },
          { part: 'planks', at: [5.5, 3], turn: 30, width: 1.6, length: 2.6 },
          { part: 'crate', at: [5, -1.5] },
          { part: 'crate', at: [6.6, -2.4], turn: 20 },
          { part: 'anchor', at: [4.2, -8], turn: 210 },
        ],
      },
      {
        kind: 'wreck', id: 'popa', x: -52, z: 10, heading: 40,
        hull: { ship: 'brigantine', from: 0, to: 0.55, buried: 1, roll: 26, gaps: 1 },
        parts: [{ part: 'spar', at: [6, -7], turn: 70, length: 7 }],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 38, z: 8, heading: 90 },
      { id: 'praia.2', kind: 'beach', x: -38, z: -20, heading: 270 },
      { id: 'naufragio.1', kind: 'wreck', x: -26, z: -9, heading: 200 },
    ],
    digs: [[4, 2], [18, -20], [16, 30], [-72, 74], [76, 80], [-68, -92], [98, -92], [20, 168]],
    plants: {
      patches: [
        { kinds: 'tree', x: 14, z: -104, radius: 58, across: 50, turn: 90, every: 60 },
        { kinds: 'tree', x: -10, z: 112, radius: 48, across: 40, turn: 72, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 14, z: -104, radius: 56, across: 48, turn: 90, every: 16 },
        { kinds: { fern: 3, bush: 1 }, x: -10, z: 112, radius: 46, across: 38, turn: 72, every: 16 },
        { kinds: { palm: 3, bentPalm: 1 }, x: 6, z: -108, radius: 108, across: 78, turn: 90, every: 170 },
        { kinds: { palm: 3, bentPalm: 1 }, x: -4, z: 118, radius: 100, across: 72, turn: 90, every: 170 },
        { kinds: { grass: 8, flowers: 1 }, x: 6, z: 0, radius: 26, across: 11, turn: 0, every: 7 },
        { kinds: { boulder: 2, flatRock: 1, crag: 1 }, x: 4, z: -172, radius: 40, across: 14, turn: 100, every: 60 },
        { kinds: 'coral', x: 0, z: 0, radius: 235, every: 240 },
      ],
      // Três coqueiros sozinhos no meio da areia.
      spots: [{ kind: 'uprightPalm', x: 8, z: 12, size: 1.3, turn: 60 }, { kind: 'palm', x: 12, z: 15, size: 1.15, turn: 120 }, { kind: 'bentPalm', x: 5, z: 16, size: 1.1, turn: 250 }],
    },
    animals: [
      { kind: 'gull', x: 0, z: 0, radius: 40, count: 8 },
      { kind: 'crab', x: 44, z: 4, radius: 26, count: 6 },
      { kind: 'crab', x: -40, z: -18, radius: 20, count: 5 },
    ],
  },
  {
    id: 'baia-da-tartaruga', name: 'Baía da Tartaruga', kind: 'medium', x: -450, z: 1700, radius: 150, height: 37,
    rise: 26, ground: 2, shoal: 55,
    // O casco é o morro; a cabeça, o penedo a oeste, com a boca da gruta virada para a baía.
    coast: [[-10, -134], [51, -140], [87, -120], [117, -81], [145, -19], [135, 12], [123, 72], [79, 100], [42, 123], [-8, 142], [-34, 124], [-30, 92], [-12, 62], [-22, 36], [-52, 20], [-84, 6], [-112, 8], [-138, -12], [-142, -40], [-120, -62], [-88, -62], [-72, -84], [-49, -123]],
    forms: [
      { kind: 'hill', x: 45, z: -35, radius: 100, across: 95, turn: 140, height: 37 },
      { kind: 'hill', x: 50, z: 75, radius: 63, across: 51, turn: 119, height: 9 },
      { kind: 'plateau', x: -112, z: -26, radius: 40, across: 38, turn: 90, top: 0.7, height: 18 },
    ],
    channels: [{ path: [[-104, 52, -3], [-104, 13, -2.4]], width: 9 }],
    pieces: [
      {
        kind: 'grotto', id: 'gruta', x: -104, z: 12, heading: 352,
        path: [
          { ahead: 0, half: 2.8, roof: 4.2, floor: -2.4 },
          { ahead: 14, half: 2.8, roof: 3.8, floor: -2.4 },
          { ahead: 23, side: 0, half: 4, roof: 4.2, floor: -1.5 },
          { ahead: 35, side: -1, half: 3.8, roof: 3.5, floor: 0.7 },
        ],
      },
    ],
    trails: [{ path: [[63, 107], [69, 81], [54, 39], [75, 15], [81, 0], [81, -15], [69, -36], [60, -39], [48, -36]], width: 2.4 }],
    soils: [
      { kind: 'forest', x: 45, z: -35, radius: 82, across: 78, turn: 140 },
      { kind: 'rock', x: -112, z: -26, radius: 31, across: 28, turn: 90 },
      { kind: 'mud', x: -30, z: 92, radius: 42, across: 17, turn: 15 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 82, z: 92, heading: 145 },
      { id: 'gruta.1', kind: 'grotto', x: -109.5, z: -21, y: 0.65, heading: 172 },
      { id: 'mangue.1', kind: 'landmark', x: -17, z: 88, heading: 270 },
    ],
    digs: [[-58, 6], [-66, -46], [20, 112], [106, 60], [-34, -88], [20, 96]],
    plants: {
      patches: [
        { kinds: 'tree', x: 45, z: -35, radius: 78, across: 74, turn: 140, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 45, z: -35, radius: 76, across: 72, turn: 140, every: 16 },
        { kinds: 'mangrove', x: -26, z: 92, radius: 46, across: 24, turn: 15, every: 20 },
        { kinds: { palm: 3, bentPalm: 2 }, x: 30, z: -10, radius: 150, across: 125, turn: 0, every: 280 },
        { kinds: { grass: 6, flowers: 1 }, x: 50, z: 78, radius: 42, across: 30, turn: 119, every: 6 },
        { kinds: { bush: 1, grass: 4 }, x: -112, z: -26, radius: 20, every: 9 },
        { kinds: { boulder: 2, flatRock: 2, crag: 2 }, x: -122, z: -26, radius: 48, across: 34, turn: 0, every: 55 },
        // A baía é um jardim de coral.
        { kinds: 'coral', x: -68, z: 74, radius: 62, across: 48, turn: 140, every: 22 },
        { kinds: 'coral', x: 0, z: 0, radius: 195, every: 220 },
      ],
      spots: [{ kind: 'uprightPalm', x: -116, z: -30, size: 1.2, turn: 270 }],
    },
    animals: [
      { kind: 'crab', x: 84, z: 92, radius: 32, count: 6 },
      { kind: 'crab', x: -50, z: 14, radius: 26, count: 5 },
      { kind: 'fish', x: -62, z: 70, radius: 9, count: 8 },
      { kind: 'fish', x: -84, z: 96, radius: 9, count: 8 },
      { kind: 'fish', x: -100, z: 44, radius: 7, count: 8 },
    ],
  },
  {
    id: 'rede', name: 'Ilha da Rede', kind: 'medium', x: -4300, z: 4200, radius: 165, height: 37,
    rise: 30, ground: 2.5, shoal: 55,
    coast: [[1, -124], [51, -109], [93, -86], [130, -66], [150, -6], [155, 54], [124, 103], [53, 120], [5, 140], [-53, 119], [-92, 108], [-129, 57], [-134, 9], [-143, -54], [-110, -93], [-46, -128]],
    // Dois patamares e o alto, em escada de oeste para leste.
    forms: [
      { kind: 'plateau', x: -86, z: 5, radius: 60, across: 50, turn: 0, top: 0.5, height: 9 },
      { kind: 'plateau', x: -15, z: 0, radius: 86, across: 84, turn: 0, top: 0.38, height: 20 },
      { kind: 'hill', x: 58, z: -4, radius: 96, across: 94, turn: 95, height: 37 },
    ],
    trails: [{ path: [[-22, 122], [-39, 72], [-84, 6], [-64, -14], [-44, -8], [-15, 3], [10, 3], [32, -10], [58, -4]], width: 2.4 }],
    soils: [
      { kind: 'forest', x: 84, z: -8, radius: 80, across: 56, turn: 0 },
      // A terra à mostra nos degraus separa os patamares, de capim.
      { kind: 'forest', x: -14, z: 0, radius: 62, across: 59 },
      { kind: 'grass', x: -92, z: 5, radius: 44, across: 26 },
      { kind: 'grass', x: -12, z: 0, radius: 37, across: 35 },
      { kind: 'grass', x: 58, z: -4, radius: 24 },
    ],
    pieces: [
      {
        // Viveiro: quatro tanques de pedra na água rasa, como a malha de uma rede, com um passadiço no meio e portais para o mar.
        kind: 'ruin', id: 'viveiro', x: -27, z: 134.5, heading: 200, skyline: true,
        parts: [
          { part: 'slab', at: [0, -2.5], up: -2, width: 2, depth: 21, rise: 2.75 },
          { part: 'slab', at: [0, -15], up: -2, width: 5, depth: 4, rise: 2.75 },
          { part: 'wall', at: [-11, -4], up: -2, turn: 90, length: 18, height: 2.75 },
          { part: 'wall', at: [11, -4], up: -2, turn: 270, length: 18, height: 2.75, end: 2.25 },
          { part: 'wall', at: [-3, -4], up: -2, length: 4, height: 2.75 },
          { part: 'wall', at: [-8.875, -4], up: -2, length: 3.75, height: 2.75 },
          { part: 'wall', at: [3, -4], up: -2, length: 4, height: 2.75 },
          { part: 'wall', at: [9, -4], up: -2, length: 3.5, height: 2.75, end: 2.25 },
          { part: 'wall', at: [-3.475, -13.5], up: -2, length: 1.95, height: 2.75 },
          { part: 'portal', at: [-6, -13.5], up: -2, height: 4.75 },
          { part: 'wall', at: [-9.15, -13.5], up: -2, length: 3.2, height: 2.75 },
          { part: 'wall', at: [3.475, -13.5], up: -2, length: 1.95, height: 2.75 },
          { part: 'portal', at: [6, -13.5], up: -2, height: 4.75 },
          { part: 'column', at: [-2.4, 12], height: 4 },
          { part: 'column', at: [2.4, 12], height: 1.75, broken: true },
          { part: 'fallen-column', at: [6, 13], turn: 0, length: 4.5 },
          { part: 'block', at: [-5.5, 13], symbol: true },
          { part: 'block', at: [0, -16.2], up: 0.75, symbol: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 128, z: 62, heading: 120 },
      { id: 'ruina.1', kind: 'ruin', x: -22, z: 122, heading: 200 },
      { id: 'ruina.2', kind: 'ruin', x: -32.1, z: 147.4, y: 0.44, heading: 200 },
    ],
    digs: [[-96, 0], [-14, -12], [60, 108], [-100, 66], [-100, -80], [118, 78], [6, -106]],
    plants: {
      patches: [
        { kinds: 'tree', x: 88, z: -8, radius: 76, across: 50, turn: 0, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 88, z: -8, radius: 72, across: 48, turn: 0, every: 16 },
        // Os patamares são de capim, e a borda de cada um, de arbustos.
        { kinds: { grass: 8, flowers: 1 }, x: -90, z: 5, radius: 36, across: 24, every: 5 },
        { kinds: { grass: 8, flowers: 1 }, x: -14, z: 0, radius: 32, every: 5 },
        { kinds: { bush: 2, fern: 1 }, x: -34, z: 2, radius: 88, across: 58, turn: 90, every: 24 },
        { kinds: { palm: 3, uprightPalm: 1, bentPalm: 1 }, x: 40, z: 0, radius: 125, across: 130, turn: 90, every: 380 },
        { kinds: { boulder: 2, flatRock: 1 }, x: -118, z: -60, radius: 34, across: 20, turn: 10, every: 70 },
        { kinds: 'coral', x: 0, z: 0, radius: 210, every: 220 },
      ],
      spots: [[54, -14], [66, -13], [70, -2], [62, 8], [50, 6]].map(([x, z], i): PlantSpot => ({ kind: 'uprightPalm', x, z, size: 1.2, turn: 72 * i })),
    },
    animals: [
      { kind: 'gull', x: -30, z: 140, radius: 40, count: 7 },
      { kind: 'hen', x: -90, z: 4, radius: 18, count: 5 },
      { kind: 'hen', x: -12, z: -2, radius: 16, count: 3 },
      { kind: 'fish', x: -39, z: 167, radius: 9, count: 8 },
      { kind: 'fish', x: -62, z: 156, radius: 9, count: 8 },
      { kind: 'fish', x: 6, z: 172, radius: 9, count: 8 },
    ],
  },
  {
    id: 'mangue-fundo', name: 'Mangue Fundo', kind: 'medium', x: -4350, z: 2250, radius: 140, height: 27,
    rise: 20, ground: 0.7, shoal: 55,
    coast: [[8, -114], [28, -93], [37, -64], [94, -80], [122, -58], [134, -18], [121, 22], [122, 55], [84, 82], [33, 56], [32, 94], [-9, 126], [-33, 133], [-79, 108], [-89, 76], [-100, 39], [-80, 7], [-89, -8], [-124, -60], [-110, -85], [-70, -95], [-42, -117]],
    forms: [
      { kind: 'hill', x: -16, z: 6, radius: 87, across: 71, turn: 142, height: 27 },
      { kind: 'hill', x: -36, z: 96, radius: 50, across: 40, turn: 90, height: 2.6 },
    ],
    channels: [
      // Na ponta de leste, um canal de enseada a enseada, com um braço até a costa.
      { path: [[40, -61, -1.6], [58, -40, -1.6], [64, -12, -1.6], [80, 10, -1.6], [70, 34, -1.6], [36, 55, -1.6]], width: 4, bank: 0.5 },
      { path: [[64, -12, -1.6], [96, -22, -1.6], [130, -20, -1.6]], width: 3, bank: 0.5 },
      { path: [[80, 10, -1.6], [102, 34, -1.6], [118, 40, -1.6]], width: 3, bank: 0.5 },
      // E outro atravessa a do noroeste.
      { path: [[-87, -10, -1.6], [-92, -44, -1.6], [-72, -66, -1.6], [-68, -93, -1.6]], width: 4, bank: 0.5 },
    ],
    trails: [{ path: [[-30, 126], [-12, 72], [-16, 58], [-12, 51], [-6, 42], [-3, 21], [-15, 6]], width: 2.4 }],
    soils: [
      { kind: 'mud', x: 88, z: -8, radius: 78, across: 56 },
      { kind: 'mud', x: -92, z: -52, radius: 52, across: 40 },
      { kind: 'mud', x: 28, z: 78, radius: 30, across: 12 },
      { kind: 'forest', x: -16, z: 6, radius: 70, across: 56, turn: 142 },
    ],
    pieces: [
      {
        // Chalupa que a maré levou canal adentro: tombou, e o mangue cresceu em volta.
        kind: 'wreck', id: 'naufragio', x: 73, z: 0, heading: 322,
        hull: { ship: 'sloop', from: 0, to: 0.88, buried: 0.4, roll: -22, pitch: 5, gaps: 1 },
        parts: [
          { part: 'spar', at: [5, 1], turn: 12, length: 8 },
          { part: 'planks', at: [-4.5, 4.5], turn: 50, width: 1.4, length: 2.4 },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -38, z: 122, heading: 200 },
      { id: 'naufragio.1', kind: 'wreck', x: 82, z: -7, heading: 230 },
      { id: 'canal.1', kind: 'landmark', x: -78, z: -78, heading: 160 },
    ],
    digs: [[-32, 108], [-50, 96], [-22, 88], [-24, -10], [-42, 84]],
    plants: {
      patches: [
        { kinds: 'mangrove', x: 88, z: -8, radius: 80, across: 56, every: 17 },
        { kinds: 'mangrove', x: -92, z: -52, radius: 54, across: 42, every: 17 },
        { kinds: 'mangrove', x: 28, z: 78, radius: 32, across: 16, every: 17 },
        { kinds: 'tree', x: -16, z: 6, radius: 66, across: 52, turn: 142, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -16, z: 6, radius: 66, across: 52, turn: 142, every: 14 },
        { kinds: { palm: 3, bentPalm: 2 }, x: -36, z: 96, radius: 48, across: 38, turn: 90, every: 110 },
        { kinds: { palm: 2, bentPalm: 1 }, x: -10, z: -92, radius: 44, across: 24, turn: 90, every: 110 },
        { kinds: 'coral', x: 0, z: 0, radius: 185, every: 260 },
      ],
    },
    animals: [
      { kind: 'crab', x: -40, z: 120, radius: 26, count: 5 },
      { kind: 'crab', x: 100, z: 4, radius: 30, count: 7 },
      { kind: 'fish', x: -24, z: 160, radius: 9, count: 8 },
      { kind: 'fish', x: 62, z: -108, radius: 9, count: 8 },
      { kind: 'fish', x: 60, z: 106, radius: 9, count: 8 },
    ],
  },
  {
    id: 'ponta-do-caju', name: 'Ponta do Caju', kind: 'medium', x: -1200, z: 150, radius: 170, height: 34,
    rise: 26, ground: 2.2, shoal: 55,
    // Todo o sul é uma ponta de areia de 40 m de largura.
    coast: [[13, -151], [40, -125], [68, -84], [98, -56], [90, -17], [71, 8], [40, 28], [26, 52], [24, 84], [30, 116], [26, 146], [10, 168], [-10, 162], [-20, 138], [-16, 108], [-20, 78], [-26, 50], [-50, 32], [-93, 16], [-105, -16], [-102, -37], [-90, -103], [-60, -158]],
    forms: [
      { kind: 'hill', x: -5, z: -60, radius: 95, across: 76, turn: 175, height: 34 },
      { kind: 'hill', x: 4, z: 100, radius: 70, across: 26, turn: 178, height: 7 },
    ],
    channels: [{ path: [[-100, -30, 3], [-58, -44, 3.4]], width: 7, bank: 2 }],
    pieces: [
      {
        kind: 'grotto', id: 'gruta', x: -58, z: -44, heading: 72,
        path: [
          { ahead: 0, half: 1.5, roof: 3 },
          { ahead: 9, half: 1.4, roof: 2.8 },
          { ahead: 16, side: -3, half: 1.5, roof: 2.9 },
          { ahead: 22, side: -4, half: 4.6, roof: 4.6 },
          { ahead: 30, side: -3, half: 5, roof: 5.2 },
          { ahead: 37, side: 0, half: 2.4, roof: 3.6 },
        ],
      },
    ],
    trails: [
      { path: [[3, 156], [3, 30], [0, 15], [-6, 9], [4, -4], [-12, -15], [-21, -33], [-18, -48], [-6, -58]], width: 2.4 },
      { path: [[-2, 10], [-24, 9], [-84, -9], [-98, -30], [-58, -44]], width: 3 },
    ],
    soils: [
      { kind: 'forest', x: -5, z: -60, radius: 82, across: 62, turn: 175 },
      { kind: 'grass', x: 4, z: 100, radius: 52, across: 12, turn: 178 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 76, z: -10, heading: 110 },
      { id: 'gruta.1', kind: 'grotto', x: -29.4, z: -56.3, y: 3.4, heading: 252 },
      { id: 'ponta.1', kind: 'landmark', x: 3, z: 156, heading: 178 },
    ],
    digs: [[2, 142], [2, 48], [-62, 14], [58, 4], [84, -52], [-84, -88]],
    plants: {
      patches: [
        { kinds: 'tree', x: -5, z: -60, radius: 80, across: 60, turn: 175, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -5, z: -60, radius: 78, across: 58, turn: 175, every: 16 },
        // Coqueiros em alameda até o fim da ponta.
        { kinds: { uprightPalm: 3, palm: 2 }, x: 4, z: 92, radius: 62, across: 15, turn: 178, every: 42 },
        { kinds: { palm: 3, bentPalm: 1 }, x: 0, z: -50, radius: 110, across: 98, every: 260 },
        { kinds: { grass: 6, flowers: 1 }, x: 4, z: 98, radius: 50, across: 13, turn: 178, every: 5 },
        { kinds: { grass: 6, flowers: 1 }, x: 30, z: 16, radius: 34, across: 16, turn: 90, every: 6 },
        { kinds: { boulder: 2, flatRock: 2, crag: 2 }, x: 2, z: 172, radius: 22, across: 16, every: 22 },
        { kinds: { boulder: 2, flatRock: 1 }, x: -76, z: -44, radius: 24, every: 60 },
        { kinds: 'coral', x: 0, z: 0, radius: 215, every: 230 },
      ],
    },
    animals: [
      { kind: 'pig', x: 60, z: -6, radius: 26, count: 5 },
      { kind: 'hen', x: -48, z: 10, radius: 22, count: 4 },
      { kind: 'hen', x: 4, z: 70, radius: 16, count: 4 },
    ],
  },
  {
    id: 'violeiro', name: 'Ilha do Violeiro', kind: 'medium', x: -2650, z: 2250, radius: 200, height: 34,
    rise: 38, ground: 2.5, shoal: 55,
    coast: [[-12, -173], [63, -161], [118, -160], [123, -102], [181, -57], [167, 3], [151, 62], [114, 93], [92, 124], [50, 139], [-1, 133], [-22, 126], [-117, 139], [-144, 103], [-166, 56], [-176, 14], [-155, -47], [-131, -103], [-111, -135], [-56, -139]],
    forms: [
      { kind: 'hill', x: 5, z: -15, radius: 171, across: 140, turn: 56, height: 34, top: 0.22 },
      { kind: 'hill', x: -95, z: 75, radius: 74, across: 60, turn: 127, height: 13 },
    ],
    // O chão do anfiteatro, cavado no alto e aberto para o mar do sul.
    plaza: { x: 5, z: -2, turn: 180, width: 30, depth: 34, height: 30 },
    channels: [{ path: [[5, 8, 30], [5, 70, 26]], width: 20, bank: 0.4 }],
    pieces: [
      ...[-76, -38, 0, 38, 76].map((turn, i) => stand(`arquibancada-${i + 1}`, turn, 5, 0)),
      {
        // O palco, com o portal e as colunas abertos para o mar.
        kind: 'ruin', id: 'palco', x: 5, z: 0, heading: 180, skyline: true,
        parts: [
          { part: 'slab', at: [0, -5], width: 9, depth: 6, rise: 0.25 },
          { part: 'portal', at: [0, -7.25], up: 0.25, width: 2, height: 3 },
          { part: 'column', at: [-3.75, -7.25], up: 0.25, height: 5 },
          { part: 'column', at: [3.75, -7.25], up: 0.25, height: 5 },
          { part: 'column', at: [-8, -7], height: 5 },
          { part: 'column', at: [8, -7], height: 2, broken: true },
          { part: 'fallen-column', at: [9.5, -12], turn: 90, length: 4.5 },
          { part: 'block', at: [-7.5, -2.5], symbol: true },
        ],
      },
    ],
    trails: [{ path: [[9, 128], [-9, 90], [12, 66], [6, 48], [6, 24], [-22, 10], [-26, -20], [14, -46]], width: 2.4 }],
    // Um anel de mata em volta da clareira.
    soils: [
      { kind: 'forest', x: -47, z: 46, radius: 37 },
      { kind: 'forest', x: -69, z: -6, radius: 37 },
      { kind: 'forest', x: -47, z: -58, radius: 37 },
      { kind: 'forest', x: 5, z: -80, radius: 37 },
      { kind: 'forest', x: 57, z: -58, radius: 37 },
      { kind: 'forest', x: 79, z: -6, radius: 37 },
      { kind: 'forest', x: 57, z: 46, radius: 37 },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -150, z: 70, heading: 250 },
      { id: 'ruina.1', kind: 'ruin', x: 5, z: 3.5, y: 30.25, heading: 180 },
      { id: 'ruina.2', kind: 'ruin', x: 5, z: -22, heading: 180 },
    ],
    digs: [[30, -30], [-30, 34], [60, 118], [-96, 76], [90, 108], [140, 54], [-150, 10]],
    plants: {
      patches: [
        { kinds: 'tree', x: -47, z: 46, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -47, z: 46, radius: 34, every: 18 },
        { kinds: 'tree', x: -69, z: -6, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -69, z: -6, radius: 34, every: 18 },
        { kinds: 'tree', x: -47, z: -58, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -47, z: -58, radius: 34, every: 18 },
        { kinds: 'tree', x: 5, z: -80, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 5, z: -80, radius: 34, every: 18 },
        { kinds: 'tree', x: 57, z: -58, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 57, z: -58, radius: 34, every: 18 },
        { kinds: 'tree', x: 79, z: -6, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 79, z: -6, radius: 34, every: 18 },
        { kinds: 'tree', x: 57, z: 46, radius: 34, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 57, z: 46, radius: 34, every: 18 },
        { kinds: { grass: 7, flowers: 2 }, x: 5, z: -6, radius: 42, every: 6 },
        { kinds: { palm: 3, bentPalm: 1 }, x: 0, z: 0, radius: 195, every: 300 },
        { kinds: { grass: 6, flowers: 1 }, x: -95, z: 75, radius: 40, every: 8 },
        { kinds: { boulder: 2, flatRock: 1, crag: 1 }, x: 118, z: -128, radius: 34, across: 18, every: 60 },
        { kinds: 'coral', x: 0, z: 0, radius: 245, every: 260 },
      ],
    },
    animals: [
      { kind: 'gull', x: 60, z: 110, radius: 40, count: 6 },
      { kind: 'gull', x: 5, z: -4, radius: 30, count: 4 },
      { kind: 'pig', x: -95, z: 75, radius: 34, count: 6 },
    ],
  },
];

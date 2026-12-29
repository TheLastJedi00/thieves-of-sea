import type { IslandData } from '../../islands';

/** As quatro grandes do Mar das Palmeiras. */
export const PALM_LARGE: readonly IslandData[] = [
  {
    id: 'papagaio-rei', name: 'Ilha do Papagaio-Rei', kind: 'large', x: -3500, z: 1200, radius: 340, height: 60,
    rise: 45, ground: 3, shoal: 95,
    // O braço de mar entra 160 m entre as duas colinas, com lodo e mangue nas margens.
    coast: [[-2, -269], [74, -273], [134, -216], [241, -211], [242, -152], [326, -94], [297, -3], [262, 166], [208, 214], [133, 206], [62, 168], [42, 104], [51, 36], [32, -32], [12, -32], [21, 34], [8, 98], [-55, 189], [-147, 242], [-252, 149], [-318, -5], [-313, -65], [-191, -116], [-110, -175]],
    forms: [
      { kind: 'hill', x: -150, z: -15, radius: 188, across: 153, turn: 126, height: 60 },
      { kind: 'hill', x: 160, z: -20, radius: 150, across: 122, turn: 17, height: 45 },
      { kind: 'hill', x: 10, z: -150, radius: 90, across: 60, turn: 85, height: 18 },
      { kind: 'hill', x: 190, z: 110, radius: 91, across: 74, turn: 159, height: 14 },
      // Patamar do templo, aplainado pela escavação de um ponto só.
      { kind: 'plateau', x: -118, z: 50, radius: 38, top: 0.55, height: 43 },
    ],
    channels: [
      { path: [[-118, 50, 42]], width: 34, bank: 0.8 },
      // Boca da gruta, no pé sul da colina maior.
      { path: [[-148, 146, 4], [-148, 113, 4]], width: 12, bank: 3 },
      { path: [[26, 200, -3], [26, 104, -1.7], [36, 36, -1.5], [23, -20, -1.3]], width: 6, bank: 0.6 },
    ],
    trails: [
      { path: [[-205, 180], [-148, 146], [-112, 138], [-76, 110], [-60, 84], [-58, 48], [-82, 30], [-103, 50], [-118, 61], [-134, 56], [-150, 52], [-160, 20], [-152, -16]], width: 4 },
      { path: [[-148, 146], [-148, 113]], width: 5 },
      // Terreiro diante do templo e mirante no topo, sem árvores entre eles e o mar.
      { path: [[-118, 58], [-118, 72]], width: 26 },
      { path: [[-152, -16], [-146, -10]], width: 14 },
      { path: [[-60, 84], [-34, 10], [-20, -60], [40, -62], [90, -70], [130, -40], [160, -20]], width: 3 },
    ],
    pieces: [
      {
        kind: 'grotto', id: 'gruta', x: -148, z: 112, heading: 0,
        path: [
          { ahead: 0, half: 1.5, roof: 3 },
          { ahead: 9, half: 1.3, roof: 2.8 },
          { ahead: 16, side: -4, half: 1.4, roof: 2.9 },
          { ahead: 21, side: -5, half: 3.8, roof: 4 },
          { ahead: 28, side: -4, half: 4, roof: 4.4 },
          { ahead: 33, side: -1, half: 1.4, roof: 3 },
          { ahead: 40, side: 4, half: 1.4, roof: 2.9 },
          { ahead: 46, side: 6, half: 5, roof: 5 },
          { ahead: 55, side: 6, half: 5, roof: 5.2 },
          { ahead: 59, side: 5, half: 2.4, roof: 3.4 },
        ],
      },
      {
        // Aberto para a baía do sul: portal no alto da escada, duas filas de colunas e o altar ao fundo.
        kind: 'ruin', id: 'templo', x: -118, z: 44, heading: 0, skyline: true,
        parts: [
          { part: 'slab', at: [0, 0], width: 13, depth: 12, rise: 0.75 },
          { part: 'stairs', at: [0, 6.5], width: 4, rise: 0.75 },
          { part: 'portal', at: [0, 5], up: 0.75, width: 2, height: 3 },
          { part: 'wall', at: [-4.25, 5.25], up: 0.75, turn: 180, length: 3.5, height: 2, end: 0.75 },
          { part: 'wall', at: [4.25, 5.25], up: 0.75, length: 3.5, height: 1.25, end: 0.5 },
          { part: 'corner', at: [-6, -5.5], up: 0.75, height: 3.5 },
          { part: 'corner', at: [6, -5.5], up: 0.75, height: 2.5 },
          { part: 'wall', at: [-1.5, -5.5], up: 0.75, turn: 180, length: 8, height: 1.25, end: 3 },
          { part: 'wall', at: [-6, -2], up: 0.75, turn: 90, length: 6, height: 2.75, end: 1 },
          { part: 'wall', at: [6, -2.5], up: 0.75, turn: 90, length: 5, height: 2, end: 0.5 },
          { part: 'column', at: [-3, 2], up: 0.75, height: 4 },
          { part: 'column', at: [3, 2], up: 0.75, height: 4 },
          { part: 'column', at: [-3, -1], up: 0.75, height: 4 },
          { part: 'column', at: [3, -1], up: 0.75, height: 1.75, broken: true },
          { part: 'altar', at: [0, -3.5], up: 0.75 },
          { part: 'fallen-column', at: [9, 3], turn: 90, length: 4.5 },
          { part: 'block', at: [-8.5, 4], symbol: true },
          { part: 'block', at: [8, -4], size: 0.75 },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -214, z: 168, heading: 220 },
      { id: 'praia.2', kind: 'beach', x: 180, z: -196, heading: 0 },
      { id: 'gruta.1', kind: 'grotto', x: -142, z: 60, y: 4, heading: 180 },
      { id: 'templo.1', kind: 'ruin', x: -118, z: 43, y: 42.75, heading: 0 },
      { id: 'templo.2', kind: 'ruin', x: -122.5, z: 41, y: 42.75, heading: 90 },
      { id: 'topo.1', kind: 'landmark', x: -152, z: -16, heading: 160 },
    ],
    digs: [[-180, 190], [-120, 175], [60, -245], [262, -120], [270, 40], [150, 185], [20, -80], [-270, 60]],
    soils: [
      { kind: 'forest', x: -140, z: -10, radius: 165, across: 125, turn: 126 },
      { kind: 'forest', x: 165, z: -20, radius: 130, across: 100, turn: 17 },
      { kind: 'forest', x: 10, z: -150, radius: 70, across: 42, turn: 85 },
      { kind: 'mud', x: 30, z: 32, radius: 90, across: 36 },
    ],
    plants: {
      patches: [
        { kinds: 'mangrove', x: 30, z: 36, radius: 104, across: 44, every: 24 },
        { kinds: 'tree', x: -140, z: -10, radius: 165, across: 125, turn: 126, every: 60 },
        { kinds: 'tree', x: 165, z: -20, radius: 130, across: 100, turn: 17, every: 60 },
        { kinds: 'tree', x: 10, z: -150, radius: 70, across: 42, turn: 85, every: 60 },
        { kinds: { palm: 3, uprightPalm: 1, bentPalm: 2 }, x: 0, z: 0, radius: 340, every: 230 },
        { kinds: { fern: 3, bush: 1 }, x: -140, z: -10, radius: 160, across: 120, turn: 126, every: 24 },
        { kinds: { fern: 3, bush: 1 }, x: 165, z: -20, radius: 125, across: 95, turn: 17, every: 24 },
        { kinds: { grass: 7, flowers: 1 }, x: -150, z: 135, radius: 85, across: 45, turn: 70, every: 7 },
        { kinds: { grass: 7, flowers: 1 }, x: 70, z: -190, radius: 130, across: 50, turn: 95, every: 8 },
        { kinds: { grass: 7, flowers: 1 }, x: 185, z: 130, radius: 80, across: 60, turn: 100, every: 8 },
        { kinds: { boulder: 2, flatRock: 1, crag: 2 }, x: -260, z: -90, radius: 80, across: 30, turn: 65, every: 60 },
        { kinds: { boulder: 2, flatRock: 1, crag: 1 }, x: 318, z: -94, radius: 34, every: 70 },
        { kinds: { boulder: 2, crag: 1 }, x: -148, z: 112, radius: 26, every: 60 },
        { kinds: { boulder: 1, flatRock: 1 }, x: -150, z: -30, radius: 34, every: 150 },
        { kinds: 'coral', x: 0, z: 0, radius: 420, every: 260 },
      ],
    },
    animals: [
      { kind: 'gull', x: -150, z: 200, radius: 70, count: 7 },
      { kind: 'gull', x: 200, z: -180, radius: 60, count: 5 },
      { kind: 'crab', x: -205, z: 178, radius: 45, count: 7 },
      { kind: 'crab', x: 200, z: -200, radius: 45, count: 5 },
      { kind: 'pig', x: 40, z: -100, radius: 55, count: 6 },
      { kind: 'fish', x: 30, z: 190, radius: 14, count: 8 },
      { kind: 'fish', x: -270, z: 210, radius: 14, count: 8 },
      { kind: 'fish', x: 200, z: -270, radius: 14, count: 8 },
    ],
  },
  {
    id: 'coroa-verde', name: 'Coroa Verde', kind: 'large', x: -1500, z: 2900, radius: 320, height: 55,
    rise: 40, ground: 3, shoal: 95,
    coast: [[-11, -307], [84, -289], [138, -251], [183, -153], [236, -139], [231, -71], [294, -4], [278, 90], [281, 151], [237, 210], [154, 262], [88, 298], [2, 288], [-89, 244], [-132, 220], [-201, 197], [-255, 134], [-251, 71], [-287, -5], [-278, -90], [-239, -143], [-196, -175], [-126, -235], [-60, -298]],
    forms: [
      { kind: 'hill', x: -150, z: -95, radius: 135, across: 110, turn: 35, height: 55 },
      { kind: 'hill', x: 150, z: -75, radius: 130, across: 95, turn: -40, height: 44 },
      { kind: 'hill', x: 10, z: 185, radius: 130, across: 80, turn: 88, height: 38 },
      { kind: 'lagoon', x: 0, z: 0, radius: 82, top: 0.6, height: -2.5 },
    ],
  },
  {
    id: 'mata-do-tamarindo', name: 'Mata do Tamarindo', kind: 'large', x: -2200, z: 4150, radius: 300, height: 50,
    rise: 35, ground: 3, shoal: 95,
    coast: [[7, -171], [50, -161], [119, -182], [173, -146], [265, -121], [293, -40], [268, 38], [177, 92], [128, 122], [95, 143], [45, 134], [4, 123], [-47, 153], [-127, 183], [-184, 149], [-275, 117], [-271, 38], [-225, -18], [-183, -77], [-135, -107], [-78, -135], [-51, -168]],
    forms: [
      { kind: 'hill', x: -10, z: -35, radius: 235, across: 115, turn: 75, height: 50 },
      { kind: 'hill', x: 185, z: -20, radius: 85, across: 70, turn: 111, height: 22 },
      { kind: 'hill', x: -190, z: 55, radius: 80, across: 65, turn: 2, height: 18 },
    ],
  },
  {
    id: 'tres-lagoas', name: 'Ilha das Três Lagoas', kind: 'large', x: -4150, z: 300, radius: 300, height: 45,
    rise: 40, ground: 3, shoal: 95,
    coast: [[1, -271], [65, -282], [143, -199], [193, -182], [248, -121], [259, -30], [222, 39], [198, 82], [175, 139], [122, 197], [71, 290], [9, 274], [-72, 273], [-147, 227], [-203, 166], [-247, 111], [-264, 30], [-274, -25], [-213, -103], [-209, -168], [-120, -209], [-63, -227]],
    forms: [
      { kind: 'hill', x: 70, z: -80, radius: 135, across: 115, turn: 20, height: 45 },
      { kind: 'hill', x: -70, z: 150, radius: 105, across: 70, turn: 70, height: 24 },
      { kind: 'lagoon', x: -100, z: -95, radius: 62, across: 48, turn: 15, top: 0.5, height: -1.8 },
      { kind: 'lagoon', x: -70, z: 30, radius: 55, across: 42, turn: 80, top: 0.5, height: -1.5 },
      { kind: 'lagoon', x: 95, z: 95, radius: 60, across: 45, turn: 130, top: 0.5, height: -2 },
    ],
  },
];

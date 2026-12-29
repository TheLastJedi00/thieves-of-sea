import type { IslandData } from '../../islands';

/** Os três postos do Mar das Palmeiras. */
export const PALM_OUTPOSTS: readonly IslandData[] = [
  {
    // Praia em meia-lua virada para o sudeste, tomada por um palmeiral.
    id: 'porto-palmeira', name: 'Porto Palmeira', kind: 'outpost', x: -1700, z: 1300, radius: 170, height: 30,
    rise: 28, ground: 2.5, shoal: 50,
    coast: [[7, -152], [58, -159], [85, -136], [117, -93], [143, -40], [142, -7], [92, 26], [66, 36], [56, 52], [52, 72], [38, 107], [-3, 150], [-47, 138], [-95, 118], [-140, 93], [-141, 36], [-144, 9], [-152, -41], [-110, -93], [-99, -127], [-37, -137]],
    forms: [
      { kind: 'hill', x: -55, z: -45, radius: 103, across: 84, turn: 165, height: 30 },
      { kind: 'hill', x: 50, z: -95, radius: 57, across: 47, turn: 56, height: 12 },
      { kind: 'hill', x: -65, z: 75, radius: 68, across: 56, turn: 127, height: 14 },
    ],
    berth: { x: 103, z: 86, heading: 310 },
    plaza: { x: 30, z: 25, turn: 130, width: 62, depth: 36, height: 2.4 },
    channels: [
      { path: [[103, 86, -9]], width: 86 },
      { path: [[103, 86, -9], [268, 225, -9]], width: 46 },
    ],
    trails: [
      { path: [[58, 48], [32, 27], [8, 4], [-6, -32], [-28, -62], [-52, -62], [-54, -46]], width: 3 },
      // O chão em volta da esplanada, liso como ela.
      { path: [[48, 4], [12, 46]], width: 42 },
    ],
    soils: [
      { kind: 'forest', x: -70, z: -55, radius: 52, across: 36, turn: 165 },
      { kind: 'sand', x: 32, z: 27, radius: 40, across: 26, turn: 40 },
    ],
    finds: [{ id: 'colina.1', kind: 'landmark', x: -55, z: -45, heading: 130 }],
    plants: {
      patches: [
        { kinds: { palm: 4, uprightPalm: 3, bentPalm: 2 }, x: 0, z: 0, radius: 165, every: 130 },
        { kinds: 'tree', x: -70, z: -55, radius: 58, across: 42, turn: 165, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -60, z: -48, radius: 76, across: 60, turn: 165, every: 24 },
        { kinds: { grass: 6, flowers: 1 }, x: -60, z: 72, radius: 56, across: 45, turn: 127, every: 11 },
        { kinds: { grass: 6, flowers: 1 }, x: 55, z: -88, radius: 48, across: 40, turn: 56, every: 12 },
        { kinds: { boulder: 2, flatRock: 2, crag: 1 }, x: 10, z: 143, radius: 24, across: 9, turn: 125, every: 36 },
        { kinds: 'coral', x: 0, z: 0, radius: 215, every: 380 },
      ],
      // Um rochedo e duas palmeiras altas marcam o alto da colina.
      spots: [
        { kind: 'crag', x: -59, z: -48, size: 1.7, turn: 40 },
        { kind: 'boulder', x: -62.2, z: -50.2, size: 1.2, turn: 100 },
        { kind: 'uprightPalm', x: -62, z: -41, size: 1.35 },
        { kind: 'bentPalm', x: -49, z: -50, size: 1.1, turn: 120 },
      ],
    },
    animals: [
      { kind: 'gull', x: 90, z: 60, radius: 60, count: 8 },
      { kind: 'crab', x: 46, z: 92, radius: 18, count: 5 },
      { kind: 'crab', x: 100, z: 8, radius: 20, count: 4 },
      { kind: 'hen', x: 0, z: 62, radius: 18, count: 3 },
      { kind: 'hen', x: 48, z: -28, radius: 18, count: 4 },
    ],
  },
  {
    // Lagoa funda fechada por um anel, com a boca ao sul; o mangue toma a ponta oeste.
    id: 'ancoradouro-da-garca', name: 'Ancoradouro da Garça', kind: 'outpost', x: -3500, z: 3300, radius: 160, height: 25,
    rise: 22, ground: 2.5, shoal: 50,
    coast: [[-30, 148], [-94, 114], [-142, 58], [-155, -16], [-125, -84], [-71, -132], [0, -151], [74, -139], [132, -88], [145, -15], [142, 58], [96, 116], [30, 148], [32, 105], [70, 71], [77, 19], [50, -22], [12, -42], [-12, -42], [-50, -24], [-77, 19], [-69, 70], [-32, 105]],
    forms: [
      { kind: 'hill', x: 96, z: -62, radius: 78, across: 66, turn: 140, height: 25 },
      { kind: 'hill', x: -116, z: 5, radius: 60, across: 36, turn: 5, height: 11 },
      { kind: 'hill', x: 108, z: 48, radius: 46, across: 28, turn: 170, height: 7 },
      { kind: 'lagoon', x: -58, z: 107, radius: 18, top: 0.6, height: -0.3 },
    ],
    berth: { x: 0, z: 16, heading: 0 },
    plaza: { x: -14, z: -76, turn: 180, width: 64, depth: 36, height: 2.5 },
    channels: [
      { path: [[0, 16, -9]], width: 88 },
      { path: [[0, 16, -9], [0, 330, -9]], width: 46 },
    ],
    trails: [
      { path: [[0, -43], [-6, -76], [36, -76], [62, -98], [90, -92], [97, -66]], width: 3 },
      { path: [[-14, -76], [-74, -66], [-104, -30], [-104, 30], [-88, 76], [-82, 92]], width: 3 },
    ],
    soils: [
      { kind: 'forest', x: 98, z: -66, radius: 50, across: 36, turn: 140 },
      { kind: 'mud', x: -58, z: 107, radius: 30, across: 25, turn: 115 },
    ],
    finds: [{ id: 'mangue.1', kind: 'beach', x: -80, z: 94, heading: 125 }],
    plants: {
      patches: [
        { kinds: 'mangrove', x: -58, z: 107, radius: 40, across: 27, turn: 115, every: 26 },
        { kinds: 'tree', x: 98, z: -66, radius: 56, across: 42, turn: 140, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: 98, z: -66, radius: 56, across: 42, turn: 140, every: 24 },
        { kinds: { palm: 4, uprightPalm: 2, bentPalm: 2 }, x: 20, z: 0, radius: 158, every: 330 },
        { kinds: { grass: 6, flowers: 1 }, x: -114, z: 0, radius: 60, across: 26, turn: 5, every: 12 },
        { kinds: { grass: 6, flowers: 1 }, x: 110, z: 45, radius: 45, across: 24, turn: 170, every: 12 },
        { kinds: { boulder: 2, flatRock: 2 }, x: 88, z: 112, radius: 16, across: 10, every: 34 },
        { kinds: 'coral', x: 0, z: 0, radius: 205, every: 380 },
      ],
    },
    animals: [
      { kind: 'gull', x: -30, z: 90, radius: 60, count: 9 },
      { kind: 'fish', x: -105, z: 135, radius: 14, count: 8 },
      { kind: 'fish', x: -172, z: 10, radius: 14, count: 8 },
      { kind: 'fish', x: 165, z: 30, radius: 14, count: 8 },
    ],
  },
  {
    // Praia comprida a leste. O raso ao sul do canal, de (85, 45) a (130, 110), fica vazio: é das palafitas da spec 019.
    id: 'porto-mare-alta', name: 'Porto Maré Alta', kind: 'outpost', x: -4150, z: -900, radius: 160, height: 25,
    rise: 32, ground: 2.5, shoal: 50,
    coast: [[-7, -155], [59, -129], [78, -91], [89, -46], [98, -26], [97, 23], [83, 47], [68, 87], [40, 133], [4, 159], [-45, 129], [-75, 104], [-90, 51], [-95, 13], [-101, -24], [-89, -52], [-72, -79], [-40, -129]],
    forms: [
      { kind: 'hill', x: -35, z: -55, radius: 80, across: 68, turn: 5, height: 25 },
      { kind: 'hill', x: -25, z: 75, radius: 60, across: 46, turn: 10, height: 12 },
    ],
    berth: { x: 150, z: 13, heading: 275 },
    plaza: { x: 59, z: 4, turn: 95, width: 64, depth: 36, height: 2.5 },
    channels: [
      { path: [[150, 13, -9]], width: 86 },
      { path: [[150, 13, -9], [340, 30, -9]], width: 46 },
    ],
    trails: [
      { path: [[96, 8], [59, 4], [30, -8], [8, -36], [-4, -74], [-28, -82], [-35, -57]], width: 3 },
      { path: [[59, 4], [36, 62], [22, 110], [6, 144]], width: 3 },
      { path: [[61, -20], [57, 28]], width: 42 },
    ],
    soils: [
      { kind: 'forest', x: -48, z: -58, radius: 50, across: 34, turn: 5 },
      { kind: 'sand', x: 60, z: 10, radius: 80, across: 26, turn: 5 },
    ],
    finds: [{ id: 'praia.1', kind: 'beach', x: 4, z: 150, heading: 180 }],
    plants: {
      patches: [
        // Coqueiros em fila ao longo da praia.
        { kinds: { uprightPalm: 5, palm: 2, bentPalm: 1 }, x: 72, z: -20, radius: 125, across: 24, turn: 5, every: 90 },
        { kinds: { uprightPalm: 5, palm: 2 }, x: 30, z: 105, radius: 48, across: 20, turn: 35, every: 110 },
        { kinds: 'tree', x: -48, z: -58, radius: 56, across: 40, turn: 5, every: 60 },
        { kinds: { fern: 3, bush: 1 }, x: -48, z: -58, radius: 56, across: 42, turn: 5, every: 26 },
        { kinds: { grass: 7, flowers: 1 }, x: -30, z: 70, radius: 58, across: 42, turn: 10, every: 12 },
        { kinds: { palm: 1, bentPalm: 1 }, x: -55, z: 60, radius: 70, across: 34, turn: 5, every: 300 },
        { kinds: { crag: 1, boulder: 2 }, x: -20, z: -146, radius: 20, across: 10, turn: 80, every: 34 },
        // Coral só a oeste e ao norte: o raso do leste é do canal e das palafitas.
        { kinds: 'coral', x: -130, z: 0, radius: 160, across: 60, every: 260 },
      ],
    },
    animals: [
      { kind: 'gull', x: 110, z: -40, radius: 60, count: 8 },
      { kind: 'crab', x: 82, z: -62, radius: 20, count: 5 },
      { kind: 'crab', x: 45, z: 118, radius: 18, count: 5 },
      { kind: 'hen', x: 18, z: 30, radius: 20, count: 6 },
    ],
  },
];

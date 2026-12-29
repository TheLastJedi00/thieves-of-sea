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
    id: 'ancoradouro-da-garca', name: 'Ancoradouro da Garça', kind: 'outpost', x: -3500, z: 3300, radius: 160, height: 25,
    rise: 22, ground: 2.5, shoal: 50,
    coast: [[-30, 148], [-94, 114], [-142, 58], [-155, -16], [-125, -84], [-71, -132], [0, -151], [74, -139], [132, -88], [145, -15], [142, 58], [96, 116], [30, 148], [32, 105], [70, 71], [77, 19], [48, -23], [0, -44], [-49, -25], [-77, 19], [-69, 70], [-32, 105]],
    forms: [
      { kind: 'hill', x: -10, z: -98, radius: 72, across: 55, turn: 90, height: 25 },
      { kind: 'hill', x: -118, z: 20, radius: 55, across: 32, turn: 10, height: 11 },
      { kind: 'hill', x: 118, z: 15, radius: 50, across: 30, turn: 170, height: 8 },
    ],
    berth: { x: 0, z: 16, heading: 0 },
  },
  {
    id: 'porto-mare-alta', name: 'Porto Maré Alta', kind: 'outpost', x: -4150, z: -900, radius: 160, height: 25,
    rise: 32, ground: 2.5, shoal: 50,
    coast: [[-7, -155], [59, -129], [78, -91], [89, -46], [98, -26], [97, 23], [83, 47], [68, 87], [40, 133], [4, 159], [-45, 129], [-75, 104], [-90, 51], [-95, 13], [-101, -24], [-89, -52], [-72, -79], [-40, -129]],
    forms: [
      { kind: 'hill', x: -35, z: -55, radius: 75, across: 58, turn: 5, height: 25 },
      { kind: 'hill', x: -25, z: 75, radius: 60, across: 42, turn: 10, height: 12 },
    ],
    berth: { x: 150, z: 13, heading: 275 },
  },
];

import type { IslandData } from '../../islands';

/** Os três postos do Mar das Palmeiras. */
export const PALM_OUTPOSTS: readonly IslandData[] = [
  {
    id: 'porto-palmeira', name: 'Porto Palmeira', kind: 'outpost', x: -1700, z: 1300, radius: 170, height: 30,
    rise: 28, ground: 2.5, shoal: 50,
    coast: [[7, -152], [58, -159], [85, -136], [117, -93], [143, -40], [142, -7], [92, 26], [49, 41], [53, 65], [38, 107], [-3, 150], [-47, 138], [-95, 118], [-140, 93], [-141, 36], [-144, 9], [-152, -41], [-110, -93], [-99, -127], [-37, -137]],
    forms: [
      { kind: 'hill', x: -55, z: -45, radius: 103, across: 84, turn: 165, height: 30 },
      { kind: 'hill', x: 50, z: -95, radius: 57, across: 47, turn: 56, height: 12 },
      { kind: 'hill', x: -65, z: 75, radius: 68, across: 56, turn: 127, height: 14 },
    ],
    berth: { x: 103, z: 86, heading: 310 },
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

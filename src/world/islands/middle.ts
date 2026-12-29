import type { IslandData } from '../islands';

/** Ilha do Mar do Meio. */
export const MIDDLE: readonly IslandData[] = [
  {
    id: 'porto-do-meio', name: 'Porto do Meio', kind: 'outpost', x: 0, z: 0, radius: 160, height: 35,
    rise: 25, ground: 2.5, shoal: 45,
    coast: [[2, -148], [61, -140], [94, -119], [130, -81], [144, -34], [151, 34], [115, 79], [72, 100], [25, 78], [0, 59], [-26, 78], [-87, 98], [-134, 79], [-144, 16], [-144, -22], [-139, -77], [-94, -128], [-61, -139]],
    forms: [
      { kind: 'hill', x: 0, z: -65, radius: 108, across: 88, turn: 118, height: 35 },
      { kind: 'hill', x: -95, z: 5, radius: 63, across: 51, turn: 9, height: 14 },
      { kind: 'hill', x: 95, z: 10, radius: 57, across: 47, turn: 80, height: 11 },
    ],
    harbor: { x: 0, z: 125, heading: 0 },
  },
];

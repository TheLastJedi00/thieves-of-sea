import type { IslandData } from '../islands';

/** Ilha do Mar do Meio. */
export const MIDDLE: readonly IslandData[] = [
  {
    // A enseada ao sul dá na esplanada; dali a trilha contorna o morro até o marco, uma coluna por mar.
    id: 'porto-do-meio', name: 'Porto do Meio', kind: 'outpost', x: 0, z: 0, radius: 160, height: 35,
    rise: 25, ground: 2.7, shoal: 45,
    coast: [[2, -148], [61, -140], [94, -119], [130, -81], [144, -34], [151, 34], [115, 79], [72, 100], [32, 82], [10, 68], [-10, 68], [-32, 82], [-87, 98], [-134, 79], [-144, 16], [-144, -22], [-139, -77], [-94, -128], [-61, -139]],
    forms: [
      { kind: 'hill', x: 0, z: -77, radius: 104, across: 86, turn: 118, height: 35 },
      { kind: 'hill', x: -95, z: 5, radius: 63, across: 51, turn: 9, height: 14 },
      { kind: 'hill', x: 95, z: 10, radius: 57, across: 47, turn: 80, height: 11 },
    ],
    berth: { x: 0, z: 125, heading: 0 },
    plaza: { x: 0, z: 35, turn: 180, width: 66, depth: 37, height: 2.6 },
    channels: [
      { path: [[0, 125, -9]], width: 86 },
      { path: [[0, 125, -9], [0, 330, -9]], width: 46 },
    ],
    trails: [
      { path: [[0, 67], [0, 35], [30, 10], [54, -24], [46, -64], [20, -80], [6, -68], [0, -72]], width: 3 },
      { path: [[0, -77]], width: 18 },
      // O chão em volta da esplanada, liso como ela.
      { path: [[-24, 35], [24, 35]], width: 42 },
    ],
    soils: [
      { kind: 'sand', x: 0, z: 38, radius: 42, across: 25, turn: 90 },
      { kind: 'forest', x: -56, z: -84, radius: 27, across: 33, turn: 0 },
      { kind: 'forest', x: 54, z: -98, radius: 29, across: 27, turn: 0 },
      { kind: 'forest', x: 0, z: -122, radius: 31, across: 13, turn: 90 },
      { kind: 'forest', x: -98, z: 2, radius: 34, across: 26, turn: 9 },
    ],
    pieces: [
      {
        kind: 'landmark', id: 'marco', x: 0, z: -77, heading: 0,
        parts: [
          { part: 'slab', at: [0, 0], width: 8, depth: 8, rise: 0.5 },
          { part: 'stairs', at: [0, 4.35], width: 3, rise: 0.5 },
          { part: 'column', at: [0, -3], up: 0.5, height: 9 },
          { part: 'column', at: [2.75, 1.5], up: 0.5, height: 9 },
          { part: 'column', at: [-2.75, 1.5], up: 0.5, height: 9 },
          { part: 'block', at: [0, -0.25], up: 0.5, symbol: true },
        ],
      },
    ],
    finds: [{ id: 'marco.1', kind: 'landmark', x: 0, z: -75.25, y: 35.5, heading: 180 }],
    plants: {
      patches: [
        // A mata cobre os lados do morro. O alto fica em capim: nenhuma copa esconde o marco do mar.
        { kinds: 'tree', x: -56, z: -84, radius: 30, across: 36, turn: 0, every: 60 },
        { kinds: 'tree', x: 54, z: -98, radius: 32, across: 30, turn: 0, every: 60 },
        { kinds: 'tree', x: 0, z: -122, radius: 34, across: 16, turn: 90, every: 60 },
        { kinds: 'tree', x: -98, z: 0, radius: 38, across: 30, turn: 9, every: 60 },
        { kinds: { fern: 2, bush: 1 }, x: -56, z: -84, radius: 30, across: 36, turn: 0, every: 24 },
        { kinds: { fern: 2, bush: 1 }, x: 54, z: -98, radius: 32, across: 30, turn: 0, every: 24 },
        { kinds: { fern: 2, bush: 1 }, x: 0, z: -122, radius: 34, across: 16, turn: 90, every: 24 },
        { kinds: { grass: 6, flowers: 1 }, x: 0, z: -74, radius: 34, every: 12 },
        { kinds: { palm: 3, uprightPalm: 2, bentPalm: 1 }, x: 0, z: 0, radius: 155, every: 330 },
        { kinds: { grass: 7, flowers: 1 }, x: 95, z: 10, radius: 50, every: 12 },
        { kinds: { grass: 7, flowers: 1 }, x: -60, z: 40, radius: 40, across: 30, every: 12 },
        // Rocha neutra do meio do mapa, nas pontas da enseada e na costa do norte.
        { kinds: { crag: 2, boulder: 3 }, x: 108, z: 78, radius: 18, across: 12, turn: 60, every: 32 },
        { kinds: { crag: 2, boulder: 3 }, x: -118, z: 80, radius: 18, across: 12, turn: 110, every: 32 },
        { kinds: { crag: 1, boulder: 2, flatRock: 2 }, x: 0, z: -136, radius: 60, across: 12, turn: 90, every: 55 },
        { kinds: 'coral', x: 0, z: 0, radius: 200, every: 420 },
      ],
    },
    animals: [
      { kind: 'gull', x: 0, z: 90, radius: 70, count: 8 },
      { kind: 'hen', x: 52, z: 26, radius: 20, count: 4 },
      { kind: 'hen', x: -52, z: 30, radius: 18, count: 3 },
    ],
  },
];

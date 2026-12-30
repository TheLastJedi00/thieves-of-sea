import type { IslandData } from '../../islands';

/** Postos avançados do Mar dos Rochedos. */
export const CRAG_OUTPOSTS: readonly IslandData[] = [
  {
    id: 'porto-rochedo', name: 'Porto Rochedo', kind: 'outpost', x: 300, z: -2300, radius: 170, height: 65,
    rise: 9, ground: 2.5, shoal: 35,
    coast: [[-13, -156], [50, -161], [113, -123], [128, -80], [152, -39], [163, 38], [129, 65], [88, 102], [23, 78], [0, 55], [-30, 82], [-78, 100], [-138, 72], [-151, 18], [-149, -13], [-139, -69], [-109, -119], [-52, -132]],
    forms: [
      { kind: 'plateau', x: 108, z: -25, radius: 150, across: 66, turn: 8, top: 0.78, height: 65 },
      { kind: 'plateau', x: -112, z: -28, radius: 145, across: 64, turn: -8, top: 0.78, height: 54 },
      { kind: 'plateau', x: 0, z: -140, radius: 130, across: 66, turn: 90, top: 0.78, height: 42 },
    ],
    berth: { x: 0, z: 126, heading: 0 },
  },
  {
    id: 'farol-do-norte', name: 'Farol do Norte', kind: 'outpost', x: -2700, z: -4100, radius: 150, height: 70,
    rise: 8, ground: 2.5, shoal: 35,
    coast: [[-4, -124], [62, -116], [96, -89], [130, -63], [145, 9], [141, 47], [98, 90], [37, 108], [0, 97], [-45, 107], [-88, 94], [-131, 67], [-146, 3], [-141, -47], [-86, -92], [-49, -118]],
    forms: [
      { kind: 'plateau', x: 5, z: -105, radius: 185, across: 88, turn: 90, top: 0.82, height: 70 },
      { kind: 'plateau', x: -112, z: 10, radius: 62, across: 52, turn: 0, top: 0.74, height: 24 },
      { kind: 'plateau', x: 118, z: 0, radius: 62, across: 48, turn: 20, top: 0.74, height: 34 },
    ],
    berth: { x: 0, z: 153, heading: 0 },
    pieces: [{ kind: 'tower', id: 'farol', lighthouse: true, x: 5, z: -72, heading: 180 }],
  },
  {
    id: 'porto-da-quilha', name: 'Porto da Quilha', kind: 'outpost', x: 3300, z: -4250, radius: 160, height: 60,
    rise: 8, ground: 2.5, shoal: 35,
    coast: [[-127, 82], [-146, 19], [-141, -47], [-106, -104], [-51, -144], [16, -151], [81, -129], [127, -80], [150, -16], [138, 49], [110, 112], [51, 150], [-20, 157], [-82, 127], [-49, 95], [-6, 97], [31, 75], [45, 34], [38, -8], [7, -37], [-34, -45], [-75, -30], [-97, 6], [-95, 49]],
    forms: [
      { kind: 'plateau', x: 88, z: -88, radius: 170, across: 82, turn: 135, top: 0.8, height: 60 },
      { kind: 'plateau', x: -112, z: -82, radius: 95, across: 62, turn: 40, top: 0.74, height: 48 },
      { kind: 'plateau', x: 82, z: 112, radius: 95, across: 62, turn: 50, top: 0.74, height: 52 },
    ],
    berth: { x: -13, z: 13, heading: 45 },
  },
];

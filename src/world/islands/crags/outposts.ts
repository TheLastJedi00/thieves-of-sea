import { beside } from '../../cliffs';
import type { IslandData } from '../../islands';
import { area, grass, heath, kelp, pines, stones } from './growth';

/** Farol do Norte: a escada da esplanada ao terraço, para oeste, e a do terraço ao platô, de volta para leste. */
const LOWER_STAIRS = beside([[24, 26.6, 2.5], [-28, 24.8, 28]]);
const UPPER_STAIRS = beside([[60, -24.4, 70], [30, -22, 55.5], [-28, -29, 28]]).reverse();

/** Postos avançados do Mar dos Rochedos. */
export const CRAG_OUTPOSTS: readonly IslandData[] = [
  {
    // Portão de pedra: dois maciços desiguais nos lados da enseada e um mais alto atrás, a leste.
    id: 'porto-rochedo', name: 'Porto Rochedo', kind: 'outpost', x: 300, z: -2300, radius: 170, height: 65,
    rise: 14, ground: 2.5, shoal: 35,
    coast: [[-55, -132], [-12, -158], [52, -150], [108, -118], [126, -72], [158, -38], [165, 34], [142, 92], [92, 112], [66, 78], [30, 70], [-34, 70], [-62, 84], [-92, 118], [-140, 88], [-158, 28], [-146, -38], [-112, -78]],
    forms: [{ kind: 'hill', x: 0, z: -20, radius: 40, height: 6 }],
    bluffs: [
      { outline: [0, 1, 2, [62, -90], [46, -8], [-48, -8], [-50, 44], 12, 13, 14, 15, 16, 17], height: 56 },
      { outline: [2, 3, 4, 5, [108, 0], [46, -20], [40, -90]], height: 65 },
      { outline: [5, 6, 7, 8, 9, [54, 30], [52, -30]], height: 44 },
    ],
    valleys: [{ path: [[-43, 30, 2.5], [-86, 8, 20], [-90, -40, 38], [-58, -86, 56]], width: 6 }],
    climbs: [{ path: [[-20, 73], [-36, 40], [-43, 30], [-86, 8], [-90, -40], [-61, -82], [-50, -98], [-14, -128]] }],
    berth: { x: 0, z: 126, heading: 0 },
    plaza: { x: 0, z: 34, turn: 180, width: 62, depth: 36, height: 2.5 },
    channels: [
      { path: [[0, 126, -9]], width: 86 },
      { path: [[0, 126, -9], [0, 330, -9]], width: 46 },
    ],
    soils: [{ kind: 'heath', ...area(-14, -70, 42, 30) }, { kind: 'heath', ...area(-122, 36, 34, 18, 170) }, { kind: 'slab', ...area(94, -60, 44, 34, 20) }],
    finds: [{ id: 'mirante.1', kind: 'landmark', x: 4, z: -22, heading: 0 }],
    plants: {
      patches: [
        ...pines(area(-40, 8, 14, 9)), ...pines(area(43, 34, 34, 9)), ...pines(area(0, 6, 9, 40)), ...pines(area(-112, 60, 34, 20, 170)),
        heath(area(-14, -70, 46, 34)), heath(area(-122, 30, 40, 18, 170)), grass(area(100, 40, 44, 34, 10)), grass(area(90, -70, 44, 34, 20)),
        stones(area(0, -70, 55, 40)), stones(area(100, 30, 50, 34, 10)), kelp(area(0, 72, 8, 60)),
      ],
    },
    animals: [{ kind: 'gull', x: 40, z: 40, radius: 90, count: 12 }],
  },
  {
    // Três degraus que sobem do cais para o norte, com o farol no mais alto.
    id: 'farol-do-norte', name: 'Farol do Norte', kind: 'outpost', x: -2700, z: -4100, radius: 150, height: 70,
    rise: 14, ground: 2.5, shoal: 35,
    coast: [[-30, -122], [34, -128], [88, -98], [122, -62], [146, -12], [138, 46], [100, 88], [52, 100], [-44, 100], [-92, 88], [-132, 54], [-147, -4], [-128, -58], [-84, -98]],
    forms: [{ kind: 'hill', x: 0, z: 0, radius: 40, height: 6 }],
    bluffs: [
      { outline: [0, 1, 2, 3, [104, -28], [30, -22], [-45, -31], [-66, -80]], height: 70 },
      { outline: [12, 13, 0, [-10, -80], [-30, -40], [-70, -34]], height: 48 },
      { outline: [3, 4, 5, [86, 28.8], [-60, 23.7], 10, 11, 12, [-60, -60], [60, -60]], height: 28 },
    ],
    walkways: [{ path: LOWER_STAIRS }, { path: UPPER_STAIRS }],
    climbs: [{ path: [[42, 103], [42, 36], ...[...LOWER_STAIRS, [-29, 16, 0], ...UPPER_STAIRS, [60, -34, 0], [20, -66, 0]].map(([x, z]) => [x, z] as const)] }],
    berth: { x: 0, z: 153, heading: 0 },
    plaza: { x: 0, z: 64, turn: 180, width: 62, depth: 36, height: 2.5 },
    channels: [
      { path: [[0, 153, -9]], width: 86 },
      { path: [[0, 153, -9], [0, 330, -9]], width: 46 },
    ],
    soils: [{ kind: 'heath', ...area(30, -72, 60, 74) }, { kind: 'heath', ...area(-92, 4, 34) }, { kind: 'heath', ...area(94, 0, 34) }, { kind: 'heath', ...area(-88, -68, 26, 32) }],
    pieces: [{ kind: 'tower', id: 'farol', lighthouse: true, x: 5, z: -84, heading: 180 }],
    finds: [{ id: 'torre.1', kind: 'ruin', x: 5, z: -76, heading: 180 }],
    plants: {
      patches: [
        heath(area(30, -72, 46, 80)), heath(area(-92, 0, 44, 34)), heath(area(94, 0, 40, 34)), heath(area(-88, -68, 24, 36, 40)), grass(area(0, 2, 22, 70)), grass(area(0, 60, 34, 110)),
        ...pines(area(-84, 56, 16, 24)), stones(area(0, 0, 26, 130)), stones(area(40, -80, 36, 60)), kelp(area(0, 96, 12, 110)),
      ],
    },
    animals: [{ kind: 'gull', x: 20, z: 20, radius: 90, count: 10 }],
  },
  {
    // Anel de rocha em volta de uma bacia funda, com a boca debaixo do arco, entre as duas torres mais altas.
    id: 'porto-da-quilha', name: 'Porto da Quilha', kind: 'outpost', x: 3300, z: -4250, radius: 160, height: 60,
    rise: 14, ground: 2.5, shoal: 35,
    coast: [[-115, 73], [-148, 40], [-156, -22], [-128, -88], [-74, -136], [-10, -156], [58, -142], [112, -108], [146, -56], [156, 14], [132, 78], [82, 128], [18, 152], [-38, 146], [-73, 115], [-49, 91], [4, 84], [46, 50], [52, 2], [-2, -52], [-52, -50], [-86, -12], [-91, 49]],
    forms: [{ kind: 'hill', x: 90, z: -80, radius: 40, height: 6 }],
    bluffs: [
      { outline: [9, 10, 11, 12, 13, 14, 15, 16, 17, [60, 24], [78, 0]], height: 60 },
      { outline: [22, 0, 1, 2, 3, [-90, -64], 21], height: 60 },
      { outline: [4, 5, 6, 7, 8, 9, [140, 20], [116, -6], [116, -36], [66, -78], [4, -92], [-34, -84]], height: 36 },
      { outline: [3, 4, [-30, -110], [-40, -72], [-80, -42], [-100, -56]], height: 24 },
    ],
    valleys: [{ path: [[84, -18, 2.5], [102, 16, 16], [96, 64, 32], [62, 102, 48], [26, 106, 60]], width: 6 }],
    arches: [{ from: [-101, 59], to: [-59, 101], depth: 16, spring: 24, clear: 46, top: 60, ship: true }],
    climbs: [{ path: [[26, -23], [56, -26], [84, -18], [102, 16], [96, 64], [62, 102], [26, 106], [10, 110], [-40, 120], [-59, 101], [-101, 59], [-122, 38]] }],
    berth: { x: -13, z: 13, heading: 45 },
    plaza: { x: 47, z: -47, turn: 225, width: 62, depth: 36, height: 2.5 },
    channels: [
      { path: [[-16, 16, -13]], width: 100, bank: 3 },
      { path: [[-16, 16, -13], [-250, 250, -13]], width: 44, bank: 3 },
    ],
    soils: [{ kind: 'slab', ...area(-70, -40, 26, 40, 50) }, { kind: 'heath', ...area(60, -112, 34, 70, 25) }, { kind: 'heath', ...area(20, 122, 24, 70, 350) }],
    pieces: [{
      // No fundo do cais, ao pé da subida.
      kind: 'grotto', id: 'gruta', x: 116, z: -20, heading: 90,
      path: [{ ahead: 0, half: 1.5, roof: 3 }, { ahead: 7, half: 1.3, roof: 2.8 }, { ahead: 12, side: -2, half: 3, roof: 3.6 }, { ahead: 18, side: -4, half: 3.4, roof: 3.8 }, { ahead: 21, side: -5, half: 2.2, roof: 3.2 }],
    }],
    finds: [{ id: 'gruta.1', kind: 'grotto', x: 134, z: -24, y: 2.7, heading: 270 }],
    plants: {
      patches: [
        ...pines(area(-14, -76, 9, 26)), ...pines(area(88, -34, 14, 10)), heath(area(50, -114, 28, 74, 25)), heath(area(20, 122, 18, 74, 350)), heath(area(-122, -12, 50, 20)),
        grass(area(-78, -88, 26, 30, 40)), stones(area(40, -104, 30, 90, 25)), stones(area(-70, -44, 16, 26, 50)), kelp(area(0, -20, 60)),
      ],
    },
    animals: [{ kind: 'cormorant', x: -64, z: -44, radius: 26, count: 8 }, { kind: 'gull', x: 0, z: 20, radius: 90, count: 8 }],
  },
];

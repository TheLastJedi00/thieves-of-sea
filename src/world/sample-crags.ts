import { beside } from './cliffs';
import type { Island, Point } from './islands';

/** Escada por fora da parede oeste do maciço alto, e bancada ao longo da do sul. */
const STAIRS = beside([[-30.65, -17.8, 20], [-35, -70, 38], [-10, -95, 56]]);
const BENCH = beside([[10, 20, 20], [-26, -7, 20]]);
const onPlan = ([x, z]: readonly [number, number, number]): Point => [x, z];

/**
 * Ilha de exemplo do relevo rochoso, usada só nos testes: tem todos os campos dele. Um terraço de 20 m, cortado por
 * um vale em rampa, com um maciço de 56 m por cima; a leste, um arco de navio até o pilar no mar e um sopro no alto do maciço; ao sul, a praia,
 * com uma rocha sem acesso e duas agulhas.
 */
export const CRAG_ISLE: Island = {
  id: 'ilha-dos-paredoes', name: 'Ilha dos Paredões', region: 'crags', kind: 'medium', x: 1000, z: -3000, radius: 172, height: 56,
  rise: 14, ground: 3, shoal: 35,
  coast: [[-120, -90], [-60, -120], [10, -115], [60, -70], [60, 30], [20, 70], [-10, 80], [-60, 75], [-110, 110], [-150, 70], [-160, -20]],
  forms: [{ kind: 'hill', x: -80, z: 60, radius: 25, height: 4 }],
  islets: [{ coast: [[119, -45], [150, -40], [155, 0], [119, 5]], bluffs: [{ outline: [0, 1, 2, 3], height: 56 }] }],
  bluffs: [
    { outline: [0, 1, 2, [0, -70], [-10, -15], [-70, 10], 10], height: 20 },
    { outline: [2, 3, 4, [10, 20], [-30, -10], [-35, -70]], height: 56 },
    { outline: [[-132, 52], [-112, 56], [-110, 74], [-128, 78]], height: 14, barred: true },
  ],
  needles: [
    { x: -60, z: 50, radius: 5, height: 45, lean: 7, toward: 200 },
    { x: 30, z: 95, radius: 4, height: 24 },
  ],
  valleys: [{ path: [[-95, 32, 3], [-95, -35, 20]], width: 6 }],
  blowholes: [[54, 5]],
  walkways: [
    // Escada em dois trechos, do terraço ao topo, por fora da parede.
    { path: STAIRS },
    // Bancada do terraço até a quina do maciço alto, e dali uma escada até o chão.
    { path: [[8.7, 56, 3], ...BENCH, [-34, -9, 20]] },
  ],
  arches: [{ from: [60, -20], to: [119, -20], depth: 14, spring: 24, clear: 46, top: 56, ship: true }],
  climbs: [
    { path: [[-36, 77], [-95, 32], [-95, -40], [-50, -16], ...STAIRS.map(onPlan), [0, -85], [20, -30], [45, -20], [135, -20]] },
    { path: [[8.7, 73], [8.7, 56], ...BENCH.map(onPlan), [-34, -9], [-50, -16]] },
  ],
  channels: [{ path: [[89.5, -170, -12], [89.5, 130, -12]], width: 20 }],
  trails: [{ path: [[-36, 77], [-95, 32], [-95, -40]], width: 3 }],
  plants: { patches: [
    { kinds: { block: 3, shard: 2, slate: 2 }, x: -40, z: 28, radius: 40, across: 10, every: 60 },
    { kinds: { block: 1, slate: 2 }, x: -90, z: -50, radius: 30, every: 150 },
  ] },
  finds: [{ id: 'enseada.1', kind: 'beach', x: -40, z: 66, heading: 0 }],
};

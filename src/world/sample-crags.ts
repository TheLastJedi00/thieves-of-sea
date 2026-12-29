import type { Island } from './islands';

/**
 * Ilha de exemplo do relevo rochoso, usada só nos testes: tem todos os campos dele. Um terraço de 20 m, cortado por
 * um vale em rampa, com um maciço de 56 m por cima; a leste, um arco de navio até o pilar no mar; ao sul, a praia,
 * com uma rocha sem acesso e duas agulhas.
 */
export const CRAG_ISLE: Island = {
  id: 'ilha-dos-paredoes', name: 'Ilha dos Paredões', region: 'crags', kind: 'medium', x: 1000, z: -3000, radius: 172, height: 56,
  rise: 8, ground: 3, shoal: 35,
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
  channels: [{ path: [[89.5, -170, -12], [89.5, 130, -12]], width: 20 }],
  trails: [{ path: [[-40, 74], [-95, 32], [-95, -40]], width: 3 }],
  finds: [{ id: 'enseada.1', kind: 'beach', x: -40, z: 66, heading: 0 }],
};

import type { Island, Point } from './islands';

/**
 * Ilha com os marcos, as plantas e os animais do Mar dos Rochedos, usada só nos testes e como exemplo de como
 * escrevê-los: um terraço baixo com praia de seixo a oeste e um morro a leste.
 */
export const LANDMARK_ISLE: Island = {
  id: 'ilha-dos-marcos', name: 'Ilha dos Marcos', region: 'crags', kind: 'medium', x: -1000, z: -3700, radius: 185, height: 40,
  rise: 18, ground: 4, shoal: 40,
  coast: Array.from({ length: 24 }, (_, i): Point => {
    const bearing = (2 * Math.PI * i) / 24;
    const away = 170 + 12 * Math.cos(4 * bearing + 1);
    return [Math.round(away * Math.sin(bearing)), Math.round(-away * Math.cos(bearing))];
  }),
  forms: [{ kind: 'hill', x: 70, z: -60, radius: 80, height: 40 }],
  soils: [{ kind: 'heath', x: -20, z: 20, radius: 105 }, { kind: 'heath', x: 70, z: -60, radius: 60 }],
  pieces: [
    { kind: 'tower', id: 'torre', x: 70, z: -60, heading: 200 },
    { kind: 'tower', id: 'farol', lighthouse: true, x: -50, z: -40, heading: 180 },
    {
      // O portal dos vigias, entre o que resta de um muro.
      kind: 'ruin', id: 'portal', symbol: 'watch', x: -30, z: 60, heading: 210,
      parts: [
        { part: 'portal', at: [0, 0], width: 2, height: 3 },
        { part: 'corner', at: [2.125, 0], height: 2.75 },
        { part: 'wall', at: [5.375, 0], length: 5.75, height: 2.5, end: 0.5 },
        { part: 'corner', at: [-2.125, 0], height: 2.25 },
        { part: 'wall', at: [-4.125, 0], turn: 180, length: 3.25, height: 2, end: 0.25 },
        { part: 'block', at: [-7.5, 1.5], size: 1, symbol: true },
      ],
    },
    { kind: 'ruin', id: 'sino', symbol: 'watch', skyline: true, x: 20, z: 20, heading: 180, parts: [{ part: 'bell', at: [0, 0] }] },
  ],
  finds: [
    { id: 'torre.1', kind: 'ruin', x: 70, z: -60, heading: 20 },
    { id: 'portal.1', kind: 'ruin', x: -30, z: 60, heading: 210 },
    { id: 'sino.1', kind: 'landmark', x: 20, z: 17.5, heading: 180 },
  ],
  plants: {
    patches: [
      // O vento de sempre leva para 285°: mata, urze e capim se deitam para lá.
      { kinds: 'pine', x: 30, z: 70, radius: 42, every: 38, lean: 285 },
      { kinds: { moorHeather: 5, heathGrass: 6 }, x: -20, z: 20, radius: 110, every: 5, lean: 285 },
      { kinds: 'kelp', x: 0, z: 0, radius: 200, every: 9 },
    ],
  },
  animals: [
    { kind: 'cormorant', x: -150, z: 20, radius: 30, count: 8 },
    { kind: 'seal', x: -160, z: -20, radius: 28, count: 6 },
    { kind: 'gull', x: 0, z: 0, radius: 60, count: 8 },
  ],
};

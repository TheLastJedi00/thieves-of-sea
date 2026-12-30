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
  // Um paredão ao sul, com a gruta marinha na parede do mar e a seca na de terra, e quatro dentes de pedra a noroeste.
  bluffs: [{ outline: [11, 12, 13, [-43, 112], [47, 112]], height: 26 }],
  channels: [{ path: [[24, 215, -3], [24, 175, -2.6]], width: 10 }],
  needles: [
    { x: -130.5, z: -117.5, radius: 3.6, height: 13, lean: 4, toward: 300 },
    { x: -119, z: -128.5, radius: 3.6, height: 17, lean: 5, toward: 60 },
    { x: -103, z: -150, radius: 3.4, height: 12 },
    { x: -112.5, z: -143, radius: 3, height: 9, lean: 6, toward: 200 },
  ],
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
    {
      // Marinha: boca de 8 m, 6 m acima da água, e praia de seixo no fim. A boca fica 3,4 m à frente da parede, onde o
      // canal já chegou ao fundo dele: dali para a costa, o terreno sobe.
      kind: 'grotto', id: 'gruta-do-mar', x: 24, z: 179.4, heading: 0,
      path: [
        { ahead: 0, half: 4, roof: 6, floor: -2.3 },
        { ahead: 10, half: 3.8, roof: 5.4, floor: -2.4 },
        { ahead: 19, side: -1, half: 4.6, roof: 5, floor: -1.6 },
        { ahead: 29, side: -2, half: 3.8, roof: 3.8, floor: 0.8 },
      ],
    },
    {
      // Seca: corredor e um salão, no pé da parede.
      kind: 'grotto', id: 'gruta', x: -18, z: 112, heading: 180,
      path: [
        { ahead: 0, half: 1.4, roof: 2.9 },
        { ahead: 9, half: 1.2, roof: 2.7 },
        { ahead: 14, side: 1, half: 3, roof: 3.7 },
        { ahead: 21, side: 3, half: 3.4, roof: 3.9 },
        { ahead: 24, side: 3, half: 2.2, roof: 3.2 },
      ],
    },
    {
      // Bergantim partido em dois: a proa entalada entre dois dentes de pedra, e a popa mais para fora.
      kind: 'wreck', id: 'proa', x: -124.5, z: -122.5, heading: 135, skyline: true,
      hull: { ship: 'brigantine', from: 0.52, to: 1, buried: 0.6, roll: 6, pitch: 11, wedged: true, deck: [0.72, 1], gaps: 2 },
      parts: [{ part: 'spar', at: [-6, 7], turn: 40, length: 8, radius: 0.24 }],
    },
    {
      kind: 'wreck', id: 'popa', x: -112, z: -151, heading: 60,
      hull: { ship: 'brigantine', from: 0, to: 0.45, buried: 0.8, roll: -18, pitch: -6, gaps: 2 },
    },
  ],
  finds: [
    { id: 'torre.1', kind: 'ruin', x: 70, z: -60, heading: 20 },
    { id: 'portal.1', kind: 'ruin', x: -30, z: 60, heading: 210 },
    { id: 'gruta.1', kind: 'grotto', x: -21, z: 132, y: 4.1, heading: 0 },
    { id: 'gruta-do-mar.1', kind: 'grotto', x: 22, z: 151, y: 0.8, heading: 180 },
    { id: 'sino.1', kind: 'landmark', x: 20, z: 17.5, heading: 180 },
  ],
  plants: {
    patches: [
      // O vento de sempre leva para 285°: mata, urze e capim se deitam para lá.
      { kinds: 'pine', x: 30, z: 66, radius: 40, every: 38, lean: 285 },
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

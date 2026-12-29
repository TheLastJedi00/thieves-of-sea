import type { Island, Point } from '../islands';

/**
 * Ilha com uma peça de cada kit, usada só nos testes e como exemplo de como escrevê-las: gruta seca no morro do
 * norte, com a trilha rebaixada até a boca, e marinha no morro do leste, aberta dos dois lados.
 */
export const PIECES_ISLE: Island = {
  id: 'ilha-das-pecas', name: 'Ilha das Peças', region: 'palms', kind: 'medium', x: 1000, z: -2000, radius: 180, height: 34,
  rise: 20, ground: 3, shoal: 45,
  coast: Array.from({ length: 28 }, (_, i): Point => {
    const bearing = (2 * Math.PI * i) / 28;
    const away = 172 + 8 * Math.cos(5 * bearing);
    return [Math.round(away * Math.sin(bearing)), Math.round(-away * Math.cos(bearing))];
  }),
  forms: [
    { kind: 'hill', x: -20, z: -70, radius: 85, height: 34 },
    { kind: 'plateau', x: 155, z: 10, radius: 48, across: 38, top: 0.6, height: 16 },
  ],
  channels: [
    { path: [[-20, 20, 3.4], [-20, -22, 3.4]], width: 7, bank: 2 },
    { path: [[210, 10, -3], [172, 10, -2.4]], width: 9 },
  ],
  trails: [{ path: [[-20, 60], [-20, -22]], width: 4 }],
  pieces: [
    {
      kind: 'grotto', id: 'gruta', x: -20, z: -22, heading: 0,
      path: [
        { ahead: 0, half: 1.3, roof: 2.9 },
        { ahead: 9, half: 1.2, roof: 2.7 },
        { ahead: 17, side: 5, half: 1.4, roof: 2.8 },
        { ahead: 22, side: 6, half: 4, roof: 4 },
        { ahead: 31, side: 5, half: 4.5, roof: 4.6 },
        { ahead: 36, side: 2, half: 1.8, roof: 3.1 },
      ],
    },
    {
      kind: 'grotto', id: 'gruta-do-mar', x: 173, z: 10, heading: 270,
      path: [
        { ahead: 0, half: 2.8, roof: 4.2, floor: -2.4 },
        { ahead: 14, half: 2.8, roof: 4, floor: -2.4 },
        { ahead: 22, side: 1, half: 4, roof: 4.4, floor: -1.6 },
        { ahead: 32, side: 2, half: 3.6, roof: 3.6, floor: 0.7 },
      ],
    },
    {
      // Templo pequeno, aberto para o sul: plataforma com escada, portal, muros quebrados, colunas e altar.
      kind: 'ruin', id: 'templo', x: -90, z: 60, heading: 0,
      parts: [
        { part: 'slab', at: [0, 0], width: 9, depth: 8, rise: 0.75 },
        { part: 'stairs', at: [0, 4.5], width: 3, rise: 0.75 },
        { part: 'portal', at: [0, 3], up: 0.75 },
        { part: 'wall', at: [-3, 3], up: 0.75, turn: 180, length: 2, height: 1.75, end: 0.75 },
        { part: 'wall', at: [-4, -0.5], up: 0.75, turn: 90, length: 6, height: 2.5, end: 0.5 },
        { part: 'wall', at: [0.5, -3.5], up: 0.75, turn: 180, length: 7, height: 1, end: 3 },
        { part: 'corner', at: [-4, -3.5], up: 0.75, height: 3.25 },
        { part: 'column', at: [-2, 0], up: 0.75, height: 3.5 },
        { part: 'column', at: [2, 0], up: 0.75, height: 1.75, broken: true },
        { part: 'altar', at: [0, -2.25], up: 0.75 },
        { part: 'fallen-column', at: [6.5, 1], turn: 90, length: 4.5 },
        { part: 'block', at: [6, 5], symbol: true },
        { part: 'wall', at: [-8, 2], length: 4, height: 1.5, end: 0.25 },
      ],
    },
    {
      kind: 'landmark', id: 'marco', x: 40, z: 90, heading: 180,
      parts: [
        { part: 'slab', at: [0, 0], width: 6, depth: 3, rise: 0.5 },
        { part: 'column', at: [-2, 0], up: 0.5, height: 5 },
        { part: 'column', at: [0, 0], up: 0.5, height: 6 },
        { part: 'column', at: [2, 0], up: 0.5, height: 5 },
      ],
    },
    {
      // Portal dentro da água rasa, com um muro baixo que sai dela.
      kind: 'ruin', id: 'portal-da-agua', x: -60, z: 172, heading: 200,
      parts: [
        { part: 'portal', at: [0, 0], height: 3 },
        { part: 'wall', at: [3.5, 0], length: 3, height: 2, end: 0.75 },
      ],
    },
    {
      // Proa da Chalupa meio enterrada, tombada, com um resto de convés.
      kind: 'wreck', id: 'chalupa', x: 60, z: 40, heading: 60,
      hull: { ship: 'sloop', from: 0.36, to: 1, buried: 1.5, roll: 14, pitch: 4, deck: [0.7, 1] },
      parts: [
        { part: 'spar', at: [-4, 1.5], turn: 60, length: 7 },
        { part: 'planks', at: [1, 6.5], turn: 25, width: 1.4, length: 2.4 },
        { part: 'crate', at: [-2.2, 6] },
        { part: 'crate', at: [3.6, 5], turn: 90 },
        { part: 'anchor', at: [3.8, -3], turn: 200 },
      ],
    },
    {
      // Meio casco emborcado, que serve de abrigo.
      kind: 'wreck', id: 'abrigo', x: 95, z: 70, heading: 130,
      hull: { ship: 'brigantine', from: 0.5, to: 0.97, buried: 0.6, roll: 176, gaps: 3 },
      parts: [{ part: 'crate', at: [0.4, -1] }],
    },
    {
      // Popa do Bergantim no fundo do baixio.
      kind: 'wreck', id: 'afundado', x: -190, z: 20, heading: 10,
      hull: { ship: 'brigantine', from: 0, to: 0.55, buried: 1.2, roll: -20, deck: [0.05, 0.3] },
      parts: [{ part: 'spar', at: [-6, -5], turn: 100, length: 8, radius: 0.24 }],
    },
  ],
};

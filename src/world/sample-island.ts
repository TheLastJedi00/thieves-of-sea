import type { Island, Point } from './islands';

/** Costa redonda, em sentido horário, com `radius` metros e uma enseada quadrada ao sul, de `bay` metros de meia largura. */
function roundCoast(radius: number, bay: number, depth: number): Point[] {
  const half = Math.asin(bay / radius);
  const arc = Array.from({ length: 17 }, (_, i): Point => {
    const bearing = Math.PI + half + ((2 * Math.PI - 2 * half) * i) / 16;
    return [radius * Math.sin(bearing), -radius * Math.cos(bearing)];
  });
  return [...arc, [bay, depth], [-bay, depth]];
}

/**
 * Posto de exemplo, usado só nos testes: tem tudo o que os dados de uma ilha aceitam. A baía ao sul dá na
 * esplanada; uma trilha sobe dali à colina, e uma lagoa funda fica a noroeste.
 */
export const SAMPLE: Island = {
  id: 'ilha-de-exemplo', name: 'Ilha de Exemplo', region: 'palms', kind: 'outpost', x: 1000, z: -2000, radius: 180, height: 30,
  rise: 25, ground: 2.5, shoal: 50,
  coast: roundCoast(180, 60, 50),
  forms: [
    { kind: 'hill', x: 20, z: -85, radius: 80, height: 30 },
    { kind: 'lagoon', x: -110, z: -40, radius: 35, top: 0.4, height: -2 },
  ],
  berth: { x: 0, z: 105, heading: 0 },
  plaza: { x: 0, z: 14, turn: 180, width: 64, depth: 40, height: 2.5 },
  channels: [
    { path: [[0, 105, -9]], width: 100 },
    { path: [[0, 105, -9], [0, 330, -9]], width: 50 },
    { path: [[-110, -40, -5]], width: 10, bank: 0.5 },
  ],
  trails: [{ path: [[0, 0], [20, -85]], width: 3 }],
  soils: [
    { kind: 'forest', x: 20, z: -85, radius: 60 },
    { kind: 'mud', x: -110, z: -40, radius: 45 },
  ],
  finds: [
    { id: 'praia.1', kind: 'beach', x: 90, z: 125, heading: 150 },
    { id: 'topo.1', kind: 'landmark', x: 20, z: -85, heading: 0 },
    { id: 'gruta.1', kind: 'grotto', x: 10, z: -60, y: 3, heading: 180 },
  ],
  digs: [[100, 60], [110, 20], [-100, 60], [-120, 40], [80, 100]],
  plants: {
    patches: [
      // Mata na colina: uma árvore a cada 60 m², com samambaias e arbustos embaixo.
      { kinds: 'tree', x: 20, z: -85, radius: 60, every: 60 },
      { kinds: { fern: 3, bush: 1 }, x: 20, z: -85, radius: 55, every: 14 },
      // Palmeiras em volta da ilha toda: na água, na trilha e na esplanada, nada nasce.
      { kinds: { palm: 3, uprightPalm: 1, bentPalm: 2 }, x: 0, z: 0, radius: 180, every: 260 },
      { kinds: { grass: 6, flowers: 1 }, x: 85, z: 30, radius: 45, every: 6 },
      { kinds: 'mangrove', x: -110, z: -40, radius: 45, every: 30 },
      { kinds: { boulder: 2, flatRock: 1, crag: 1 }, x: 150, z: -60, radius: 45, across: 25, every: 90 },
      { kinds: 'coral', x: 0, z: 0, radius: 215, every: 220 },
      { kinds: { burntGrass: 4, redFern: 2, heather: 2, succulent: 2, snag: 1, log: 1, windTree: 1, shards: 1, sulfur: 1, pumice: 1 }, x: -120, z: 60, radius: 34, every: 14, lean: 60 },
      // Vale do norte, com o vento de sempre para 285°, e algas na beira da laje.
      { kinds: { pine: 1, moorHeather: 5, heathGrass: 4 }, x: 85, z: 95, radius: 24, every: 7, lean: 285 },
      { kinds: 'kelp', x: 0, z: 0, radius: 215, every: 40 },
    ],
    // Cinco palmeiras em roda, inclinadas para fora.
    spots: [0, 72, 144, 216, 288].map((turn) => ({ kind: 'bentPalm', x: -100 + 5 * Math.sin((turn * Math.PI) / 180), z: 100 - 5 * Math.cos((turn * Math.PI) / 180), turn })),
  },
  animals: [
    { kind: 'gull', x: 60, z: 60, radius: 60, count: 12 },
    { kind: 'crab', x: 110, z: 90, radius: 45, count: 12 },
    { kind: 'pig', x: 90, z: 20, radius: 50, count: 6 },
    { kind: 'hen', x: 0, z: 14, radius: 18, count: 8 },
    { kind: 'fish', x: -200, z: 0, radius: 15, count: 8 },
    { kind: 'lizard', x: 120, z: 40, radius: 45, count: 6 },
    { kind: 'frigate', x: 20, z: -85, radius: 40, count: 3 },
    { kind: 'bat', x: 10, z: -10, radius: 1, count: 8, heading: 0 },
    { kind: 'fish', x: 190, z: 60, radius: 15, count: 8 },
    { kind: 'cormorant', x: 140, z: 20, radius: 30, count: 8 },
    { kind: 'seal', x: 130, z: 60, radius: 45, count: 6 },
  ],
};

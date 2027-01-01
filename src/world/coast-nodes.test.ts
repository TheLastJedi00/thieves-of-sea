import { describe, expect, it } from 'vitest';
import { SHELTER } from '../sea/waves';
import { landDistance } from './coast';
import { COAST_REACH, COAST_STEP, coastAwayAt, coastNodeAt, coastNodesOf } from './coast-nodes';
import { HARBORS } from './harbors';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';
import { SHORE_REACH } from './shore';
import { RELIEF } from './terrain';

/** A distância exata à costa, entre todas as ilhas. */
const exact = (x: number, z: number): number => Math.min(COAST_REACH, Math.max(0, Math.min(...ISLANDS.map((island) => -landDistance(island, x - island.x, z - island.z)))));

describe('abrigo das ilhas', () => {
  it('em volta das 82 ilhas, cada nó guarda a distância à costa mais próxima, em metros inteiros', () => {
    expect(ISLANDS.length).toBe(82);
    for (const { x, z, radius } of ISLANDS) {
      for (let k = 0; k < 60; k++) {
        const away = ((k * 37.7) % (radius + COAST_REACH + 40)) + 5;
        const [i, j] = [x + away * Math.sin(k * 2.399), z + away * Math.cos(k * 2.399)].map((v) => Math.round(v / COAST_STEP));
        expect(coastNodeAt(i, j)).toBe(Math.round(exact(i * COAST_STEP, j * COAST_STEP)));
      }
    }
  });

  it('entre os nós, erra pouco onde o mar muda, e vai do zero ao mar aberto em toda ilha', () => {
    let worst = 0;
    for (const { x, z, radius } of ISLANDS) {
      let [nearest, farthest] = [Infinity, 0];
      for (let k = 0; k < 120; k++) {
        const away = ((k * 23.3) % (radius + COAST_REACH + 60));
        const [px, pz] = [x + away * Math.sin(k * 2.399), z + away * Math.cos(k * 2.399)];
        const read = coastAwayAt(px, pz);
        const real = exact(px, pz);
        if (real > SHELTER[0] - 10 && real < SHELTER[1]) worst = Math.max(worst, Math.abs(read - real));
        [nearest, farthest] = [Math.min(nearest, read), Math.max(farthest, read)];
      }
      expect(nearest).toBeLessThan(COAST_STEP);
      expect(farthest).toBeGreaterThanOrEqual(SHELTER[1]);
    }
    expect(worst).toBeLessThan(5);
  });

  it('fora do mapa e longe das ilhas é tudo mar aberto', () => {
    for (const [x, z] of [[0, MAP_HALF], [-MAP_HALF - 300, 40], [60_000, -60_000], [0, 4900]]) expect(coastAwayAt(x, z)).toBe(COAST_REACH);
  });

  it('os navios atracam no abrigo, nos dez portos', () => {
    for (const { place } of HARBORS) expect(coastAwayAt(place.x, place.z)).toBeLessThanOrEqual(SHELTER[0]);
  });

  it('não depende de quem perguntou antes', () => {
    const [here, there] = [coastNodesOf(RELIEF), coastNodesOf(RELIEF)];
    const points = Array.from({ length: 300 }, (_, k): [number, number] => [ISLANDS[0].x + ((k * 13.7) % 600) - 300, ISLANDS[0].z + ((k * 31.1) % 600) - 300]);
    for (const [x, z] of points) there.coastAwayAt(x + 1024, z);
    expect(points.map(([x, z]) => there.coastAwayAt(x, z))).toEqual(points.map(([x, z]) => here.coastAwayAt(x, z)));
  });

  it('a espuma dos paredões continua com a distância fina, de 32 m', () => {
    expect(SHORE_REACH).toBe(32);
  });
});

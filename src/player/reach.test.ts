import { describe, expect, it } from 'vitest';
import type { ShipNav } from './nav';
import { reachable } from './reach';
import { TEST_SHIP, doorway, floor, room } from './test-ship';

const start = { x: 0, y: 0, z: 2 };

/** A suíte roda em paralelo: sozinhos, estes testes levam cerca de um terço disto. */
const SLOW = 20_000;

describe('reachable', () => {
  it('passa por vãos de 0,8 e 0,6 m, e não pelo de 0,45 m', () => {
    expect(reachable(doorway(0.8), start).has(3, 0, -3)).toBe(true);
    expect(reachable(doorway(0.6), start).has(3, 0, -3)).toBe(true);
    const closed = reachable(doorway(0.45), start);
    expect(closed.has(3, 0, -3)).toBe(false);
    expect(closed.has(3, 0, 3)).toBe(true);
  });

  it('chega a pé a todos os níveis do navio e volta', () => {
    const places = [
      [2, 0, 0],
      [2, -2.4, -4],
      [0, 0.2, 9],
      [2, 2.6, 9],
    ] as const;
    for (const [x, y, z] of places) {
      const reach = reachable(TEST_SHIP, { x, y, z });
      for (const [px, py, pz] of places) expect(reach.has(px, py, pz), `${[x, y, z]} -> ${[px, py, pz]}`).toBe(true);
    }
  }, SLOW);

  it('só alcança pela queda quando ela é permitida', () => {
    const nav: ShipNav = room({ floors: [floor('main', -5, 5, 0, 5), floor('castle', -5, 0, 2.5, 5)] });
    const above = { x: 0, y: 2.5, z: -3 };
    expect(reachable(nav, above).has(0, 0, 3)).toBe(false);
    expect(reachable(nav, above, 0.15, { allowFall: true }).has(0, 0, 3)).toBe(true);
    expect(reachable(nav, start, 0.15, { allowFall: true }).has(0, 2.5, -3)).toBe(false);
  });

  it('aponta por onde se cai para fora do navio', () => {
    const open: ShipNav = { ...room(), walls: [] };
    expect(reachable(open, start, 0.3, { allowFall: true }).leaks.length).toBeGreaterThan(0);
    expect(reachable(TEST_SHIP, start, 0.3, { allowFall: true }).leaks).toEqual([]);
  });

  it('percorre um navio do tamanho do Galeão em poucos segundos', () => {
    const nav: ShipNav = {
      ...room(),
      floors: [0, 2.2, 4.4, 6.6].map((y) => floor(`level_${y}`, -17, 17, y, 4.5)),
      ramps: [0, 2.2, 4.4].map((y, i) => ({ id: `stairs_${i}`, axis: 'z' as const, x0: -3 + 2 * i, x1: -2 + 2 * i, z0: 0, z1: 3, from: y, to: y + 2.2 })),
      walls: [],
    };
    const floors = nav.floors.map((f, i) => ({ ...f, holes: i > 0 ? [{ x0: -5 + 2 * i, x1: -4 + 2 * i, z0: 0, z1: 3 }] : [] }));
    const began = performance.now();
    const reach = reachable({ ...nav, floors }, { x: 0, y: 0, z: -5 });
    expect(reach.has(4, 6.6, 16)).toBe(true);
    expect(performance.now() - began).toBeLessThan(15000);
  }, SLOW);
});

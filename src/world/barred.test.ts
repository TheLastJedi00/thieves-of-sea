import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS, type NavSpace } from '../player/nav';
import { BARRED, barredProblems } from './barred';
import { JUT } from './cliffs';
import { CRAG_ISLE as ISLE } from './sample-crags';
import { leap, RUN_SPEED, stride, walkerAt } from './test-walker';

/** Um piso alto até x = 0 e outro, `drop` metros abaixo, dali em diante. */
const ledge = (drop: number): NavSpace => ({
  supportAt: (x, _, feet, step) => [0, -drop].filter((y, i) => (i === 1 || x <= 0) && y <= feet + step + 1e-4).map((y) => ({ kind: 'floor' as const, id: '', y }))[0] ?? null,
  ceilingAt: () => Infinity,
  resolve: (x, z) => ({ x, z, clear: true }),
  crosses: () => false,
});
const at = (x: number, y: number, z: number) => ({ x: ISLE.x + x, y, z: ISLE.z + z });
const rock = ISLE.bluffs![2];

describe('topos sem acesso', () => {
  it('as folgas passam do que se alcança correndo e saltando', () => {
    // A maior queda a que se sobrevive no chão.
    const space = ledge(9.7);
    let far = 0;
    for (let start = -1.5; start <= 0; start += 0.05) far = Math.max(far, leap(space, { x: start, y: 0, z: 0 }, Math.PI / 2, RUN_SPEED).x);
    expect(far).toBeGreaterThan(8.5);
    expect(far + PLAYER_RADIUS).toBeLessThan(BARRED.away);
    let walker = walkerAt(ledge(5), { x: -9, y: 0, z: 0 });
    let highest = 0;
    for (let i = 0; i < 60; i++) highest = Math.max(highest, (walker = stride(ledge(5), walker, { heading: Math.PI / 2, speed: 0, jump: i === 0 })).y);
    expect(highest + 0.3).toBeLessThan(BARRED.rise);
  });

  it('acusam quem chega ao topo, piso alto demais encostado e piso mais alto por perto', () => {
    const { height } = rock;
    expect(barredProblems(ISLE, [at(-121, height, 65)])).toEqual([expect.stringContaining('chega-se ao topo')]);
    // A parede do norte dele passa por z = 54,2 ali.
    const beside = 54.2 - JUT - 0.4;
    expect(barredProblems(ISLE, [at(-121, height - 1.5, beside)])).toEqual([expect.stringContaining('parede de só 1.5 m')]);
    expect(barredProblems(ISLE, [at(-121, height - 2.1, beside)])).toEqual([]);
    expect(barredProblems(ISLE, [at(-121, height + 5, 44)])).toEqual([expect.stringContaining('piso mais alto')]);
    expect(barredProblems(ISLE, [at(-121, height + 5, 38)])).toEqual([]);
  });

  it('valem para toda agulha, na altura e na inclinação dela', () => {
    const [needle] = ISLE.needles!;
    expect(barredProblems(ISLE, [at(needle.x, 3, needle.z)])).toEqual([]);
    expect(barredProblems(ISLE, [at(needle.x - 2, 44.5, needle.z + 5)])).toEqual([expect.stringContaining('agulha 1')]);
    expect(barredProblems({ ...ISLE, needles: undefined, bluffs: undefined, islets: undefined }, [at(0, 50, 0)])).toEqual([]);
  });
});

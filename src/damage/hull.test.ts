import { describe, expect, it } from 'vitest';
import { intact, strike, type ShipDamage } from './damage';
import { isSolidAt, slotsAround, slotsHit } from './hull';
import { HULLS, slotsOf } from './test-hulls';

describe.each(HULLS)('Do acerto à vaga: $name', ({ hull, shape }) => {
  const whole = intact(hull, 0);
  const opened = (holes: number[]): ShipDamage => strike(whole, { id: 'x', source: 'ball', t: 0, holes, masts: [], yards: [], helm: false, side: 1 }, hull);
  const on = (index: number, share: number) => {
    const { side, position: { z } } = hull.slots[index];
    return { x: side * 3, y: hull.deckAt(z) * share, z };
  };

  it('cada ponto abre a vaga mais próxima do bordo e da altura dele', () => {
    hull.slots.forEach(({ low }, i) => {
      expect(slotsHit(hull, whole, on(i, low ? 0.2 : 0.8))[0]).toBe(i);
      expect(hull.slots[slotsHit(hull, whole, on(i, 0.44))[0]].low).toBe(true);
      expect(hull.slots[slotsHit(hull, whole, on(i, 0.46))[0]].low).toBe(false);
    });
  });

  it('sem vaga na altura, abre a outra; sem nenhuma no bordo, só lascas', () => {
    const low = slotsOf(hull, true, 1);
    const first = slotsHit(hull, opened(low), on(low[0], 0.2))[0];
    expect(hull.slots[first]).toMatchObject({ side: 1, low: false });
    expect(slotsHit(hull, opened([...low, ...slotsOf(hull, false, 1)]), on(low[0], 0.2))).toEqual([]);
  });

  it('acima do convés e nas pontas, só lascas', () => {
    expect(slotsHit(hull, whole, on(0, 1.05))).toEqual([]);
    for (const z of [shape.z(0), shape.z(1)]) for (const x of [-0.5, 0, 0.5]) {
      expect(isSolidAt(hull, { x, z })).toBe(true);
      expect(slotsHit(hull, whole, { x, y: 0.3, z })).toEqual([]);
    }
    // Uma vaga já aberta não torna o casco maciço ali.
    expect(isSolidAt(hull, on(0, 0.2))).toBe(false);
  });

  it('dentro do navio, conta a distância até a vaga, dos dois bordos', () => {
    const { position } = hull.slots[0];
    expect(slotsAround(hull, whole, position, 0.1)).toEqual([0]);
    expect(slotsAround(hull, opened([0]), position, 0.1)).toEqual([]);
    expect(new Set(slotsAround(hull, whole, { ...position, x: 0 }, 99))).toEqual(new Set(hull.slots.keys()));
  });
});

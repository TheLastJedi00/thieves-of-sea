import { describe, expect, it } from 'vitest';
import { cook, EMPTY_STOVE, PAN_TIME, rest, roasting, takeOut } from '../items/galley';
import { FULL_DEPTH } from './balance';
import { bail, intact, levelAt, patch, strike, type ShipDamage } from './damage';
import { DOUSE_DEPTH, dousedAt, floodOf } from './flood';
import type { DamagedHull } from './hull';
import { HULLS, slotsOf } from './test-hulls';

const T = 31_400_000;
const holed = (hull: DamagedHull, slots: readonly number[], damage = intact(hull, T), t = T): ShipDamage =>
  strike(damage, { id: `teste:${t}`, source: 'ball', t, holes: slots, masts: [], yards: [], helm: false, side: 1 }, hull);

describe.each(HULLS.map(({ name, hull }) => [name, hull] as const))('Água a bordo: %s', (_name, hull) => {
  const [low] = slotsOf(hull, true);
  const [high] = slotsOf(hull, false);

  it('o calado e a altura da água seguem o nível', () => {
    const damage = holed(hull, [low]);
    const flood = floodOf(damage, hull, -0.5);
    expect(flood.surfaceAt(T)).toBe(-Infinity);
    expect(flood.draughtAt(T)).toBe(0);
    for (const t of [T + 5, T + 60, T + 1000]) {
      const level = levelAt(damage, hull, t);
      expect(flood.draughtAt(t)).toBeCloseTo(level * hull.sinkage, 9);
      expect(flood.surfaceAt(t)).toBeCloseTo(-0.5 + FULL_DEPTH * level, 9);
      expect(flood.shownAt(t)).toBeCloseTo(flood.surfaceAt(t), 9);
    }
    expect(flood.draughtAt(T + 1000)).toBeCloseTo(hull.sinkage, 9);
  });

  it('um balde a menos muda o navio aos poucos, mesmo com outro logo depois', () => {
    let damage = holed(hull, [low]);
    let flood = floodOf(damage, hull, 0);
    for (const t of [T + 60, T + 60.3, T + 60.4]) {
      const before = flood;
      damage = bail(damage, hull, 3, t);
      flood = floodOf(damage, hull, 0, before);
      expect(flood.draughtAt(t)).toBeCloseTo(before.draughtAt(t), 9);
      expect(flood.surfaceAt(t)).toBeLessThan(before.surfaceAt(t));
      for (let dt = 0; dt < 2; dt += 0.02) expect(Math.abs(flood.draughtAt(t + dt + 0.02) - flood.draughtAt(t + dt))).toBeLessThan(0.02);
    }
    expect(flood.shownAt(T + 62)).toBeCloseTo(flood.surfaceAt(T + 62), 9);
  });

  it('o fogão apaga no instante em que a água chega a 0,50 m, e não antes', () => {
    for (const slots of [[low], [high], [low, high]]) {
      const damage = holed(hull, slots);
      const at = dousedAt(damage, hull);
      expect(FULL_DEPTH * levelAt(damage, hull, at)).toBeCloseTo(DOUSE_DEPTH, 6);
    }
    expect(dousedAt(intact(hull, T), hull)).toBe(Infinity);
    const full = bail(intact(hull, T), hull, -hull.capacity, T + 3);
    expect(dousedAt(full, hull)).toBe(T + 3);
    expect(dousedAt(bail(full, hull, hull.capacity * 0.7, T + 9), hull)).toBe(Infinity);
  });

  it('a carne para de assar com o fogo apagado e continua quando ele reacende, sem laço', () => {
    let damage = holed(hull, [low]);
    const out = dousedAt(damage, hull);
    const start = out - 4;
    let stove = cook(EMPTY_STOVE, { kind: 'pork', cooked: 0 }, start - PAN_TIME)!;
    expect(roasting(stove, out - 1, out)!.cooked).toBeCloseTo(3, 6);
    expect(roasting(stove, out + 50, out)!.cooked).toBeCloseTo(4, 6);
    expect(takeOut(stove, out + 50, out)!.meat.cooked).toBeCloseTo(4, 6);
    // Fecha o furo com o fogo já apagado, esvazia 20 s depois e a deixa mais 3 s no forno.
    const change = (next: ShipDamage, t: number) => {
      stove = rest(stove, t, dousedAt(damage, hull));
      damage = next;
    };
    change(patch(damage, hull, low, out + 10), out + 10);
    expect(dousedAt(damage, hull)).toBe(out + 10);
    change(bail(damage, hull, 5, out + 30), out + 30);
    expect(dousedAt(damage, hull)).toBe(Infinity);
    expect(roasting(stove, out + 33, Infinity)!.cooked).toBeCloseTo(7, 6);
  });

  it('gravar o fogão a cada mudança não altera a carne que ainda sai da panela', () => {
    const stove = cook(EMPTY_STOVE, { kind: 'fish', cooked: 2 }, T)!;
    expect(rest(stove, T + 0.1, Infinity)).toEqual(stove);
    expect(roasting(rest(stove, T + 3, Infinity), T + 5)!.cooked).toBeCloseTo(roasting(stove, T + 5)!.cooked, 6);
    expect(rest(EMPTY_STOVE, T, 0)).toBe(EMPTY_STOVE);
  });
});

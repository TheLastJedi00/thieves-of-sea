import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { nextDawn, shownDay, steadyHour, type HourId } from '../atmosphere/day';
import { mixAt, steadySea } from '../sea/sea-state';
import type { SeaStateId } from '../sea/waves';
import { BEACON } from '../world/lighthouse';
import { Lighthouse } from './lighthouse';

const at = (hour: HourId, sea: SeaStateId) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));
const NOW = 24 * 60 * 21_500;
const off = (distance: number) => ({ x: BEACON!.x, y: 5, z: BEACON!.z + distance });
const lit = (groundAt = (): number => -10): Lighthouse => {
  const lighthouse = new Lighthouse(groundAt);
  lighthouse.litAt = NOW;
  return lighthouse;
};
/** Força da luz depois de um segundo no mesmo lugar. */
const strength = (lighthouse: Lighthouse, distance: number, a = at('night', 'coast'), t = NOW): number => {
  for (let i = 0; i < 60; i++) lighthouse.update(t, off(distance), a, 1 / 60);
  return lighthouse.beacons[0]?.sight ?? 0;
};

describe('luz do Farol do Norte', () => {
  it('começa apagada e, acesa, some ao amanhecer', () => {
    expect(strength(new Lighthouse(() => -10), 500)).toBe(0);
    expect(strength(lit(), 500)).toBeCloseTo(1, 5);
    expect(strength(lit(), 500, undefined, nextDawn(NOW))).toBe(0);
  });

  it('some aos 2.400 m, ou aos 1.050 m na Tempestade, e de dia não se vê', () => {
    expect(strength(lit(), 2300)).toBeGreaterThan(0);
    expect(strength(lit(), 2410)).toBe(0);
    expect(strength(lit(), 1000, at('night', 'storm'))).toBeGreaterThan(0);
    expect(strength(lit(), 1060, at('night', 'storm'))).toBe(0);
    expect(strength(lit(), 500, at('noon', 'coast'))).toBe(0);
  });

  it('pulsa, e um morro no caminho a apaga aos poucos', () => {
    expect(strength(lit(), 500, undefined, NOW + 2.5)).toBeCloseTo(0.6, 3);
    const hidden = lit(() => 100);
    hidden.update(NOW, off(500), at('night', 'coast'), 1 / 60);
    expect(hidden.beacons[0].sight).toBeGreaterThan(0.9);
    expect(strength(hidden, 500)).toBe(0);
  });
});

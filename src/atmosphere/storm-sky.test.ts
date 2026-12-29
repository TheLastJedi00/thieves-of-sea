import { describe, expect, it } from 'vitest';
import type { Storm } from '../climate/storms';
import { atmosphereAt } from './atmosphere';
import { steadyHour, shownDay, type HourId } from './day';
import { stormSkyAt } from './storm-sky';

const storm: Storm = { id: 7, x: 0, z: -2000, radius: 1000, strength: 1, heading: 0, speed: 3.7 };
const mixOf = (amount: number) => ({ coast: 1 - amount, open: 0, storm: amount });
const see = (hour: HourId, within: number) => {
  const day = shownDay(steadyHour(hour), 0);
  const weather = { mix: mixOf(within), ash: 0.4 };
  const base = atmosphereAt(day, weather.mix, 0, weather.ash);
  return { base, sky: stormSkyAt(base, { storms: [storm], eye: { x: 0, y: 5, z: 0 }, day, weather, border: 0, share: 1 }) };
};

describe('cores do paredão', () => {
  it.each(['morning', 'noon', 'sunset', 'night'] as const)('%s: é mais escuro que o céu de longe e igual a ele no meio da tempestade', (hour) => {
    const far = see(hour, 0);
    for (let i = 0; i < 3; i++) expect(far.sky.low[i]).toBeLessThan(far.base.horizon[i]);
    const inside = see(hour, 1);
    for (let i = 0; i < 3; i++) {
      expect(inside.sky.low[i]).toBeCloseTo(inside.base.horizon[i], 6);
      expect(inside.sky.high[i]).toBeCloseTo(inside.base.zenith[i], 6);
    }
    // No meio dela, a névoa já fecha tudo: nada a desenhar.
    expect(inside.sky.walls).toEqual([]);
  });

  it('entrar nela muda as cores aos poucos', () => {
    let last = see('noon', 0).sky.low[0];
    for (let within = 0.02; within <= 1; within += 0.02) {
      const now = see('noon', within).sky.low[0];
      expect(Math.abs(now - last)).toBeLessThan(0.02);
      last = now;
    }
  });
});

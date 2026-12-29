import { describe, expect, it } from 'vitest';
import { flashAt } from '../climate/lightning';
import type { Storm } from '../climate/storms';
import { atmosphereAt } from './atmosphere';
import { steadyHour, shownDay, type HourId } from './day';
import { stormSkyAt } from './storm-sky';

const storm: Storm = { id: 7, x: 0, z: -2000, radius: 1000, strength: 1, heading: 0, speed: 3.7 };
const mixOf = (amount: number) => ({ coast: 1 - amount, open: 0, storm: amount });
/** Instante sem clarão e outro no alto de um. */
const times = Array.from({ length: 2000 }, (_, i) => 1e6 + i * 0.02);
const DARK = times.find((t) => flashAt(7, t).strength === 0)!;
const BRIGHT = times.reduce((a, b) => (flashAt(7, b).strength > flashAt(7, a).strength ? b : a));

const see = (hour: HourId, within: number, t = DARK, share = 1) => {
  const day = shownDay(steadyHour(hour), t);
  const weather = { mix: mixOf(within), ash: 0.4 };
  const base = atmosphereAt(day, weather.mix, 0, weather.ash);
  return { base, ...stormSkyAt(base, { storms: [storm], t, eye: { x: 0, y: 5, z: 0 }, day, weather, border: 0, share }) };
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

describe('clarão no céu', () => {
  it('de longe acende só a nuvem; dentro dela, também o ar e o navio', () => {
    const [far, inside] = [see('night', 0, BRIGHT), see('night', 1, BRIGHT)];
    expect(far.sky.walls[0].flash.strength).toBeGreaterThan(0.6);
    expect(far.atmosphere).toEqual(far.base);
    expect(inside.atmosphere.horizon[0]).toBeGreaterThan(1.5 * inside.base.horizon[0]);
    expect(inside.atmosphere.ambientIntensity).toBeGreaterThan(inside.base.ambientIntensity);
    expect(see('night', 1).atmosphere).toEqual(inside.base);
  });
});

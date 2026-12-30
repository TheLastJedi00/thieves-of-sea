import { describe, expect, it } from 'vitest';
import { waterColorAt } from '../ocean/shallows';
import { mixAt, steadySea } from '../sea/sea-state';
import { SEA_STATES, type SeaMix, type SeaStateId } from '../sea/waves';
import { atmosphereAt, fogAt, luma, type Atmosphere } from './atmosphere';
import { HOURS, shownDay, steadyHour, type HourId } from './day';
import { DEEPEST_LIGHT, FAINTEST, lightAtDepth, underwater, underwaterReach } from './underwater';

const mixOf = (sea: SeaStateId): SeaMix => mixAt(steadySea(sea), 0);
const airAt = (hour: HourId, mix: SeaMix): Atmosphere => atmosphereAt(shownDay(steadyHour(hour), 0), mix);
/** Meio de cada mar do mapa. */
const PLACES = { middle: [0, 0], palms: [-2500, 1500], embers: [2500, 1500], crags: [0, -3000] } as const;
const COMBINATIONS = HOURS.flatMap(({ id: hour }) => SEA_STATES.flatMap(({ id: sea }) => Object.values(PLACES).map(([x, z]) => ({ hour, sea, x, z }))));
const numbers = (a: Atmosphere): number[] => Object.values(a).flatMap((v) => (typeof v === 'number' ? [v] : Object.values(v as Record<string, number>)));

describe('debaixo d\'água', () => {
  it('vê-se 25 m no Litoral, 18 m no Alto mar e 10 m na Tempestade', () => {
    for (const [sea, reach] of [['coast', 25], ['open', 18], ['storm', 10]] as const) {
      const mix = mixOf(sea);
      const a = underwater(airAt('noon', mix), { mix, color: [0, 0.3, 0.3] }, 2);
      expect(underwaterReach(mix)).toBeCloseTo(reach, 6);
      expect(a.visibility).toBeCloseTo(reach, 6);
      expect(fogAt(a, reach, -2, -2)).toBeGreaterThanOrEqual(0.98);
      expect(fogAt(a, reach / 5, -2, -2)).toBeLessThan(0.2);
      // Numa crista, o olho está acima do nível médio, e a névoa é a mesma.
      expect(fogAt(a, reach / 2, 4, 5)).toBeCloseTo(fogAt(a, reach / 2, -4, -5), 2);
    }
  });

  it('a luz cai com a profundidade, até 35% da de cima', () => {
    expect(lightAtDepth(-1)).toBe(1);
    expect(lightAtDepth(0)).toBe(1);
    for (let depth = 0; depth < 60; depth += 0.5) expect(lightAtDepth(depth + 0.5)).toBeLessThan(lightAtDepth(depth));
    expect(lightAtDepth(100)).toBeCloseTo(DEEPEST_LIGHT, 5);
    expect(DEEPEST_LIGHT).toBe(0.35);
  });

  it.each(COMBINATIONS)('$hour, $sea, em $x, $z: sem astros nem chuva, com a cor da água legível', ({ hour, sea, x, z }) => {
    const mix = mixOf(sea);
    const above = airAt(hour, mix);
    const color = waterColorAt(mix, x, z);
    for (const depth of [0, 3, 30]) {
      const a = underwater(above, { mix, color }, depth);
      for (const n of numbers(a)) expect(Number.isFinite(n) && n >= -1).toBe(true);
      expect([a.sunDisc, a.moonDisc, a.stars, a.rain, a.glowStrength]).toEqual([0, 0, 0, 0, 0]);
      expect(a.lightIntensity).toBeLessThanOrEqual(above.lightIntensity);
      expect(luma(a.horizon)).toBeGreaterThanOrEqual(FAINTEST);
      expect(luma(a.zenith)).toBeGreaterThan(luma(a.horizon));
      // Azul ou verde, nunca pardo.
      expect(a.horizon[0]).toBeLessThan(a.horizon[2]);
    }
  });

  it('muda sem saltos com a profundidade e com o mar', () => {
    const color = [0.03, 0.3, 0.35] as const;
    const at = (depth: number, storm: number): Atmosphere => {
      const mix = { coast: 1 - storm, open: 0, storm };
      return underwater(airAt('noon', mix), { mix, color }, depth);
    };
    for (let i = 0; i < 200; i++) {
      const [a, b] = [at(i / 10, i / 200), at((i + 1) / 10, (i + 1) / 200)];
      for (const key of ['lightIntensity', 'ambientIntensity'] as const) expect(Math.abs(a[key] - b[key])).toBeLessThan(0.06);
      for (const key of ['horizon', 'zenith', 'skyColor'] as const) a[key].forEach((c, k) => expect(Math.abs(c - b[key][k])).toBeLessThan(0.02));
      expect(Math.abs(a.visibility / b.visibility - 1)).toBeLessThan(0.02);
    }
  });

  it('a cor da água muda de um mar do mapa para o outro sem emenda', () => {
    const mix = mixOf('coast');
    const [palms, embers] = [waterColorAt(mix, ...PLACES.palms), waterColorAt(mix, ...PLACES.embers)];
    expect(luma(embers)).toBeLessThan(luma(palms));
    let last = waterColorAt(mix, -1500, 2000);
    for (let x = -1495; x <= 1500; x += 5) {
      const now = waterColorAt(mix, x, 2000);
      now.forEach((c, i) => expect(Math.abs(c - last[i])).toBeLessThan(0.02));
      last = now;
    }
  });
});

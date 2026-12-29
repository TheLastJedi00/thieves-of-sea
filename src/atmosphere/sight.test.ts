import { describe, expect, it } from 'vitest';
import { mixAt, steadySea } from '../sea/sea-state';
import { SEA_STATES, type SeaStateId } from '../sea/waves';
import { atmosphereAt, fogAt } from './atmosphere';
import { HOURS, changeHour, shownDay, steadyHour, type HourId } from './day';
import { hullSight, lightSight } from './sight';

const at = (hour: HourId, sea: SeaStateId) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));

describe('navio visto de longe', () => {
  it('à noite, o casco é inteiro até 80 m e some aos 160 m, em qualquer mar', () => {
    for (const { id } of SEA_STATES) {
      const a = at('night', id);
      expect(hullSight(a, 80)).toBe(1);
      expect(hullSight(a, 120)).toBeCloseTo(0.5, 2);
      for (const d of [160, 250, 400, 2000]) expect(hullSight(a, d)).toBe(0);
    }
  });

  it('de dia, o casco aparece inteiro enquanto a névoa deixar', () => {
    for (const { id } of HOURS.filter((h) => h.id !== 'night')) {
      expect(hullSight(at(id, 'coast'), 400)).toBe(1);
      expect(hullSight(at(id, 'storm'), 60)).toBe(1);
      expect(hullSight(at(id, 'storm'), 250)).toBe(0);
    }
  });

  it('de dia, com tempo limpo, o casco é inteiro até 1.800 m e some aos 2.400 m', () => {
    for (const { id } of HOURS.filter((h) => h.id !== 'night')) {
      for (const sea of ['coast', 'open'] as const) {
        expect(hullSight(at(id, sea), 1800)).toBe(1);
        expect(hullSight(at(id, sea), 2100)).toBeCloseTo(0.5, 2);
        expect(hullSight(at(id, sea), 2400)).toBe(0);
      }
    }
  });

  it('com névoa a caminho, o casco sai antes, já encoberto', () => {
    const hazy = atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 0.5, open: 0, storm: 0.5 });
    const gone = hazy.fogEnd + 50;
    expect(gone).toBeLessThan(1800);
    expect(hullSight(hazy, gone)).toBe(0);
    for (let d = 100; d < 2400; d += 20) if (hullSight(hazy, d) === 0) expect(fogAt(hazy, d - 40, 5, 40)).toBe(1);
  });

  it('as luzes chegam a 800 m à noite e a 350 m na Tempestade', () => {
    for (const sea of ['coast', 'open'] as const) {
      expect(lightSight(at('night', sea), 400)).toBe(1);
      expect(lightSight(at('night', sea), 780)).toBeGreaterThan(0);
      expect(lightSight(at('night', sea), 800)).toBe(0);
      expect(lightSight(at('noon', sea), 100)).toBe(0);
    }
    for (const { id } of HOURS) {
      expect(lightSight(at(id, 'storm'), 250)).toBeGreaterThan(0.4);
      expect(lightSight(at(id, 'storm'), 340)).toBeGreaterThan(0);
      expect(lightSight(at(id, 'storm'), 350)).toBe(0);
    }
  });

  it('nada salta com a distância nem com a chegada da noite', () => {
    const day = changeHour(steadyHour('sunset'), 'night', 0);
    for (const sight of [hullSight, lightSight]) {
      for (const hour of ['noon', 'night'] as const) {
        const a = at(hour, 'coast');
        for (let d = 0; d < 2500; d += 1) expect(Math.abs(sight(a, d + 1) - sight(a, d))).toBeLessThan(0.03);
      }
      for (let t = 0; t < 9; t += 0.02) {
        for (const distance of [150, 2100]) {
          const [a, b] = [t, t + 0.02].map((x) => sight(atmosphereAt(shownDay(day, x), mixAt(steadySea('coast'), 0)), distance));
          expect(Math.abs(a - b)).toBeLessThan(0.02);
        }
      }
    }
  });
});

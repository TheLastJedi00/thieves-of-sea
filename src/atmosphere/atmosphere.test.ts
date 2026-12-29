import { describe, expect, it } from 'vitest';
import { changeSea, mixAt, steadySea } from '../sea/sea-state';
import { SEA_STATES } from '../sea/waves';
import { atmosphereAt, fogAt, type Atmosphere } from './atmosphere';
import { HOURS, changeHour, shownDay, steadyHour } from './day';

const at = (hour: (typeof HOURS)[number]['id'], sea: (typeof SEA_STATES)[number]['id']) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0));
const COMBINATIONS = HOURS.flatMap((h) => SEA_STATES.map((s) => [h.id, s.id] as const));
const numbers = (a: Atmosphere): number[] => Object.values(a).flatMap((v) => (typeof v === 'number' ? [v] : typeof v === 'string' ? [] : Object.values(v as Record<string, number>)));
const luma = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('atmosfera', () => {
  it.each(COMBINATIONS)('%s com %s tem valores válidos', (hour, sea) => {
    const a = at(hour, sea);
    for (const n of numbers(a)) expect(Number.isFinite(n)).toBe(true);
    for (const color of [a.lightColor, a.skyColor, a.groundColor, a.zenith, a.horizon, a.glow]) for (const c of color) expect(c).toBeGreaterThanOrEqual(0);
    expect(a.lightIntensity).toBeGreaterThan(0);
    expect(a.ambientIntensity).toBeGreaterThan(0.3); // sempre dá para enxergar
    expect(a.fogEnd).toBeLessThanOrEqual(5200); // antes da borda da malha do mar
    expect(a.fogEnd).toBeGreaterThan(a.fogStart);
  });

  it('muda sem saltos com hora e mar trocando juntos, inclusive interrompidos', () => {
    const day = changeHour(changeHour(steadyHour('sunset'), 'night', -5), 'morning', 0);
    const sea = changeSea(steadySea('storm'), 'coast', 1);
    let previous: Atmosphere | null = null;
    for (let t = 0; t <= 10; t += 0.02) {
      const now = atmosphereAt(shownDay(day, t), mixAt(sea, t));
      if (previous) {
        for (const key of ['lightIntensity', 'ambientIntensity', 'sunDisc', 'moonDisc', 'stars', 'glowStrength', 'rain'] as const) expect(Math.abs(now[key] - previous[key])).toBeLessThan(0.04);
        for (const key of ['lightColor', 'zenith', 'horizon', 'skyColor'] as const) now[key].forEach((c, i) => expect(Math.abs(c - previous![key][i])).toBeLessThan(0.02));
        expect(Math.abs(now.fogEnd / previous.fogEnd - 1)).toBeLessThan(0.02);
      }
      previous = now;
    }
  });

  it('na Tempestade, fecha a névoa, encobre o astro e chove', () => {
    for (const { id } of HOURS) {
      const storm = at(id, 'storm');
      const calm = at(id, 'coast');
      expect(fogAt(storm, 180, 1.7)).toBeGreaterThan(0.97);
      expect(fogAt(storm, 60, 1.7)).toBeLessThan(0.5); // o navio ainda aparece em órbita
      expect(storm.lightIntensity).toBeLessThanOrEqual(0.25 * calm.lightIntensity + 1e-9);
      expect(storm.sunDisc + storm.moonDisc + storm.stars).toBe(0);
      expect([storm.rain, calm.rain]).toEqual([1, 0]);
    }
  });

  it('cobre o fim do mar por completo, mesmo com a câmera alta', () => {
    for (const [hour, sea] of COMBINATIONS) for (const y of [2, 60]) expect(fogAt(at(hour, sea), 5200, y)).toBe(1);
  });

  it('a névoa cresce com a distância e é mais rala no alto', () => {
    const a = at('noon', 'coast');
    for (let d = 10; d < 5200; d += 10) expect(fogAt(a, d + 10, 2)).toBeGreaterThanOrEqual(fogAt(a, d, 2));
    expect(fogAt(a, 1500, 2, 40)).toBeLessThan(fogAt(a, 1500, 2, 0));
  });

  it('a noite é escura e azulada, com lua e estrelas', () => {
    const [night, noon] = [at('night', 'coast'), at('noon', 'coast')];
    expect(luma(night.horizon)).toBeLessThan(luma(noon.horizon) * 0.3);
    expect(night.skyColor[2]).toBeGreaterThan(night.skyColor[0]);
    expect([night.moonDisc, night.sunDisc, night.stars, night.night]).toEqual([1, 0, 1, 1]);
    expect([noon.moonDisc, noon.stars, noon.night]).toEqual([0, 0, 0]);
  });

  describe('nas Águas Negras', () => {
    const beyond = (hour: (typeof HOURS)[number]['id'], sea: (typeof SEA_STATES)[number]['id'], border: number) => atmosphereAt(shownDay(steadyHour(hour), 0), mixAt(steadySea(sea), 0), border);

    it.each(COMBINATIONS)('%s com %s escurece e fecha a névoa, sem esconder o navio', (hour, sea) => {
      const [inside, out] = [at(hour, sea), beyond(hour, sea, 1)];
      expect(beyond(hour, sea, 0)).toEqual(inside);
      for (const n of numbers(out)) expect(Number.isFinite(n)).toBe(true);
      expect(luma(out.horizon)).toBeLessThan(luma(inside.horizon) * 0.4);
      expect(out.lightIntensity).toBeLessThan(inside.lightIntensity * 0.5);
      expect(out.ambientIntensity).toBeGreaterThan(0.3);
      expect(out.sunDisc + out.moonDisc + out.stars + out.glowStrength).toBe(0);
      expect(out.fogEnd).toBeGreaterThan(out.fogStart);
      for (let d = 20; d <= 5200; d += 20) expect(fogAt(out, d, 4)).toBeGreaterThanOrEqual(fogAt(inside, d, 4));
      expect(fogAt(out, 160, 4)).toBe(1);
      expect(fogAt(out, 40, 4)).toBeLessThan(0.5);
    });

    it.each(COMBINATIONS)('%s com %s muda sem saltos ao longo da faixa', (hour, sea) => {
      for (let b = 0; b < 1; b += 0.01) {
        const [a, c] = [beyond(hour, sea, b), beyond(hour, sea, b + 0.01)];
        expect(c.fogEnd).toBeLessThanOrEqual(a.fogEnd);
        expect(c.fogEnd / a.fogEnd).toBeGreaterThan(0.96);
        expect(Math.abs(c.lightIntensity - a.lightIntensity)).toBeLessThan(0.04);
        a.horizon.forEach((v, i) => expect(Math.abs(c.horizon[i] - v)).toBeLessThan(0.02));
      }
    });
  });
});

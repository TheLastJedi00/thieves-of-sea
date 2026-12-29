import { describe, expect, it } from 'vitest';
import type { SeaMix } from '../sea/waves';
import { ISLANDS, type IslandKind } from '../world/islands';
import { atmosphereAt, fogAt } from './atmosphere';
import { HOURS, changeHour, dayAt, shownDay, steadyHour, type HourId } from './day';
import { BLACK_WATERS_VISIBILITY, fogOf, visibilityAt } from './visibility';

const day = (hour: HourId) => shownDay(steadyHour(hour), 0);
const mixOf = (open: number, storm = 0): SeaMix => ({ coast: 1 - open - storm, open, storm });
const at = (hour: HourId, open: number, storm = 0, ash = 0) => visibilityAt({ mix: mixOf(open, storm), ash }, day(hour));

/** Alto mar e cinza de cada mar nas pontas da faixa de clima típico. */
const SEAS = {
  palms: [[0.1, 0], [0.3, 0]],
  middle: [[0.4, 0], [0.6, 0]],
  embers: [[0.5, 0.6], [0.8, 1]],
  crags: [[0.8, 0], [1, 0]],
} as const;

describe('alcance da visão', () => {
  it('segue a tabela de climas e horas', () => {
    expect([at('noon', 0), at('noon', 1)]).toEqual([expect.closeTo(5000), expect.closeTo(4500)]);
    const factors = { noon: 1, sunset: 0.9, morning: 0.85, night: 0.65 };
    for (const { id } of HOURS) {
      expect(at(id, 0), id).toBeCloseTo(5000 * factors[id]);
      expect(at(id, 0, 0, 1), id).toBeCloseTo(5000 * factors[id] * 0.85);
    }
  });

  it('na Tempestade, fecha a 180 m em qualquer hora, com ou sem cinza', () => {
    for (const { id } of HOURS) for (const ash of [0, 1]) expect(at(id, 0, 1, ash)).toBeCloseTo(180);
  });

  it('a meia força, a borda da tempestade deixa ver cerca de 900 m', () => {
    expect(at('noon', 0.5, 0.5)).toBeCloseTo(900, 0);
  });

  it('cai até 150 m nas Águas Negras, sem saltos e nunca aumentando', () => {
    for (const { id } of HOURS) {
      for (const storm of [0, 1]) {
        const beyond = (border: number) => visibilityAt({ mix: mixOf(0, storm), ash: 0 }, day(id), border);
        expect(beyond(0)).toBeCloseTo(at(id, 0, storm));
        expect(beyond(1)).toBeCloseTo(BLACK_WATERS_VISIBILITY);
        for (let b = 0; b < 1; b += 0.01) {
          expect(beyond(b + 0.01)).toBeLessThanOrEqual(beyond(b));
          expect(beyond(b + 0.01) / beyond(b)).toBeGreaterThan(0.96);
        }
      }
    }
  });

  it('muda sem saltos com o dia correndo e na entrada de uma tempestade', () => {
    const close = (a: number, b: number) => expect(Math.abs(a / b - 1)).toBeLessThan(0.01);
    for (let t = 0; t < 1440; t += 0.25) close(visibilityAt({ mix: mixOf(0.4), ash: 0 }, dayAt(t)), visibilityAt({ mix: mixOf(0.4), ash: 0 }, dayAt(t + 0.25)));
    for (let s = 0; s < 1; s += 0.002) close(at('noon', 1 - s, s), at('noon', 1 - s - 0.002, s + 0.002));
    const chosen = changeHour(steadyHour('noon'), 'night', 0);
    for (let t = 0; t < 9; t += 0.02) close(visibilityAt({ mix: mixOf(0), ash: 0 }, shownDay(chosen, t)), visibilityAt({ mix: mixOf(0), ash: 0 }, shownDay(chosen, t + 0.02)));
  });

  // Vale a meia altura da ilha mais baixa do tipo em cada mar.
  it.each(Object.entries(SEAS))('%s: sobra pelo menos 0,2 da cor de uma ilha grande a 2 km e de uma pequena a 1 km', (region, range) => {
    const middle = (kind: IslandKind, otherwise: number) => Math.min(...ISLANDS.filter((i) => i.region === region && i.kind === kind).map((i) => i.height / 2), otherwise);
    for (const { id } of HOURS) {
      for (const [open, ash] of range) {
        const fog = { ...atmosphereAt(day(id), mixOf(open)), ...fogOf(visibilityAt({ mix: mixOf(open), ash }, day(id))) };
        expect(1 - fogAt(fog, 2000, 5, middle('large', 60)), id).toBeGreaterThan(id === 'night' ? 0.2 : 0.4);
        expect(1 - fogAt(fog, 1000, 5, middle('small', 5)), id).toBeGreaterThan(id === 'night' ? 0.55 : 0.7);
      }
    }
  });

  it('a atmosfera traz o alcance, e a névoa rente à água chega a 98% nele', () => {
    for (const { id } of HOURS) {
      for (const [open, storm, border] of [[0, 0, 0], [1, 0, 0], [0.5, 0.5, 0], [0, 1, 0], [0, 0, 1], [0.3, 0.2, 0.5]]) {
        const a = atmosphereAt(day(id), mixOf(open, storm), border);
        expect(a.visibility).toBeCloseTo(visibilityAt({ mix: mixOf(open, storm), ash: 0 }, day(id), border));
        expect(fogAt(a, a.visibility, 0)).toBeGreaterThan(0.98);
        expect(fogAt(a, 0.7 * a.visibility, 0)).toBeLessThan(0.98);
        expect(fogAt(a, a.fogEnd, 40, 80)).toBe(1);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import type { SeaMix } from '../sea/waves';
import { landDistance } from '../world/coast';
import { ISLANDS } from '../world/islands';
import { atmosphereAt, fogAt } from './atmosphere';
import { HOURS, changeHour, dayAt, shownDay, steadyHour, type HourId } from './day';
import { BLACK_WATERS_VISIBILITY, fogOf, LEAST_CLEAR, visibilityAt } from './visibility';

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
  it('cada mar tem o seu ar ao meio-dia, e a hora o fecha sem passar do piso', () => {
    const NOON = { palms: 1800, middle: 1600, crags: 1400, embers: 1200 };
    for (const [region, range] of Object.entries(SEAS) as [keyof typeof SEAS, (typeof SEAS)[keyof typeof SEAS]][]) {
      const [[lowOpen, lowAsh], [highOpen, highAsh]] = range;
      const middle = [(lowOpen + highOpen) / 2, (lowAsh + highAsh) / 2];
      expect(at('noon', middle[0], 0, middle[1]) / NOON[region], region).toBeCloseTo(1, 1);
      for (const [open, ash] of range) for (const { id } of HOURS) {
        expect(at(id, open, 0, ash), `${region} ${id}`).toBeGreaterThanOrEqual(LEAST_CLEAR - 1e-6);
        expect(at(id, open, 0, ash), `${region} ${id}`).toBeLessThanOrEqual(at('noon', open, 0, ash) + 1e-6);
      }
    }
  });

  // Nos últimos 100 m antes das Águas Negras, a mais próxima chega a 1.140 m.
  it('de todo ponto do mar há uma ilha dentro do piso, a qualquer hora', () => {
    for (let x = -4800; x <= 4800; x += 100) for (let z = -4800; z <= 4800; z += 100) {
      const close = ISLANDS.filter((i) => Math.hypot(i.x - x, i.z - z) - i.radius - 400 < LEAST_CLEAR);
      expect(close.some((i) => Math.hypot(i.x - x, i.z - z) < 100 || -landDistance(i, x - i.x, z - i.z) < LEAST_CLEAR), `${x}, ${z}`).toBe(true);
    }
  });

  it('no Mar do Meio, ao meio-dia: ilha legível até 900 m, silhueta até 1.500 m e nada além de 1.600', () => {
    const fog = { ...atmosphereAt(day('noon'), mixOf(0.5)), ...fogOf(1600) };
    const left = (distance: number, y: number) => 1 - fogAt(fog, distance, 5, y);
    expect(left(500, 20)).toBeGreaterThan(0.85);
    expect(left(900, 20)).toBeGreaterThan(0.6);
    expect(left(1200, 20)).toBeGreaterThan(0.2);
    expect(left(1500, 20)).toBeGreaterThan(0.02);
    expect(left(1500, 20)).toBeLessThan(0.1);
    expect(left(1600, 200)).toBe(0);
    expect(at('noon', 0.5)).toBeCloseTo(1616, -1);
  });

  it('na Tempestade, fecha a 180 m em qualquer hora, com ou sem cinza', () => {
    for (const { id } of HOURS) for (const ash of [0, 1]) expect(at(id, 0, 1, ash)).toBeCloseTo(180);
  });

  it('a meia força, a borda da tempestade deixa ver cerca de 540 m', () => {
    expect(at('noon', 0.25, 0.5)).toBeCloseTo(540, -1);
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

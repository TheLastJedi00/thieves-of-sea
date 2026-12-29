import { describe, expect, it } from 'vitest';
import { REGIONS, type RegionId } from '../world/map';
import { prevailingWind } from './seas';

const IDS = Object.keys(REGIONS) as RegionId[];
const MINUTE = 60;
/** O relógio conta de 1/1/2026: em uso, passa de dezenas de milhões de segundos. */
const NOW = 31_000_000;
const degrees = (radians: number): number => (radians * 180) / Math.PI;

/** Valor a cada minuto, por 40 h. */
const series = (value: (t: number) => number): number[] => Array.from({ length: 2400 }, (_, i) => value(NOW + i * MINUTE));

describe('vento de cada mar', () => {
  it.each([
    ['middle', 210, 25],
    ['palms', 255, 25],
    ['embers', 180, 30],
    ['crags', 285, 30],
  ] as const)('%s: gira em volta de %i°, até %i° para cada lado', (id, base, sway) => {
    const headings = series((t) => degrees(prevailingWind(id, t)));
    expect(headings.reduce((a, b) => a + b) / headings.length).toBeCloseTo(base, 0);
    for (const [extreme, sign] of [[Math.max(...headings), 1], [Math.min(...headings), -1]]) {
      expect(sign * (extreme - base)).toBeLessThanOrEqual(sway);
      expect(sign * (extreme - base)).toBeGreaterThan(0.9 * sway);
    }
  });

  it('gira cerca de 2,8° por minuto, e nunca mais de 7,5°', () => {
    const turns = IDS.map((id) => series((t) => degrees(Math.abs(prevailingWind(id, t + MINUTE) - prevailingWind(id, t)))));
    for (const turn of turns) expect(Math.max(...turn)).toBeLessThanOrEqual(7.5);
    const all = turns.flat();
    const mean = all.reduce((a, b) => a + b) / all.length;
    expect(mean).toBeGreaterThan(2.5);
    expect(mean).toBeLessThan(3.1);
  });

  it('não salta de um quadro para o outro', () => {
    for (const id of IDS) {
      // Atravessa a virada de todos os períodos.
      for (let i = 0; i < 45 * 60; i++) {
        const t = NOW + i;
        expect(Math.abs(degrees(prevailingWind(id, t + 1 / 60) - prevailingWind(id, t)))).toBeLessThan(0.0025);
      }
    }
  });
});

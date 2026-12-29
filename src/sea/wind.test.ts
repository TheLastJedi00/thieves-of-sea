import { describe, expect, it } from 'vitest';
import { weatherAt, windAt } from '../climate/climate';
import { fullnessLabel, fullnessOf, trimOf, yieldOf, type SailCut } from './sail-trim';
import { relativeWind, fixedWindAt, velocityTo, windHeading, windStrength, wrapAngle } from './wind';

const deg = (d: number): number => (d * Math.PI) / 180;
const CUTS: [SailCut, number][] = [['square', deg(45)], ['gaff', deg(60)], ['lateen', deg(50)]];

describe('vento', () => {
  it('o vento fixo, que a fumaça ainda segue, vai para 210°', () => {
    expect(wrapAngle(windHeading(fixedWindAt(300, -80)) - deg(210))).toBeCloseTo(0, 9);
  });

  it('o que o vento leva anda no rumo dele', () => {
    for (const [x, z, t] of [[0, 0, 0], [3464, 2000, 31_000_000]]) {
      const { dirX, dirZ } = windAt(x, z, t);
      const v = velocityTo(weatherAt(x, z, t).heading, 5);
      expect([v.x, v.z]).toEqual([expect.closeTo(5 * dirX, 9), expect.closeTo(5 * dirZ, 9)]);
    }
  });

  it('em relação à proa, é o do lugar e do instante: 0 de popa, positivo para estibordo', () => {
    const now = 31_000_000;
    for (const [x, z] of [[0, 0], [3464, 2000], [-4900, -4900]]) {
      for (const t of [now, now + 600]) {
        const to = weatherAt(x, z, t).heading;
        expect(relativeWind({ x, z, heading: to - deg(30) }, t)).toBeCloseTo(deg(30));
        expect(relativeWind({ x, z, heading: to + deg(150) }, t)).toBeCloseTo(deg(-150));
        expect(relativeWind({ x, z, heading: windHeading(windAt(x, z, t)) + 6 * Math.PI }, t)).toBeCloseTo(0);
      }
    }
    expect(wrapAngle(-Math.PI)).toBe(Math.PI);
  });

  it('é mais forte quanto pior o mar', () => {
    const [coast, open, storm] = [windStrength({ coast: 1, open: 0, storm: 0 }), windStrength({ coast: 0, open: 1, storm: 0 }), windStrength({ coast: 0, open: 0, storm: 1 })];
    expect(coast).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(coast);
    expect(storm).toBeGreaterThan(open);
  });
});

describe('orientação das velas', () => {
  it('o rendimento segue a tabela', () => {
    for (const d of [0, 3, 5]) expect(yieldOf(deg(d))).toBe(1.1);
    for (const d of [6, 10, 15]) expect(yieldOf(deg(d))).toBeCloseTo(1);
    expect(yieldOf(deg(37.5))).toBeCloseTo(0.675);
    for (const d of [60, 90, 180]) expect(yieldOf(deg(d))).toBeCloseTo(0.35);
  });

  it.each(CUTS)('%s: no ângulo ideal, enche com vento de popa até o limite dela', (cut, swing) => {
    const best = (wind: number) => yieldOf(trimOf(cut, swing, trimOf(cut, swing, 0, wind).ideal, wind).deviation);
    for (let w = 0; w <= (cut === 'square' ? 50 : 135); w += 5) expect(best(deg(w)), `${w}°`).toBe(1.1);
    expect(best(Math.PI)).toBeCloseTo(0.35);
    expect(best(deg(90))).toBeCloseTo(cut === 'square' ? 0.567 : 1.1, 2);
  });

  it('a redonda se vira para onde o vento vai; as outras abrem para sotavento', () => {
    expect(trimOf('square', deg(45), 0, deg(30)).ideal).toBeCloseTo(deg(30));
    expect(trimOf('square', deg(45), 0, deg(120)).ideal).toBeCloseTo(deg(45));
    expect(trimOf('gaff', deg(60), 0, 0).ideal).toBeCloseTo(deg(60));
    expect(trimOf('gaff', deg(60), 0, deg(-135)).ideal).toBeCloseTo(deg(-10));
  });

  it.each(CUTS)('%s: os bordos são simétricos, e nada salta quando o vento ou a vela viram', (cut, swing) => {
    const deviation = (angle: number, wind: number) => trimOf(cut, swing, angle, wind).deviation;
    for (let a = -swing; a <= swing + 1e-9; a += swing / 6) {
      for (let w = -180; w < 180; w++) {
        const here = deviation(a, deg(w));
        expect(deviation(-a, deg(-w))).toBeCloseTo(here, 9);
        const next = deviation(a, wrapAngle(deg(w + 1)));
        expect(Math.abs(fullnessOf(next) - fullnessOf(here)), `vela ${a}, vento ${w}`).toBeLessThan(0.09);
      }
    }
  });

  it('a aparência é contínua e acompanha o rendimento', () => {
    let last = Infinity;
    for (let d = 0; d <= 90; d++) {
      const full = fullnessOf(deg(d));
      expect(full).toBeLessThanOrEqual(last);
      if (d > 0) expect(last - full).toBeLessThan(0.05);
      last = full;
    }
    expect([0, 10, 30, 80].map((d) => fullnessLabel(deg(d)))).toEqual(['inflada', 'cheia', 'murchando', 'murcha']);
  });
});

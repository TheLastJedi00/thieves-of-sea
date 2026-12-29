import { describe, expect, it } from 'vitest';
import { JUT } from './cliffs';
import { ISLANDS } from './islands';
import { STRATA_COUNT, strataAt, strataBetween } from './strata';

const TILT = Math.tan((6 * Math.PI) / 180);

describe('camadas de rocha', () => {
  it('são 12, de espessuras diferentes, de 2 a 9 m, em três tons e com até 1,5 m de saliência', () => {
    const stack = strataBetween(0, 0, strataAt(0, 0, 0).y0, 61.1);
    expect(stack).toHaveLength(STRATA_COUNT);
    const thickness = stack.map(({ y0, y1 }) => Number((y1 - y0).toFixed(3)));
    expect(new Set(thickness).size).toBe(12);
    expect([Math.min(...thickness), Math.max(...thickness)]).toEqual([2, 9]);
    expect(new Set(stack.map(({ tone }) => tone)).size).toBe(3);
    expect(Math.min(...stack.map(({ jut }) => jut))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...stack.map(({ jut }) => jut))).toBe(JUT);
    // Duas vizinhas nunca saem igual: há sempre uma quebra na face.
    stack.forEach(({ jut }, i) => expect(Math.abs(jut - stack[(i + 1) % 12].jut)).toBeGreaterThan(0.09));
  });

  it('descem 6° para nordeste, e a mesma camada segue de uma ilha a outra', () => {
    const crags = ISLANDS.filter(({ region }) => region === 'crags');
    for (const from of crags) {
      const start = strataAt(from.x, 20, from.z);
      for (const to of crags) {
        const northeast = (to.x - from.x - (to.z - from.z)) / Math.SQRT2;
        const there = strataAt(to.x, (start.y0 + start.y1) / 2 - TILT * northeast, to.z);
        expect(there.index).toBe(start.index);
        expect(there.y0).toBeCloseTo(start.y0 - TILT * northeast, 6);
      }
    }
  });

  it('não têm fresta: cada uma começa onde a outra acaba', () => {
    const rows = strataBetween(1900, -3600, -6, 140);
    expect(rows[0].y0).toBe(-6);
    expect(rows[rows.length - 1].y1).toBe(140);
    rows.slice(1).forEach((row, i) => {
      expect(row.y0).toBe(rows[i].y1);
      expect(row.index).toBe(rows[i].index + 1);
    });
    for (let y = -10; y < 150; y += 0.37) {
      const { y0, y1 } = strataAt(1900, y, -3600);
      expect(y >= y0 - 1e-9 && y <= y1 + 1e-9).toBe(true);
    }
  });
});

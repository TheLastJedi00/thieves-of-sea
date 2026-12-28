import { describe, expect, it } from 'vitest';
import { changeSea, mixAt, steadySea, type SeaState } from './sea-state';
import { seaMoment, surfaceAt } from './waves';

const total = (state: SeaState, t: number) => Object.values(mixAt(state, t)).reduce((a, b) => a + b, 0);

describe('estado do mar', () => {
  it('sem troca, fica no mesmo modelo para sempre', () => {
    const sea = steadySea('open');
    for (const t of [-1e9, 0, 5, 1e9]) expect(mixAt(sea, t)).toEqual({ coast: 0, open: 1, storm: 0 });
  });

  it('vai do modelo antigo ao novo durante a transição', () => {
    const sea = changeSea(steadySea('coast'), 'storm', 100, 8);
    expect(mixAt(sea, 100)).toEqual({ coast: 1, open: 0, storm: 0 });
    expect(mixAt(sea, 104).storm).toBeCloseTo(0.5);
    expect(mixAt(sea, 108)).toEqual({ coast: 0, open: 0, storm: 1 });
    for (let t = 99; t < 110; t += 0.3) expect(total(sea, t)).toBeCloseTo(1);
  });

  it('a água não salta em nenhum momento, nem com uma troca no meio de outra', () => {
    const first = changeSea(steadySea('coast'), 'storm', 100, 8);
    const second = changeSea(first, 'open', 103, 8);
    const height = (state: SeaState, t: number) => surfaceAt(seaMoment(mixAt(state, t), t), 12, -7).height;
    expect(height(second, 103)).toBeCloseTo(height(first, 103), 9);
    const step = 1 / 60;
    for (let t = 99; t < 112; t += step) {
      const state = t < 100 ? steadySea('coast') : t < 103 ? first : second;
      const next = t + step < 100 ? steadySea('coast') : t + step < 103 ? first : second;
      expect(Math.abs(height(next, t + step) - height(state, t))).toBeLessThan(0.12);
    }
  });

  it('é serializável: outro cliente chega à mesma água', () => {
    const sea = changeSea(steadySea('open'), 'storm', 12.5, 8);
    const copy = JSON.parse(JSON.stringify(sea)) as SeaState;
    expect(mixAt(copy, 15)).toEqual(mixAt(sea, 15));
  });
});

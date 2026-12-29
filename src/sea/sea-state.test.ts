import { describe, expect, it } from 'vitest';
import { climateAt, climateNodes, weatherAt } from '../climate/climate';
import { LIVE_SEA, changeSea, mixAt, seaNodes, seaWeather, steadySea, type SeaState } from './sea-state';
import { waterHeight } from './waves';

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
    const height = (state: SeaState, t: number) => waterHeight(state, 12, -7, t);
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
    expect(JSON.parse(JSON.stringify(LIVE_SEA))).toEqual(LIVE_SEA);
  });

  it('ao vivo, é o da região, e um mar imposto vale em todo o mapa com o vento e a cinza do lugar', () => {
    const t = 31_000_000;
    const forced = steadySea('storm');
    for (const [x, z] of [[0, 0], [3400, 2000], [-3400, 2000], [100, -4000]]) {
      expect(mixAt(LIVE_SEA, t, x, z)).toEqual(weatherAt(x, z, t).mix);
      expect(seaNodes(LIVE_SEA, x, z, t)).toEqual(climateNodes(x, z, t));
      expect(mixAt(forced, t, x, z)).toEqual({ coast: 0, open: 0, storm: 1 });
      const { mix, heading, ash } = climateAt(seaNodes(forced, x, z, t), x, z);
      const here = weatherAt(x, z, t);
      expect(mix.storm).toBeCloseTo(1, 12);
      expect(heading).toBeCloseTo(here.heading, 9);
      expect(ash).toBeCloseTo(here.ash, 9);
      expect(seaWeather(forced, t, x, z)).toEqual({ ...here, mix: mixAt(forced, t, x, z) });
      expect(seaWeather(LIVE_SEA, t, x, z)).toEqual(here);
    }
  });

  it('do mar da região a um imposto, e de volta, nada salta', () => {
    const t = 31_000_000;
    const [x, z] = [3400, 2000];
    const there = changeSea(LIVE_SEA, 'storm', t);
    const back = changeSea(there, 'live', t + 5);
    expect(mixAt(back, t + 100, x, z)).toEqual(mixAt(LIVE_SEA, t + 100, x, z));
    const state = (at: number) => (at < t ? LIVE_SEA : at < t + 5 ? there : back);
    for (let at = t - 1; at < t + 15; at += 1 / 60) {
      expect(Math.abs(waterHeight(state(at + 1 / 60), x, z, at + 1 / 60) - waterHeight(state(at), x, z, at))).toBeLessThan(0.12);
      const nodes = climateAt(seaNodes(state(at), x, z, at), x, z).mix;
      const mix = mixAt(state(at), at, x, z);
      for (const id of ['coast', 'open', 'storm'] as const) expect(nodes[id]).toBeCloseTo(mix[id], 6);
    }
  });
});

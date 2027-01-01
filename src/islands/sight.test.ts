import { describe, expect, it } from 'vitest';
import { fogAt, atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { ISLANDS, type Island } from '../world/islands';
import { islandSight, reachOf } from './sight';

const noon = shownDay(steadyHour('noon'), 0);
const clear = atmosphereAt(noon, { coast: 1, open: 0, storm: 0 });
const storm = atmosphereAt(noon, { coast: 0, open: 0, storm: 1 });
const withHeight = (height: number): Island => ({ ...ISLANDS[0], height });

describe('até onde se vê uma ilha', () => {
  it('cresce com a altura: o banco de areia some a 1.210 m e a serra, com a névoa, a 2 km', () => {
    expect([3, 30, 58].map((height) => reachOf(withHeight(height)))).toEqual([1210, 2000, 2000]);
    expect(islandSight(withHeight(3), 1000, clear, 5)).toBe(1);
    expect(islandSight(withHeight(3), 1210, clear, 5)).toBe(0);
    expect(islandSight(withHeight(60), 1400, clear, 5)).toBe(1);
  });

  it('se desfaz aos poucos, sem salto', () => {
    for (const height of [3, 12, 30]) {
      let last = 1;
      for (let away = 0; away < 5200; away += 2) {
        // O que se vê é o que sobra da névoa: ela já cobriu a ilha que sai da lista.
        const sight = islandSight(withHeight(height), away, clear, 5) * (1 - fogAt(clear, away, 5, height));
        expect(sight).toBeLessThanOrEqual(last);
        expect(last - sight).toBeLessThan(0.03);
        last = sight;
      }
      expect(last).toBe(0);
    }
  });

  it('na Tempestade, nada além do fim da névoa', () => {
    for (const height of [3, 60, 220]) for (let away = Math.ceil(storm.fogEnd); away < 5000; away += 50) expect(islandSight(withHeight(height), away, storm, 5)).toBe(0);
    expect(islandSight(withHeight(30), 60, storm, 5)).toBe(1);
  });

  it('a que a névoa já esconde sai da lista quase invisível', () => {
    for (const height of [12, 60, 220]) {
      const one = withHeight(height);
      for (let away = 100; away < 5000; away += 10) if (islandSight(one, away, clear, 5) > 0) expect(fogAt(clear, away, 5, height)).toBeLessThanOrEqual(0.98);
    }
  });

  it('o alcance escrito na ilha ignora a altura e a névoa', () => {
    const one: Island = { ...ISLANDS[0], reach: 5000 };
    expect(islandSight(one, 4400, storm, 5)).toBe(1);
    expect(islandSight(one, 5000, storm, 5)).toBe(0);
  });
});

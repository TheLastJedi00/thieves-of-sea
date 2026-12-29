import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { relativeWind } from '../sea/wind';
import { ISLANDS } from './islands';
import { MAP_HALF, regionAt } from './map';
import { START } from './start';

describe('ponto de partida', () => {
  it('fica ao sul do Porto do Meio, com o vento por trás, em média a 30° da quilha', () => {
    expect([START.x, START.z]).toEqual([0, 400]);
    expect(regionAt(START.x, START.z)).toBe('middle');
    // Os dois períodos do giro (31 e 13 min) cabem inteiros em 403 min.
    const winds = Array.from({ length: 403 }, (_, minute) => (relativeWind(START, 31_000_000 + 60 * minute) * 180) / Math.PI);
    expect(winds.reduce((a, b) => a + b) / winds.length).toBeCloseTo(30);
    for (const wind of winds) expect(Math.abs(wind - 30)).toBeLessThan(25);
  });

  it('a rota inicial está livre até a borda, com 250 m de folga', () => {
    const course = { ...START, fromSpeed: 7, speed: 7, startedAt: 0 };
    let place = courseAt(course, 0);
    for (let t = 0; place.z < MAP_HALF; t += 5) {
      for (const { name, x, z, radius } of ISLANDS) {
        // O Porto do Meio, logo atrás, fica a 240 m na partida.
        if (name !== 'Porto do Meio') expect(Math.hypot(place.x - x, place.z - z) - radius, `${name}, em z = ${place.z}`).toBeGreaterThan(250);
      }
      place = courseAt(course, t);
    }
    expect(place.x).toBeCloseTo(0);
    const home = ISLANDS[0];
    expect(Math.hypot(START.x - home.x, START.z - home.z) - home.radius).toBeGreaterThanOrEqual(240);
  });
});

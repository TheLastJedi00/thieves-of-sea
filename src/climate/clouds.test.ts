import { describe, expect, it } from 'vitest';
import type { RegionId } from '../world/map';
import { CLOUD_HEIGHT, CLOUD_LOOKS, CLOUD_REACH, cloudsAround, type Cloud } from './clouds';
import { windOf } from './seas';

const NOW = 31_000_000;
/** Lugares com um mar só em volta, longe das fronteiras. */
const PLACES: Record<RegionId, [number, number]> = { palms: [-3800, 2200], crags: [0, -4200], embers: [3800, 2200], middle: [0, 0] };
/** Parte do céu, de 10° a 45° de altura, tapada pelas nuvens, em muitos instantes. */
function coverOf([x, z]: [number, number], reach: number): number {
  const [COLUMNS, ROWS, TIMES] = [180, 18, 12];
  let hits = 0;
  for (let n = 0; n < TIMES; n++) {
    const sky = new Uint8Array(COLUMNS * ROWS);
    for (const cloud of cloudsAround(x, z, NOW + n * 977, reach)) {
      const [dx, dz] = [cloud.x - x, cloud.z - z];
      const away = Math.hypot(dx, dz, CLOUD_HEIGHT);
      const [u, v] = [Math.atan2(dx, -dz), Math.asin(CLOUD_HEIGHT / away)];
      const [wide, high] = [Math.min(cloud.width / away, 0.32), (cloud.height / cloud.width) * Math.min(cloud.width / away, 0.32)];
      for (let j = 0; j < ROWS; j++) {
        const angle = ((10 + (35 * (j + 0.5)) / ROWS) * Math.PI) / 180;
        // A silhueta é uma cúpula: mais larga na base.
        const rise = (angle - v) / high;
        if (rise < 0 || rise > 1) continue;
        const half = ((wide / 2) * Math.sqrt(1 - rise * rise)) / Math.cos(angle);
        for (let i = 0; i < COLUMNS; i++) {
          const off = ((((i + 0.5) / COLUMNS) * 2 * Math.PI - Math.PI - u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
          if (Math.abs(off) < half) sky[j * COLUMNS + i] = 1;
        }
      }
    }
    hits += sky.reduce((sum, v) => sum + v, 0);
  }
  return hits / (COLUMNS * ROWS * TIMES);
}
const key = ({ seed, width }: Cloud): string => `${seed}:${width.toFixed(6)}`;

describe('nuvens de bom tempo', () => {
  it('saem só do lugar e do relógio', () => {
    expect(cloudsAround(100, -900, NOW)).toEqual(cloudsAround(100, -900, NOW));
  });

  it('cada mar tem a sua cobertura: Palmeiras abertas, Rochedos nublados', () => {
    const cover = Object.fromEntries(Object.entries(PLACES).map(([id, at]) => [id, coverOf(at, CLOUD_REACH)])) as Record<RegionId, number>;
    const BOUNDS: Record<RegionId, [number, number]> = { palms: [0.25, 0.4], middle: [0.35, 0.55], embers: [0.55, 0.75], crags: [0.6, 0.8] };
    for (const [id, [least, most]] of Object.entries(BOUNDS) as [RegionId, [number, number]][]) {
      expect(cover[id], id).toBeGreaterThan(least);
      expect(cover[id], id).toBeLessThan(most);
    }
  });

  it('andam com o vento do mar delas, sem trocar de forma nem de lugar entre si', () => {
    const [x, z] = PLACES.palms;
    const [before, after] = [cloudsAround(x, z, NOW, 1500), cloudsAround(x, z, NOW + 10, 1500)];
    const wind = windOf('palms');
    let met = 0;
    for (const cloud of before) {
      const same = after.find((other) => key(other) === key(cloud));
      if (!same) continue;
      met++;
      expect(same.x - cloud.x).toBeCloseTo(100 * wind.x, 3);
      expect(same.z - cloud.z).toBeCloseTo(100 * wind.z, 3);
    }
    expect(met).toBeGreaterThan(before.length * 0.7);
  });

  it('quem anda vê as mesmas nuvens: elas são do mundo', () => {
    const near = (list: Cloud[], x: number, z: number) => list.filter((cloud) => Math.hypot(cloud.x - x, cloud.z - z) < 3000).map(key).sort();
    expect(near(cloudsAround(1000, 1000, NOW), 1400, 800)).toEqual(near(cloudsAround(1800, 600, NOW), 1400, 800));
  });

  it('na fronteira, nenhuma estala: a de um mar encolhe até sumir pequena', () => {
    for (const { width } of cloudsAround(0, 2500, NOW)) expect(width).toBeGreaterThan(0.35 * Math.min(...Object.values(CLOUD_LOOKS).map((look) => look.width[0])) - 1);
  });
});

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
    expect(near(cloudsAround(3400, 2400, NOW), 3800, 2200)).toEqual(near(cloudsAround(4200, 2000, NOW), 3800, 2200));
  });

  it('o céu inteiro tem a cor do mar de quem olha, mesmo com outro mar à vista', () => {
    for (const [id, [x, z]] of Object.entries(PLACES) as [RegionId, [number, number]][]) {
      const { tint, ember } = CLOUD_LOOKS[id];
      const clouds = cloudsAround(x, z, NOW);
      expect(clouds.length, id).toBeGreaterThan(50);
      for (const cloud of clouds) {
        cloud.tint.forEach((value, i) => expect(value, id).toBeCloseTo(tint[i], 6));
        expect(cloud.ember, id).toBeCloseTo(ember, 6);
      }
    }
  });

  it('de um mar a outro, a cor é uma só e muda aos poucos, e nenhuma nuvem grande surge ou some', () => {
    const STEP = 20;
    const routes: [[number, number], [number, number]][] = [[PLACES.palms, PLACES.embers], [PLACES.middle, PLACES.crags], [PLACES.crags, PLACES.embers]];
    for (const [[x0, z0], [x1, z1]] of routes) {
      const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / STEP);
      let before: Cloud[] | null = null;
      for (let n = 0; n <= steps; n++) {
        const [x, z] = [x0 + ((x1 - x0) * n) / steps, z0 + ((z1 - z0) * n) / steps];
        const now = cloudsAround(x, z, NOW, 3000);
        expect(new Set(now.map(({ tint }) => tint.join())).size).toBe(1);
        if (before) {
          now[0].tint.forEach((value, i) => expect(Math.abs(value - before![0].tint[i])).toBeLessThan(0.02));
          const old = new Map(before.map((cloud) => [cloud.seed, cloud.width]));
          const seeds = new Set(now.map(({ seed }) => seed));
          // As da beira do alcance entram e saem por andar.
          const inner = (cloud: Cloud) => Math.hypot(cloud.x - x, cloud.z - z) < 2900;
          for (const cloud of now) if (inner(cloud)) expect(Math.abs(cloud.width - (old.get(cloud.seed) ?? 0))).toBeLessThan(0.45 * 1080);
          for (const cloud of before) if (inner(cloud) && !seeds.has(cloud.seed)) expect(cloud.width).toBeLessThan(0.45 * 1080);
        }
        before = now;
      }
    }
  });
});

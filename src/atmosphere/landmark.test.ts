import { describe, expect, it } from 'vitest';
import type { Weather } from '../climate/climate';
import type { Storm } from '../climate/storms';
import { MAP_HALF } from '../world/map';
import { volcanoes } from '../world/volcano';
import { atmosphereAt } from './atmosphere';
import { HOURS, shownDay, steadyHour, type HourId } from './day';
import { coverTo, landmarkContrast, landmarkFloor, silhouetteShare, type LandmarkView } from './landmark';

const COAST = { coast: 1, open: 0, storm: 0 };
const EMBERS = { coast: 0.35, open: 0.65, storm: 0 };
const EYE = 5;
const view = (hour: HourId, { mix = COAST, ash = 0 }: Partial<Pick<Weather, 'mix' | 'ash'>> = {}, border = 0, cover = 0): LandmarkView => ({
  atmosphere: atmosphereAt(shownDay(steadyHour(hour), 0), mix, border, ash), weather: { mix, ash }, border, cover, eyeY: EYE,
});
const storm = (x: number, z: number, strength = 1): Storm => ({ id: 1, x, z, radius: 1000, strength, heading: 0, speed: 3 });
const { mouth, column } = volcanoes().find(({ id }) => id === 'monte-trovao')!;
const top = { x: mouth!.x, y: 200, z: mouth!.z };

describe('véu do marco', () => {
  it('segue a tabela de contraste mínimo, de dia', () => {
    for (const [distance, contrast] of [[2000, 0.24], [3000, 0.22], [4000, 0.2], [5000, 0.18], [8000, 0.13], [11000, 0.08]]) expect(landmarkFloor(distance)).toBeCloseTo(contrast);
  });

  it('vale o maior entre ele e a névoa', () => {
    const coast = view('noon');
    for (const [distance, seen] of [[500, 0.96], [1000, 0.86], [2000, 0.24], [3000, 0.22], [5000, 0.18], [8000, 0.13]]) expect(Math.abs(landmarkContrast(coast, distance, 200) - seen)).toBeLessThan(0.05);
  });

  it('nunca aumenta com a distância nem salta, em qualquer hora, clima e altura', () => {
    for (const { id } of HOURS) {
      for (const weather of [{}, { mix: EMBERS, ash: 1 }, { mix: { coast: 0.2, open: 0.3, storm: 0.5 } }]) {
        for (const y of [20, 60, 200]) {
          const now = view(id, weather);
          let previous = landmarkContrast(now, 100, y);
          for (let distance = 110; distance <= 11_200; distance += 10) {
            const contrast = landmarkContrast(now, distance, y);
            expect(contrast).toBeLessThanOrEqual(previous + 1e-12);
            // No clima mais fechado, a própria névoa cai depressa.
            if (!weather.mix || weather.mix === EMBERS) expect(previous - contrast).toBeLessThan(0.035);
            previous = contrast;
          }
        }
      }
    }
  });

  it('à noite cai à metade, a cinza tira um quinto, e as Águas Negras e a Tempestade o apagam', () => {
    const at = (now: LandmarkView) => landmarkContrast(now, 8000, 200);
    expect(at(view('night'))).toBeCloseTo(0.065);
    expect(at(view('noon', { ash: 1 }))).toBeCloseTo(0.104);
    expect(at(view('noon', {}, 0.5))).toBeCloseTo(0.065);
    expect(at(view('noon', {}, 1))).toBe(0);
    expect(at(view('noon', { mix: { coast: 0.5, open: 0, storm: 0.5 } }))).toBeCloseTo(0.0325);
    expect(at(view('noon', { mix: { coast: 0, open: 0, storm: 1 } }))).toBe(0);
  });

  it('o pé se dissolve no horizonte', () => {
    expect(landmarkContrast(view('noon'), 8000, 0)).toBe(0);
    expect(landmarkContrast(view('noon'), 8000, 20)).toBeCloseTo(0.065);
    expect(landmarkContrast(view('noon'), 8000, 40)).toBeCloseTo(0.13);
  });

  it('dos quatro cantos do mapa, ainda se vê', () => {
    for (const x of [-MAP_HALF, MAP_HALF]) {
      for (const z of [-MAP_HALF, MAP_HALF]) {
        const distance = Math.hypot(top.x - x, top.z - z);
        expect(distance).toBeLessThan(0.9 * column!.reach);
        expect(landmarkContrast(view('noon'), distance, 200)).toBeGreaterThan(0.07);
      }
    }
  });

  it('uma tempestade no caminho o encobre; ao lado ou além dele, não', () => {
    const eye = { x: top.x - 8000, y: EYE, z: top.z };
    const across = coverTo([storm(top.x - 4000, top.z)], eye, top);
    expect(across).toBeGreaterThan(0.95);
    expect(landmarkContrast(view('noon', {}, 0, across), 8000, 200)).toBeLessThan(0.02);
    expect(coverTo([storm(top.x - 4000, top.z, 0.5)], eye, top)).toBeLessThan(across);
    expect(coverTo([storm(top.x - 4000, top.z + 1500)], eye, top)).toBe(0);
    expect(coverTo([storm(top.x + 1500, top.z)], eye, top)).toBe(0);
    expect(coverTo([storm(eye.x - 1500, top.z)], eye, top)).toBe(0);
    // Também a terceira mais próxima, que o céu não desenha, e nenhuma com um mar imposto.
    expect(coverTo([storm(eye.x, eye.z + 1500), storm(eye.x, eye.z - 1500), storm(top.x - 2000, top.z)], eye, top)).toBeGreaterThan(0.95);
    expect(coverTo([storm(top.x - 4000, top.z)], eye, top, 0)).toBe(0);
  });

  it('a silhueta entra entre 4.500 e 5.000 m', () => {
    expect([4400, 4500, 4750, 5000, 9000].map(silhouetteShare)).toEqual([0, 0, 0.5, 1, 1]);
  });
});

import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../world/islands';
import { terrainAt } from '../world/land';
import { Skyline, isCovered } from './skyline';

const toward = (bearing: number, height: number) => ({ x: Math.sin(bearing) * Math.cos(height), y: Math.sin(height), z: -Math.cos(bearing) * Math.cos(height) });

describe('raios de sol e relevo', () => {
  const { x, z, radius } = ISLANDS.find(({ id }) => id === 'papagaio-rei')!;
  // A leste da ilha, com o morro alto a oeste.
  const eye = { x: x + radius + 60, y: 5, z };

  it('a ilha encobre o astro baixo atrás dela, e não o alto nem o do outro lado', () => {
    expect(isCovered(terrainAt, eye, toward(-Math.PI / 2, 0.03))).toBe(true);
    expect(isCovered(terrainAt, eye, toward(-Math.PI / 2, 0.8))).toBe(false);
    expect(isCovered(() => -40, eye, toward(Math.PI / 2, 0.001))).toBe(false);
  });

  it('lê no máximo 32 alturas, duas vezes por segundo, e muda aos poucos', () => {
    let reads = 0;
    const skyline = new Skyline((px, pz) => {
      reads++;
      return terrainAt(px, pz);
    });
    let last = 0;
    for (let frame = 0; frame < 120; frame++) {
      skyline.update(eye, toward(-Math.PI / 2, 0.03), 1 / 60);
      expect(skyline.cover - last).toBeLessThan(0.03);
      last = skyline.cover;
    }
    expect(last).toBe(1);
    expect(reads).toBeLessThanOrEqual(5 * 32);
  });
});

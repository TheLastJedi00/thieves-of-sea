import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../world/islands';
import { terrainAt } from '../world/land';
import { Skyline, isBetween, isCovered } from './skyline';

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

describe('luz de um farol e relevo', () => {
  const { x, z, radius } = ISLANDS.find(({ id }) => id === 'papagaio-rei')!;
  const light = { x: x - radius - 900, y: 40, z };

  it('a ilha no caminho a encobre, e quem está do lado dela, ou bem alto, a vê', () => {
    expect(isBetween(terrainAt, { x: x + radius + 60, y: 5, z }, light)).toBe(true);
    expect(isBetween(terrainAt, { x: x - radius - 60, y: 5, z }, light)).toBe(false);
    expect(isBetween(terrainAt, { x: x + radius + 60, y: 400, z }, light)).toBe(false);
  });

  it('lê no máximo 32 alturas e some aos poucos', () => {
    let reads = 0;
    const skyline = new Skyline((px, pz) => {
      reads++;
      return terrainAt(px, pz);
    }, isBetween);
    skyline.update({ x: x + radius + 60, y: 5, z }, light, 1 / 60);
    expect(reads).toBeLessThanOrEqual(32);
    expect(skyline.cover).toBeGreaterThan(0);
    expect(skyline.cover).toBeLessThan(0.03);
  });
});

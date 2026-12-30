import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../world/islands';
import { Shade } from './shade';

const settle = (shade: Shade, feet: { x: number; y: number; z: number } | null, from = 0) => {
  for (let i = 0; i < 240; i++) shade.update(feet, 1000 + from + i / 60, 1 / 60);
  return shade.sky;
};

describe('o céu sobre quem está em terra', () => {
  it('some no fundo da Gruta do Papagaio-Rei e volta do lado de fora', () => {
    const island = ISLANDS.find(({ name }) => name === 'Ilha do Papagaio-Rei')!;
    const find = island.finds!.find(({ id }) => id === 'gruta.1')!;
    const shade = new Shade();
    expect(settle(shade, { x: island.x + find.x, y: find.y!, z: island.z + find.z })).toBeLessThan(0.05);
    expect(settle(shade, { x: 1500, y: 0, z: 1500 }, 10)).toBeGreaterThan(0.99);
  });

  it('mede poucas vezes por segundo e não salta', () => {
    let asked = 0;
    const shade = new Shade({ pieceAt: () => (asked++, { piece: null as never, sky: 0 }) });
    let before = 1;
    for (let i = 0; i < 60; i++) {
      const sky = shade.update({ x: 0, y: 0, z: 0 }, 1000 + i / 60, 1 / 60);
      expect(before - sky).toBeLessThan(0.1);
      before = sky;
    }
    expect(asked).toBeLessThanOrEqual(5);
  });
});

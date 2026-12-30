import { describe, expect, it } from 'vitest';
import { GLOW_REACH, glowAt, HEAT, litAt, warmthAt } from './heat';
import { soilFrom, soilNode } from './soil';

describe('calor do chão', () => {
  it('as pregas só acendem na lava viva, e a pedra morna só tem o clarão', () => {
    for (let heat = 0; heat <= HEAT.warm; heat += 0.01) expect(litAt(heat)).toBe(0);
    for (let heat = HEAT.live; heat <= 1; heat += 0.01) expect(litAt(heat)).toBeCloseTo(heat, 9);
    expect(glowAt(HEAT.warm)).toBe(1);
    expect(glowAt(1)).toBe(1);
  });

  it('pedra fria e chão de fumarola não têm laranja nenhum, nem depois de guardados no nó', () => {
    for (const heat of [0, 0.1, HEAT.steam]) {
      expect(glowAt(heat)).toBe(0);
      expect(glowAt(soilFrom('embers', soilNode('embers', 'lava', heat)).heat)).toBe(0);
    }
  });

  it('nas peças, o clarão cai com a distância e acaba em 6 m', () => {
    const reach = GLOW_REACH.piece;
    expect(reach).toBe(6);
    expect(warmthAt(0, reach)).toBe(HEAT.warm);
    let last = 1;
    for (let away = 0.05; away < 9; away += 0.1) {
      const glow = glowAt(warmthAt(away, reach));
      expect(glow).toBeLessThanOrEqual(last);
      expect(glow > 0, `${away}`).toBe(away < reach);
      last = glow;
    }
  });

  it('no terreno, acaba em 12 m mesmo lido entre nós a 4 ou 8 m', () => {
    expect(GLOW_REACH.terrain).toBe(12);
    // Lava viva em x < 0; o calor de cada nó passa pelos cinco bits.
    const nodeAt = (x: number): number => soilFrom('embers', soilNode('embers', 'lava', warmthAt(x, GLOW_REACH.terrain))).heat;
    for (const spacing of [4, 8]) {
      for (let shift = 0; shift < spacing; shift += 0.5) {
        let farthest = 0;
        for (let x = 0; x < 30; x += 0.05) {
          const cell = Math.floor((x - shift) / spacing) * spacing + shift;
          const t = (x - cell) / spacing;
          if (glowAt(nodeAt(cell) * (1 - t) + nodeAt(cell + spacing) * t) > 0.001) farthest = x;
        }
        // O nó guarda o calor em passos de 1/31: menos de 1 m de erro.
        expect(farthest, `nós a ${spacing} m`).toBeLessThan(GLOW_REACH.terrain + 1);
        expect(farthest, `nós a ${spacing} m`).toBeGreaterThan(GLOW_REACH.terrain - spacing);
      }
    }
  });
});

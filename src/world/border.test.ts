import { describe, expect, it } from 'vitest';
import { BORDER_WIDTH, borderAt, isBeyond } from './border';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

describe('borda', () => {
  it('é 0 em todo o mapa, até a linha', () => {
    for (const { x, z } of ISLANDS) expect(borderAt(x, z)).toBe(0);
    for (const [x, z] of [...SIDES, ...CORNERS]) expect(borderAt(x * MAP_HALF, z * MAP_HALF)).toBe(0);
  });

  it('cresce até 1 a 300 m da linha, nos quatro lados e ao longo deles', () => {
    for (const [x, z] of SIDES) {
      for (const along of [-4000, 0, 4999]) {
        const at = (out: number) => borderAt(x * (MAP_HALF + out) + z * along, z * (MAP_HALF + out) + x * along);
        expect(at(BORDER_WIDTH / 2)).toBeCloseTo(0.5, 9);
        expect(at(BORDER_WIDTH)).toBe(1);
        expect(at(9000)).toBe(1);
      }
    }
  });

  it('nas quinas, vale a distância até elas', () => {
    const step = (BORDER_WIDTH / 2) * Math.SQRT1_2;
    for (const [x, z] of CORNERS) expect(borderAt(x * (MAP_HALF + step), z * (MAP_HALF + step))).toBeCloseTo(0.5, 9);
  });

  it('não salta em nenhum caminho', () => {
    // Um metro andado muda no máximo 1/300, inclusive ao contornar as quinas.
    for (const radius of [5100, 5300, 6000, 7200]) {
      const steps = Math.ceil(2 * Math.PI * radius);
      for (let i = 0; i < steps; i++) {
        const [a, b] = [i, i + 1].map((k) => (k / steps) * 2 * Math.PI).map((t) => borderAt(radius * Math.cos(t), radius * Math.sin(t)));
        if (Math.abs(a - b) > 1.001 / BORDER_WIDTH) throw new Error(`salto a ${radius} m, no passo ${i}`);
      }
    }
  });
});

describe('travessia da borda', () => {
  it('sai ao cruzar a linha e só volta 20 m para dentro, nos quatro lados', () => {
    for (const [x, z] of SIDES) {
      const at = (was: boolean, out: number) => isBeyond(was, x * (MAP_HALF + out), z * (MAP_HALF + out));
      expect([at(false, 0), at(false, 0.1), at(true, -19), at(true, -21)]).toEqual([false, true, true, false]);
    }
  });

  it('em cima da linha, avisa uma vez só', () => {
    let [beyond, crossings] = [false, 0];
    for (let i = 0; i < 1000; i++) {
      const now = isBeyond(beyond, 5 * Math.sin(i), -MAP_HALF + 8 * Math.sin(i * 0.3));
      if (now !== beyond) crossings++;
      beyond = now;
    }
    expect(crossings).toBe(1);
  });
});

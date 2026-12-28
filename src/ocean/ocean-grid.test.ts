import { describe, expect, it } from 'vitest';
import { WAVES } from '../sea/waves';
import { CENTER_STEP, OCEAN_REACH, createOceanGrid, waveReach } from './ocean-grid';

/** Orçamento da malha do oceano (spec 005). */
const TRIANGLE_BUDGET = 26_000;

const geometry = createOceanGrid();
const position = geometry.getAttribute('position');
const index = [...geometry.index!.array];

describe('malha do oceano', () => {
  it(`cabe em ${TRIANGLE_BUDGET} triângulos`, () => {
    expect(index.length / 3).toBeLessThanOrEqual(TRIANGLE_BUDGET);
    console.info(`Oceano: ${index.length / 3} triângulos, ${position.count} vértices`);
  });

  it('passa do fim da névoa (420 m) mesmo com o centro deslocado', () => {
    expect(OCEAN_REACH - CENTER_STEP / 2).toBeGreaterThanOrEqual(420);
  });

  it('não tem frestas entre os anéis: toda aresta interna é de dois triângulos', () => {
    const edges = new Map<string, number>();
    for (let i = 0; i < index.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const [a, b] = [index[i + j], index[i + ((j + 1) % 3)]].sort((p, q) => p - q);
        edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1);
      }
    }
    for (const [edge, count] of edges) {
      const [p, q] = edge.split(',').map(Number);
      // As duas pontas no mesmo lado da borda (a diagonal da célula do canto liga lados diferentes).
      const onSide = (read: (v: number) => number) => Math.abs(read(p)) === OCEAN_REACH && read(p) === read(q);
      const border = onSide((v) => position.getX(v)) || onSide((v) => position.getZ(v));
      expect(count, edge).toBe(border ? 1 : 2);
    }
  });

  it('cobre a área toda sem sobreposição, com as faces para cima', () => {
    let area = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.slice(i, i + 3);
      const cross =
        (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a)) -
        (position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a));
      expect(cross).toBeGreaterThan(0);
      area += cross / 2;
    }
    expect(area).toBeCloseTo((2 * OCEAN_REACH) ** 2, 3);
  });

  it('cada onda some antes de a célula passar de 1/4 do comprimento, com folga para o passo do centro', () => {
    const cellAt = (distance: number) => {
      let cell = 1;
      while (28 * cell < distance) cell *= 2;
      return cell;
    };
    for (const w of WAVES) {
      const end = Math.min(waveReach(w.length) + CENTER_STEP / 2, OCEAN_REACH);
      expect(cellAt(end), `${w.length} m`).toBeLessThanOrEqual(Math.max(1, w.length / 4));
    }
  });
});

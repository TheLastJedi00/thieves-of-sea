import { describe, expect, it } from 'vitest';
import { atmosphereAt, fogAt } from '../atmosphere/atmosphere';
import { HOURS, shownDay, steadyHour } from '../atmosphere/day';
import { SEA_STATES, WAVES, type SeaMix } from '../sea/waves';
import { CENTER_STEP, FULL_FOG, INNER_REACH, OCEAN_REACH, createOceanGrid, outerRingHidden, waveReach } from './ocean-grid';

/** Orçamento da malha do oceano (spec 005). */
const TRIANGLE_BUDGET = 26_000;

const { geometry, innerCount } = createOceanGrid();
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

describe('corte do anel externo', () => {
  const NOON = shownDay(steadyHour('noon'), 0);
  const mixOf = (storm: number): SeaMix => ({ coast: 0, open: 1 - storm, storm });

  it('os índices finais são exatamente os do anel externo', () => {
    expect(innerCount % 3).toBe(0);
    const reach = (from: number, to: number) => index.slice(from, to).map((v) => Math.max(Math.abs(position.getX(v)), Math.abs(position.getZ(v))));
    expect(reach(0, innerCount).reduce((a, b) => Math.max(a, b))).toBe(INNER_REACH);
    expect(reach(innerCount, index.length).reduce((a, b) => Math.min(a, b))).toBe(INNER_REACH);
    console.info(`Oceano sem o anel externo: ${innerCount / 3} triângulos`);
  });

  it('a soma das ondas cabe na folga da borda', () => {
    for (const { amplitudes } of SEA_STATES) expect(amplitudes.reduce((a, b) => a + b)).toBeLessThanOrEqual(6);
  });

  it('corta na Tempestade, a qualquer hora, com a câmera perto do navio', () => {
    for (const { id } of HOURS) expect(outerRingHidden(atmosphereAt(shownDay(steadyHour(id), 0), mixOf(1)), 20, -20, 5), id).toBe(true);
  });

  it('não corta no Litoral nem no Alto mar', () => {
    expect(outerRingHidden(atmosphereAt(NOON, { coast: 1, open: 0, storm: 0 }), 0, 0, 2)).toBe(false);
    expect(outerRingHidden(atmosphereAt(NOON, mixOf(0)), 0, 0, 2)).toBe(false);
  });

  it('nunca corta com névoa insuficiente, em nenhum ponto do anel, contando a distância da câmera', () => {
    let cuts = 0;
    for (let storm = 0; storm <= 1; storm += 0.05) {
      const fog = atmosphereAt(NOON, mixOf(storm));
      for (const offset of [0, 10, 30, 50, 80, 150, 300]) {
        for (const eyeY of [1, 5, 20, 60]) {
          if (!outerRingHidden(fog, offset, offset / 2, eyeY)) continue;
          cuts++;
          for (const beyond of [0, 5, 50, 200]) {
            for (const y of [-5, 0, 5]) expect(fogAt(fog, INNER_REACH - 6 - offset + beyond, eyeY, y)).toBeGreaterThanOrEqual(FULL_FOG);
          }
        }
      }
    }
    expect(cuts).toBeGreaterThan(0);
    const storm = atmosphereAt(NOON, mixOf(1));
    expect(outerRingHidden(storm, 100, 0, 5)).toBe(false);
    expect(outerRingHidden(storm, 0, -100, 5)).toBe(false);
  });
});

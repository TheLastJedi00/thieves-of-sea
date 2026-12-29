import { describe, expect, it } from 'vitest';
import { atmosphereAt, fogAt } from '../atmosphere/atmosphere';
import { HOURS, shownDay, steadyHour } from '../atmosphere/day';
import { SEA_STATES, WAVES, type SeaMix } from '../sea/waves';
import { CENTER_STEP, FULL_FOG, INNER_REACH, OCEAN_REACH, WAVES_REACH, createOceanGrid, drawnIndices, waveReach } from './ocean-grid';

/** Orçamento da malha do oceano (spec 005), já com a saia. */
const TRIANGLE_BUDGET = 26_000;

const grid = createOceanGrid();
const { geometry, innerCount, wavesCount } = grid;
const position = geometry.getAttribute('position');
const index = [...geometry.index!.array];

describe('malha do oceano', () => {
  it(`cabe em ${TRIANGLE_BUDGET} triângulos`, () => {
    expect(index.length / 3).toBeLessThanOrEqual(TRIANGLE_BUDGET);
    console.info(`Oceano: ${index.length / 3} triângulos, ${position.count} vértices`);
  });

  it('passa do fim da névoa em qualquer hora, com o centro deslocado e a câmera a 100 m do navio', () => {
    const farthest = Math.max(...HOURS.map(({ id }) => atmosphereAt(shownDay(steadyHour(id), 0), { coast: 1, open: 0, storm: 0 }).fogEnd));
    expect(OCEAN_REACH - CENTER_STEP / 2 - 100).toBeGreaterThanOrEqual(farthest);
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

  it('toda onda some antes da emenda com a saia, que é plana, onde quer que o navio esteja na célula central', () => {
    let nearest = Infinity;
    for (const v of index.slice(wavesCount)) nearest = Math.min(nearest, Math.max(Math.abs(position.getX(v)), Math.abs(position.getZ(v))));
    expect(nearest).toBe(WAVES_REACH);
    for (const { length } of WAVES) expect(waveReach(length), `${length} m`).toBeLessThanOrEqual(WAVES_REACH - CENTER_STEP / 2);
  });

  it('cada onda some antes de a célula passar de 1/4 do comprimento, com folga para o passo do centro', () => {
    const cellAt = (distance: number) => {
      let cell = 1;
      while (28 * cell < distance) cell *= 2;
      return cell;
    };
    for (const w of WAVES) {
      const end = waveReach(w.length) + CENTER_STEP / 2;
      expect(cellAt(end), `${w.length} m`).toBeLessThanOrEqual(Math.max(1, w.length / 4));
    }
  });
});

describe('cortes pela névoa', () => {
  const NOON = shownDay(steadyHour('noon'), 0);
  const mixOf = (storm: number): SeaMix => ({ coast: 0, open: 1 - storm, storm });

  it('os índices vêm do centro para fora: anéis de dentro, anel externo e saia', () => {
    expect([innerCount % 3, wavesCount % 3]).toEqual([0, 0]);
    const reach = (from: number, to: number) => index.slice(from, to).map((v) => Math.max(Math.abs(position.getX(v)), Math.abs(position.getZ(v))));
    expect(reach(0, innerCount).reduce((a, b) => Math.max(a, b))).toBe(INNER_REACH);
    expect(reach(innerCount, wavesCount).reduce((a, b) => Math.min(a, b))).toBe(INNER_REACH);
    expect(reach(innerCount, wavesCount).reduce((a, b) => Math.max(a, b))).toBe(WAVES_REACH);
    console.info(`Oceano: ${innerCount / 3} triângulos sem o anel externo, ${wavesCount / 3} sem a saia`);
  });

  it('a soma das ondas cabe na folga da borda', () => {
    // Os dois trens de cada onda somam até √2 da amplitude dela.
    for (const { amplitudes } of SEA_STATES) expect(Math.SQRT2 * amplitudes.reduce((a, b) => a + b)).toBeLessThanOrEqual(8);
  });

  it('na Tempestade, tira a saia e o anel externo, a qualquer hora, com a câmera perto do navio', () => {
    for (const { id } of HOURS) expect(drawnIndices(grid, atmosphereAt(shownDay(steadyHour(id), 0), mixOf(1)), 20, -20, 5), id).toBe(innerCount);
  });

  it('com alcance intermediário, tira só a saia', () => {
    const fog = atmosphereAt(NOON, mixOf(0.8));
    expect(fog.visibility).toBeGreaterThan(300);
    expect(drawnIndices(grid, fog, 20, -20, 5)).toBe(wavesCount);
  });

  it('não corta no Litoral nem no Alto mar', () => {
    expect(drawnIndices(grid, atmosphereAt(NOON, { coast: 1, open: 0, storm: 0 }), 0, 0, 2)).toBe(index.length);
    expect(drawnIndices(grid, atmosphereAt(NOON, mixOf(0)), 0, 0, 2)).toBe(index.length);
  });

  it('nunca corta com névoa insuficiente, em nenhum ponto do que sai, contando a distância da câmera', () => {
    const cuts = new Set<number>();
    for (let storm = 0; storm <= 1; storm += 0.05) {
      const fog = atmosphereAt(NOON, mixOf(storm));
      for (const offset of [0, 10, 30, 50, 80, 150, 300]) {
        for (const eyeY of [1, 5, 20, 60]) {
          const drawn = drawnIndices(grid, fog, offset, offset / 2, eyeY);
          if (drawn === index.length) continue;
          cuts.add(drawn);
          const start = drawn === innerCount ? INNER_REACH : WAVES_REACH;
          for (const beyond of [0, 5, 50, 200]) {
            for (const y of [-7, 0, 7]) expect(fogAt(fog, start - 8 - offset + beyond, eyeY, y)).toBeGreaterThanOrEqual(FULL_FOG);
          }
        }
      }
    }
    expect(cuts).toEqual(new Set([innerCount, wavesCount]));
    const storm = atmosphereAt(NOON, mixOf(1));
    expect(drawnIndices(grid, storm, 100, 0, 5)).toBe(wavesCount);
    expect(drawnIndices(grid, storm, 0, -100, 5)).toBe(wavesCount);
  });
});

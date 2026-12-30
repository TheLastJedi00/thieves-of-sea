import { describe, expect, it } from 'vitest';
import { ISLANDS, type Island } from './islands';
import { landWith } from './land';
import { columnBlush, columnSight, haloRadius, volcanoAt, volcanoes, volcanoesOf } from './volcano';

const CYCLES = { 'monte-trovao': 420, 'garganta-do-diabo': 660, 'boca-quente': 300, brasa: 300 } as const;
const IDS = Object.keys(CYCLES) as (keyof typeof CYCLES)[];
/** Hora real do relógio: acima de 30 milhões de segundos. */
const NOW = 31_234_567.25;

describe('atividade dos vulcões', () => {
  it.each(IDS)('%s: sopra uma vez por ciclo, por 2 minutos, sem saltos e dentro dos limites', (id) => {
    const cycle = CYCLES[id];
    let [previous, top, busy] = [volcanoAt(id, NOW), 0, 0];
    const calm: number[] = [];
    for (let t = 0.1; t <= cycle; t += 0.1) {
      const now = volcanoAt(id, NOW + t);
      expect(now.smoke).toBeGreaterThanOrEqual(0.6);
      expect(now.smoke).toBeLessThanOrEqual(1);
      expect(now.glow).toBeGreaterThanOrEqual(0.7);
      expect(now.glow).toBeLessThanOrEqual(1.3);
      for (const key of ['smoke', 'glow', 'sparks'] as const) expect(Math.abs(now[key] - previous[key])).toBeLessThan(0.01);
      if (now.sparks === 1) top += 0.1;
      if (now.sparks > 0) busy += 0.1;
      else calm.push(now.glow);
      previous = now;
    }
    expect(top).toBeGreaterThan(39);
    expect(top).toBeLessThan(42);
    expect(busy).toBeGreaterThan(118);
    expect(busy).toBeLessThan(121);
    expect(Math.min(...calm)).toBeLessThan(0.72);
    expect(Math.max(...calm)).toBeLessThanOrEqual(1);
  });

  it.each(IDS)('%s: repete a cada ciclo, e não a cada dia', (id) => {
    for (let t = 0; t < 700; t += 31) {
      for (const key of ['smoke', 'glow', 'sparks'] as const) expect(volcanoAt(id, NOW + t + 5 * CYCLES[id])[key]).toBeCloseTo(volcanoAt(id, NOW + t)[key], 5);
    }
    expect(1440 % CYCLES[id]).not.toBe(0);
    expect(volcanoAt(id, NOW)).toEqual(volcanoAt(id, NOW));
  });

  it('quem não tem ciclo não sopra, e o pulso fica em 1', () => {
    for (const id of ['forja-velha', 'enxofre', 'papagaio-rei']) expect(volcanoAt(id, NOW)).toEqual({ smoke: 0, glow: 1, sparks: 0 });
    for (const id of IDS) expect(ISLANDS.some((island) => island.id === id)).toBe(true);
  });
});

describe('vulcões do mapa', () => {
  const real = volcanoes();
  const named = (id: string) => real.find((volcano) => volcano.id === id)!;

  it('três têm coluna, com a boca na cratera da ilha', () => {
    expect(real.filter(({ column }) => column).map(({ id }) => id).sort()).toEqual(['boca-quente', 'garganta-do-diabo', 'monte-trovao']);
    for (const { island, mouth, glow } of real.filter(({ column }) => column)) {
      const crater = island.forms.find(({ kind }) => kind === 'crater')!;
      expect(mouth).toMatchObject({ x: island.x + crater.x, z: island.z + crater.z });
      expect(mouth!.rim).toBeGreaterThan(mouth!.y + 10);
      expect(glow!.y).toBe(mouth!.rim);
    }
  });

  it('a lava e as fumarolas vêm dos dados, e o vapor de uma lagoa sai da água', () => {
    const brasa = ISLANDS.find(({ id }) => id === 'brasa')!;
    const isle: Island = { ...brasa, lava: [{ points: [[40, -50], [60, -50]], width: 2 }], vents: [[50, -40], [brasa.radius + 5, 0]] };
    const [volcano] = volcanoesOf([isle], landWith([isle]));
    expect(volcano).toMatchObject({ mouth: null, column: null, glow: { x: isle.x + 50, z: isle.z - 50, reach: 1200 } });
    expect(volcano.vents[0].y).toBeGreaterThan(2);
    expect(volcano.vents[1].y).toBe(0);
    expect(volcanoesOf([{ ...isle, id: 'outra', lava: undefined, vents: undefined, pieces: undefined }], landWith([isle]))).toEqual([]);
  });

  it('a coluna do Monte Trovão chega inteira aos quatro cantos, e as outras somem no alcance delas', () => {
    const { mouth, column } = named('monte-trovao');
    for (const x of [-5000, 5000]) for (const z of [-5000, 5000]) expect(columnSight(column!, Math.hypot(mouth!.x - x, mouth!.z - z))).toBe(1);
    expect(columnSight(named('garganta-do-diabo').column!, 4500)).toBe(1);
    expect(columnSight(named('garganta-do-diabo').column!, 4750)).toBeCloseTo(0.5);
    expect(columnSight(named('boca-quente').column!, 3000)).toBe(0);
  });

  it('o halo acompanha o pulso até 60 m, e o laranja some a 40 m da borda e de dia', () => {
    const { glow } = named('monte-trovao');
    expect(haloRadius(glow!, { glow: 1.3 })).toBe(60);
    expect(haloRadius(glow!, { glow: 0.7 })).toBeLessThan(35);
    expect(columnBlush(0, 1, { glow: 1.3 })).toBe(1.3);
    expect(columnBlush(40, 1, { glow: 1.3 })).toBe(0);
    expect(columnBlush(0, 0, { glow: 1.3 })).toBe(0);
  });
});

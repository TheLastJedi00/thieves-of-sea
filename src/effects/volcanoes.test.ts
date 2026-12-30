import { describe, expect, it } from 'vitest';
import { weatherAt } from '../climate/climate';
import { windStrength } from '../sea/wind';
import { ISLANDS, type Island } from '../world/islands';
import { landWith } from '../world/land';
import { lavaEdge } from '../world/lava';
import { riseOf, volcanoAt, volcanoes, volcanoesOf, type Volcano } from '../world/volcano';
import type { Particle } from './recipes';
import { ASH_REACH, ashOf, birthsBetween, columnOf, popsOf, SPARK_RISE, sparksOf, ventOf, VolcanoField, type Birth } from './volcanoes';

const NOW = 31_234_567.25;
/** Onde a partícula está com `age` segundos, com a conta do shader sem arrasto. */
const at = ({ position: p, velocity: v, gravity }: Particle, age: number) => ({ x: p.x + v.x * age, y: p.y + v.y * age - (gravity * age * age) / 2, z: p.z + v.z * age });
const widthAt = ({ size, life }: Particle, age: number) => size[0] + (size[1] - size[0]) * Math.sqrt(age / life);
const alive = (births: readonly Birth[], t: number) => births.filter(({ particle: { birth, life } }) => birth <= t && birth + life > t);
const named = (list: readonly Volcano[], id: string) => list.find((volcano) => volcano.id === id)!;

const TALL = { 'monte-trovao': [32, 70, 248.5], 'garganta-do-diabo': [24, 50, 162.5], 'boca-quente': [16, 35, 85.75] } as const;
const IDS = Object.keys(TALL) as (keyof typeof TALL)[];

/** Monte Trovão com fumarolas e lava na borda, tudo ao alcance de um só lugar. */
const trovao: Island = { ...ISLANDS.find(({ id }) => id === 'monte-trovao')!, lava: [{ points: [[0, -22]], width: 36 }], vents: Array.from({ length: 10 }, (_, i) => [50 + 3 * i, -22] as const) };
const others = ISLANDS.filter(({ id }) => id === 'garganta-do-diabo' || id === 'boca-quente');
const isles = [trovao, ...others];
const land = landWith(isles);
const crowd = volcanoesOf(isles, land);
const EYE = { x: trovao.x + 47, z: trovao.z - 22 };
/** Um instante no auge do sopro. */
const surge = (id: string): number => {
  let t = NOW;
  while (volcanoAt(id, t).sparks < 1) t += 1;
  return t + 30;
};

describe('coluna de fumaça', () => {
  it.each(IDS)('%s: tem o número, a vida e a subida da tabela', (id) => {
    const [count, life, height] = TALL[id];
    const volcano = named(volcanoes(), id);
    const column = columnOf(volcano)!;
    const births = birthsBetween(column, NOW - life, NOW);
    expect(births).toHaveLength(count);
    expect(new Set(births.map(({ slot }) => slot)).size).toBe(count);
    for (const { particle } of births) {
      expect(at(particle, life).y - particle.position.y).toBeCloseTo(height, 6);
      expect(riseOf(volcano.column!, life)).toBeCloseTo(height, 6);
    }
    const [low, high] = [false, true].map((busy) => Math.max(...birthsBetween(column, (busy ? surge(id) : NOW) - life, busy ? surge(id) : NOW).map(({ particle }) => particle.size[1])));
    expect(high).toBeCloseTo(volcano.column!.width[1]);
    expect(low).toBeLessThanOrEqual(high);
  });

  it('vai para onde o vento ia quando nasceu, de 2 a 6 m/s, e se curva quando ele vira', () => {
    const volcano = named(volcanoes(), 'monte-trovao');
    const { x, z } = volcano.mouth!;
    const headings: number[] = [];
    for (let t = NOW; t < NOW + 3000; t += 300) {
      for (const { particle } of birthsBetween(columnOf(volcano)!, t - 70, t)) {
        const { heading, mix } = weatherAt(x, z, particle.birth);
        const { x: vx, z: vz } = particle.velocity;
        const speed = Math.hypot(vx, vz);
        expect(speed).toBeCloseTo(6 * windStrength(mix), 6);
        expect(speed).toBeGreaterThan(2);
        expect(speed).toBeLessThan(6.001);
        expect(vx).toBeCloseTo(Math.sin(heading) * speed, 6);
        expect(vz).toBeCloseTo(-Math.cos(heading) * speed, 6);
        // O desenho não soma outro vento.
        expect(particle.wind).toBe(0);
        headings.push(heading);
      }
    }
    expect(Math.max(...headings) - Math.min(...headings)).toBeGreaterThan(0.3);
  });

  it.each(IDS)('%s: nasce na cratera e passa a 5 m de quem está na borda, com qualquer vento, nos dois níveis', (id) => {
    const { mouth, column } = named(volcanoes(), id);
    const { rim, radius } = mouth!;
    expect(column!.y).toBeGreaterThan(mouth!.y);
    // Na Boca Quente, estreita, a folga pede que ela nasça rente à borda.
    expect(column!.y).toBeLessThan(rim + 1);
    expect(column!.lean).toBeLessThan(radius);
    for (const [y, scale] of [[column!.y, 1], [column!.coarseY, 1.4]]) {
      for (let wind = 2; wind <= 6; wind += 0.25) {
        for (let age = 0; age < 25; age += 0.05) {
          const x = wind * age - (column!.lean * wind) / 6;
          const width = scale * (column!.width[0] + (column!.width[1] - column!.width[0]) * Math.sqrt(age / column!.life));
          expect(Math.hypot(x - radius, y + riseOf(column!, age) - (rim + 1.8)) - width / 2).toBeGreaterThan(4.9);
        }
      }
    }
  });

  it('no nível Baixo, são metade das mesmas partículas, 1,4 vez mais largas', () => {
    const volcano = named(volcanoes(), 'garganta-do-diabo');
    const fine = birthsBetween(columnOf(volcano)!, NOW - 50, NOW).map(({ particle }) => particle);
    const coarse = birthsBetween(columnOf(volcano, true)!, NOW - 50, NOW).map(({ particle }) => particle);
    expect(coarse).toHaveLength(12);
    for (const particle of coarse) {
      const same = fine.find(({ birth }) => birth === particle.birth)!;
      expect(particle.sprite).toBe(same.sprite);
      expect(particle.velocity).toEqual(same.velocity);
      expect(widthAt(particle, 20)).toBeCloseTo(1.4 * widthAt(same, 20));
    }
  });
});

describe('fumarolas, faíscas, estalos e cinzas', () => {
  const volcano = named(crowd, 'monte-trovao');

  it('a fumarola solta 4 partículas de 4 s, de 0,4 a 2,2 m, e a do enxofre é amarela', () => {
    const births = birthsBetween(ventOf(volcano, 0), NOW - 4, NOW);
    expect(births).toHaveLength(4);
    for (const { particle } of births) expect(particle).toMatchObject({ life: 4, size: [0.4, 2.2] });
    const yellow = birthsBetween(ventOf({ ...volcano, sulfur: true }, 0), NOW - 4, NOW)[0].particle.tint;
    expect(yellow[2]).toBeLessThan(0.6 * yellow[0]);
  });

  it('as faíscas só saem no sopro, sobem até 40 m acima da borda e caem dentro da cratera', () => {
    const { x, y, z, rim, radius } = volcano.mouth!;
    const sparks = sparksOf(volcano)!;
    const peak = surge(volcano.id);
    let calm = NOW;
    while (volcanoAt(volcano.id, calm).sparks > 0 || volcanoAt(volcano.id, calm - 20).sparks > 0) calm += 5;
    expect(birthsBetween(sparks, calm - 5, calm)).toEqual([]);
    const births = birthsBetween(sparks, peak - sparks.life, peak);
    expect(births.length).toBeGreaterThan(12);
    let top = 0;
    for (const { particle } of births) {
      const end = at(particle, particle.life);
      expect(particle.life).toBeLessThanOrEqual(sparks.life);
      expect(end.y).toBeCloseTo(y, 6);
      expect(Math.hypot(end.x - x, end.z - z)).toBeLessThan(0.6 * radius);
      top = Math.max(top, at(particle, particle.life / 2).y);
    }
    expect(top).toBeGreaterThan(rim + 15);
    expect(top).toBeLessThanOrEqual(rim + SPARK_RISE);
  });

  it('os estalos nascem na lava viva, também numa língua torta', () => {
    const run = { points: [[0, 0], [30, 10], [35, 40]], width: 3 } as const;
    const from = { x: 1000, z: 2000 };
    const births = birthsBetween(popsOf('teste', run, from, () => 7), NOW, NOW + 60);
    expect(births.length).toBeGreaterThan(700);
    for (const { particle: { position, life } } of births) {
      expect(lavaEdge([run], position.x - from.x, position.z - from.z)).toBeLessThan(0);
      expect(position.y).toBeCloseTo(7.05);
      expect(life).toBeLessThanOrEqual(1.2);
    }
  });

  it('as cinzas pousam a sotavento da cratera, a até 150 m', () => {
    const { x, z, radius } = volcano.mouth!;
    for (const { particle } of birthsBetween(ashOf(volcano, land.terrainAt)!, NOW, NOW + 60)) {
      const end = at(particle, particle.life);
      const away = Math.hypot(end.x - x, end.z - z);
      expect(away).toBeGreaterThanOrEqual(radius - 1e-6);
      expect(away).toBeLessThanOrEqual(ASH_REACH + 1e-6);
      expect(end.y).toBeCloseTo(land.terrainAt(end.x, end.z), 6);
      const { velocity: v } = particle;
      expect(((end.x - x) * v.x + (end.z - z) * v.z) / (away * Math.hypot(v.x, v.z))).toBeGreaterThan(0.8);
    }
  });
});

describe('partículas em volta de quem olha', () => {
  const field = (coarse = false) => new VolcanoField(crowd, land.terrainAt, coarse);
  /** O que há em cada lugar depois de cada quadro. */
  const run = (from: number, to: number, step: number, eye = EYE, coarse = false) => {
    const [slots, one] = [new Map<number, Particle>(), field(coarse)];
    for (let t = from; t <= to; t += step) for (const { slot, particle } of one.advance(t, eye)) slots.set(slot, particle);
    for (const { slot, particle } of one.advance(to, eye)) slots.set(slot, particle);
    return [...slots].map(([slot, particle]) => ({ slot, particle }));
  };
  const sorted = (births: readonly Birth[]) => [...births].sort((a, b) => a.slot - b.slot);

  it('no pior caso, são 168 lugares, ou 88 no nível Baixo, e nenhum passa disso', () => {
    const t = surge('monte-trovao');
    for (const [coarse, most, vents] of [[false, 168, 8], [true, 88, 5]] as const) {
      const one = field(coarse);
      expect(one.capacity).toBe(most);
      const births = one.advance(t, EYE);
      expect(new Set(births.map(({ slot }) => slot)).size).toBe(births.length);
      expect(births.length).toBeGreaterThan(0.75 * most);
      for (const { slot } of births) expect(slot).toBeLessThan(most);
      expect(births.filter(({ particle }) => particle.size[1] === 2.2)).toHaveLength(4 * vents);
    }
  });

  it('quem chega depois vê o mesmo, em qualquer taxa de quadros', () => {
    const t = surge('monte-trovao');
    const late = sorted(field().advance(t, EYE));
    for (const step of [1 / 60, 0.37]) expect(sorted(alive(run(t - 80, t, step), t))).toEqual(late);
  });

  it('cada sinal some fora do alcance, e a coluna do marco continua', () => {
    const t = surge('monte-trovao');
    const { x, z } = crowd[0].mouth!;
    const count = (away: number) => field().advance(t, { x: x - away, z }).length;
    // Longe das outras duas: só a coluna do Monte Trovão.
    expect(count(8000)).toBe(32);
    expect(count(12_500)).toBe(0);
    const far = field().advance(t, { x: x + 500, z });
    expect(far.some(({ particle }) => particle.glow > 0)).toBe(false);
    expect(field().advance(t, { x: x + 390, z }).some(({ particle }) => particle.glow > 0)).toBe(true);
  });

  it('o fio de uma gruta quente estala para quem está dentro dela, e não para quem passa por cima', () => {
    const hot = named(volcanoes(), 'monte-trovao');
    const { run: { points }, floorAt } = hot.threads[0];
    const [x, z] = points[5];
    const pops = (y: number) => new VolcanoField([hot], land.terrainAt).advance(NOW, { x, y, z }).filter(({ particle }) => particle.size[0] === 0.2);
    const inside = pops(floorAt(x, z) + 1.7);
    expect(inside.length).toBeGreaterThan(4);
    for (const { particle } of inside) {
      expect(lavaEdge(hot.threads.map(({ run: thread }) => thread), particle.position.x, particle.position.z)).toBeLessThan(0);
      expect(particle.position.y).toBeLessThan(176);
    }
    expect(pops(floorAt(x, z) + 45)).toEqual([]);
  });

  it('com o relógio de volta ou o nível trocado, recomeça do que está no ar', () => {
    const one = field();
    one.advance(NOW, EYE);
    expect(one.advance(NOW, EYE)).toEqual([]);
    expect(sorted(one.advance(NOW - 500, EYE))).toEqual(sorted(field().advance(NOW - 500, EYE)));
    one.low = true;
    expect(sorted(one.advance(NOW, EYE))).toEqual(sorted(field(true).advance(NOW, EYE)));
  });
});

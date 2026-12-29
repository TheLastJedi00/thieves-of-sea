import { describe, expect, it } from 'vitest';
import { weatherAt } from '../climate/climate';
import { windStrength } from '../sea/wind';
import { riseOf, volcanoAt, volcanoes, type Volcano } from '../world/volcano';
import type { Particle } from './recipes';
import { birthsBetween, columnOf } from './volcanoes';

const NOW = 31_234_567.25;
/** Onde a partícula está com `age` segundos, com a conta do shader sem arrasto. */
const at = ({ position: p, velocity: v, gravity }: Particle, age: number) => ({ x: p.x + v.x * age, y: p.y + v.y * age - (gravity * age * age) / 2, z: p.z + v.z * age });
const widthAt = ({ size, life }: Particle, age: number) => size[0] + (size[1] - size[0]) * Math.sqrt(age / life);
const named = (list: readonly Volcano[], id: string) => list.find((volcano) => volcano.id === id)!;

const TALL = { 'monte-trovao': [32, 70, 248.5], 'garganta-do-diabo': [24, 50, 162.5], 'boca-quente': [16, 35, 85.75] } as const;
const IDS = Object.keys(TALL) as (keyof typeof TALL)[];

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

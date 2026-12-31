import { describe, expect, it } from 'vitest';
import { BORDER_WIDTH } from '../world/border';
import { ISLANDS } from '../world/islands';
import { MAP_HALF } from '../world/map';
import { heightAt } from '../world/terrain';
import { POSITION_LENGTH, POSTURES, postureOf, readPosition, TIME_SPAN, writePosition, type Sample } from './position';

const NOW = 31_536_000.123;
const REST: Sample = { t: NOW, ship: null, posture: 'walk', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 };
const trip = (sample: Partial<Sample>, now = NOW): Sample => readPosition(writePosition({ ...REST, ...sample }), now)!;
const CENTIMETER = 0.01;
const turned = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('posição compactada', () => {
  it('tem sempre 24 caracteres, que cabem num valor do RTDB', () => {
    for (const x of [0, -5000, 5300, 1e9]) expect(writePosition({ ...REST, x })).toMatch(new RegExp(`^[\\w-]{${POSITION_LENGTH}}$`));
  });

  it('guarda 1 cm em todo o mapa e nas Águas Negras', () => {
    const edge = MAP_HALF + 2 * BORDER_WIDTH;
    for (let x = -edge; x <= edge; x += 317.713) {
      for (let z = -edge; z <= edge; z += 411.317) {
        const got = trip({ x, z });
        expect(Math.abs(got.x - x)).toBeLessThan(CENTIMETER);
        expect(Math.abs(got.z - z)).toBeLessThan(CENTIMETER);
      }
    }
  });

  it('vai do fundo do mar ao ponto mais alto, com um mastro por cima', () => {
    let [low, high] = [0, 0];
    for (const { x, z } of ISLANDS) {
      for (let dx = -400; dx <= 400; dx += 20) {
        for (let dz = -400; dz <= 400; dz += 20) {
          const height = heightAt(x + dx, z + dz);
          low = Math.min(low, height);
          high = Math.max(high, height);
        }
      }
    }
    expect(high).toBeGreaterThan(200);
    for (const y of [low - 5, 0, 1.234, high + 50]) expect(Math.abs(trip({ y }).y - y)).toBeLessThan(CENTIMETER);
  });

  it('guarda o olhar em menos de 1 grau, em qualquer volta', () => {
    for (let yaw = -20; yaw <= 20; yaw += 0.137) expect(turned(trip({ yaw }).yaw, yaw)).toBeLessThan(Math.PI / 180);
    for (const pitch of [-1.396, -0.5, 0, 0.7, 1.396]) expect(Math.abs(trip({ pitch }).pitch - pitch)).toBeLessThan(Math.PI / 180);
  });

  it('guarda a velocidade de quem corre, salta do navio ou despenca', () => {
    const got = trip({ vx: 12.7, vz: -13.1, vy: -71 });
    expect(got.vx).toBeCloseTo(12.7, 1);
    expect(got.vz).toBeCloseTo(-13.1, 1);
    expect(Math.abs(got.vy + 71)).toBeLessThan(0.04);
    expect(trip({}).vy).toBe(0);
    expect(trip({}).vx).toBe(0);
  });

  it('guarda as sete posturas e os cinco espaços', () => {
    expect(POSTURES).toHaveLength(7);
    for (const posture of POSTURES) for (const ship of [0, 1, 2, 3, null] as const) expect(trip({ posture, ship })).toMatchObject({ posture, ship });
  });

  it('o instante dá a volta sem se perder, para quem lê antes ou depois dela', () => {
    const wrap = Math.ceil(NOW / TIME_SPAN) * TIME_SPAN;
    for (const t of [wrap - 0.2, wrap - 0.001, wrap, wrap + 0.3]) for (const late of [-1, 0, 0.25, 20]) expect(trip({ t }, t + late).t).toBeCloseTo(t, 3);
  });

  it('escrever de novo o que se leu dá o mesmo texto', () => {
    const text = writePosition({ ...REST, x: 1234.567, y: 7.891, z: -4321.098, yaw: 6.2831, pitch: 0.3, vx: 2.2, vy: -3.3, vz: 4.4, ship: 2 });
    expect(writePosition(readPosition(text, NOW)!)).toBe(text);
  });

  it('descarta o que não é uma posição', () => {
    const good = writePosition(REST);
    for (const bad of [null, undefined, 7, {}, [], '', good.slice(1), `${good}A`, `!${good.slice(1)}`, '_'.repeat(POSITION_LENGTH)]) expect(readPosition(bad, NOW)).toBeNull();
  });

  it('a postura sai do corpo, e a de quem morreu vale mais', () => {
    expect(postureOf({ mode: 'walk', running: true }, false)).toBe('run');
    expect(postureOf({ mode: 'air', running: true }, false)).toBe('air');
    expect(postureOf({ mode: 'swim', running: false }, false)).toBe('swim');
    expect(postureOf({ mode: 'ladder', running: false }, true)).toBe('down');
  });
});

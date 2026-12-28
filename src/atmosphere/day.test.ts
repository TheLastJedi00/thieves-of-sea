import { describe, expect, it } from 'vitest';
import { DAY_TRANSITION, HOURS, astroAt, changeHour, dayAt, steadyHour, type DayState } from './day';

const samples = (state: DayState, from: number, to: number, step = 0.05) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => dayAt(state, from + i * step));

describe('hora', () => {
  it('é determinística e serializável', () => {
    const state = changeHour(steadyHour('morning'), 'sunset', 100);
    const copy = JSON.parse(JSON.stringify(state)) as DayState;
    const later = dayAt(state, 105);
    dayAt(state, 101);
    expect(dayAt(copy, 105)).toEqual(later);
  });

  it('parada, vale só a hora escolhida', () => {
    for (const { id } of HOURS) {
      const day = dayAt(steadyHour(id), 1234);
      expect(day.mix[id]).toBe(1);
      expect(Object.values(day.mix).reduce((a, b) => a + b, 0)).toBe(1);
    }
  });

  it('põe cada astro na altura da spec', () => {
    const height = (id: (typeof HOURS)[number]['id']) => (Math.asin(astroAt(dayAt(steadyHour(id), 0)).direction.y) * 180) / Math.PI;
    expect(height('morning')).toBeCloseTo(22, 0);
    expect(height('noon')).toBeCloseTo(58, 0);
    expect(height('sunset')).toBeCloseTo(9, 0);
    expect(height('night')).toBeCloseTo(35, 0);
    expect(astroAt(dayAt(steadyHour('morning'), 0)).direction.x).toBeGreaterThan(0.8);
    expect(astroAt(dayAt(steadyHour('sunset'), 0)).direction.x).toBeLessThan(-0.8);
  });

  it('entre duas horas de sol, percorre o arco sem saltar nem apagar', () => {
    const state = changeHour(steadyHour('morning'), 'sunset', 0);
    const astros = samples(state, 0, DAY_TRANSITION).map(astroAt);
    expect(Math.max(...astros.map((a) => a.direction.y))).toBeGreaterThan(0.8);
    for (let i = 1; i < astros.length; i++) {
      const [a, b] = [astros[i - 1].direction, astros[i].direction];
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.06);
      expect(astros[i].strength).toBe(1);
      expect(Math.hypot(b.x, b.y, b.z)).toBeCloseTo(1, 9);
    }
  });

  it('só troca de astro, ou de lugar no céu, com a luz apagada', () => {
    const states: DayState[] = [
      changeHour(steadyHour('sunset'), 'night', 0),
      changeHour(steadyHour('night'), 'morning', 0),
      // Interrompida antes e depois da metade.
      changeHour(changeHour(steadyHour('sunset'), 'night', -3), 'morning', 0),
      changeHour(changeHour(steadyHour('sunset'), 'night', -5), 'morning', 0),
    ];
    for (const state of states) {
      const astros = samples(state, 0, DAY_TRANSITION, 0.02).map(astroAt);
      for (let i = 1; i < astros.length; i++) {
        const [a, b] = [astros[i - 1], astros[i]];
        const jump = Math.hypot(a.direction.x - b.direction.x, a.direction.y - b.direction.y, a.direction.z - b.direction.z);
        if (jump > 0.05) expect(Math.min(a.strength, b.strength)).toBeLessThan(0.02);
        expect(Math.abs(a.strength - b.strength)).toBeLessThan(0.02);
      }
    }
  });

  it('interrompida, parte da mistura daquele instante', () => {
    const first = changeHour(steadyHour('noon'), 'night', 0);
    const second = changeHour(first, 'morning', 3);
    expect(dayAt(second, 3).mix).toEqual(dayAt(first, 3).mix);
    expect(dayAt(second, 3 + DAY_TRANSITION).mix.morning).toBe(1);
  });
});

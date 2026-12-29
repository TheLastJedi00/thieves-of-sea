import { describe, expect, it } from 'vitest';
import { DAY_TRANSITION, HOURS, astroAt, changeHour, dayAt, hourAt, nextDawn, shownDay, steadyHour, type DayMoment, type DayState, type HourId } from './day';

const samples = (state: DayState, from: number, to: number, step = 0.05) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => shownDay(state, from + i * step));

const heightOf = (day: DayMoment) => (Math.asin(astroAt(day).direction.y) * 180) / Math.PI;
/** Uma meia-noite do jogo no fim de 2026: `t` tem a ordem de grandeza real. */
const MIDNIGHT = 1440 * 21_800;
const at = (hours: number, minutes = 0) => MIDNIGHT + 60 * hours + minutes;

/** Maior mudança entre amostras seguidas; trocar de astro com a luz apagada não conta. */
function largestSteps(days: readonly DayMoment[]) {
  const steps = { turn: 0, strength: 0, mix: 0 };
  days.slice(1).forEach((day, i) => {
    const [a, b] = [astroAt(days[i]), astroAt(day)];
    const turn = Math.hypot(a.direction.x - b.direction.x, a.direction.y - b.direction.y, a.direction.z - b.direction.z);
    if (a.body === b.body || Math.max(a.strength, b.strength) > 0.03) steps.turn = Math.max(steps.turn, turn);
    steps.strength = Math.max(steps.strength, Math.abs(a.strength - b.strength));
    for (const { id } of HOURS) steps.mix = Math.max(steps.mix, Math.abs(day.mix[id] - days[i].mix[id]));
  });
  return steps;
}

describe('dia de 24 minutos', () => {
  it('uma hora do jogo dura um minuto', () => {
    expect(hourAt(MIDNIGHT)).toBe(0);
    expect(hourAt(at(5, 30))).toBe(5.5);
    expect(hourAt(at(23, 59))).toBeCloseTo(23 + 59 / 60, 8);
    expect(hourAt(at(24))).toBe(0);
    expect(hourAt(-60)).toBe(23);
  });

  it.each<[HourId, number, number]>([
    ['night', at(-4, -15), at(4, 45)],
    ['morning', at(6, 15), at(8)],
    ['noon', at(10, 30), at(14, 30)],
    ['sunset', at(17, 45), at(18, 15)],
  ])('vale só a aparência %s no trecho dela, e fora dele não', (id, from, to) => {
    for (const t of [from, (from + to) / 2, to]) expect(dayAt(t).mix[id]).toBeCloseTo(1, 9);
    for (const t of [from - 5, to + 5]) expect(dayAt(t).mix[id]).toBeLessThan(1);
  });

  it('as horas somam 1, e a do meio de cada troca vale metade', () => {
    for (let t = at(0); t < at(24); t += 7) expect(Object.values(dayAt(t).mix).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(dayAt(at(9, 15)).mix.noon).toBeCloseTo(0.5, 9);
    expect(dayAt(at(5, 30)).mix.morning).toBeCloseTo(0.5, 9);
    expect(dayAt(at(19)).mix.night).toBeCloseTo(0.5, 9);
  });

  it('o sol e a lua vão do leste ao oeste pelo sul, nas alturas da spec', () => {
    expect(heightOf(dayAt(at(5, 31)))).toBeCloseTo(2, 0);
    expect(heightOf(dayAt(at(12, 15)))).toBeCloseTo(58, 6);
    expect(heightOf(dayAt(at(18, 15)))).toBeCloseTo(12, 0);
    expect(heightOf(dayAt(at(19, 1)))).toBeCloseTo(10, 0);
    expect(heightOf(dayAt(at(24, 15)))).toBeCloseTo(45, 6);
    for (const [rise, middle, set] of [[at(5, 31), at(12, 15), at(18, 59)], [at(19, 1), at(24, 15), at(29, 29)]]) {
      expect(astroAt(dayAt(rise)).direction.x).toBeGreaterThan(0.98);
      expect(astroAt(dayAt(middle)).direction.z).toBeGreaterThan(0.5);
      expect(astroAt(dayAt(set)).direction.x).toBeLessThan(-0.98);
    }
  });

  it('24 h contínuas, com os dois astros trocados no apagar da luz', () => {
    const days = Array.from({ length: 14_401 }, (_, i) => dayAt(MIDNIGHT + i / 10));
    const swaps = days.flatMap((day, i) => (i > 0 && astroAt(day).body !== astroAt(days[i - 1]).body ? [i / 10] : []));
    expect(swaps).toHaveLength(2);
    expect(swaps[0]).toBeCloseTo(330, 0);
    expect(swaps[1]).toBeCloseTo(1140, 0);
    for (const t of [at(5, 30), at(19)]) expect(astroAt(dayAt(t)).strength).toBeLessThan(1e-9);
    const steps = largestSteps(days);
    // Em 0,1 s: 0,04 grau de caminho e 0,4% de luz.
    expect(steps.turn).toBeLessThan(7e-4);
    expect(steps.strength).toBeLessThan(4e-3);
    expect(steps.mix).toBeLessThan(2e-3);
  });

  it('dá o mesmo resultado em qualquer ordem, dia após dia', () => {
    const later = dayAt(at(17));
    dayAt(at(2));
    expect(dayAt(at(17))).toEqual(later);
    expect(dayAt(at(17 + 24 * 50))).toEqual(later);
  });
});

describe('próxima manhã', () => {
  it('é o primeiro 05:30 depois do instante, nunca o próprio', () => {
    const dawn = at(5, 30);
    for (const t of [dawn - 1, dawn - 1e-6, dawn - 2 ** -28]) expect(nextDawn(t)).toBe(dawn);
    for (const t of [dawn, dawn + 2 ** -28, dawn + 1]) expect(nextDawn(t)).toBe(dawn + 1440);
    expect(nextDawn(0)).toBe(330);
  });

  it('a luz acesa de dia arde até a manhã seguinte; a da madrugada, só até a mesma', () => {
    expect(nextDawn(at(14))).toBe(at(29, 30));
    expect(nextDawn(at(22))).toBe(at(29, 30));
    expect(nextDawn(at(3))).toBe(at(5, 30));
  });

  it('é sempre 05:30, a até 24 minutos', () => {
    for (let t = at(0) + 0.37; t < at(72); t += 13.7) {
      const dawn = nextDawn(t);
      expect(hourAt(dawn)).toBe(5.5);
      expect(dawn - t).toBeGreaterThan(0);
      expect(dawn - t).toBeLessThanOrEqual(1440);
    }
  });
});

describe('hora imposta', () => {
  it('do relógio, é o próprio ciclo', () => {
    for (let h = 0; h < 24; h++) expect(shownDay(steadyHour('clock'), at(h))).toEqual(dayAt(at(h)));
  });

  it('sai do relógio e volta a ele em 8 s, sem saltos, a qualquer hora', () => {
    for (let h = 0; h < 24; h += 0.25) {
      for (const { id } of HOURS) {
        // 3 s antes de cada quarto de hora: pega o relógio trocando de astro no meio da transição.
        const t = at(h) - 3;
        for (const state of [changeHour(steadyHour('clock'), id, t), changeHour(steadyHour(id), 'clock', t)]) {
          const { turn, strength } = largestSteps(samples(state, t, t + DAY_TRANSITION + 1));
          expect(turn).toBeLessThan(0.04);
          expect(strength).toBeLessThan(0.03);
        }
        expect(shownDay(changeHour(steadyHour(id), 'clock', t), t + DAY_TRANSITION)).toEqual(dayAt(t + DAY_TRANSITION));
      }
    }
  });

  it('é determinística e serializável', () => {
    const state = changeHour(steadyHour('morning'), 'sunset', 100);
    const copy = JSON.parse(JSON.stringify(state)) as DayState;
    const later = shownDay(state, 105);
    shownDay(state, 101);
    expect(shownDay(copy, 105)).toEqual(later);
  });

  it('parada, vale só a hora escolhida', () => {
    for (const { id } of HOURS) {
      const day = shownDay(steadyHour(id), 1234);
      expect(day.mix[id]).toBe(1);
      expect(Object.values(day.mix).reduce((a, b) => a + b, 0)).toBe(1);
    }
  });

  it('imposta, põe cada astro na altura da spec', () => {
    const height = (id: HourId) => heightOf(shownDay(steadyHour(id), 0));
    expect(height('morning')).toBeCloseTo(27, 0);
    expect(height('noon')).toBeCloseTo(58, 0);
    expect(height('sunset')).toBeCloseTo(12, 0);
    expect(height('night')).toBeCloseTo(45, 0);
    expect(astroAt(shownDay(steadyHour('morning'), 0)).direction.x).toBeGreaterThan(0.75);
    expect(astroAt(shownDay(steadyHour('sunset'), 0)).direction.x).toBeLessThan(-0.8);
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
    expect(shownDay(second, 3).mix).toEqual(shownDay(first, 3).mix);
    expect(shownDay(second, 3 + DAY_TRANSITION).mix.morning).toBe(1);
  });
});

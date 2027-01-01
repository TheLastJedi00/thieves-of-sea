import { describe, expect, it } from 'vitest';
import { createControls } from '../controls/ship-controls';
import { startVoyage, VOYAGE_TICK } from '../controls/voyage';
import { intact, waterAt } from '../damage/damage';
import { courseAt } from '../sea/ship-motion';
import { seaTime, serverMs } from './schema';
import { modelOf, OPEN } from './test-fleet';
import { ADRIFT_TIME, holdDamage, isLaidUp, layUp, vanishTime } from './vacancy';

const NOW = 31_536_000;
const ms = (t: number): number => serverMs(NOW + t);
const exits = (...times: (number | null)[]) => (seat: number) => (times[seat] === null ? null : ms(times[seat]!));
const present = (...entries: [seat: number, t: number][]) => new Map(entries.map(([seat, t]) => [seat, { c: ms(t) }]));

describe('navio sem ninguém', () => {
  it('some 30 s depois da última saída, e não da primeira', () => {
    expect(vanishTime([0, 1], new Map(), exits(0, 40))).toBeCloseTo(NOW + 40 + ADRIFT_TIME, 3);
  });

  it('com alguém a bordo, ou antes de alguém sair, não some', () => {
    expect(vanishTime([0, 1], present([1, -500]), exits(0, null))).toBeNull();
    expect(vanishTime([0, 1], new Map(), exits(null, null))).toBeNull();
    // Voltou antes dos 30 s.
    expect(vanishTime([0, 1], present([0, 29]), exits(0, -10))).toBeNull();
  });

  it('quem volta depois ainda sabe quando ele sumiu, e só a viagem de antes disso é de um navio a acordar', () => {
    const at = vanishTime([0, 1], present([0, 400]), exits(0, -10))!;
    expect(at).toBeCloseTo(NOW + ADRIFT_TIME, 3);
    expect(isLaidUp(startVoyage(OPEN, NOW), at)).toBe(true);
    expect(isLaidUp(startVoyage(OPEN, NOW + 401), at)).toBe(false);
  });

  it('volta onde sumiu, parado: velas recolhidas, cordas largadas e a âncora que descia no fundo', () => {
    const ship = modelOf('sloop');
    const controls = createControls(ship, 0);
    const working = { ...controls, sails: controls.sails.map(() => ({ value: 1, rate: 0, since: NOW })), helm: { value: 0.5, rate: 0.1, since: NOW }, anchor: { value: 0, rate: 1 / 3, since: NOW + 29 } };
    const start = startVoyage(OPEN, NOW);
    const voyage = { ...start, course: { ...start.course, fromSpeed: 3, speed: 3 } };
    const { voyage: later, controls: rest } = layUp(voyage, working, ship, NOW + 30, NOW + 500);
    const place = courseAt(later.course, NOW + 900);
    expect(Math.hypot(place.x - OPEN.x, place.z - OPEN.z)).toBeGreaterThan(5);
    expect(place).toEqual(courseAt(later.course, NOW + 500));
    expect(later.tick * VOYAGE_TICK).toBeCloseTo(NOW + 500, 1);
    expect([...rest.sails, ...rest.yards, rest.helm, rest.anchor].every(({ rate, since }) => rate === 0 && since === NOW + 500)).toBe(true);
    expect([rest.sails[0].value, rest.anchor.value]).toEqual([0, 1]);
    expect(seaTime(ms(0))).toBeCloseTo(NOW, 6);
  });

  it('a água, a trégua e os consertos param enquanto não há ninguém; o que encheu antes fica no fundo', () => {
    const { hull } = modelOf('sloop');
    const hole = { slot: 0, source: 'ball', mend: { value: 0.2, rate: 0.1, since: NOW } } as const;
    const leaking = { ...intact(hull, NOW, 2, NOW + 60), holes: [hole] };
    const held = holdDamage(leaking, hull, NOW + 30, NOW + 5000);
    expect(held.water).toEqual({ amount: waterAt(leaking, hull, NOW + 30), since: NOW + 5000 });
    expect(held).toMatchObject({ life: 2, truceUntil: NOW + 5030, holes: [{ mend: { rate: 0 } }] });
    // De novo, sem ter chegado a acordar: nada se soma duas vezes.
    expect(holdDamage(held, hull, NOW + 30, NOW + 6000)).toMatchObject({ water: { amount: held.water.amount, since: NOW + 6000 }, truceUntil: NOW + 6030 });
    const full = { ...leaking, water: { amount: hull.capacity, since: NOW } };
    expect(holdDamage(full, hull, NOW + 30, NOW + 5000)).toBe(full);
  });
});

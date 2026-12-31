import { describe, expect, it } from 'vitest';
import { anchored, DEEP, FLEET, NOW, off, sailing, SHELF, together } from '../controls/ram-suite';
import type { Grounding } from '../controls/grounding';
import { sailAngle } from '../controls/sailing';
import { rigTargets } from '../ships/rig-targets';
import { RAM } from './balance';
import { intact, sinksAt, strike, type Blow, type ShipDamage } from './damage';
import { reaches } from './ramming';
import { pairOf, ramBlow, type Rigged } from './sources';
import { HULLS } from './test-hulls';

const SHIPS = HULLS.map((ship, i) => ({ ...ship, sail: FLEET[i], plan: FLEET[i].profile.plan, targets: rigTargets(ship.config, ship.shape) }));
const rigOf = (i: number, angle = 0): Rigged => ({ targets: SHIPS[i].targets, state: { angle: () => angle } });
const [SLOOP, BRIGANTINE, GALLEON] = [0, 1, 2];

/** `a` investe de proa, a `speed`, contra o costado de bombordo de `b`, parado, `along` metros à ré do meio. */
function ram(a: number, b: number, speed: number, along = 0, held = false) {
  const [one, two] = [SHIPS[a].sail, SHIPS[b].sail];
  const start = off({ x: 0, z: along }, -Math.PI / 2, one.hull.length / 2 + two.hull.beam / 2 + 3);
  const still = sailing('1', two, { x: 0, z: 0, heading: 0 }, 0, 0);
  const fleet = [sailing('0', one, { ...start, heading: Math.PI / 2 }, speed, 1), held ? anchored(still) : still];
  // As velas não mudam a velocidade do ensaio.
  fleet[0].voyage = { ...fleet[0].voyage, course: { ...fleet[0].voyage.course, speedAt: NOW } };
  together(fleet, NOW + 1.5, held ? SHELF : DEEP);
  const [hits, takes] = fleet.map(({ groundings }) => groundings[0]);
  // A velocidade da tabela, exata: a do vento difere em décimos.
  const exact = (shock: Grounding): Grounding => ({ ...shock, speed, jolt: (shock.jolt! / shock.speed) * speed });
  return { hits: exact(hits), takes: exact(takes) };
}
const blowOn = (i: number, shock: Grounding, other: number, me: string, damage: ShipDamage = intact(SHIPS[i].hull, NOW), angle = 0): Blow | null => ramBlow(SHIPS[i].hull, damage, rigOf(i, angle), shock, me, SHIPS[other].plan);

describe('a tabela de casos', () => {
  it.each([
    { name: 'Chalupa a 7 m/s contra Chalupa parada', a: SLOOP, b: SLOOP, speed: 7, held: false, jolts: [3.5, 3.5], holes: [1, 2] },
    { name: 'Chalupa a 7 m/s contra Galeão ancorado', a: SLOOP, b: GALLEON, speed: 7, held: true, jolts: [6.6, 0.4], holes: [2, 0] },
    { name: 'Bergantim a 6 m/s contra Galeão parado', a: BRIGANTINE, b: GALLEON, speed: 6, held: false, jolts: [4.6, 1.4], holes: [2, 1] },
    { name: 'Galeão a 5 m/s contra Bergantim parado', a: GALLEON, b: BRIGANTINE, speed: 5, held: false, jolts: [1.1, 3.9], holes: [0, 2] },
    { name: 'Galeão a 5 m/s contra Chalupa parada', a: GALLEON, b: SLOOP, speed: 5, held: false, jolts: [0.3, 4.7], holes: [0, 3] },
  ])('$name', ({ a, b, speed, held, jolts, holes }) => {
    const { hits, takes } = ram(a, b, speed, 0, held);
    expect(hits.jolt).toBeCloseTo(jolts[0], 1);
    expect(takes.jolt).toBeCloseTo(jolts[1], 1);
    const [mine, his] = [blowOn(a, hits, b, '0'), blowOn(b, takes, a, '1')];
    expect([mine?.holes.length ?? 0, his?.holes.length ?? 0]).toEqual(holes);
    // Todos a bombordo, os baixos primeiro.
    const slots = SHIPS[b].hull.slots;
    for (const slot of his?.holes ?? []) expect(slots[slot].side).toBe(-1);
    const low = (his?.holes ?? []).map((slot) => slots[slot].low);
    expect(low).toEqual([...low].sort((x, y) => Number(y) - Number(x)));
    if (mine && his) expect(mine.id).toBe(his.id);
  });
});

it('três furos na Chalupa deixam 62 s, e o mesmo par só fere uma vez a cada 3 s', () => {
  const { takes } = ram(GALLEON, SLOOP, 5);
  const { hull } = SHIPS[SLOOP];
  const first = blowOn(SLOOP, takes, GALLEON, '1')!;
  const damage = strike(intact(hull, NOW), first, hull);
  expect(first.id).toMatch(/^ram:0-1:/);
  // 61,4 s pela fórmula da água.
  expect(sinksAt(damage, hull)! - takes.t).toBeGreaterThan(61);
  const again = (seconds: number, other = '0'): Blow | null => blowOn(SLOOP, { ...takes, other, t: takes.t + seconds }, GALLEON, '1', damage);
  expect(again(0)).toBeNull();
  expect(again(RAM.rest - 0.05)).toBeNull();
  expect(again(RAM.rest)).not.toBeNull();
  // Outro navio é outro par.
  expect(again(1, '2')).not.toBeNull();
  expect(pairOf('2', '1')).toBe(pairOf('1', '2'));
});

it('em trégua, nenhum dos dois leva dano', () => {
  const { takes } = ram(GALLEON, SLOOP, 5);
  const { hull, plan } = SHIPS[SLOOP];
  expect(ramBlow(hull, intact(hull, NOW), rigOf(SLOOP), takes, '1', plan, true)).toBeNull();
  const spared = intact(hull, NOW, 1, takes.t + 10);
  expect(strike(spared, blowOn(SLOOP, takes, GALLEON, '1', spared)!, hull)).toBe(spared);
});

it('o tranco racha só o mastro a até 4 m, e só de 2,5 m/s para cima', () => {
  const { targets, hull } = SHIPS[GALLEON];
  const shock = (z: number, jolt: number): Grounding => ({ t: NOW, kind: 'ship', other: '0', point: { x: -4.4, y: 0, z }, normal: { x: 1, y: 0, z: 0 }, speed: jolt, jolt, strength: 1, berth: { x: -200, z: 0, heading: 0 } });
  targets.masts.forEach(({ z }, i) => {
    expect(blowOn(GALLEON, shock(z + 1, 3), SLOOP, '1')!.masts).toEqual([i]);
    expect(blowOn(GALLEON, shock(z + 1, 2.4), SLOOP, '1')!.masts).toEqual([]);
  });
  const far = Math.max(...targets.masts.map(({ z }) => z)) + 4.5;
  expect(blowOn(GALLEON, shock(far, 3), SLOOP, '1')!.masts).toEqual([]);
  expect(blowOn(GALLEON, shock(0, 3), SLOOP, '1')!.side).toBe(1);
  expect(hull.masts).toBe(3);
});

it('quebra a verga que está sobre o convés do outro, no ângulo do momento', () => {
  const { shape, config, sail } = SHIPS[GALLEON];
  // Um Bergantim encostado no costado de estibordo.
  const berth = { x: shape.halfWidthAt(0.5, 1) + config.hull.beam * 0.33 + 0.5, z: 0, heading: 0 };
  const shock: Grounding = { t: NOW, kind: 'ship', other: '0', point: { x: 4.4, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 }, speed: 3, jolt: 3, strength: 1, berth };
  const blow = (angle: number, jolt = 3): readonly number[] => blowOn(GALLEON, { ...shock, jolt }, BRIGANTINE, '1', undefined, angle)?.yards ?? [];
  const wide = blow(0);
  expect(wide.length).toBeGreaterThan(0);
  expect(blow(0, 2.4)).toEqual([]);
  // Giradas ao longo do casco, as vergas redondas não alcançam.
  expect(blow(Math.PI / 2)).not.toEqual(wide);
  // Mastro caído não tem verga.
  const { targets } = SHIPS[GALLEON];
  expect(ramBlow(SHIPS[GALLEON].hull, intact(SHIPS[GALLEON].hull, NOW), { targets, state: { angle: () => 0, isDown: () => true } }, shock, '1', SHIPS[BRIGANTINE].plan)!.yards).toEqual([]);
  expect(sailAngle(sailing('0', sail, berth, 0, 1).controls, config.masts, 0, NOW)).toBe(0);
});

it('um trecho sobre a planta', () => {
  const hull = { plan: SHIPS[SLOOP].plan, place: { x: 10, z: 5, heading: Math.PI / 2 } };
  expect(reaches(hull, { x: 0, z: 5 }, { x: 30, z: 5 })).toBe(true);
  expect(reaches(hull, { x: 10, z: 5 }, { x: 10.1, z: 5 })).toBe(true);
  expect(reaches(hull, { x: 0, z: 9 }, { x: 30, z: 9 })).toBe(false);
  expect(reaches(hull, { x: 0, z: 5 }, { x: 2, z: 5 })).toBe(false);
});

it('num roçar de lado a lado, sem pancada, nada quebra', () => {
  const one = sailing('0', SHIPS[SLOOP].sail, { x: 9.5, z: 18, heading: -0.2 }, 7, 1);
  const two = sailing('1', SHIPS[GALLEON].sail, { x: 0, z: 0, heading: 0 }, 0, 0);
  together([one, two], NOW + 10);
  expect(one.groundings.length + two.groundings.length).toBeGreaterThan(0);
  for (const shock of one.groundings) expect(blowOn(SLOOP, shock, GALLEON, '0')?.masts ?? []).toEqual([]);
  for (const shock of two.groundings) expect(blowOn(GALLEON, shock, SLOOP, '1')).toBeNull();
});

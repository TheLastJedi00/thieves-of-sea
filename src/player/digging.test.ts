import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import { landSpace } from '../world/land-space';
import { digSpotsOf } from '../world/places';
import { ShovelRack, SHOVEL_RETURN } from '../items/shovels';
import { DIG_REACH, DIG_TIME, digPlace, EMPTY_TIME, HOLE_TIME, NOWHERE, stepDig, withHole, type Digging, type DigPlace } from './digging';
import { overlaps, STEP_HEIGHT, supportAt } from './nav';

const T = 31_400_000;
const PLACE: DigPlace = { x: 10, y: 2, z: 5, island: 'ilha', spot: 1 };
/** Quanto se leva segurando sem parar, com `people` cavando e um quadro a cada `dt`. */
function timeOf(buried: boolean, people: number, dt = 1 / 60): number {
  let state: Digging | null = null;
  for (let i = 0; i < 2000 / dt; i++) {
    const { digging, done } = stepDig(state, { place: PLACE, pressed: i === 0, held: true, buried, people }, T + i * dt);
    if (done) return i * dt;
    state = digging;
  }
  return Infinity;
}

describe('cavar', () => {
  it('12 s sozinho, 6 em dois e 4 num lugar vazio, em qualquer taxa de quadros', () => {
    for (const dt of [1 / 60, 1 / 20, 0.2]) {
      expect(Math.abs(timeOf(true, 1, dt) - DIG_TIME)).toBeLessThanOrEqual(dt + 1e-6);
      expect(Math.abs(timeOf(true, 2, dt) - DIG_TIME / 2)).toBeLessThanOrEqual(dt + 1e-6);
      expect(Math.abs(timeOf(false, 1, dt) - EMPTY_TIME)).toBeLessThanOrEqual(dt + 1e-6);
    }
    expect([DIG_TIME, EMPTY_TIME]).toEqual([12, 4]);
  });

  it('quem solta, sai do lugar ou volta de uma aba escondida não ganha tempo', () => {
    const begun = stepDig(null, { place: PLACE, pressed: true, held: true, buried: true, people: 1 }, T).digging;
    const go = (over: object, t = T + 0.1) => stepDig(begun, { place: PLACE, pressed: false, held: true, buried: true, people: 1, ...over }, t);
    expect(go({}).digging?.done).toBeCloseTo(0.1 / DIG_TIME);
    expect(go({ held: false }).digging).toBeNull();
    expect(go({ place: null }).digging).toBeNull();
    expect(go({ place: { ...PLACE, x: PLACE.x + 1 } }).digging).toBeNull();
    expect(go({}, T + 600)).toMatchObject({ done: false, digging: { done: 0.5 / DIG_TIME } });
    expect(stepDig(null, { place: PLACE, pressed: false, held: true, buried: true, people: 1 }, T).digging).toBeNull();
  });

  it('o buraco some em 2 min, e no mesmo lugar não há dois', () => {
    const one = withHole([], PLACE, T);
    expect(one).toEqual([{ x: 10, y: 2, z: 5, until: T + HOLE_TIME }]);
    expect(withHole(one, { ...PLACE, x: 10.3 }, T + 10)).toHaveLength(1);
    expect(withHole(one, { ...PLACE, x: 14 }, T + 10)).toHaveLength(2);
    expect(withHole(one, { ...PLACE, x: 14 }, T + HOLE_TIME)).toHaveLength(1);
  });

  it('a pá só entra na terra: nem na água, nem num cais ou numa pedra mais alta que o chão', () => {
    const [island] = ISLANDS.filter(({ digs }) => digs?.length);
    const [{ x, y, z }] = digSpotsOf(island);
    expect(digPlace({ x, y: y + 1, z }, 0, island, LAND)).toBeNull();
    expect(digPlace({ x: 1500, y: 0, z: 1000 }, 0, null, LAND)).toBeNull();
    const flat = (height: number) => ({ terrainAt: () => height });
    expect(digPlace({ x: 0, y: 0, z: 0 }, 0, island, flat(0))).toBeNull();
    expect(digPlace({ x: 0, y: 3, z: 0 }, 0, island, flat(3))).toMatchObject({ spot: NOWHERE, z: -0.7 });
  });

  it('em todo lugar de cavar do mundo, alguém de pé o alcança com a pá; a 3 m, já não', () => {
    const lost: string[] = [];
    for (const island of ISLANDS) {
      digSpotsOf(island).forEach(({ id, x, z }, spot) => {
        expect(spot).toBeLessThan(NOWHERE);
        const stands = (reach: number) => Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).flatMap((yaw) => {
          // De costas para onde se anda: a pá entra no meio do lugar.
          const [fx, fz] = [x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach];
          const floor = supportAt(landSpace(), fx, fz, LAND.terrainAt(fx, fz), STEP_HEIGHT);
          return floor && !overlaps(landSpace(), fx, fz, floor.y) ? [digPlace({ x: fx, y: floor.y, z: fz }, yaw, island, LAND)] : [];
        });
        if (!stands(0.7).some((place) => place?.spot === spot)) lost.push(id);
        for (const place of stands(0.7 + DIG_REACH + 0.1)) if (place) expect(place.spot === spot, id).toBe(false);
      });
    }
    expect(lost).toEqual([]);
  });
});

describe('pás do suporte', () => {
  const hand = (seat: number, shovel: boolean, near = false) => ({ seat, shovel, near });

  it('as do navio menos as que estão nas mãos; largada longe, volta em 60 s, e ao pé do suporte, na hora', () => {
    const rack = new ShovelRack(2);
    expect(rack.count([hand(0, false), hand(1, false)], T)).toBe(2);
    expect(rack.count([hand(0, true), hand(1, false)], T + 1)).toBe(1);
    expect(rack.count([hand(0, true), hand(1, true)], T + 2)).toBe(0);
    expect(rack.count([hand(0, false, true), hand(1, true)], T + 3)).toBe(1);
    expect(rack.count([hand(0, false), hand(1, false)], T + 4)).toBe(1);
    expect(rack.count([hand(0, false), hand(1, false)], T + 4 + SHOVEL_RETURN - 0.1)).toBe(1);
    expect(rack.count([hand(0, false), hand(1, false)], T + 4 + SHOVEL_RETURN)).toBe(2);
  });

  it('quem sai do jogo com uma a perde, e a conta nunca passa do navio nem fica negativa', () => {
    const rack = new ShovelRack(2);
    rack.count([hand(0, true), hand(1, true), hand(2, true)], T);
    expect(rack.count([hand(0, true), hand(1, true), hand(2, true)], T)).toBe(0);
    expect(rack.count([], T + 1)).toBe(0);
    expect(rack.count([], T + 1 + SHOVEL_RETURN)).toBe(2);
  });
});

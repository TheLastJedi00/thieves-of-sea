import { beforeAll, describe, expect, it } from 'vitest';
import type { Grounding } from '../controls/grounding';
import { VOYAGE_TICK } from '../controls/voyage';
import { TRUCE_TIME } from '../damage/homecoming';
import { GROUND, STORM } from '../damage/balance';
import { shipPoint } from '../sea/ship-motion';
import { steadySea } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import type { ShipSlot } from '../net/position';
import { MAP_HALF } from '../world/map';
import { hullOf } from '../ships/damage-model';
import { SoloDamage } from './solo-damage';
import { createVessel, freshState, type Vessel } from './vessel';

const T = 31_400_000;
const objects = new Map<string, ReturnType<typeof buildShip>>();
beforeAll(() => SHIPS.forEach((config) => objects.set(config.id, buildShip(config))), 120_000);

const vessel = (index: number, slot: ShipSlot): Vessel => {
  const object = objects.get(SHIPS[index].id)!;
  const { parts, guns } = object.userData as ShipUserData;
  return createVessel(object, SHIPS[index], slot, false, freshState(SHIPS[index], { lamps: parts.lamps.spots, guns }, { x: 1500, z: 1500, heading: 0.7 }, T), () => steadySea('open'));
};
const shock = (over: Partial<Grounding>): Grounding => ({ t: T, kind: 'obstacle', point: { x: 1, y: -1, z: 0 }, normal: { x: -1, y: 0, z: 0 }, speed: 3, strength: 0.5, ...over });

describe.each([0, 1, 2])('o que fere o navio de quem está sozinho: %i', (index) => {
  const setup = () => {
    const [own, other] = [vessel(index, 0), vessel((index + 1) % 3, 1)];
    const wounds = new SoloDamage(own, (slot) => (slot === 0 ? own : slot === 1 ? other : null));
    return { own, other, wounds, holes: (slot: ShipSlot = 0) => wounds.damageOf(slot)?.holes ?? [] };
  };

  it('o encalhe fura no bordo que bateu, com descanso entre um golpe e outro', () => {
    const { own, wounds, holes } = setup();
    wounds.bump(own, shock({ speed: 1 }), null, T);
    expect(holes()).toEqual([]);
    wounds.bump(own, shock({}), null, T);
    expect(holes().map(({ slot, source }) => [hullOf(own.config).slots[slot].side, source])).toEqual([[1, 'ground']]);
    wounds.bump(own, shock({ t: T + 1 }), null, T + 1);
    expect(holes()).toHaveLength(1);
    wounds.bump(own, shock({ t: T + GROUND.rest + 1 }), null, T + GROUND.rest + 1);
    expect(holes()).toHaveLength(2);
  });

  it('a batida noutro navio fura, a não ser que um dos dois esteja em trégua', () => {
    const ram = shock({ kind: 'ship', other: '1', jolt: 3, berth: { x: 8, z: 0, heading: 0 } });
    const { own, other, wounds, holes } = setup();
    wounds.bump(own, ram, other, T);
    expect(holes()).toHaveLength(2);
    expect(wounds.damageOf(0)!.masts.some(({ hits }) => hits === 1)).toBe(true);
    for (const calm of [0, 1] as const) {
      const again = setup();
      const ship = calm === 0 ? again.own : again.other;
      again.wounds.fill(ship, 1, T - 40);
      again.wounds.renew(ship, T - 10);
      again.other.damage = again.wounds.damageOf(1);
      again.wounds.bump(again.own, ram, again.other, T);
      expect(again.holes()).toEqual([]);
      again.wounds.bump(again.own, { ...ram, t: T + TRUCE_TIME }, again.other, T + TRUCE_TIME);
      expect(again.holes()).toHaveLength(2);
    }
  });

  it('a bomba que explode a bordo fura de dentro e conta uma vez só', () => {
    const { own, wounds, holes } = setup();
    const slot = hullOf(own.config).slots.find((it) => it.low)!;
    const position = shipPoint(own.frame.poseAt(T), slot.position.x * 0.8, slot.position.y, slot.position.z);
    const blast = { id: 'ship-0-burst-1', t: T, position };
    wounds.blast(own, blast, T);
    const { length } = holes();
    expect(length).toBeGreaterThan(0);
    wounds.blast(own, blast, T + 0.1);
    expect(holes()).toHaveLength(length);
  });

  it('a Tempestade fura no alto; fora dela, a mesma batida não', () => {
    const { own, wounds, holes } = setup();
    const points = [{ x: 0, y: 0, z: -5 }];
    const slams = (t: number) => [{ point: 0, tick: Math.round(t / VOYAGE_TICK), strength: 0.8, seed: 3 }];
    wounds.slam(own, slams(T), points, 0.3, T);
    expect(holes()).toEqual([]);
    wounds.slam(own, slams(T), points, 1, T);
    wounds.slam(own, slams(T + 5), points, 1, T + 5);
    expect(holes().map(({ slot }) => hullOf(own.config).slots[slot].low)).toEqual([false]);
    wounds.slam(own, slams(T + STORM.rest + 1), points, 1, T + STORM.rest + 1);
    expect(holes()).toHaveLength(2);
  });

  it('as Águas Negras furam a cada 5 s, e quem sai delas recomeça a conta', () => {
    const { own, wounds, holes } = setup();
    const out = { x: MAP_HALF + 10, z: 0 };
    const stay = (place: { x: number; z: number }, from: number, to: number) => {
      for (let t = from; t < to; t += 1 / 30) wounds.roam(own, place, T + t);
    };
    stay(out, 0, 4.9);
    expect(holes()).toHaveLength(0);
    stay(out, 4.9, 5.2);
    expect(holes()).toHaveLength(1);
    stay({ x: 0, z: 0 }, 5.2, 8);
    stay(out, 8, 12.9);
    expect(holes()).toHaveLength(1);
    stay(out, 12.9, 13.2);
    expect(holes()).toHaveLength(2);
  });

  it('a rota sente o dano, e o navio inteiro não tem nenhum', () => {
    const { own, wounds } = setup();
    expect(wounds.woundsOf(own)).toBeUndefined();
    wounds.fill(own, 0.5, T);
    expect(wounds.woundsOf(own)!.speedAt(T)).toBeCloseTo(0.75);
  });
});

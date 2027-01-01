import { describe, expect, it } from 'vitest';
import { intact, strike } from '../damage/damage';
import type { Landing } from '../combat/projectiles';
import { modelOf } from '../net/test-fleet';
import type { BlowOf } from '../net/damage-keeper';
import type { Session, ShipState } from '../net/session';
import { CrewDamage } from './aboard';
import type { Vessel } from './vessel';

const T = 31_400_000;
const { hull, rig } = modelOf('sloop');
const rigged = { targets: rig, state: { angle: () => 0, isDown: () => false } };
const pose = { x: 100, y: 0, z: 50, yaw: 0, pitch: 0, roll: 0 };

describe('o dano em rede, visto por este cliente', () => {
  const setup = () => {
    const heard: { t: number; blowOf: BlowOf }[] = [];
    const calls: unknown[] = [];
    const session = { slot: 1, damage: { hurt: (t: number, blowOf: BlowOf) => heard.push({ t, blowOf }), nailed: (holding: boolean) => (calls.push(holding), holding), dip: () => 0.5, pourBack: (water: number) => calls.push(water) } } as unknown as Session;
    const damage = new CrewDamage(session);
    const ship = (slot: number) => ({ slot, frame: { poseAt: () => pose } }) as unknown as Vessel;
    return { damage, heard, calls, ship };
  };
  const { x, y, z } = hull.slots[0].position;
  const landing = { shot: { id: '5-9', t: T - 1 }, thrown: false, from: 'ship-0', impact: { t: T, explodes: false, ship: 'ship-1', strike: { part: 'hull', index: 0, point: { x, y, z }, toward: 1, ship: 'ship-1' } } } as unknown as Landing;

  it('só fala do navio dele: o dos outros é com a tripulação de lá', () => {
    const { damage, heard, ship } = setup();
    damage.land(ship(0), landing);
    damage.blast(ship(0), { id: 'x', t: T, position: pose });
    damage.slam(ship(0), [{} as never], {} as never, 1, T);
    expect(heard).toEqual([]);
    damage.land(ship(1), landing);
    expect(heard).toHaveLength(1);
    expect(heard[0].t).toBe(T);
  });

  it('a mesma bala, vista por dois, tem a mesma identidade e fura uma vez', () => {
    const [one, two] = [setup(), setup()];
    for (const { damage, ship } of [one, two]) damage.land(ship(1), landing);
    let state = intact(hull, T - 10);
    for (const { heard: [{ blowOf }] } of [one, two]) {
      const blow = blowOf(hull, intact(hull, T - 10), rigged)!;
      expect(blow.holes).toHaveLength(1);
      state = strike(state, blow, hull);
    }
    expect(state.holes).toHaveLength(1);
  });

  it('lê o dano dos navios do quadro, e a tábua e o balde vão à sessão', () => {
    const { damage, calls } = setup();
    expect(damage.damageOf(0)).toBeNull();
    const hurt = intact(hull, T);
    damage.update([{ slot: 0, damage: hurt } as unknown as ShipState]);
    expect(damage.damageOf(0)).toBe(hurt);
    expect(damage.work(null, T, true)).toBe(true);
    expect(damage.dip(T)).toBe(0.5);
    damage.pourBack(0.25);
    expect(calls).toEqual([true, 0.25]);
  });
});

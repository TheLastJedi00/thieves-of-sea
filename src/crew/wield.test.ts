import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SWING_TIME } from '../combat/arm-motion';
import { GUNS, SWORD } from '../combat/arms';
import { ARM_KINDS } from '../items/items';
import { turnOf, wieldOf, type Wield } from './wield';

const SHOULDER = { right: new Vector3(0.2, 1.42, 0), left: new Vector3(-0.2, 1.42, 0) };
const idle = (kind: Wield['kind']): Wield => ({ kind, used: Infinity, reload: -1 });
const finite = (v: Vector3): boolean => [v.x, v.y, v.z].every(Number.isFinite);

describe('como os outros seguram as armas', () => {
  it('o rifle pede as duas mãos; o revólver e a espada, uma', () => {
    expect(wieldOf(idle('rifle'), 0, 0).handL).not.toBeNull();
    expect(wieldOf(idle('revolver'), 0, 0).handL).toBeNull();
    expect(wieldOf(idle('sword'), 0, 0).handL).toBeNull();
  });

  it('as armas de fogo apontam para onde se olha', () => {
    for (const kind of ['revolver', 'rifle'] as const) {
      const { point } = wieldOf(idle(kind), 0.5, 0.3);
      expect(point.x).toBeCloseTo(-Math.sin(0.5) * Math.cos(0.3));
      expect(point.y).toBeCloseTo(Math.sin(0.3));
      expect(point.z).toBeCloseTo(-Math.cos(0.5) * Math.cos(0.3));
    }
  });

  it('a espada fica em guarda, com a ponta para o alto', () => expect(wieldOf(idle('sword'), 0, 0).point.y).toBeGreaterThan(0.6));

  it('o golpe varre da direita para a esquerda e passa pela frente quando conta', () => {
    const at = (used: number) => wieldOf({ kind: 'sword', used, reload: -1 }, 0, 0).point;
    expect(at(0.07).x).toBeGreaterThan(0.2);
    expect(Math.abs(at(SWORD.lag).x)).toBeLessThan(0.05);
    expect(at(SWORD.lag + 0.1).x).toBeLessThan(-0.5);
  });

  it('as mãos ficam perto do alcance dos braços, e nada salta nem vira NaN', () => {
    for (const kind of ARM_KINDS) {
      for (const pitch of [-1.2, 0, 1.2]) {
        let before: Vector3 | null = null;
        for (let age = 0; age < 4; age += 1 / 120) {
          const held = wieldOf({ kind, used: age, reload: kind === 'sword' ? -1 : age - 0.45 }, 0, pitch);
          const hand = new Vector3(...held.handR);
          expect(finite(hand) && finite(held.point) && finite(held.top)).toBe(true);
          expect(hand.distanceTo(SHOULDER.right), `${kind} ${pitch} ${age}`).toBeLessThan(0.85);
          if (held.handL) expect(new Vector3(...held.handL).distanceTo(SHOULDER.left), `${kind} ${pitch} ${age}`).toBeLessThan(0.85);
          if (before) expect(hand.distanceTo(before)).toBeLessThan(0.15);
          before = hand;
          const turn = turnOf(held);
          expect(new Vector3(1, 0, 0).applyQuaternion(turn).distanceTo(held.point)).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('o golpe e a recarga terminam no repouso', () => {
    const rest = wieldOf(idle('sword'), 0, 0);
    expect(wieldOf({ kind: 'sword', used: SWING_TIME, reload: -1 }, 0, 0).point.distanceTo(rest.point)).toBeLessThan(1e-6);
    const gun = wieldOf(idle('rifle'), 0, 0);
    expect(wieldOf({ kind: 'rifle', used: 9, reload: GUNS.rifle.reload }, 0, 0).point.distanceTo(gun.point)).toBeLessThan(1e-3);
  });
});

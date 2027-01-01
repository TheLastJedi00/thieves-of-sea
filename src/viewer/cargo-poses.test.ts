import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DRAUGHT } from '../cargo/drop';
import { CARGO_SIZE } from '../cargo/kinds';
import { carriedPose, restingPose, turnOf, type Carrier } from './cargo-poses';

const T = 31_400_000;
const EYE = { x: 4000, y: 5, z: -3000 };
const calm = (): number => 0;
const at = (m: Matrix4): Vector3 => new Vector3().setFromMatrixPosition(m);
const carrier = (extra: Partial<Carrier> = {}): Carrier => ({ eye: EYE, space: new Matrix4(), ashore: true, yaw: 0, pitch: 0, mode: 'walk', out: null, ...extra });

describe('o volume de quem o leva', () => {
  it('andando, fica à frente e abaixo dos olhos, sem tapar a mira nem tocar o chão, mesmo olhando para baixo', () => {
    for (const pitch of [0, -1.4]) {
      const p = at(carriedPose(carrier({ pitch }), calm, T));
      expect(p.z).toBeLessThan(EYE.z - CARGO_SIZE.z / 2);
      expect(p.y + CARGO_SIZE.y).toBeLessThan(EYE.y - 0.4);
      expect(p.y).toBeGreaterThan(EYE.y - 1.7);
    }
    expect(at(carriedPose(carrier({ yaw: Math.PI / 2 }), calm, T)).x).toBeLessThan(EYE.x - 0.5);
  });

  it('a bordo, acompanha o rumo e o balanço', () => {
    const p = at(carriedPose(carrier({ space: new Matrix4().makeRotationY(Math.PI) }), calm, T));
    expect(p.z).toBeGreaterThan(EYE.z + CARGO_SIZE.z / 2);
  });

  it('com a água pelo peito, já boia; no porão, abaixo da linha d\'água, não', () => {
    const deep = (): number => EYE.y - 0.4;
    expect(at(carriedPose(carrier(), deep, T)).y).toBeCloseTo(deep() - DRAUGHT);
    expect(at(carriedPose(carrier({ ashore: false }), deep, T)).y).toBeLessThan(EYE.y - 1);
  });

  it('nadando, boia à frente; na escada, fica de lado e para fora do costado', () => {
    const afloat = at(carriedPose(carrier({ mode: 'swim' }), calm, T));
    expect(afloat.y).toBeCloseTo(-DRAUGHT);
    expect(afloat.z).toBeLessThan(EYE.z - 0.9);
    const climbing = at(carriedPose(carrier({ mode: 'ladder', out: { x: 1, y: 0, z: 0 } }), calm, T));
    // As mãos ficam a 0,35 m do costado, e o volume tem 0,32 m de meia largura.
    expect(climbing.x + 0.35 - CARGO_SIZE.x / 2).toBeGreaterThan(EYE.x);
    expect(Math.abs(climbing.z - EYE.z)).toBeGreaterThan(0.5);
  });
});

it('o que boia se inclina com a onda, e de longe fica a prumo', () => {
  const slope = (x: number): number => (x - EYE.x) * 0.3;
  const lie = { x: EYE.x, y: -DRAUGHT, z: EYE.z, ship: null, room: null };
  const around = { land: { supportAt: () => null } as never, waterAt: slope };
  const up = (eye: typeof EYE): Vector3 => new Vector3(0, 1, 0).transformDirection(restingPose('a', lie, true, null, eye, around, T));
  expect(up(EYE).x).toBeCloseTo(-0.287, 2);
  expect(up({ ...EYE, x: EYE.x + 200 }).y).toBeCloseTo(1);
  expect(turnOf('a')).not.toBe(turnOf('b'));
});

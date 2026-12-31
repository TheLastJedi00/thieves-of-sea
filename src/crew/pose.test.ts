import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createControls, type ShipControls } from '../controls/ship-controls';
import { atRest } from '../controls/work';
import { createGear } from '../items/crew';
import type { Hand } from '../net/schema';
import type { Post as PostId } from '../net/schema';
import type { MateState } from '../net/session';
import { SHIPS } from '../ships';
import { barrelAxis } from '../ships/cannon-geometry';
import { PartPoses } from '../ships/part-poses';
import { shipModel } from '../ships/ship-model';
import { ShipParts } from '../ships/ship-parts';
import { WHEEL } from '../ships/parts/fittings';
import type { ShipConfig } from '../ships/types';
import { BODY_PARTS, BONES } from './body';
import { postOf, type Post, type WorkedShip } from './grips';
import { blend, createBones, figureOf, gaitOf, solve, THROW_TIME, type Bones, type Grasp, type Stance, type Triple } from './pose';

const STILL: Stance = { posture: 'walk', right: 0, up: 0, ahead: 0, stride: 0, lookYaw: 0, pitch: 0, work: null, item: false, t: 0, height: 0, thrown: Infinity };
const { shin, sole, toe, heel, fore } = BONES;

const poseOf = (stance: Partial<Stance>): Bones => solve(figureOf({ ...STILL, ...stance }), createBones());
const point = (bone: Matrix4, x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(bone);
const palm = (bones: Bones, hand: 'R' | 'L') => point(bones[`fore${hand}`], 0, -fore, 0);
const soles = (bones: Bones) => (['R', 'L'] as const).map((leg) => Math.min(...[-toe, heel].map((z) => point(bones[`shin${leg}`], 0, -shin - sole, z).y)));
/** Do espaço do navio ao do corpo que trabalha no posto. */
const graspOf = ({ kind, stand, yaw, handR, handL }: Post): Grasp => {
  const back = new Matrix4().makeRotationY(yaw).setPosition(stand).invert();
  const local = (p: Vector3) => p.clone().applyMatrix4(back).toArray() as unknown as Triple;
  return { kind, handR: local(handR), handL: local(handL) };
};

const STANCES: [string, Partial<Stance>][] = [
  ['parado', {}],
  ['com item', { item: true }],
  ['andando', { ahead: 3, stride: 0.7 }],
  ['correndo', { posture: 'run', ahead: 5, stride: 1.3 }],
  ['de lado', { right: 3, stride: 0.4 }],
  ['subindo num salto', { posture: 'air', up: 4 }],
  ['caindo', { posture: 'air', up: -9, t: 3.3 }],
  ['nadando', { posture: 'swim', ahead: 2, t: 1.4 }],
  ['boiando', { posture: 'swim', t: 0.7 }],
  ['mergulhando', { posture: 'dive', ahead: 1.5, up: -1, pitch: -0.7, t: 2 }],
  ['na escada', { posture: 'ladder', height: 0.37 }],
  ['caído', { posture: 'down' }],
  ['arremessando', { thrown: 0.1 }],
];

describe('esqueleto', () => {
  it.each(STANCES)('%s: as peças se ligam pelas juntas, sem esticar', (_, stance) => {
    const bones = poseOf(stance);
    for (const part of BODY_PARTS) {
      expect(bones[part].elements.every(Number.isFinite), part).toBe(true);
      expect(bones[part].determinant(), part).toBeCloseTo(1, 5);
    }
    for (const s of ['R', 'L'] as const) {
      const k = s === 'R' ? 1 : -1;
      expect(point(bones[`arm${s}`], 0, -BONES.arm, 0).distanceTo(point(bones[`fore${s}`], 0, 0, 0))).toBeLessThan(1e-6);
      expect(point(bones[`thigh${s}`], 0, -BONES.thigh, 0).distanceTo(point(bones[`shin${s}`], 0, 0, 0))).toBeLessThan(1e-6);
      expect(point(bones[`arm${s}`], 0, 0, 0).distanceTo(point(bones.torso, k * BONES.shoulderHalf, BONES.shoulder, 0))).toBeLessThan(1e-6);
    }
    expect(point(bones.head, 0, 0, 0).distanceTo(point(bones.torso, 0, BONES.neck, 0))).toBeLessThan(1e-6);
  });

  it.each(STANCES)('%s: nada passa por baixo do piso', (_, stance) => {
    if (stance.posture === 'ladder' || stance.posture === 'swim' || stance.posture === 'dive') return;
    const bones = poseOf(stance);
    expect(Math.min(...soles(bones), palm(bones, 'R').y, palm(bones, 'L').y)).toBeGreaterThan(-0.01);
  });

  it('a passagem de uma pose a outra começa numa e acaba na outra', () => {
    const [a, b] = [figureOf(STILL), figureOf({ ...STILL, posture: 'ladder' })];
    expect(blend(a, b, 1)).toEqual(b);
    expect(blend(a, b, 0).hip).toEqual(a.hip);
    expect(blend(a, b, 0.5).handR[1]).toBeCloseTo((a.handR[1] + b.handR[1]) / 2);
  });
});

describe('pés no piso', () => {
  it('parado, as duas solas encostam no chão', () => {
    for (const y of soles(poseOf({}))) expect(Math.abs(y)).toBeLessThan(0.005);
  });

  it.each([1, 3, 4, 5])('a %i m/s, em qualquer direção, o pé apoiado fica no chão e não desliza', (speed) => {
    const { cycle, duty } = gaitOf(speed);
    for (const angle of [0, 0.8, Math.PI / 2, Math.PI]) {
      const move = (stride: number) => ({ posture: speed > 4 ? 'run' : 'walk', ahead: speed * Math.cos(angle), right: speed * Math.sin(angle), stride }) as const;
      for (let k = 0; k < 24; k++) {
        const stride = (cycle * k) / 24;
        const bones = poseOf(move(stride));
        const down = soles(bones);
        expect(Math.min(...down)).toBeGreaterThan(-0.005);
        const phase = k / 24;
        if (phase < duty - 0.05) {
          expect(Math.abs(down[0]), `fase ${phase}`).toBeLessThan(0.012);
          const [now, next] = [stride, stride + 0.02].map((at) => figureOf({ ...STILL, ...move(at) }).footR);
          expect(Math.hypot(next[0] - now[0] + 0.02 * Math.sin(angle), next[2] - now[2] - 0.02 * Math.cos(angle))).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('a transição de parado a correndo não dá saltos', () => {
    let last = figureOf(STILL);
    for (let k = 1; k <= 100; k++) {
      const next = figureOf({ ...STILL, ahead: k / 20, stride: 0.2 });
      for (const key of ['hip', 'handR', 'handL'] as const) expect(Math.hypot(...next[key].map((v, i) => v - last[key][i]))).toBeLessThan(0.06);
      last = next;
    }
  });
});

describe('água, escada e olhar', () => {
  it('quem nada fica com a cabeça de fora e o corpo na água', () => {
    for (let t = 0; t < 2; t += 0.1) {
      for (const ahead of [0, 1, 2.5]) {
        const bones = poseOf({ posture: 'swim', ahead, t });
        // A água bate a 1,45 m dos pés de quem boia.
        expect(point(bones.head, 0, 0.2, 0).y).toBeGreaterThan(1.55);
        expect(point(bones.torso, 0, 0, 0).y).toBeLessThan(1.45);
        for (const y of soles(bones)) expect(y).toBeLessThan(1.45);
      }
    }
  });

  it('quem mergulha aponta o corpo para onde olha', () => {
    const spine = (pitch: number) => point(poseOf({ posture: 'dive', ahead: 2, pitch }).torso, 0, 1, 0).sub(point(poseOf({ posture: 'dive', ahead: 2, pitch }).torso, 0, 0, 0));
    expect(spine(-1).y).toBeLessThan(-0.7);
    expect(spine(0).z).toBeLessThan(-0.95);
    expect(spine(1).y).toBeGreaterThan(0.7);
  });

  it('na escada, a mão que segura fica na travessa enquanto o corpo sobe', () => {
    const at = (height: number) => palm(poseOf({ posture: 'ladder', height }), 'R').y + height;
    expect(at(0.3)).toBeCloseTo(at(0.05), 2);
    expect(at(0.61)).toBeCloseTo(at(0.05) + 0.6, 1);
  });

  it('o tronco e a cabeça seguem o olhar', () => {
    const up = (pitch: number) => figureOf({ ...STILL, pitch });
    expect(up(0.8).lean).toBeLessThan(up(0).lean);
    expect(up(0.8).headPitch).toBeCloseTo(0.8);
    const gaze = new Vector3(0, 0, -1).transformDirection(poseOf({ pitch: 0.5, lookYaw: 0.4 }).head);
    expect(gaze.y).toBeCloseTo(Math.sin(0.5), 2);
    expect(gaze.x).toBeLessThan(-0.2);
  });

  it('o arremesso leva a mão de trás da cabeça para a frente e acaba no lugar', () => {
    const hand = (thrown: number) => palm(poseOf({ thrown }), 'R');
    expect(hand(0).y).toBeGreaterThan(1.65);
    expect(hand(THROW_TIME * 0.5).z).toBeLessThan(-0.4);
    expect(hand(THROW_TIME - 1e-4).distanceTo(hand(Infinity))).toBeLessThan(0.02);
  });
});

/** Um navio com os controles pedidos, com `posts` assumidos pelo lugar 5. */
function worked(config: ShipConfig, controls: Partial<ShipControls>, posts: Partial<Record<PostId, number>> = {}): WorkedShip {
  const { shape, layout, partNames } = shipModel(config);
  const parts = new ShipParts(config, shape, layout, new PartPoses(partNames));
  return { config, data: { parts }, manned: posts, gear: createGear(config.stores, layout.guns.length), controls: { ...createControls(config, layout.lamps.length), ...controls } };
}
const mateAt = (p: Vector3, hands: Hand | null): Pick<MateState, 'seat' | 'hands' | 'place'> => ({ seat: 5, hands, place: { t: 0, ship: 0, posture: 'walk', x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 } });

/** A que distância do agarre fica cada palma, com o corpo no posto. */
const misses = (post: Post): number[] => {
  const work = graspOf(post);
  const bones = poseOf({ work });
  for (const y of soles(bones)) expect(Math.abs(y), 'sola').toBeLessThan(0.03);
  return (['R', 'L'] as const).map((s) => palm(bones, s).distanceTo(new Vector3(...work[`hand${s}`])));
};
const TOUCH = 0.03;

describe.each(SHIPS.map((config) => [config.name, config] as const))('mãos no trabalho: %s', (_, config) => {
  const { shape, layout } = shipModel(config);

  it('no aro do timão, em toda a volta da roda', () => {
    const { s } = config.helm;
    const hub = new Vector3(0, shape.deckY(s) + WHEEL.hub, shape.z(s));
    for (let helm = -1; helm <= 1; helm += 0.04) {
      const post = postOf(mateAt(new Vector3(0, shape.deckY(s), hub.z + 0.6), null), worked(config, { helm: atRest(helm) }, { helm: 5 }), 0)!;
      for (const hand of [post.handR, post.handL]) expect(Math.abs(hand.distanceTo(hub) - WHEEL.rim)).toBeLessThan(0.03);
      expect(Math.max(...misses(post))).toBeLessThan(TOUCH);
    }
  });

  it('na corda de cada mastro e de cada braço, enquanto a puxam', () => {
    const tries = [
      ...layout.halyards.map(({ mast, position, dir }) => ({ hands: { post: 'sail', index: mast, dir: 1 } as const, rope: position, floor: layout.deckAt(config.masts[mast].s), out: dir })),
      ...layout.braces.map(({ position, side, foot }, index) => ({ hands: { post: 'brace', index, dir: -1 } as const, rope: foot, floor: layout.deckAt(shape.sAtZ(position.z)), out: new Vector3(-side, 0, 0) })),
    ];
    for (const { hands, rope, floor, out } of tries) {
      const at = rope.clone().addScaledVector(out, 0.9).setY(floor);
      let [low, high] = [Infinity, 0];
      for (let t = 0; t < 2; t += 0.07) {
        const post = postOf(mateAt(at, hands), worked(config, {}), t)!;
        for (const hand of [post.handR, post.handL]) {
          expect(Math.hypot(hand.x - rope.x, hand.z - rope.z)).toBeLessThan(0.13);
          [low, high] = [Math.min(low, hand.y - floor), Math.max(high, hand.y - floor)];
        }
        expect(Math.max(...misses(post)), JSON.stringify(hands)).toBeLessThan(TOUCH);
      }
      expect(high - low).toBeGreaterThan(0.35);
    }
  });

  it('na culatra de cada canhão, em toda a mira', () => {
    layout.guns.forEach((gun, index) => {
      for (const yaw of [-config.cannons.traverse, 0, config.cannons.traverse]) {
        for (const pitch of [-0.087, 0, 0.26]) {
          const ship = worked(config, {}, { [`gun${index}`]: 5 });
          const aimed: WorkedShip = { ...ship, data: { parts: { gunPose: () => ({ yaw, pitch, recoil: 0 }) } } };
          const post = postOf(mateAt(gun.post, null), aimed, 0)!;
          expect(Math.max(...misses(post)), `${gun.name} ${yaw} ${pitch}`).toBeLessThan(TOUCH);
          const { position } = barrelAxis(gun, { yaw, pitch, recoil: 0 }, -1.05);
          for (const hand of [post.handR, post.handL]) expect(hand.distanceTo(position)).toBeLessThan(0.22);
          // O corpo fica atrás da peça, e não dentro dela.
          expect(Math.abs(post.stand.x)).toBeLessThan(gun.hullX - 1.3 * gun.scale);
        }
      }
    });
  });

  it('no cabrestante e na mesa de mapas', () => {
    const { position, reach } = layout.capstan;
    for (let anchor = 0; anchor <= 1; anchor += 0.07) {
      const post = postOf(mateAt(position.clone().add(new Vector3(0.9, 0, 0)), { post: 'capstan', index: 0, dir: -1 }), worked(config, { anchor: atRest(anchor) }), 0)!;
      expect(Math.max(...misses(post))).toBeLessThan(TOUCH);
      expect(Math.hypot(post.stand.x - position.x, post.stand.z - position.z)).toBeLessThan(reach + 0.55);
    }
    const table = layout.cabinProps.find(({ kind }) => kind === 'mapTable')!;
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0]]) {
      const post = postOf(mateAt(table.position.clone().add(new Vector3(dx, 0, dz)), null), worked(config, {}, { table: 5 }), 0)!;
      expect(Math.max(...misses(post))).toBeLessThan(TOUCH);
    }
  });

  it('de mãos livres, não há posto', () => {
    expect(postOf(mateAt(new Vector3(), null), worked(config, {}), 0)).toBeNull();
  });
});

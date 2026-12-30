import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { WorldFixtures } from '../world/fixtures';
import { createBody, type Body, type Frame } from './frames';
import type { Ladder } from './ladder';
import { EYE_HEIGHT } from './player';
import { accepts, type Station } from './targeting';
import { targetFor, type ShipPosts } from './targets';

const T = 31_400_000;
const POSE = { x: 500, y: 0.6, z: -300, heading: 0.8, pitch: 0.05, roll: -0.1 };
const ship: Frame = { id: 'mine', poseAt: () => POSE };
const helm: Station = { kind: 'helm', index: 0, position: { x: 0, y: EYE_HEIGHT, z: -1.5 }, room: null };
const ladder: Ladder = { id: 'ladder_starboard', foot: { x: 2, y: -1.2, z: 0 }, top: { x: 2, y: 2, z: 0 }, out: { x: 1, y: 0, z: 0 }, landing: { x: 1.4, y: 1.2, z: 0 } };
const mine: ShipPosts = { frame: ship, stations: [helm], ladders: [ladder] };
const standing = (x = 0, z = 0, yaw = 0): Body => createBody('mine', x, 0, z, yaw);
/** Farol na mão de quem está no navio, à direita dele. */
const beaconAt = (x: number): Station => ({ kind: 'beacon', index: 0, position: toWorld(POSE, { x, y: EYE_HEIGHT, z: 0 }), room: null });
const none = new WorldFixtures([]);

describe('alvo no navio e no mundo', () => {
  it('no navio, acha o posto dele', () => {
    expect(targetFor(standing(), null, [mine], none, T)).toEqual({ ...helm, frame: 'mine' });
    expect(targetFor(standing(0, 0, Math.PI), null, [mine], none, T)).toBeNull();
  });

  it('do convés, alcança também o posto do mundo, com as mesmas regras', () => {
    const world = new WorldFixtures([{ stations: [beaconAt(1.5)] }]);
    expect(targetFor(standing(0, 0, -Math.PI / 2), null, [mine], world, T)).toMatchObject({ kind: 'beacon', frame: 'world' });
    expect(targetFor(standing(), null, [mine], world, T)?.kind).toBe('helm');
    expect(targetFor(standing(0, 0, -Math.PI / 2), 'cabin', [mine], world, T)).toBeNull();
    expect(targetFor(standing(0, 0, -Math.PI / 2), null, [mine], new WorldFixtures([{ stations: [beaconAt(2.1)] }]), T)).toBeNull();
  });

  it('em terra, acha o do mundo, e não os do navio ao lado', () => {
    const p = toWorld(POSE, { x: 0, y: 0, z: 0 });
    const ashore = { ...createBody('world', p.x, p.y, p.z, -POSE.heading) };
    expect(targetFor(ashore, null, [{ ...mine, ladders: [] }], none, T)).toBeNull();
    const beacon: Station = { kind: 'beacon', index: 0, position: { x: p.x + 1.5 * Math.sin(POSE.heading), y: p.y + EYE_HEIGHT, z: p.z - 1.5 * Math.cos(POSE.heading) }, room: null };
    expect(targetFor(ashore, null, [mine], new WorldFixtures([{ stations: [beacon] }]), T)).toMatchObject({ kind: 'beacon', frame: 'world' });
  });

  it('no navio de outra tripulação, só a escada responde', () => {
    const theirs: ShipPosts = { ...mine, foreign: true };
    expect(targetFor(standing(), null, [theirs], none, T)).toBeNull();
    const atLadder = { ...createBody('mine', 1.4, 1.2, 0, -Math.PI / 2), pitch: -0.9 };
    expect(targetFor(atLadder, null, [theirs], none, T)).toMatchObject({ kind: 'ladder', index: 0, frame: 'mine' });
  });

  it('da água, a escada é oferecida ao alcance das mãos', () => {
    const p = toWorld(POSE, { x: 2.8, y: 0, z: 0 });
    const swimmer: Body = { ...createBody('world', p.x, p.y - EYE_HEIGHT, p.z), mode: 'swim', grounded: false };
    expect(targetFor(swimmer, null, [{ ...mine, foreign: true }], none, T)).toMatchObject({ kind: 'ladder', frame: 'mine' });
    expect(targetFor({ ...swimmer, x: swimmer.x + 30 }, null, [mine], none, T)).toBeNull();
  });

  it('na escada, nada mais se opera', () => {
    expect(targetFor({ ...standing(), mode: 'ladder' }, null, [mine], none, T)).toBeNull();
  });
});

describe('mãos que cada posto aceita', () => {
  it('o farol, livres ou com um item; as cordas, só livres; a escada, qualquer uma', () => {
    expect([accepts('beacon', 'free'), accepts('beacon', 'item'), accepts('beacon', 'cargo')]).toEqual([true, true, false]);
    expect([accepts('sail', 'free'), accepts('sail', 'item')]).toEqual([true, false]);
    expect(accepts('ladder', 'cargo')).toBe(true);
  });
});

describe('WorldFixtures', () => {
  it('junta o que cada lugar traz e devolve o que está perto', () => {
    const here = { stations: [beaconAt(0)], ladders: [ladder] };
    const far = { ladders: [{ ...ladder, id: 'cais', foot: { x: 900, y: 0, z: 0 }, top: { x: 900, y: 3, z: 0 } }] };
    const fixtures = new WorldFixtures([here, far, {}]);
    expect(fixtures.stationsNear(toWorld(POSE, { x: 4, y: EYE_HEIGHT, z: 0 }), 5)).toHaveLength(1);
    expect(fixtures.stationsNear(toWorld(POSE, { x: 9, y: EYE_HEIGHT, z: 0 }), 5)).toEqual([]);
    expect(fixtures.laddersNear({ x: 901, y: 40, z: 0 }, 5).map(({ id }) => id)).toEqual(['cais']);
  });
});

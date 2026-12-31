import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { createBody, steadyFrame, WORLD, type Body } from '../player/frames';
import { landSpaceOf } from '../world/land-space';
import type { Cargo } from './cargo';
import { DROP_REACH, dropPlace, lie, SINK_TIME, type CargoShip, type Surroundings } from './drop';

const T = 30_000_000;
/** Uma praia: seca para +x, e cada metro para -x desce 0,2 m. */
const beach = landSpaceOf({ terrainAt: (x) => Math.max(x * 0.2, -20), slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const ship = (z = -200): CargoShip => ({
  frame: steadyFrame('ship-0', { x: -80, z, heading: 0.7 }),
  spots: [{ position: { x: 1, y: 1, z: 2 }, room: null }, { position: { x: -1, y: 1, z: 4 }, room: null }, { position: { x: 0.5, y: -1.2, z: 2 }, room: 'hold' }],
  beam: 5,
  holds: (x, _, z) => Math.abs(x) < 2.4 && Math.abs(z) < 10,
});
const around = (ships: CargoShip[] = [ship()]): Surroundings => ({ ships, land: beach, waterAt: () => 0 });
const drop = (body: Body, { room = null as string | null, list = [] as Cargo[], forced = false, ships = [ship()] } = {}) => dropPlace(body, room, list, around(ships), T, forced);
const full = (...spots: number[]): Cargo[] => spots.map((spot) => ({ id: `s${spot}`, kind: 'crate', at: { in: 'ship', ship: 'ship-0', spot } }));

describe('a bordo', () => {
  const aboard = (x: number, y: number, z: number, yaw = 0): Body => createBody('ship-0', x, y, z, yaw);

  it('vai para o lugar livre mais próximo, a até 2 m e no mesmo cômodo', () => {
    expect(drop(aboard(0, 1, 2.2))).toEqual({ in: 'ship', ship: 'ship-0', spot: 0 });
    expect(drop(aboard(0, 1, 2.8), { list: full(0) })).toEqual({ in: 'ship', ship: 'ship-0', spot: 1 });
    expect(drop(aboard(0, -1.2, 2.2), { room: 'hold' })).toEqual({ in: 'ship', ship: 'ship-0', spot: 2 });
    expect(drop(aboard(0, 1, 2 - DROP_REACH - 0.2))).toBeNull();
    expect(drop(aboard(0, 1, 2.2), { list: full(0, 1) })).toBeNull();
  });

  it('junto da borda e olhando para fora, vai ao mar, fora do casco', () => {
    const at = drop(aboard(2, 1, 2, -Math.PI / 2))!;
    expect(at).toMatchObject({ in: 'water', depth: 0, since: T });
    if (at.in !== 'water') throw new Error();
    const side = toWorld(ship().frame.poseAt(T), { x: 3.4, y: 0, z: 2 });
    expect(Math.hypot(at.x - side.x, at.z - side.z)).toBeLessThan(0.4);
    // Olhando para dentro, não.
    expect(drop(aboard(2, 1, 2, Math.PI / 2))).toEqual({ in: 'ship', ship: 'ship-0', spot: 0 });
    // Num cômodo, há parede.
    expect(drop(aboard(2, -1.2, 2, -Math.PI / 2), { room: 'hold' })).toEqual({ in: 'ship', ship: 'ship-0', spot: 2 });
  });

  it('quem morre ou some nunca fica sem lugar: o mais próximo do navio ou, com ele cheio, o mar', () => {
    expect(drop(aboard(0, 1, -9), { forced: true })).toEqual({ in: 'ship', ship: 'ship-0', spot: 0 });
    expect(drop(aboard(0, 1, -9), { forced: true, list: full(0, 1, 2) })).toMatchObject({ in: 'water', since: T });
  });

  it('na escada do costado, cai na água', () => {
    expect(drop({ ...aboard(2.8, -1, 0, Math.PI / 2), mode: 'ladder' })).toMatchObject({ in: 'water' });
  });
});

describe('fora do navio', () => {
  const at = (x: number, y: number, mode: Body['mode'] = 'walk', yaw = -Math.PI / 2): Body => ({ ...createBody(WORLD.id, x, y, 0, yaw), mode });

  it('em terra, no chão à frente', () => {
    expect(drop(at(20, 4))).toEqual({ in: 'ground', frame: 'world', x: 20.8, y: expect.closeTo(4.16, 3), z: expect.closeTo(0, 6), since: T });
  });

  it('nadando ou com a água já alta, boiando', () => {
    expect(drop(at(-20, -1.45, 'swim', Math.PI / 2))).toMatchObject({ in: 'water', depth: 0 });
    expect(drop(at(-3, -0.6, 'walk', Math.PI / 2))).toMatchObject({ in: 'water', depth: 0 });
  });

  it('diante de um degrau alto, fica aos pés', () => {
    const cliff = landSpaceOf({ terrainAt: (x) => (x > 20.3 ? 9 : 4), slopeAt: () => 0, soilAt: () => ({ kind: 'rock', heat: 0 }) });
    expect(dropPlace(at(20, 4), null, [], { ...around(), land: cliff }, T, false)).toMatchObject({ in: 'ground', x: 20, y: 4 });
    const edge = landSpaceOf({ terrainAt: (x) => (x > 20.3 ? -9 : 4), slopeAt: () => 0, soilAt: () => ({ kind: 'rock', heat: 0 }) });
    expect(dropPlace(at(20, 4), null, [], { ...around(), land: edge }, T, false)).toMatchObject({ in: 'ground', x: 20, y: 4 });
  });

  it('numa escada do mundo, cai na água ao pé dela, ou no chão', () => {
    expect(drop(at(-20, 3, 'ladder'))).toMatchObject({ in: 'water' });
    expect(drop(at(20, 9, 'ladder'))).toMatchObject({ in: 'ground', y: 4 });
  });
});

describe('onde o volume está', () => {
  const water = (x: number, z: number, depth = 0) => ({ in: 'water', x, z, depth, since: T }) as const;

  it('boia com a onda, encalha no raso e sobe do fundo', () => {
    const swell = { ...around(), waterAt: (_x: number, _z: number, t: number) => Math.sin(t - T) };
    expect(lie(water(-60, 0), swell, T + 1)!.y).toBeCloseTo(Math.sin(1) + lie(water(-60, 0), around(), T)!.y);
    expect(lie(water(-0.5, 0), around(), T)!.y).toBeCloseTo(-0.1);
    expect(lie(water(-60, 0, 5), around(), T + 2)!.y).toBeCloseTo(lie(water(-60, 0), around(), T)!.y - 3);
  });

  it('no último meio minuto, afunda pela metade', () => {
    const y = (t: number) => lie(water(-60, 0), around(), t)!.y;
    expect(y(T + 600 - SINK_TIME)).toBeCloseTo(y(T));
    expect(y(T + 599.9)).toBeLessThan(y(T) - 0.1);
  });

  it('nunca fica dentro de um casco', () => {
    const hull = ship();
    const inside = toWorld(hull.frame.poseAt(T), { x: 0.4, y: 0, z: 3 });
    const at = lie(water(inside.x, inside.z), around(), T)!;
    const beside = toWorld(hull.frame.poseAt(T), { x: hull.beam / 2 + 0.5, y: 0, z: 3 });
    expect(Math.hypot(at.x - beside.x, at.z - beside.z)).toBeLessThan(1e-6);
  });

  it('no navio, segue a pose dele; num navio que não está no mapa, não se vê', () => {
    const p = toWorld(ship().frame.poseAt(T), { x: 1, y: 1, z: 2 });
    expect(lie({ in: 'ship', ship: 'ship-0', spot: 0 }, around(), T)).toMatchObject({ x: p.x, y: p.y, z: p.z });
    expect(lie({ in: 'ship', ship: 'ship-3', spot: 0 }, around(), T)).toBeNull();
    expect(lie({ in: 'hands', player: 'ana' }, around(), T)).toBeNull();
  });
});

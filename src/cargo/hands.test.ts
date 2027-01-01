import { describe, expect, it } from 'vitest';
import { Rng } from '../textures/pixel-art';
import { NO_ACTIONS, type ActionStates } from '../input/actions';
import { createBody, steadyFrame, WORLD, type Body } from '../player/frames';
import { EYE_HEIGHT } from '../player/player';
import { targetFor } from '../player/targets';
import { WorldFixtures } from '../world/fixtures';
import { landSpaceOf } from '../world/land-space';
import { carriedBy, MAX_AFLOAT, settle, type Cargo } from './cargo';
import { LocalCargoDesk } from './desk';
import type { CargoShip, Surroundings } from './drop';
import { abandon, askCargo, cargoPrompt, cargoStations, NO_ROOM, type Porter } from './hands';

const T = 30_000_000;
const PRESS = { held: true, pressed: true };
const E: ActionStates = { ...NO_ACTIONS, interact: PRESS };
const Q: ActionStates = { ...NO_ACTIONS, interactAlt: PRESS };
/** Um navio parado sobre água funda, e uma praia para +x. */
const ship: CargoShip = {
  frame: steadyFrame('ship-0', { x: -80, z: 0 }),
  spots: [{ position: { x: 1, y: 1, z: 0 }, room: null }, { position: { x: 1, y: 1, z: 3 }, room: null }, { position: { x: 1, y: -1.2, z: 0 }, room: 'hold' }],
  beam: 5,
  holds: (x, _, z) => Math.abs(x) < 2.4 && Math.abs(z) < 10,
};
const around: Surroundings = { ships: [ship], land: landSpaceOf({ terrainAt: (x) => Math.max(x * 0.2, -20), slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) }), waterAt: () => 0 };
const stand = (frame: string, x: number, y: number, z: number, yaw: number, pitch = -0.9, mode: Body['mode'] = 'walk'): Body => ({ ...createBody(frame, x, y, z, yaw), pitch, mode });
/** Do lado do primeiro lugar, olhando para ele. */
const DECK = stand('ship-0', 0, 1, 0, -Math.PI / 2, -Math.atan2(EYE_HEIGHT - 0.3, 1));
const crate = (id: string, at: Cargo['at']): Cargo => ({ id, kind: 'crate', at });
const inHands: Cargo = crate('a', { in: 'hands', player: 'eu' });
const stowed: Cargo = crate('a', { in: 'ship', ship: 'ship-0', spot: 0 });

function look(list: readonly Cargo[], body: Body, room: string | null = null, foreign = false) {
  const porter: Porter = { me: 'eu', body, room };
  const carrying = carriedBy(list, 'eu') !== null;
  const target = targetFor(body, room, [{ frame: ship.frame, stations: [], ladders: [], foreign }], new WorldFixtures([]), T, cargoStations(list, porter, around, T), carrying ? 'cargo' : 'free');
  return { target, press: (actions: ActionStates, free = true) => askCargo(list, porter, target, actions, free, around, T), prompt: cargoPrompt(list, porter, target, around, T) };
}

describe('o que as mãos pedem à carga', () => {
  it('a bordo, `E` pega o que está na mira e pousa no lugar vago', () => {
    const near = look([stowed], DECK);
    expect(near.prompt).toEqual({ title: 'Caixote', interact: { label: 'Pegar', hold: false } });
    expect(near.press(E).order).toEqual({ kind: 'take', id: 'a', player: 'eu' });
    expect(near.press(E, false).order).toBeNull();
    const held = look([inHands], DECK);
    expect(held.prompt).toMatchObject({ interact: { label: 'Pousar' }, interactAlt: { label: 'Largar' } });
    expect(held.press(E).order).toEqual({ kind: 'put', player: 'eu', at: { in: 'ship', ship: 'ship-0', spot: 0 } });
  });

  it('num navio alheio também, sem que mais nada responda', () => {
    expect(look([stowed], DECK, null, true).target).toMatchObject({ kind: 'cargo', cargo: 'a' });
    expect(look([inHands], DECK, null, true).target?.kind).toBe('cargoSpot');
  });

  it('não alcança através do convés, nem um lugar ocupado', () => {
    expect(look([crate('a', { in: 'ship', ship: 'ship-0', spot: 2 })], DECK).target).toBeNull();
    expect(look([inHands, crate('b', { in: 'ship', ship: 'ship-0', spot: 0 })], DECK).target).toBeNull();
  });

  it('no convés sem lugar por perto, avisa; olhando para o mar junto da borda, lança', () => {
    const far = look([inHands], stand('ship-0', 0, 1, -8, 0));
    expect(far.press(Q)).toEqual({ order: null, refusal: NO_ROOM });
    const rail = look([inHands], stand('ship-0', 2, 1, -8, -Math.PI / 2));
    expect(rail.prompt?.interactAlt?.label).toBe('Lançar ao mar');
    expect(rail.press(Q).order).toMatchObject({ kind: 'put', at: { in: 'water' } });
  });

  it('em terra, larga no chão e pega de volta', () => {
    const body = stand(WORLD.id, 20, 4, 0, -Math.PI / 2, -1);
    const { order } = look([inHands], body).press(Q);
    expect(order).toMatchObject({ kind: 'put', at: { in: 'ground' } });
    if (order?.kind !== 'put') throw new Error();
    expect(look([crate('a', order.at)], body).press(E).order).toEqual({ kind: 'take', id: 'a', player: 'eu' });
  });

  it('nadando, pega o que boia; mergulhando, só solta o que está no fundo, e ele sobe para ser pego em cima', () => {
    const swimmer = stand(WORLD.id, -30, -1.45, 0, 0, -0.2, 'swim');
    expect(look([crate('a', { in: 'water', x: -30, z: -1, depth: 0, since: T })], swimmer).press(E).order).toMatchObject({ kind: 'take' });
    const sunk = crate('a', { in: 'ground', frame: WORLD.id, x: -30, y: -6, z: -1, since: T });
    const diver = stand(WORLD.id, -30, -6.2, 0, 0, -0.8, 'dive');
    const below = look([sunk], diver);
    expect(below.prompt?.interact?.label).toBe('Soltar do fundo');
    expect(below.press(E).order).toEqual({ kind: 'raise', id: 'a', x: -30, z: -1, depth: expect.closeTo(5.64, 1) });
    // Subindo, ninguém o pega.
    expect(look([crate('a', { in: 'water', x: -30, z: -1, depth: 5.64, since: T })], diver).target).toBeNull();
  });

  it('com a carga, os postos do navio não respondem', () => {
    const helm = { kind: 'helm' as const, index: 0, position: { x: 1, y: 1.3, z: 0 }, room: null };
    const target = targetFor(DECK, null, [{ frame: ship.frame, stations: [helm], ladders: [] }], new WorldFixtures([]), T, [], 'cargo');
    expect(target).toBeNull();
  });
});

it('sequências ao acaso, com três pessoas: nenhum volume se duplica, nem some fora das regras', async () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = new Rng(seed);
    let t = T;
    const desk = new LocalCargoDesk(() => t);
    const born = new Set<string>();
    const people = ['eu', 'ana', 'rui'];
    for (let step = 0; step < 400; step++) {
      t += rng.next() * 20;
      const before = desk.all;
      const me = people[Math.floor(rng.next() * 3)];
      const aboard = rng.next() < 0.5;
      const body = aboard ? stand('ship-0', rng.next() * 4.4 - 2.2, 1, rng.next() * 16 - 8, rng.next() * 7) : stand(WORLD.id, rng.next() * 60 - 40, 0, rng.next() * 8 - 4, rng.next() * 7, -0.9, rng.next() < 0.5 ? 'swim' : 'walk');
      const porter: Porter = { me, body, room: null };
      const what = rng.next();
      if (what < 0.15) {
        const id = `c${step}`;
        if (desk.add(crate(id, { in: 'ground', frame: WORLD.id, x: body.x, y: 0, z: 0, since: t }))) born.add(id);
      } else {
        const stations = cargoStations(before, porter, around, t);
        const target = stations[Math.floor(rng.next() * stations.length)] ?? null;
        const order = what < 0.25 ? abandon(before, porter, around, t) : askCargo(before, porter, target, what < 0.65 ? E : Q, true, around, t).order;
        if (order) await desk.ask(order);
      }
      const after = desk.all;
      const ids = after.map(({ id }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => born.has(id))).toBe(true);
      for (const person of people) expect(after.filter(({ at }) => at.in === 'hands' && at.player === person).length).toBeLessThanOrEqual(1);
      const spots = after.flatMap(({ at }) => (at.in === 'ship' ? [at.spot] : []));
      expect(new Set(spots).size).toBe(spots.length);
      expect(after.filter(({ at }) => at.in === 'water').length).toBeLessThanOrEqual(MAX_AFLOAT);
      // Some só o que o tempo ou os limites tiram, e nunca de mãos ou navios.
      for (const cargo of settle(before, t)) if (cargo.at.in === 'hands' || cargo.at.in === 'ship') expect(ids).toContain(cargo.id);
      if (after.length < 64 && after.filter(({ at }) => at.in === 'water').length < MAX_AFLOAT) for (const { id } of settle(before, t)) expect(ids).toContain(id);
    }
  }
});

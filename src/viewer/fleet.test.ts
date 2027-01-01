import { Scene, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { toWorld } from '../combat/flight';
import type { ShipSlot } from '../net/position';
import type { ShipId } from '../net/schema';
import type { ShipState } from '../net/session';
import type { Vec3 } from '../player/nav';
import { LIVE_SEA } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { HullShape } from '../ships/hull-shape';
import { ShipLayout } from '../ships/layout';
import { Fleet } from './fleet';
import { Strangers } from './strangers';
import { createVessel, floatVessel, freshState, placeOf, primed, type Vessel } from './vessel';

const T = 1000;
const at = (x: number, z = 0) => ({ x, z, heading: 0 });

/** O estado de um navio parado em `x`, como a sessão o daria. */
function stateOf(slot: ShipSlot, ship: ShipId, x: number): ShipState {
  const config = SHIPS.find(({ id }) => id === ship)!;
  return { slot, ship, own: false, ...freshState(config, new ShipLayout(config, new HullShape(config)), at(x), T), posts: {}, damage: null, lease: null };
}

describe('frota', () => {
  const left: Vessel[] = [];
  const scene = new Scene();
  const fleet = new Fleet(() => LIVE_SEA);
  const strangers = (fleet.strangers = new Strangers(scene, () => LIVE_SEA, (ship) => left.push(ship)));
  const near = stateOf(1, 'sloop', 100);
  const far = stateOf(2, 'brigantine', 200);
  beforeAll(() => {
    const [config] = SHIPS;
    const object = buildShip(config);
    const { parts, guns } = object.userData as ShipUserData;
    fleet.own = createVessel(object, config, 0, false, freshState(config, { lamps: parts.lamps.spots, guns }, at(0), T), () => LIVE_SEA);
    floatVessel(fleet.own, T);
    fleet.sync([near, far]);
    fleet.float(T);
  }, 60_000);

  it('cria os navios que a sessão traz e deixa o do jogador na frente', () => {
    expect(fleet.ships.map(({ slot }) => slot)).toEqual([0, 1, 2]);
    expect(new Set(fleet.ships.map(({ frame }) => frame.id)).size).toBe(3);
    expect(fleet.others.every(({ object, posts }) => object.parent === scene && posts.foreign)).toBe(true);
    expect(fleet.at(2)!.object.position.x).toBeCloseTo(200, 0);
  });

  it('não refaz navio que já existe e troca só o que mudou', () => {
    const ship = fleet.at(1)!;
    const { object } = ship;
    const fired = primed(ship.gear, () => true, { kind: 'ball', litAt: null }, T);
    ship.gear = fired;
    const lamps = near.controls.lamps.map(() => false);
    fleet.sync([{ ...near, controls: { ...near.controls, lamps } }, far]);
    expect(fleet.at(1)!.object).toBe(object);
    expect(ship.controls.lamps).toEqual(lamps);
    expect(ship.gear, 'o que o jogo mexeu fica').toBe(fired);
  });

  it('dá ao navio do jogador o que a sessão diz dele, sem o refazer nem o pôr entre os outros', () => {
    const own = fleet.own!;
    const { object } = own;
    fleet.sync([{ ...stateOf(0, 'sloop', 7), own: true, posts: { helm: 3 } }, near, far]);
    expect([own.manned, placeOf(own, T).x, fleet.own === own && own.object === object, fleet.others.length]).toEqual([{ helm: 3 }, 7, true, 2]);
    fleet.sync([{ ...stateOf(0, 'sloop', 0), own: true }, near, far]);
  });

  it('acha o casco certo no caminho de uma bala, e nunca o de quem atirou', () => {
    const { strikeAt } = fleet.worldOf({ from: fleet.own!.frame.id, thrown: false });
    const hullAt = (p: Vec3, t: number) => strikeAt(p, p, t, t)?.ship ?? null;
    const inside = (slot: ShipSlot) => toWorld(fleet.at(slot)!.frame.poseAt(T), { x: 0, y: 0.3, z: 0 });
    expect(hullAt(inside(1), T)).toBe(fleet.at(1)!.frame.id);
    expect(hullAt(inside(2), T)).toBe(fleet.at(2)!.frame.id);
    expect(hullAt(inside(0), T)).toBeNull();
    expect(hullAt({ x: 60, y: 0.3, z: 60 }, T)).toBeNull();
  });

  it('à noite, a água só reconhece os navios à vista', () => {
    const show = (hour: 'noon' | 'night') => strangers.show(atmosphereAt(shownDay(steadyHour(hour), T), { coast: 1, open: 0, storm: 0 }, 0, 0), new Vector3(), null, 1);
    show('noon');
    expect(fleet.afloat).toHaveLength(3);
    show('night');
    expect(fleet.afloat.map(({ slot }) => slot)).toEqual([0, 1]);
  });

  it('desenha um só navio inteiro, mesmo enquanto um dá a vez ao outro', () => {
    const noon = atmosphereAt(shownDay(steadyHour('noon'), T), { coast: 1, open: 0, storm: 0 }, 0, 0);
    const whole = () => fleet.others.filter(({ data }) => data.levels!.draws('full')).map(({ slot }) => slot);
    strangers.show(noon, new Vector3(100, 5, 20), null, 1);
    strangers.show(noon, new Vector3(100, 5, 20), null, 1);
    expect(whole()).toEqual([1]);
    for (let i = 0; i < 40; i++) {
      strangers.show(noon, new Vector3(200, 5, 20), null, 0.05);
      expect(whole().length).toBeLessThanOrEqual(1);
    }
    expect(whole()).toEqual([2]);
    // Quem está a bordo vê o navio em que está, ainda que outro esteja mais perto dos olhos.
    for (let i = 0; i < 40; i++) strangers.show(noon, new Vector3(200, 5, 20), fleet.at(1), 0.05);
    expect(whole()).toEqual([1]);
  });

  it('avisa antes de tirar um navio, e troca o que mudou de tipo', () => {
    fleet.sync([stateOf(1, 'brigantine', 100)]);
    expect(left.map(({ slot, config }) => [slot, config.id])).toEqual([[1, 'sloop'], [2, 'brigantine']]);
    expect(fleet.others.map(({ config }) => config.id)).toEqual(['brigantine']);
    expect(scene.children).toHaveLength(1);
    expect(placeOf(fleet.at(1)!, T).x).toBe(100);
  });
});

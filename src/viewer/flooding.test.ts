import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bail, intact, type ShipDamage } from '../damage/damage';
import { createWaterUniforms } from '../ocean/water-material';
import { steadySea } from '../sea/sea-state';
import { courseAt } from '../sea/ship-motion';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { shipModel } from '../ships/ship-model';
import { floorOf, hullOf } from '../ships/damage-model';
import { BILGE_SIGHT, Flooding } from './flooding';
import { SoloDamage } from './solo-damage';
import { createVessel, floatVessel, freshState } from './vessel';

const T = 31_400_000;
const sea = steadySea('open');
const COLOR = (): readonly [number, number, number] => [0, 0.1, 0.2];
const vesselAt = (slot: 0 | 1, x: number) => {
  const [object, config] = [buildShip(SHIPS[slot]), SHIPS[slot]];
  const { lamps } = shipModel(config).layout;
  const { guns } = object.userData as ShipUserData;
  return createVessel(object, config, slot, slot > 0, freshState(config, { lamps, guns }, { x, z: 0, heading: 0 }, T), () => sea);
};

describe('água a bordo no jogo', () => {
  it('sem dano, o navio fica como sempre', () => {
    const ship = vesselAt(0, 0);
    const flooding = new Flooding({ damageOf: () => null }, createWaterUniforms());
    flooding.sync([ship], T);
    floatVessel(ship, T);
    flooding.show([ship], ship.object.position.clone(), COLOR, T);
    expect(ship.flood).toBeNull();
    expect(ship.object.getObjectByName('bilge')).toBeUndefined();
  });

  it('o navio desce com o nível, e o vau e o fogão leem a mesma água', () => {
    const [ship, dry] = [vesselAt(0, 0), vesselAt(0, 0)];
    const hull = hullOf(ship.config);
    const wounds = new SoloDamage(ship, () => ship);
    const flooding = new Flooding(wounds, createWaterUniforms());
    wounds.fill(ship, 0.9, T);
    flooding.sync([ship], T);
    expect(ship.host.bilgeAt!(T + 2)).toBeCloseTo(floorOf(ship.config) + 1.35);
    expect(ship.flood!.fireOutAt).toBe(T);
    const [low, high] = [ship.frame.poseAt(T + 2), dry.frame.poseAt(T + 2)];
    expect(high.y - low.y).toBeCloseTo(0.9 * hull.sinkage, 6);
    // A rota, que decide onde ele encalha, não muda.
    expect(courseAt(ship.voyage.course, T + 2)).toEqual(courseAt(dry.voyage.course, T + 2));
  });

  it('só o porão molhado mais perto, a até 30 m, tem água desenhada', () => {
    const ships = [vesselAt(0, 0), vesselAt(1, 60)];
    const damages = ships.map(({ config }): ShipDamage => bail(intact(hullOf(config), T), hullOf(config), -20, T));
    const flooding = new Flooding({ damageOf: (slot) => damages[slot] }, createWaterUniforms());
    flooding.sync(ships, T);
    for (const ship of ships) floatVessel(ship, T);
    const seen = (x: number) => {
      flooding.show(ships, new Vector3(x, 2, 0), COLOR, T);
      return ships.filter(({ object }) => object.getObjectByName('bilge')?.visible).map(({ slot }) => slot);
    };
    expect(seen(0)).toEqual([0]);
    expect(seen(58)).toEqual([1]);
    expect(seen(-BILGE_SIGHT - 8)).toEqual([]);
    flooding.sync([ships[0]], T);
    expect(ships[1].object.getObjectByName('bilge')).toBeUndefined();
  });

  it('o fogão grava o que assou antes de cada mudança', () => {
    const calls: number[] = [];
    const [ship, other] = [vesselAt(0, 0), vesselAt(1, 60)];
    const wounds = new SoloDamage(ship, (slot) => (slot === 0 ? ship : other), (t) => calls.push(t));
    wounds.hurt(ship, { holes: [0, 1] }, T);
    expect(wounds.damageOf(0)!.holes.map(({ slot }) => slot)).toEqual([0, 1]);
    wounds.mendAll(ship, 'holes', T + 4);
    expect(wounds.damageOf(0)!.holes).toEqual([]);
    expect(wounds.damageOf(0)!.patched).toHaveLength(2);
    expect(wounds.damageOf(1)).toBeNull();
    // O navio de teste também se quebra, e o fogão que espera é só o do jogador.
    wounds.hurt(other, { masts: [0] }, T + 5);
    expect(wounds.damageOf(1)!.masts[0].hits).toBe(1);
    expect(calls).toEqual([T, T + 4]);
  });
});

import type { Vector3 } from 'three';
import { FULL_DEPTH, HIGH_FLOW } from '../damage/balance';
import type { ShipDamage } from '../damage/damage';
import { floodOf } from '../damage/flood';
import { stationsOf } from '../damage/repair';
import { damagedHull, type DamagedHull } from '../damage/hull';
import type { ShipSlot } from '../net/position';
import { bilgePlane, BilgeWater, SLOSH_LAG, type RippleUniforms } from '../ocean/bilge-water';
import { shipModel } from '../ships/ship-model';
import type { ShipConfig } from '../ships/types';
import type { Vessel } from './vessel';

/** De onde vem o dano de cada navio: sozinho, de `SoloDamage`; em rede, da sessão (spec 018, fase 8). */
export interface DamageSource {
  /** `null`: navio inteiro, sem nada a mostrar. O mesmo objeto enquanto nada muda. */
  damageOf(slot: ShipSlot): ShipDamage | null;
}

/** Até onde se desenha a água de um porão, em metros da câmera ao casco. */
export const BILGE_SIGHT = 30;
/** Água que ainda não se vê, em metros. */
const FILM = 0.004;

const hulls = new WeakMap<ShipConfig, DamagedHull>();
/** Um tipo de navio, como o dano o vê. */
export function hullOf(config: ShipConfig): DamagedHull {
  let hull = hulls.get(config);
  if (!hull) hulls.set(config, (hull = damagedHull(config, shipModel(config).shape, shipModel(config).layout)));
  return hull;
}

const floors = new WeakMap<ShipConfig, number>();
/** O ponto mais baixo do piso do porão, que sobe um pouco para as pontas: dali se mede a água, e em nenhum lugar há mais que ela. */
export function floorOf(config: ShipConfig): number {
  let floor = floors.get(config);
  if (floor === undefined) {
    const { from, to, floor: at } = shipModel(config).layout.room('hold')!;
    floor = Math.min(...Array.from({ length: 21 }, (_, i) => at(from + ((to - from) * i) / 20)));
    floors.set(config, floor);
  }
  return floor;
}

/** Leva o dano aos navios: o calado, o vau e o fogão, os furos, os postos, o mastreamento e a água no porão. Baixa-se quando há dano a mostrar. */
export class Flooding {
  private readonly waters = new Map<Vessel, BilgeWater>();

  constructor(private readonly source: DamageSource, private readonly ripples: RippleUniforms) {}

  /** Passa aos navios o dano que mudou até `t`. Chamar antes de pôr cada um na água. */
  sync(ships: readonly Vessel[], t: number): void {
    for (const ship of ships) {
      this.pass(ship);
      // Do porão cheio em diante, nada nele responde.
      if (t >= (ship.flood?.sinksAt ?? Infinity)) ship.posts.stations = [];
    }
    for (const [ship, water] of this.waters) if (!ships.includes(ship)) this.drop(ship, water);
  }

  /** Desenha a água do navio mais perto de `eye`, se houver. `colorAt`: a cor do mar no lugar dele. */
  show(ships: readonly Vessel[], eye: Vector3, colorAt: (x: number, z: number) => readonly [number, number, number], t: number): void {
    const away = (ship: Vessel): number => {
      const { x, y, z } = ship.object.worldToLocal(eye.clone());
      const { beam, length } = ship.data;
      return Math.hypot(Math.max(Math.abs(x) - beam / 2, 0), y, Math.max(Math.abs(z) - length / 2, 0));
    };
    const wet = ships.filter((ship) => ship.flood && t < ship.flood.sinksAt && ship.flood.shownAt(t) - floorOf(ship.config) > FILM);
    const near = wet.map((ship) => ({ ship, distance: away(ship) })).filter(({ distance }) => distance <= BILGE_SIGHT).sort((a, b) => a.distance - b.distance)[0]?.ship;
    for (const [ship, water] of this.waters) water.visible = ship === near;
    if (!near) return;
    const water = this.waters.get(near) ?? this.launch(near);
    const flood = near.flood!;
    const y = flood.shownAt(t);
    const depth = y - floorOf(near.config);
    const { holes } = flood.damage;
    const { slots } = hullOf(near.config);
    const flow = (slot: number): number => (!holes.some((hole) => hole.slot === slot) ? 0 : slots[slot].low || depth >= FULL_DEPTH / 2 ? 1 : HIGH_FLOW);
    const { x, z } = near.object.position;
    water.show(bilgePlane(y, depth, near.frame.poseAt(t - SLOSH_LAG), water.reach), depth, flow, colorAt(x, z), t);
  }

  private pass(ship: Vessel): void {
    const damage = this.source.damageOf(ship.slot);
    if (damage === (ship.flood?.damage ?? null)) return;
    // Um navio que voltou do naufrágio é outro: nada passa de um ao outro.
    const before = ship.flood?.damage.life === damage?.life ? ship.flood : null;
    ship.flood = damage && floodOf(damage, hullOf(ship.config), floorOf(ship.config), before);
    ship.damage = damage;
    const { data, posts } = ship;
    posts.stations = damage ? stationsOf(data.stations, damage, hullOf(ship.config)) : data.stations;
    data.parts.poseHoles(damage ?? { holes: [], patched: [] });
  }

  private launch(ship: Vessel): BilgeWater {
    const water = new BilgeWater(shipModel(ship.config), ship.data.parts.lamps.uniforms, this.ripples);
    this.waters.set(ship, water);
    ship.object.add(water);
    return water;
  }

  private drop(ship: Vessel, water: BilgeWater): void {
    ship.object.remove(water);
    water.dispose();
    this.waters.delete(ship);
  }
}

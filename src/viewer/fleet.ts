import type { Scene } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { hullSight } from '../atmosphere/sight';
import type { Airborne } from '../combat/projectiles';
import { toShip, type World } from '../combat/flight';
import { EMPTY_STOVE } from '../items/galley';
import type { ShipSlot } from '../net/position';
import type { ShipState } from '../net/session';
import { SHIP_SLOTS } from '../net/schema';
import type { SeaState } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { LEVEL_REACH } from '../ships/ship-level';
import { groundHit } from '../world/ground-hit';
import { disposeModel } from './showcase';
import { createVessel, floatVessel, placeOf, poseVessel, type Vessel, type VesselState } from './vessel';

const STATE = ['controls', 'voyage', 'gear', 'chart'] as const satisfies readonly (keyof VesselState)[];

/** Os navios do mapa: o da tripulação do jogador e até três de outras. */
export class Fleet {
  /** O da tripulação do jogador, `null` antes de ele escolher um. */
  own: Vessel | null = null;
  private readonly foreign = new Map<ShipSlot, Vessel>();
  /** O último estado recebido de cada um. */
  private readonly heard = new Map<ShipSlot, ShipState>();
  private seen: readonly Vessel[] = [];

  /** `sea` diz o mar que vale agora; `onLeave` é chamada antes de um navio sumir do mapa. */
  constructor(
    private readonly scene: Pick<Scene, 'add' | 'remove'>,
    private readonly sea: () => SeaState,
    private readonly onLeave: (ship: Vessel) => void = () => {},
  ) {}

  /** De outras tripulações. */
  get others(): readonly Vessel[] {
    return [...this.foreign.values()];
  }

  /** Todos, com o do jogador na frente. */
  get ships(): readonly Vessel[] {
    return this.own ? [this.own, ...this.foreign.values()] : this.others;
  }

  /** Os que a água reconhece: o do jogador e os que estão à vista. */
  get afloat(): readonly Vessel[] {
    return this.own ? [this.own, ...this.seen] : this.seen;
  }

  at(slot: ShipSlot): Vessel | null {
    return this.own?.slot === slot ? this.own : (this.foreign.get(slot) ?? null);
  }

  /**
   * Leva a frota ao que a sessão diz: cria e tira navios e troca o que mudou neles desde a última vez. O que o jogo
   * mexe entre uma mudança e outra, como um pavio que chega ao fim, fica. O navio do jogador não muda aqui.
   */
  sync(states: readonly ShipState[]): void {
    const here = new Map(states.filter(({ own }) => !own).map((state) => [state.slot, state]));
    for (const slot of SHIP_SLOTS) {
      const state = here.get(slot);
      const ship = this.foreign.get(slot);
      const before = this.heard.get(slot);
      if (state === before) continue;
      if (ship && ship.config.id !== state?.ship) this.remove(ship);
      if (!state) continue;
      this.heard.set(slot, state);
      if (!ship || !before || before.ship !== state.ship) this.launch(state);
      else for (const key of STATE) if (state[key] !== before[key]) Object.assign(ship, { [key]: state[key] });
    }
  }

  /** Põe os navios dos outros na água de `t`, com as peças no lugar. */
  float(t: number): void {
    for (const ship of this.foreign.values()) {
      floatVessel(ship, t);
      poseVessel(ship, t);
    }
  }

  /** Mostra dos navios dos outros o que se vê de `eye`, no detalhe que a distância pede. */
  show(atmosphere: Atmosphere, eye: Vessel['object']['position'], dt: number): void {
    this.seen = this.others.filter(({ object, data }) => {
      const distance = eye.distanceTo(object.position);
      const sight = hullSight(atmosphere, distance);
      data.levels!.show(sight, distance <= LEVEL_REACH.full ? 'full' : distance <= LEVEL_REACH.mid ? 'mid' : 'far', dt);
      return sight > 0;
    });
  }

  /** O que um projétil encontra: a água de verdade, os cascos e a terra. */
  worldOf = ({ from, thrown }: Pick<Airborne, 'from' | 'thrown'>): World => ({
    waterAt: (x, z, t) => waterHeight(this.sea(), x, z, t),
    hullAt: (point, t) => {
      for (const ship of this.ships) {
        const own = ship.frame.id === from;
        if (own && !thrown) continue;
        const { x, z } = placeOf(ship, t);
        if (Math.hypot(point.x - x, point.z - z) > ship.data.length) continue;
        const p = toShip(ship.frame.poseAt(t), point);
        if (own ? ship.data.touch(p) : ship.data.hit(p)) return ship.frame.id;
      }
      return null;
    },
    groundAt: groundHit,
  });

  private launch(state: ShipState): void {
    const config = SHIPS.find(({ id }) => id === state.ship)!;
    const object = buildShip(config, { foreign: true });
    (object.userData as ShipUserData).parts.poseStove(EMPTY_STOVE, 0);
    const { controls, voyage, gear, chart } = state;
    this.foreign.set(state.slot, createVessel(object, config, state.slot, true, { controls, voyage, gear, chart }, this.sea));
    this.scene.add(object);
  }

  private remove(ship: Vessel): void {
    this.foreign.delete(ship.slot);
    this.heard.delete(ship.slot);
    this.seen = this.seen.filter((other) => other !== ship);
    this.onLeave(ship);
    this.scene.remove(ship.object);
    disposeModel(ship.object);
  }
}

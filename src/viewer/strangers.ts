import { Vector3, type Scene } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { apparent, hullSight, type Lens } from '../atmosphere/sight';
import { EMPTY_STOVE } from '../items/galley';
import type { ShipSlot } from '../net/position';
import type { ShipState } from '../net/session';
import type { SeaState } from '../sea/sea-state';
import { SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { chooseLevels } from '../ships/ship-level';
import { buildForeignShip } from '../ships/ship-levels';
import { assign } from './fleet';
import { disposeModel } from './showcase';
import { createVessel, type Vessel } from './vessel';

/** Os navios das outras tripulações: até três, que chegam, mudam de detalhe com a distância e se vão. */
export class Strangers {
  ships: readonly Vessel[] = [];
  /** Os que estão à vista. */
  seen: readonly Vessel[] = [];
  /** O último estado recebido de cada um. */
  private readonly heard = new Map<ShipSlot, ShipState>();

  /** `sea` diz o mar que vale agora; `onLeave` é chamada antes de um navio sumir do mapa. */
  constructor(
    private readonly scene: Pick<Scene, 'add' | 'remove'>,
    private readonly sea: () => SeaState,
    private readonly onLeave: (ship: Vessel) => void = () => {},
  ) {}

  /** Leva-os ao que a sessão diz: `Fleet.sync`, só com os das outras tripulações. */
  sync(states: readonly ShipState[]): void {
    for (const ship of this.ships) if (states.find(({ slot }) => slot === ship.slot)?.ship !== ship.config.id) this.remove(ship);
    for (const state of states) {
      const before = this.heard.get(state.slot);
      if (state === before) continue;
      this.heard.set(state.slot, state);
      const ship = this.ships.find(({ slot }) => slot === state.slot);
      if (ship) assign(ship, state, before);
      else this.launch(state);
    }
  }

  /** Mostra deles o que se vê de `eye`, no detalhe que a distância pede. `aboard`: onde o jogador está; `lens`: a luneta. */
  show(atmosphere: Atmosphere, eye: Vector3, aboard: Pick<Vessel, 'object'> | null, dt: number, lens: Lens | null = null): void {
    const others = this.ships;
    const away = others.map(({ object }) => eye.distanceTo(object.position));
    const chosen = chooseLevels(others.map((ship, i) => ({ distance: apparent(new Vector3().subVectors(ship.object.position, eye), away[i], lens), aboard: ship === aboard, level: ship.data.levels!.level })));
    this.seen = others.filter(({ data: { levels } }, i) => {
      const sight = hullSight(atmosphere, away[i]);
      // Nunca há dois inteiros na tela: o novo espera o outro sair.
      const waits = chosen[i] === 'full' && others.some((other, k) => k !== i && other.data.levels!.draws('full'));
      levels!.show(sight, waits ? (levels!.level ?? 'mid') : chosen[i], dt);
      return sight > 0;
    });
  }

  private launch({ slot, ship, controls, voyage, gear, chart, posts, livery }: ShipState): void {
    const config = SHIPS.find(({ id }) => id === ship)!;
    const object = buildForeignShip(config);
    (object.userData as ShipUserData).parts.poseStove(EMPTY_STOVE, 0);
    const vessel = createVessel(object, config, slot, true, { controls, voyage, gear, chart, manned: posts, livery }, this.sea);
    this.ships = [...this.ships, vessel].sort((a, b) => a.slot - b.slot);
    this.scene.add(object);
  }

  private remove(ship: Vessel): void {
    this.ships = this.ships.filter((other) => other !== ship);
    this.seen = this.seen.filter((other) => other !== ship);
    this.heard.delete(ship.slot);
    this.onLeave(ship);
    this.scene.remove(ship.object);
    disposeModel(ship.object);
  }
}

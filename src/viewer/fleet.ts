import type { Object3D, Scene, Vector3 } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { hullSight } from '../atmosphere/sight';
import type { Airborne } from '../combat/projectiles';
import { toShip, type World } from '../combat/flight';
import { EMPTY_STOVE } from '../items/galley';
import type { ShipSlot } from '../net/position';
import type { ShipState } from '../net/session';
import { SHIP_SLOTS } from '../net/names';
import type { Vec3 } from '../player/nav';
import type { SeaState } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { chooseLevels } from '../ships/ship-level';
import { prepareModels } from '../ships/ship-model';
import { groundHit } from '../world/ground-hit';
import { disposeModel } from './showcase';
import { createVessel, floatVessel, placeOf, poseVessel, type Vessel } from './vessel';

const STATE = ['controls', 'voyage', 'gear', 'chart', 'posts'] as const satisfies readonly (keyof ShipState)[];

/** Passa ao navio o que há de novo no estado dele. */
function assign(ship: Vessel, state: ShipState, before?: ShipState): void {
  for (const key of STATE) if (state[key] !== before?.[key]) Object.assign(ship, { [key === 'posts' ? 'manned' : key]: state[key] });
}

/**
 * Apronta, em passos, tudo o que um navio novo pede: as malhas de cada tipo e os programas da GPU. É para a espera antes
 * de entrar no mapa. O navio de amostra fica guardado, porque sem ninguém a usá-los o Three.js joga os programas fora.
 */
export function* prepareFleet(compile: (sample: Object3D) => void): Generator<void> {
  yield* prepareModels(SHIPS);
  sample ??= buildShip(SHIPS[0], { foreign: true });
  // Só o que está visível é compilado.
  sample.traverse((object) => (object.visible = true));
  compile(sample);
}
let sample: Object3D | null = null;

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
   * mexe entre uma mudança e outra, como um pavio que chega ao fim, fica. O navio do jogador só se troca em `own`.
   */
  sync(states: readonly ShipState[]): void {
    const mine = states.find(({ own }) => own);
    if (this.own && mine?.slot === this.own.slot) assign(this.own, mine);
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
      else assign(ship, state, before);
    }
  }

  /** Põe os navios dos outros na água de `t`, com as peças no lugar. */
  float(t: number): void {
    for (const ship of this.foreign.values()) {
      floatVessel(ship, t);
      poseVessel(ship, t);
    }
  }

  /** Mostra dos navios dos outros o que se vê de `eye`, no detalhe que a distância pede. `aboard`: onde o jogador está. */
  show(atmosphere: Atmosphere, eye: Vessel['object']['position'], aboard: Pick<Vessel, 'object'> | null, dt: number): void {
    const { others } = this;
    const away = others.map(({ object }) => eye.distanceTo(object.position));
    const chosen = chooseLevels(others.map((ship, i) => ({ distance: away[i], aboard: ship === aboard, level: ship.data.levels!.level })));
    this.seen = others.filter(({ data: { levels } }, i) => {
      const sight = hullSight(atmosphere, away[i]);
      // Nunca há dois inteiros na tela: o novo espera o outro sair.
      const waits = chosen[i] === 'full' && others.some((other, k) => k !== i && other.data.levels!.draws('full'));
      levels!.show(sight, waits ? (levels!.level ?? 'mid') : chosen[i], dt);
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

  /** Se um casco corta a vista neste ponto. `within`: o navio em que estão os dois, que não os separa. */
  hides(point: Vec3, within: Vessel | null, t: number): boolean {
    return this.ships.some((ship) => ship !== within && ship.object.position.distanceTo(point as Vector3) < ship.data.length && ship.data.hit(toShip(ship.frame.poseAt(t), point)));
  }

  private launch(state: ShipState): void {
    const config = SHIPS.find(({ id }) => id === state.ship)!;
    const object = buildShip(config, { foreign: true });
    (object.userData as ShipUserData).parts.poseStove(EMPTY_STOVE, 0);
    const { controls, voyage, gear, chart, posts } = state;
    this.foreign.set(state.slot, createVessel(object, config, state.slot, true, { controls, voyage, gear, chart, manned: posts }, this.sea));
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

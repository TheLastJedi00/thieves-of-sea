import { Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { toShip } from '../combat/flight';
import { isArm } from '../items/items';
import { Crew, prepareCrew, type CrewFrame } from '../crew/crew';
import { clearLine, namesFor } from '../crew/names';
import { deathNotice } from '../crew/notices';
import { MAX_PLAYERS, SHIP_SLOTS } from '../net/names';
import type { MateState, Session, SessionEvent } from '../net/session';
import type { WaterPasses } from '../ocean/water-passes';
import type { Vec3 } from '../player/nav';
import type { SeaState } from '../sea/sea-state';
import { SHIPS } from '../ships';
import { buildForeignShip } from '../ships/ship-levels';
import { prepareModels } from '../ships/ship-outline';
import { groundHit } from '../world/ground-hit';
import type { Battle } from './battle';
import { bodyOf, modelOf } from './berth';
import { CrewHud } from './crew-hud';
import type { Fleet } from './fleet';
import type { Stage } from './stage';
import { Strangers } from './strangers';
import { fighting, shipKey, type Vessel } from './vessel';

/** De onde se leem os nomes. `ship`: o navio em que se está. */
export interface Outlook {
  readonly camera: PerspectiveCamera;
  readonly ship: Vessel | null;
  readonly room: string | null;
  readonly t: number;
}

/**
 * O que só existe com outras pessoas no mapa: os corpos, os nomes, os avisos e a montagem dos navios das outras
 * tripulações. Baixa-se na espera antes de entrar nele, e quem joga sozinho nunca o baixa.
 */
export class Company {
  readonly crew = new Crew();
  readonly hud = new CrewHud();
  readonly modelOf = modelOf;
  readonly bodyOf = bodyOf;
  private sample: Object3D | null = null;
  private readonly look = new Vector3();

  constructor(private readonly fleet: Fleet, private readonly battle: Battle, scene: Scene, sea: () => SeaState, onLeave: (ship: Vessel) => void) {
    scene.add(this.crew);
    fleet.strangers = new Strangers(scene, sea, onLeave);
  }

  /**
   * Apronta, em passos, tudo o que quem chega pede: as malhas de cada navio e de cada pessoa e os programas da GPU. O
   * navio de amostra fica guardado, porque sem ninguém a usá-los o Three.js joga os programas fora. `ground` é o
   * terreno, com as peças: no menu ainda não se viu ilha alguma.
   */
  *prepare({ renderer, scene, camera }: Stage, { submerged }: WaterPasses, ground: Object3D): Generator<unknown> {
    if (this.sample) return;
    // Para a tela e para os alvos da água, que pedem outros programas. Não bloqueia: a promessa espera a GPU.
    const compile = (sample: Object3D): Promise<unknown> => {
      const shown = renderer.compileAsync(sample, camera, scene);
      renderer.setRenderTarget(submerged);
      const auxiliary = renderer.compileAsync(sample, camera, scene);
      renderer.setRenderTarget(null);
      return Promise.all([shown, auxiliary]);
    };
    yield compile(ground);
    yield* prepareModels(SHIPS);
    const sample = buildForeignShip(SHIPS[0]);
    // Só o que está visível é compilado.
    sample.traverse((object) => (object.visible = true));
    this.sample = sample;
    yield compile(sample);
    this.crew.visible = true;
    const ready = compile(this.crew);
    this.crew.visible = false;
    yield ready;
    yield* prepareCrew(SHIP_SLOTS.flatMap((ship) => Array.from({ length: MAX_PLAYERS }, (_, seat) => ({ ship, seat }))));
  }

  /** O golpe ou o tiro de uma arma de mão: a pose de quem o deu. Devolve o navio da tripulação dele. */
  wielded({ seat, shot }: Extract<SessionEvent, { kind: 'shot' }>, mates: readonly MateState[]): string | null {
    if (isArm(shot.item)) this.crew.wielded(seat, shot.item.kind, shot.t);
    const home = mates.find((mate) => mate.seat === seat)?.ship ?? shot.from;
    return home === null ? null : shipKey(home);
  }

  /** Um tiro ou arremesso de outra pessoa. */
  hear({ id, seat, shot }: Extract<SessionEvent, { kind: 'shot' }>, mates: readonly MateState[]): void {
    const { crew, fleet, battle } = this;
    const by = shot.by ?? seat;
    const ship = shot.from === null ? null : fleet.at(shot.from);
    if (!shot.thrown) return ship ? battle.shoot(fighting(ship), id, shot, by) : undefined;
    const home = mates.find((mate) => mate.seat === seat)?.ship ?? shot.from;
    crew.threw(seat, shot.t);
    const room = crew.people.find(({ mate }) => mate.seat === seat)?.room ?? null;
    battle.toss(id, shot, { crew: home === null ? null : shipKey(home), by }, ship && fighting(ship), room);
  }

  /** Uma morte, para a tripulação de quem caiu e para a de quem o derrubou. */
  mourn(event: Extract<SessionEvent, { kind: 'died' }>, { seat: own, slot, mates }: Pick<Session, 'seat' | 'slot' | 'mates'>, t: number): void {
    const text = deathNotice(event, (seat) => {
      if (seat === own) return { name: '', ship: slot, self: true };
      const mate = mates.find((mate) => mate.seat === seat);
      return mate ? { name: mate.nickname, ship: mate.ship, self: false } : null;
    }, slot);
    if (text) this.hud.announce(text, t);
  }

  update(frame: Omit<CrewFrame, 'shipAt'>): void {
    this.crew.update({ ...frame, shipAt: (slot) => this.fleet.at(slot) });
  }

  /** Escreve os nomes de quem se pode reconhecer, e os avisos. */
  label({ camera, ship, room, t }: Outlook): void {
    const { crew, fleet, hud } = this;
    const reader = { crew: fleet.own!.slot, eye: camera.position, look: camera.getWorldDirection(this.look), ship: ship?.slot ?? null, room };
    const names = namesFor(crew.people, reader, (from, to, { mate }) => {
      const within = ship && mate.place?.ship === ship.slot ? ship : null;
      return clearLine(from, to, (a, b) => groundHit(a, b) !== null || this.hides(b, within, t));
    });
    hud.update(names, camera, t);
  }

  /** Se um casco corta a vista neste ponto. `within`: o navio em que estão os dois, que não os separa. */
  private hides(point: Vec3, within: Vessel | null, t: number): boolean {
    return this.fleet.ships.some((ship) => ship !== within && ship.object.position.distanceTo(point as Vector3) < ship.data.length && ship.data.hit(toShip(ship.frame.poseAt(t), point)));
  }
}

import type { Object3D, PerspectiveCamera } from 'three';
import { toWorld } from '../combat/flight';
import { NO_ACTIONS, NO_LOOK, type ActionStates, type InputActions, type Look } from '../input/actions';
import type { Contact, Host } from '../player/body';
import type { Victim } from '../player/damage';
import { goesLimp, LIMP, respawnPlace } from '../player/death';
import { WORLD, type Body, type Frame } from '../player/frames';
import { OPEN_HANDS, stepGrasp, type Grasp } from '../player/grasp';
import { withHands, type Post } from '../player/limits';
import type { Vec3 } from '../player/nav';
import { Survival, type Fate } from '../player/survival';
import { shipFrame, type Heading } from '../player/ship-frame';
import { targetFor, type ShipPosts, type Target } from '../player/targets';
import type { Station } from '../player/targeting';
import type { Burden, WaterAt } from '../player/water';
import type { ShipPose } from '../sea/ship-motion';
import type { ShipUserData } from '../ships/build-ship';
import type { RoomId } from '../ships/layout';
import { shipHost } from '../ships/ship-host';
import type { WorldFixtures } from '../world/fixtures';
import { landSpace } from '../world/land-space';
import { FirstPersonCamera } from './first-person';
import type { MotionPad } from './interaction-hud';

/** Um navio em que se pode estar. */
export interface Deck {
  readonly object: Object3D;
  readonly data: ShipUserData;
  readonly frame: Frame;
  readonly host: Host;
  readonly posts: ShipPosts;
}

/** O corpo de quem acorda na sala do capitão. */
function berthOf(deck: Deck): Body {
  const { position, userData } = deck.object.getObjectByName('captain_cabin')!;
  return respawnPlace({ frame: deck.frame.id, berth: { position, direction: userData.direction as Vec3 } });
}

/** `now` dá a rota e o mar do momento. `foreign`: de outra tripulação, em que só as escadas respondem. */
export function deckOf(object: Object3D, key: string, foreign: boolean, now: () => Heading): Deck {
  const data = object.userData as ShipUserData;
  const { length, beam, motion } = data;
  const frame = shipFrame(key, { length, beam, lag: motion.lag }, now);
  return { object, data, frame, host: shipHost(data, frame, () => now().flood), posts: { frame, stations: data.stations, ladders: data.ladders, foreign } };
}

export interface Turn {
  readonly t: number;
  readonly dt: number;
  readonly read: InputActions;
  /** O giro que chega à cabeça: nenhum para quem lê o mapa. */
  readonly look: Look;
  /** O que as mãos já fazem. */
  readonly post: Post;
  readonly burden: Burden;
  /** Volumes e lugares de carga por perto. */
  readonly loads?: readonly Station[];
  /** O navio do jogador, para onde ele volta, e todos em que se pode estar. */
  readonly own: Deck;
  readonly decks: readonly Deck[];
  /** Se disparou ou arremessou desde o último quadro. */
  readonly fought: boolean;
  readonly waterAt: WaterAt;
  /** O navio dele naufragou e ainda não voltou. */
  readonly adrift?: boolean;
}

/**
 * O jogador, onde quer que esteja: num dos navios, em terra ou na água. Junta o corpo, a câmera, a mira e a
 * tecla de usar, e diz em que navio e cômodo ele está. O que os postos fazem é de quem chama.
 */
export class Seafarer {
  readonly view: FirstPersonCamera;
  readonly survival = new Survival();
  /** O que está na mira, em qualquer espaço. */
  target: Target | null = null;
  /** O navio em que está, ou `null` no mundo. */
  deck: Deck | null = null;
  /** Cômodo do navio em que está. */
  room: RoomId | null = null;
  private grasp: Grasp = OPEN_HANDS;

  constructor(camera: PerspectiveCamera, readonly fixtures: WorldFixtures) {
    this.view = new FirstPersonCamera(camera);
  }

  get body(): Body {
    return this.view.body!;
  }

  /** Se o corpo precisa das mãos: na água e na escada, nada se opera. */
  get busy(): boolean {
    return this.body.mode !== 'walk' && this.body.mode !== 'air';
  }

  /** Se os olhos estão num lugar seco: a bordo, menos na escada, que desce à água. */
  get dry(): boolean {
    return this.deck !== null && this.body.mode !== 'ladder';
  }

  /** Botões de movimento do toque. */
  get pad(): MotionPad {
    return this.body.mode === 'swim' || this.body.mode === 'dive' ? 'water' : 'walk';
  }

  /** De onde partem os arremessos: o navio em que está ou o mundo. */
  get origin(): { readonly key: string; poseAt(t: number): ShipPose } {
    const { id, poseAt } = this.deck?.frame ?? WORLD;
    return { key: id, poseAt };
  }

  /** O jogador como alvo dos tiros, em `t`, ou `null` se já morreu. `crew`: o navio da tripulação dele. */
  victim(crew: string, t: number): Victim | null {
    if (this.survival.dead) return null;
    const { key, poseAt } = this.origin;
    return { crew, feet: toWorld(poseAt(t), this.view.feet!), place: { ship: this.deck && key, room: this.room } };
  }

  /** O alvo, se for um posto do navio `deck` ou do mundo; as escadas são do corpo. */
  aimedOn(deck: Deck): Target | null {
    const { target } = this;
    return target && !this.busy && target.kind !== 'ladder' && target.frame === deck.frame.id ? target : null;
  }

  place(body: Body, decks: readonly Deck[], t: number): void {
    this.view.place(body, t);
    this.grasp = OPEN_HANDS;
    this.target = null;
    this.locate(decks);
  }

  /**
   * Leva o corpo e a vida até `t`. Devolve o que ele tocou, as ações que sobram para os postos (nenhuma se ele largou
   * o trabalho) e se morreu, acordou ou foi trazido de volta: nos dois últimos, já está na sala do capitão.
   */
  update({ t, dt, read, look, post, burden, loads, own, decks, fought, waterAt, adrift }: Turn): { readonly contacts: readonly Contact[]; readonly actions: ActionStates; readonly fate: Fate | null } {
    const { survival } = this;
    const { dead } = survival;
    const { x: moveX, y: moveY } = read.move;
    const { input, letsGo } = withHands({ moveX, moveY, ...read.motion, burden }, post);
    const { grasp, actions, use } = stepGrasp(this.grasp, dead ? NO_ACTIONS : read.actions, this.target, letsGo);
    // Largar um posto com `E` não procura escada.
    this.grasp = post === 'held' ? { ...grasp, reaching: false } : grasp;
    const around = { land: landSpace(), waterAt, hosts: decks.map(({ host }) => host), ladders: this.fixtures.ladders };
    const asked = dead ? LIMP : post === 'held' ? input : { ...input, use };
    const contacts = this.view.update({ t, dt, look: dead ? NO_LOOK : look, around, input: asked, each: (step, at) => survival.step(step, around, at) });
    const fate = survival.update({ body: this.body, input: asked, away: this.body.frame !== own.frame.id, fought, land: around.land, adrift }, t);
    if (fate === 'died' && this.body.mode === 'ladder') this.view.place(goesLimp(this.body), t);
    else if (fate === 'woke' || fate === 'returned') this.place(berthOf(own), decks, t);
    this.locate(decks);
    this.target = post === 'held' || survival.dead ? null : targetFor(this.body, this.room, decks.map(({ posts }) => posts), this.fixtures, t, loads, burden);
    return { contacts, actions: survival.dead ? NO_ACTIONS : actions, fate };
  }

  private locate(decks: readonly Deck[]): void {
    this.deck = decks.find(({ frame }) => frame.id === this.body.frame) ?? null;
    // A escada do costado passa à altura do porão, mas por fora.
    this.room = this.body.mode === 'ladder' ? null : (this.deck?.data.roomAt(this.view.feet!) ?? null);
  }
}

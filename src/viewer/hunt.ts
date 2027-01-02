import { Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Prompt } from '../controls/operator';
import { GOODS } from '../economy/prices';
import { chestId, clueOf } from '../economy/treasure';
import { NO_ACTIONS, NO_CHOICE, type ActionStates, type InputActions } from '../input/actions';
import type { Fitness } from '../items/crew';
import { carries, roomFor, stow, without } from '../items/inventory';
import { freshItem, isDigTool } from '../items/items';
import { chestSpot, type ActiveTreasure } from '../net/schema';
import type { MateState, Session } from '../net/session';
import { DIG_REACH, DIG_TIME, digPlace, EMPTY_TIME, HOLE_GAP, NOWHERE, stepDig, withHole, type Digging, type DigPlace, type Hole } from '../player/digging';
import { ISLANDS, type Island } from '../world/islands';
import { LAND } from '../world/land';
import { digSpotsOf } from '../world/places';
import type { Deckhand } from './deckhand';
import { handLamp } from './hand-lamp';
import { HuntView, type Held, type Rising } from './hunt-view';
import type { Seafarer } from './seafarer';
import type { MapEvents, MapState } from './treasure-map';

/** Quem cava o mesmo lugar está a menos disto, em metros. */
const TOGETHER = 2 * DIG_REACH + 2;
/** A menos disto de um buraco, o monte de terra revolvida some, em metros. */
const CLEARED = 1.5;
/** Onde a terra revolvida de uma ilha já interessa, além do raio dela, em metros. */
const OFFSHORE = 100;

export interface HuntPort {
  readonly scene: Scene;
  readonly player: Pick<Seafarer, 'body' | 'deck' | 'room' | 'survival'>;
  readonly deckhand: Pick<Deckhand, 'grip' | 'inHand' | 'mending' | 'openMap'>;
  /** O mapa aberto na tela. */
  map(events: MapEvents): { show(state: MapState | null): void; dispose(): void };
  announce(text: string, seconds?: number): void;
}
export type HuntSession = Pick<Session, 'slot' | 'seat' | 'mates' | 'treasures' | 'salvage'>;

export interface HuntFrame {
  /** O que as mãos pedem aos postos. */
  readonly actions: ActionStates;
  /** Há algo na mira: a pá não cava diante dele. */
  readonly aimed: boolean;
  readonly t: number;
}

/** O buraco que um colega abre, pelo que se vê das mãos dele. */
interface Seen {
  readonly place: DigPlace;
  readonly since: number;
  /** Desde quando ele cava ali, e para onde olha. */
  readonly from: number;
  readonly yaw: number;
}

/**
 * A caça ao tesouro deste jogador: o mapa aberto, e a pá que cava. Quem fica com o baú, a sessão
 * decide (`Session.salvage`). Nada vai à rede a cada quadro: quem cava só diz em que lugar, e cada um faz a conta.
 * Baixa-se depois do começo do jogo.
 */
export class Hunt {
  readonly view = new HuntView();
  private readonly map: ReturnType<HuntPort['map']>;
  private open = false;
  private digging: Digging | null = null;
  /** Onde a pá entraria agora. */
  private place: DigPlace | null = null;
  /** À espera de saber quem ficou com o baú. */
  private claiming = false;
  private holes: readonly Hole[] = [];
  /** O baú que emerge à vista, das mãos deste jogador ou das de um colega. */
  private rising: Rising | null = null;
  private readonly seen = new Map<number, Seen>();
  /** O mapa da tripulação no último quadro. */
  private known: ActiveTreasure | null | undefined = undefined;
  /** O baú que este jogador acabou de tirar. */
  private mine: string | null = null;
  /** O balcão acaba de dar um mapa a este jogador. */
  private promised = false;
  private closed = false;
  /** O que as mãos precisam saber. Muda a cada quadro. */
  kit: Pick<Fitness, 'charted' | 'seeking'> = {};

  constructor(private readonly port: HuntPort, private readonly session: HuntSession) {
    port.scene.add(this.view);
    this.map = port.map({
      close: () => (this.open = false),
    });
    port.deckhand.openMap = () => (this.open = this.treasure !== null);
  }

  prepare(renderer: WebGLRenderer, camera: PerspectiveCamera): Promise<unknown> {
    this.view.visible = true;
    const ready = renderer.compileAsync(this.view, camera, this.port.scene);
    this.view.visible = false;
    return ready;
  }

  /** O mapa da tripulação, com o baú ainda enterrado. */
  get treasure(): ActiveTreasure | null {
    return this.session.treasures[this.session.slot] ?? null;
  }

  /** Como fechar o mapa aberto, ou `null`. */
  get front(): (() => void) | null {
    return this.open ? () => (this.open = false) : null;
  }

  /** O balcão dá um mapa: ele vai às mãos quando chegar ao navio. */
  promise(coming: boolean): void {
    this.promised = coming;
  }

  /** Antes de o corpo andar: com o mapa aberto, os botões são dele. */
  take(input: InputActions): InputActions {
    if (!this.open) return input;
    const { interact, interactAlt } = input.actions;
    if (interact.pressed || interactAlt.pressed) this.open = false;
    return { ...input, actions: NO_ACTIONS, choice: NO_CHOICE };
  }

  /** Depois das mãos do navio (`Deckhand` e `Repairs`). */
  update({ actions, aimed, t }: HuntFrame): void {
    const { port: { player, deckhand } } = this;
    this.follow(t);
    this.watch(t);
    const shovel = deckhand.grip.item?.kind === 'shovel';
    const ashore = player.deck === null && player.body.mode === 'walk' && !player.survival.dead;
    this.kit = { charted: this.treasure !== null && !carries(deckhand.grip, 'map'), seeking: ashore && this.treasure !== null };
    const { body } = player;
    this.place = shovel && ashore && !aimed ? digPlace(body, body.yaw, islandAt(body, 0), LAND) : null;
    this.dig(actions, t);
    this.rising = this.rise(t);
  }

  /** O aviso da mira: com a pá em terra, cava-se. Atrás do mapa aberto, nenhum. */
  prompt(prompt: Prompt | null): Prompt | null {
    if (this.open) return null;
    if (!this.place || prompt?.interact) return prompt;
    // A pá é de todos, e por si só não gera aviso.
    return { title: 'Pá', ...prompt, interact: { label: 'Cavar', hold: true } };
  }

  /** Desenha o que está na mão e no chão, com a câmera já no lugar. `inHand`: a câmera está nos olhos. */
  draw(camera: PerspectiveCamera, inHand: boolean): void {
    const { treasure, rising, port: { deckhand } } = this;
    const holes = rising ? [rising.place, ...this.holes.filter(({ x, z }) => Math.hypot(x - rising.place.x, z - rising.place.z) > HOLE_GAP)] : this.holes;
    const item = deckhand.inHand;
    const thrust = this.digging ? Math.abs(Math.sin(this.digging.at * 4)) : 0;
    const held = inHand && item && isDigTool(item) ? { kind: item.kind, thrust, lamp: handLamp(this.port.player, camera) } satisfies Held : null;
    const island = treasure && islandAt(camera.position, OFFSHORE);
    // Onde se acabou de cavar, só o buraco.
    const heaps = island ? digSpotsOf(island).filter((spot) => !holes.some((hole) => Math.hypot(hole.x - spot.x, hole.z - spot.z) < CLEARED)) : [];
    this.view.show(camera, held, heaps, holes, rising, LAND.terrainAt);
    const clue = this.open && treasure ? clueOf(treasure, treasure.id) : null;
    const look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    this.map.show(clue && treasure && { id: treasure.id, title: GOODS[treasure.chest].name, clue, heading: Math.atan2(look.x, -look.z) });
  }

  dispose(): void {
    this.closed = true;
    this.port.deckhand.openMap = () => undefined;
    this.port.scene.remove(this.view);
    this.view.dispose();
    this.map.dispose();
  }

  /** O mapa que chega ao navio, e o que acaba. */
  private follow(t: number): void {
    const { known, treasure, port: { deckhand, announce }, session } = this;
    this.known = treasure;
    if (treasure?.id !== known?.id) {
      const dug = known && session.salvage.takenIn(chestSpot(known.id)) !== null;
      if (dug && known.id !== this.mine) announce(`${GOODS[known.chest].name}: alguém o tirou da terra`, 4);
      if (treasure && known !== undefined) {
        const given = this.promised && !carries(deckhand.grip, 'map') && roomFor(deckhand.grip, freshItem('map')) > 0;
        if (given) deckhand.grip = stow(deckhand.grip, [freshItem('map')], t).hold;
        announce(given ? 'O mapa do tesouro é seu: abra-o com a ação principal, e cave com a sua pá.' : 'Há um mapa do tesouro a bordo, no suporte das pás', 5);
      }
      if (treasure) this.promised = false;
    }
    if (treasure) return;
    this.open = false;
    deckhand.grip = without(deckhand.grip, 'map');
  }

  /** O baú enterrado em `place`, primeiro o da própria tripulação: o de outra também se cava. */
  private buriedAt({ island, spot }: DigPlace): ActiveTreasure | null {
    return [this.treasure, ...this.session.treasures].find((it) => it?.island === island && it.dig === spot) ?? null;
  }

  /** Quanto já saiu da terra o baú que alguém cava. */
  private rise(t: number): Rising | null {
    const { digging, rising, seen } = this;
    // À espera da resposta, ele fica todo fora.
    if (this.claiming) return rising && { ...rising, done: 1 };
    const mine = digging && this.buriedAt(digging.place);
    if (mine) {
      const { place, done } = digging;
      return { place, chest: mine.chest, yaw: rising?.place === place ? rising.yaw : this.port.player.body.yaw, done };
    }
    for (const { place, from, yaw } of seen.values()) {
      const buried = this.buriedAt(place);
      if (!buried) continue;
      const people = [...seen.values()].filter((it) => it.place.island === place.island && it.place.spot === place.spot).length;
      return { place, chest: buried.chest, yaw, done: Math.min(1, ((t - from) * people) / DIG_TIME) };
    }
    return null;
  }

  private dig({ interact }: ActionStates, t: number): void {
    const { place, port: { deckhand }, session, digging: before } = this;
    if (this.claiming) return void (deckhand.mending = { hand: null, progress: { startedAt: t - 1, duration: 1 } });
    const spot = before?.place ?? place;
    const helpers = spot && spot.spot !== NOWHERE ? session.mates.filter(({ hands, place: at }) => hands?.post === 'dig' && hands.index === spot.spot && at?.ship === null && Math.hypot(at.x - spot.x, at.z - spot.z) < TOGETHER).length : 0;
    const { digging, done } = stepDig(before, { place, ...interact, buried: place !== null && this.buriedAt(place) !== null, people: 1 + helpers }, t);
    this.digging = digging;
    if (digging) deckhand.mending = { hand: { post: 'dig', index: digging.place.spot, dir: 1 }, progress: { startedAt: t - digging.done * digging.time, duration: digging.time } };
    else if (before) deckhand.mending = null;
    if (!done) return;
    this.holes = withHole(this.holes, before!.place, t);
    const buried = this.buriedAt(before!.place);
    if (buried) void this.claim(buried);
    // Cavava um baú, e ele sumiu do mapa no caminho: outra tripulação terminou antes.
    else this.port.announce(before!.time === DIG_TIME ? 'Outras mãos o tiraram antes' : 'Nada aqui', before!.time === DIG_TIME ? 4 : 2);
  }

  /** Tirou o baú: a sessão diz se foi o primeiro, e ele chega às mãos, com a pá guardada. */
  private async claim({ id, chest }: ActiveTreasure): Promise<void> {
    const { port: { deckhand, announce }, session } = this;
    this.claiming = true;
    this.mine = id;
    const won = await session.salvage.claim({ spot: chestSpot(id), cycle: 0, id: chestId(id), kind: chest }).catch(() => false);
    this.claiming = false;
    if (this.closed) return;
    deckhand.mending = null;
    if (!won && session.salvage.takenIn(chestSpot(id)) === null) this.mine = null;
    announce(won ? `${GOODS[chest].name} desenterrado! Leve-o a uma Feitoria` : this.mine ? 'Outras mãos o tiraram antes' : 'A conexão caiu: cave de novo', 4);
  }

  /** Os buracos que os outros abrem à vista. */
  private watch(t: number): void {
    const { seen } = this;
    const digs = ({ hands, place }: MateState): boolean => hands?.post === 'dig' && place?.ship === null;
    for (const mate of this.session.mates) {
      const before = seen.get(mate.seat);
      if (!digs(mate)) {
        seen.delete(mate.seat);
        continue;
      }
      const { place } = mate;
      const spot = digPlace(place!, place!.yaw, islandAt(place!, 0), LAND);
      if (!before) spot && seen.set(mate.seat, { place: spot, since: t, from: t, yaw: place!.yaw });
      else if (t >= before.since + EMPTY_TIME) {
        this.holes = withHole(this.holes, before.place, t);
        // Quem segue cavando ali o mantém aberto.
        seen.set(mate.seat, { ...before, since: t });
      }
    }
    if (this.holes.some(({ until }) => t >= until)) this.holes = this.holes.filter(({ until }) => t < until);
  }

}

/** A ilha em que um ponto está, ou a menos de `slack` metros dela. */
function islandAt({ x, z }: { readonly x: number; readonly z: number }, slack: number): Island | null {
  return ISLANDS.find((island) => Math.hypot(island.x - x, island.z - z) <= island.radius + slack) ?? null;
}

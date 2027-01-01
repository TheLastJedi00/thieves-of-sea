import { Matrix4, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { Prompt } from '../controls/operator';
import { GOODS } from '../economy/prices';
import { chestId, clueOf } from '../economy/treasure';
import { NO_ACTIONS, NO_CHOICE, type ActionStates, type InputActions } from '../input/actions';
import type { Fitness } from '../items/crew';
import { isDigTool } from '../items/items';
import { ShovelRack } from '../items/shovels';
import { chestSpot, type ActiveTreasure } from '../net/schema';
import type { MateState, Session } from '../net/session';
import { DIG_REACH, DIG_TIME, digPlace, EMPTY_TIME, NOWHERE, stepDig, withHole, type Digging, type DigPlace, type Hole } from '../player/digging';
import type { Vec3 } from '../player/nav';
import { lampAt } from '../ships/lamp-at';
import { SHOVELS } from '../ships/parts/rack';
import { ISLANDS, type Island } from '../world/islands';
import { LAND } from '../world/land';
import { digSpotsOf } from '../world/places';
import type { Deckhand } from './deckhand';
import { HuntView, type Held } from './hunt-view';
import type { Seafarer } from './seafarer';
import type { MapEvents, MapState } from './treasure-map';
import type { Vessel } from './vessel';

/** Ao pé do suporte: a pá largada ali volta a ele na hora, em metros. */
const BESIDE = 3;
/** Quem cava o mesmo lugar está a menos disto, em metros. */
const TOGETHER = 5;
/** Onde a terra revolvida de uma ilha já interessa, além do raio dela, em metros. */
const OFFSHORE = 100;

export interface HuntPort {
  readonly scene: Scene;
  readonly player: Pick<Seafarer, 'body' | 'deck' | 'room' | 'survival'>;
  readonly deckhand: Pick<Deckhand, 'grip' | 'mending' | 'free' | 'openMap'>;
  /** O mapa aberto na tela. */
  map(events: MapEvents): { show(state: MapState | null): void; dispose(): void };
  announce(text: string, seconds?: number): void;
}
export type HuntSession = Pick<Session, 'slot' | 'seat' | 'mates' | 'treasures' | 'salvage'>;

export interface HuntFrame {
  readonly own: Vessel;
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
}

/**
 * A caça ao tesouro deste jogador: o mapa aberto, a pá que cava e as pás do suporte. Quem fica com o baú, a sessão
 * decide (`Session.salvage`). Nada vai à rede a cada quadro: quem cava só diz em que lugar, e cada um faz a conta.
 * Baixa-se depois do começo do jogo.
 */
export class Hunt {
  readonly view = new HuntView();
  private readonly rack = new ShovelRack(SHOVELS);
  private readonly map: ReturnType<HuntPort['map']>;
  private open = false;
  private digging: Digging | null = null;
  /** Onde a pá entraria agora. */
  private place: DigPlace | null = null;
  /** À espera de saber quem ficou com o baú. */
  private claiming = false;
  private holes: readonly Hole[] = [];
  private readonly seen = new Map<number, Seen>();
  /** O mapa da tripulação no último quadro. */
  private known: ActiveTreasure | null | undefined = undefined;
  /** O baú que este jogador acabou de tirar. */
  private mine: string | null = null;
  /** O balcão acaba de dar um mapa a este jogador. */
  private promised = false;
  private closed = false;
  /** O que as mãos precisam saber. Muda a cada quadro. */
  kit: Pick<Fitness, 'shovels' | 'charted' | 'seeking'> = {};

  constructor(private readonly port: HuntPort, private readonly session: HuntSession) {
    port.scene.add(this.view);
    this.map = port.map({
      close: () => (this.open = false),
      drop: () => this.drop(),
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
    else if (input.choice.pick === 0) this.drop();
    return { ...input, actions: NO_ACTIONS, choice: NO_CHOICE };
  }

  /** Depois das mãos do navio (`Deckhand` e `Repairs`). */
  update({ own, actions, aimed, t }: HuntFrame): void {
    const { port: { player, deckhand }, session } = this;
    this.follow();
    this.watch(t);
    const crew = session.mates.filter(({ crewmate }) => crewmate);
    const shovel = deckhand.grip.item?.kind === 'shovel';
    const post = own.data.stations.find(({ kind }) => kind === 'shovelRack')!.position;
    const near = (at: Readonly<Vec3>): boolean => Math.hypot(at.x - post.x, at.z - post.z) < BESIDE;
    const ashore = player.deck === null && player.body.mode === 'walk' && !player.survival.dead;
    this.kit = {
      shovels: this.rack.count([
        { seat: session.seat, shovel, near: player.deck === own && near(player.body) },
        ...crew.map(({ seat, item, place }) => ({ seat, shovel: item?.kind === 'shovel', near: place?.ship === own.slot && near(place) })),
      ], t),
      charted: this.treasure !== null,
      seeking: ashore && this.treasure !== null,
    };
    const { body } = player;
    this.place = shovel && ashore && !aimed ? digPlace(body, body.yaw, islandAt(body, 0), LAND) : null;
    this.dig(actions, t);
  }

  /** O aviso da mira: com a pá em terra, cava-se. Atrás do mapa aberto, nenhum. */
  prompt(prompt: Prompt | null): Prompt | null {
    if (this.open) return null;
    if (!this.place || !prompt || prompt.interact) return prompt;
    return { ...prompt, interact: { label: 'Cavar', hold: true } };
  }

  /** Desenha o que está na mão e no chão, com a câmera já no lugar. `inHand`: a câmera está nos olhos. */
  draw(camera: PerspectiveCamera, inHand: boolean): void {
    const { treasure, holes, port: { deckhand } } = this;
    const { item } = deckhand.grip;
    const thrust = this.digging ? Math.abs(Math.sin(this.digging.at * 4)) : 0;
    const held = inHand && item && isDigTool(item) ? { kind: item.kind, thrust, lamp: this.lamp(camera) } satisfies Held : null;
    const island = treasure && islandAt(camera.position, OFFSHORE);
    // Onde se acabou de cavar, só o buraco.
    const heaps = island ? digSpotsOf(island).filter((spot) => !holes.some((hole) => Math.hypot(hole.x - spot.x, hole.z - spot.z) < DIG_REACH)) : [];
    this.view.show(camera, held, heaps, holes, LAND.terrainAt);
    const clue = this.open && treasure ? clueOf(treasure, treasure.id) : null;
    const look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    this.map.show(clue && treasure && { id: treasure.id, title: GOODS[treasure.chest].name, clue, heading: Math.atan2(look.x, -look.z), shovel: item?.kind === 'shovel' });
  }

  dispose(): void {
    this.closed = true;
    this.port.deckhand.openMap = () => undefined;
    this.port.scene.remove(this.view);
    this.view.dispose();
    this.map.dispose();
  }

  /** O mapa que chega ao navio, e o que acaba. */
  private follow(): void {
    const { known, treasure, port: { deckhand, announce }, session } = this;
    this.known = treasure;
    if (treasure?.id !== known?.id) {
      const dug = known && session.salvage.takenIn(chestSpot(known.id)) !== null;
      if (dug && known.id !== this.mine) announce(`${GOODS[known.chest].name}: alguém o tirou da terra`, 4);
      if (treasure && known !== undefined) {
        const given = this.promised && deckhand.free;
        if (given) deckhand.grip = { ...deckhand.grip, item: { kind: 'map' } };
        announce(given ? 'O mapa do tesouro é seu: abra-o com a ação principal. As pás estão no convés.' : 'Há um mapa do tesouro a bordo, no suporte das pás', 5);
      }
      if (treasure) this.promised = false;
    }
    if (treasure) return;
    this.open = false;
    if (deckhand.grip.item?.kind === 'map') deckhand.grip = { ...deckhand.grip, item: null };
  }

  private drop(): void {
    const { deckhand } = this.port;
    this.open = false;
    if (deckhand.grip.item?.kind === 'shovel') deckhand.grip = { ...deckhand.grip, item: null };
  }

  /** O baú enterrado em `place`, primeiro o da própria tripulação: o de outra também se cava. */
  private buriedAt({ island, spot }: DigPlace): ActiveTreasure | null {
    return [this.treasure, ...this.session.treasures].find((it) => it?.island === island && it.dig === spot) ?? null;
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

  /** Tirou o baú: a sessão diz se foi o primeiro, e ele chega às mãos. A pá fica no buraco, e volta sozinha ao suporte. */
  private async claim({ id, chest }: ActiveTreasure): Promise<void> {
    const { port: { deckhand, announce }, session } = this;
    this.claiming = true;
    this.mine = id;
    const won = await session.salvage.claim({ spot: chestSpot(id), cycle: 0, id: chestId(id), kind: chest }).catch(() => false);
    this.claiming = false;
    if (this.closed) return;
    deckhand.mending = null;
    if (won) deckhand.grip = { ...deckhand.grip, item: null };
    else if (session.salvage.takenIn(chestSpot(id)) === null) this.mine = null;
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
      if (!before) spot && seen.set(mate.seat, { place: spot, since: t });
      else if (t >= before.since + EMPTY_TIME) {
        this.holes = withHole(this.holes, before.place, t);
        // Quem segue cavando ali o mantém aberto.
        seen.set(mate.seat, { ...before, since: t });
      }
    }
    if (this.holes.some(({ until }) => t >= until)) this.holes = this.holes.filter(({ until }) => t < until);
  }

  /** A luz das luminárias na mão, ou `null` fora de um cômodo. */
  private lamp({ position }: PerspectiveCamera): Vector3 | null {
    const { deck, room } = this.port.player;
    if (!deck || room === null) return null;
    const { matrixWorld } = deck.object;
    const at = position.clone().applyMatrix4(new Matrix4().copy(matrixWorld).invert());
    return lampAt(deck.data.parts.lamps.uniforms, room, at).applyMatrix4(new Matrix4().extractRotation(matrixWorld));
  }
}

/** A ilha em que um ponto está, ou a menos de `slack` metros dela. */
function islandAt({ x, z }: { readonly x: number; readonly z: number }, slack: number): Island | null {
  return ISLANDS.find((island) => Math.hypot(island.x - x, island.z - z) <= island.radius + slack) ?? null;
}

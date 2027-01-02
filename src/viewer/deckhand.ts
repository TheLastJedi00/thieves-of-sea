import type { Arms } from '../combat/arms';
import { fuseEnd } from '../combat/cannon';
import { dropped, inHand, tossed } from '../combat/toss';
import { MAX_MARKERS } from '../controls/chart-markers';
import { askChart, type ChartHands } from '../controls/chart-table';
import { askPosts, assume, holdsBody, IDLE_OPERATOR, type Hands, type Operator } from '../controls/operator';
import { NO_ACTIONS, NO_CHOICE, type ActionStates, type InputActions } from '../input/actions';
import { askGear, droppedBy, KIT_GRIP, workTarget, type Fitness, type Gear, type GearEvent, type Grip } from '../items/crew';
import { meatLabel } from '../items/galley';
import { isHeavy, isReady } from '../items/inventory';
import { isMeat, type Item } from '../items/items';
import { receive, usesHand, type GearOrder, type GearReply } from '../items/orders';
import type { Hand, Post as ShipPost } from '../net/schema';
import type { Session } from '../net/session';
import type { HoldTask } from '../player/hold-task';
import type { Post } from '../player/limits';
import type { Target } from '../player/targets';
import { heal } from '../player/vitals';
import { tendBeacon } from '../world/beacon-post';
import type { Battle } from './battle';
import type { InteractionHud } from './interaction-hud';
import type { Lighthouse } from './lighthouse';
import type { Seafarer } from './seafarer';
import { fighting, placeOf, type Vessel } from './vessel';

/** Quanto se espera que o navio confirme um posto já concedido, em segundos. */
const CONFIRMATION = 2;

/** O posto que este jogador assumiu. `sure`: o navio já o mostrou como dele. */
interface Seated {
  readonly post: ShipPost;
  readonly since: number;
  readonly sure: boolean;
}

/** O que chega às mãos neste quadro. `target` é o que está na mira, e `look`, o que move a mesa. */
export interface DeckInput {
  readonly target: Target | null;
  readonly hands: ActionStates;
  readonly input: InputActions;
  readonly look: InputActions['look'];
  readonly hungry: boolean;
  /** Levando um volume: as mãos são dele, e a barra espera. */
  readonly laden?: boolean;
  /** O mapa do tesouro. */
  readonly kit?: Pick<Fitness, 'charted' | 'seeking'>;
}

/**
 * As mãos do jogador: o que ele segura, o posto que assumiu e o que ele pede ao navio dele. Só a sessão muda o navio: o
 * que as mãos dão sai delas na hora, e o que pegam chega com a resposta.
 */
export class Deckhand {
  grip: Grip = KIT_GRIP;
  operator: Operator = IDLE_OPERATOR;
  /** Disparou ou arremessou no quadro anterior. */
  fought = false;
  /** Um canhão do navio disparou desde o último quadro. */
  fired = false;
  session: Session | null = null;
  /** O estado das armas (`Armory`), ou `null` com todas cheias e paradas. */
  arms: Arms | null = null;
  /** O que as mãos pregam (`Repairs`), ou nada para quem enche um balde, e quanto já se fez dele. */
  mending: { readonly hand: Hand | null; readonly progress: Pick<HoldTask, 'startedAt' | 'duration'> } | null = null;
  /** A tábua entrou com a tecla ainda apertada: até soltá-la, ela não puxa a corda que está ali. */
  nailed = false;
  /** Abre na tela o mapa do tesouro (`Hunt`). */
  openMap: () => void = () => undefined;
  /** Segurando para acender o farol. */
  private tending: HoldTask | null = null;
  private seated: Seated | null = null;
  /** O posto pedido, até a resposta. */
  private asking: ShipPost | null = null;
  /** Um pedido com a mão ainda sem resposta: até lá, ela não faz outro. */
  private waiting = false;
  private laden = false;
  /** O item que os outros veem. */
  private told: Item | null = null;
  /** O instante do último quadro. */
  private now = 0;
  /** Muda a cada navio: a resposta de um pedido ao anterior não vale. */
  private stint = 0;

  constructor(
    private readonly player: Seafarer,
    private readonly battle: Battle,
    private readonly interaction: InteractionHud,
    private readonly lighthouse: Lighthouse,
  ) {}

  /** Só com os itens iniciais, num navio novo. */
  reset(): void {
    this.stint++;
    this.operator = IDLE_OPERATOR;
    this.lose();
    this.seated = this.asking = this.mending = null;
    this.waiting = false;
  }

  /** O que as mãos já fazem com o corpo. */
  get post(): Post {
    if (holdsBody(this.operator) || this.grip.gun !== null) return 'held';
    return this.operator.task || this.holding || this.mending ? 'work' : null;
  }

  /** O que se vê na mão. Num posto ou puxando uma corda, o item da barra se guarda sozinho. */
  get inHand(): Item | null {
    const { item } = this.grip;
    return isHeavy(item) || !(this.laden || this.post === 'held' || this.operator.task) ? item : null;
  }

  /** O que os outros veem na mão: a casa por que só se passa não vai à rede. */
  get shown(): Item | null {
    if (isHeavy(this.grip.item) || isReady(this.grip.bag, this.now)) this.told = this.inHand;
    return this.told;
  }

  /** Se nada ocupa as duas mãos: nem bala ou bomba, nem posto, nem trabalho, nem um pedido sem resposta. */
  get free(): boolean {
    const { grip, asking, waiting } = this;
    return this.post === null && !isHeavy(grip.item) && grip.menu === null && asking === null && !waiting;
  }

  /** O que se segura para concluir. */
  get holding(): HoldTask | null {
    return this.tending ?? this.player.survival.pull ?? this.grip.eating;
  }

  /** O que as mãos puxam, giram ou pregam. */
  get hand(): Hand | null {
    if (this.mending) return this.mending.hand;
    const { task } = this.operator;
    const { mode, running } = this.player.body;
    return task && mode === 'walk' && !running ? { post: task.kind, index: task.index, dir: task.dir } : null;
  }

  /** Mostra o que aconteceu nas mãos deste jogador ou nos canhões de `ship`. */
  react(ship: Vessel, event: GearEvent, now: number): void {
    const { player, battle } = this;
    if (event.kind === 'cannon') battle.fire(fighting(ship), event.gun, event.outcome, player.deck === ship ? player.room : null);
    else if (event.kind === 'served') this.interaction.announce(`${meatLabel(event.meat)}!`, now);
    else if (event.kind === 'thrown') this.toss(ship, event.item, tossed(player.origin, player.view.sight!, event.t));
    else if (event.kind === 'dropped') this.toss(ship, event.item, dropped(player.origin, player.view.sight!, event.t));
    else if (event.kind === 'eaten') player.survival.vitals = heal(player.survival.vitals, event.amount, event.t);
    else if (event.kind === 'noRoom') this.interaction.announce('Sem espaço', now);
    else if (event.kind === 'read') this.openMap();
    else if (event.kind === 'handBurst') this.toss(ship, { kind: 'bomb', litAt: null }, inHand(player.origin, player.view.sight!, event.t), event.t);
  }

  /** O que sai da mão, de onde o jogador estiver: voa aqui como todos o veem. */
  private toss(own: Vessel, item: Item, start: ReturnType<typeof tossed>, explodesAt = fuseEnd(item)): void {
    const { session, battle, player } = this;
    if (!session) return;
    const deck = player.deck as Vessel | null;
    const { id, shot } = session.throwItem({ ...start, item, explodesAt, from: deck?.slot ?? null, thrown: true });
    battle.toss(id, shot, { crew: own.frame.id, by: session.seat }, deck && fighting(deck), player.room);
  }

  /** Larga tudo o que não está na mão: o trabalho e o posto, onde estão. */
  letGo(): void {
    const { seated, session, grip } = this;
    if (grip.gun !== null) session?.aim(grip.gun, 0, 0);
    // Um posto ainda pedido também se larga: a resposta já não o acha querido.
    for (const post of [seated?.post, this.asking]) if (post) session?.leavePost(post);
    session?.work(null);
    this.seated = this.asking = null;
    this.operator = IDLE_OPERATOR;
    this.mending = null;
    this.grip = { ...grip, menu: null, gun: null };
  }

  /** Quem morre larga o posto onde ele está, e o item cai dali. */
  fallDead(own: Vessel, t: number): void {
    this.letGo();
    const item = droppedBy(this.grip);
    this.lose();
    if (item) this.react(own, { kind: 'dropped', item, t }, t);
  }

  /** Perde o que recolheu: ficam os itens iniciais, com as armas cheias. */
  lose(): void {
    this.grip = KIT_GRIP;
    this.arms = null;
  }

  /** Um quadro das mãos no navio do jogador, que já está como a sessão o mostra em `t`. */
  update(own: Vessel, { target, hands, input, look, hungry, laden = false, kit }: DeckInput, t: number, dt: number): void {
    const { session } = this;
    this.now = t;
    this.laden = laden;
    if (!session) return;
    this.nailed &&= hands.interact.held;
    if (this.nailed) hands = NO_ACTIONS;
    this.confirm(own, t);
    // O posto que as mãos têm antes de agir: quem pega um item não puxa a corda no mesmo toque.
    const post = workTarget(this.grip, target?.frame === own.frame.id ? target : null);
    this.handle(session, own, { target, hands, input, hungry, laden, kit }, t);
    this.operate(session, own, { ...input, actions: hands, look, target: this.waiting ? null : post, people: 1 }, t, dt);
  }

  /** O Farol do Norte, para quem está diante dele. */
  tend(target: Target | null, hands: ActionStates, t: number): void {
    const { litAt } = this.lighthouse;
    const tended = tendBeacon(this.tending, litAt, isHeavy(this.grip.item) ? 'item' : 'free', { target, ...hands.interact }, t);
    this.tending = tended.task;
    // Dois ao mesmo tempo: vale o instante de quem chegou antes, e ele chega pela sessão.
    if (tended.litAt !== litAt) void this.session?.lightBeacon();
  }

  /** Uma queda da rede leva os postos: quem já não o tem no navio o larga. */
  private confirm({ manned }: Vessel, t: number): void {
    const { seated } = this;
    if (!seated) return;
    if (manned[seated.post] === this.session!.seat) {
      if (!seated.sure) this.seated = { ...seated, sure: true };
    } else if (seated.sure || t >= seated.since + CONFIRMATION) this.letGo();
  }

  /** Baús, fogão, canhões, luminárias e o que está na mão. */
  private handle(session: Session, own: Vessel, { target, hands, input, hungry, laden, kit }: Omit<DeckInput, 'look'>, t: number): void {
    const { player, waiting } = this;
    const { mode } = player.body;
    const before = this.grip;
    const posted = holdsBody(this.operator);
    // À espera de uma resposta, nenhum toque vale, mas quem segura a tecla segue segurando.
    const actions = posted ? NO_ACTIONS : waiting ? { ...NO_ACTIONS, interact: { held: hands.interact.held, pressed: false } } : hands;
    const asked = askGear(own.gear, before, { target, actions, move: input.move, ...(posted || laden ? NO_CHOICE : input.choice), mode, hungry, waiting, ...kit }, t);
    const { gun } = asked.grip;
    // O canhão só é de quem o navio disser.
    this.grip = { ...asked.grip, gun: before.gun === null ? null : gun };
    if (before.gun === null && gun !== null) this.take(`gun${gun}`, own);
    if (asked.aim) session.aim(asked.aim.gun, asked.aim.yaw, asked.aim.pitch);
    if (before.gun !== null && gun === null) this.leave();
    for (const event of asked.events) this.react(own, event, t);
    this.fought = asked.events.some(({ kind }) => kind === 'thrown') || this.fired;
    this.fired = false;
    if (asked.order) void this.order(session, own, asked.order);
  }

  private async order(session: Session, own: Vessel, order: GearOrder): Promise<void> {
    const { stint } = this;
    const hand = usesHand(order);
    if (hand) this.waiting = true;
    const reply = await session.order(order);
    if (stint !== this.stint) return;
    if (hand) this.waiting = false;
    const { player, now: t } = this;
    const { grip, left } = receive(this.grip, order, reply, t);
    this.grip = grip;
    // O lugar dele se ocupou no caminho.
    for (const item of left) this.react(own, { kind: 'dropped', item, t }, t);
    if (!reply.done) {
      const text = refusalOf(order, reply, session.ships.find((ship) => ship.own)?.gear ?? own.gear);
      if (text) this.interaction.announce(text, t);
    } else if (order.kind === 'takeRoast' && reply.item && isMeat(reply.item)) this.react(own, { kind: 'served', meat: reply.item }, t);
    // Quem morreu à espera da resposta não fica com o item.
    if (player.survival.dead) this.fallDead(own, t);
  }

  /** Assume um posto, se ele estiver vago quando o pedido chegar. */
  private take(post: ShipPost, own: Vessel): void {
    const session = this.session!;
    if (this.asking) return;
    const { stint, player } = this;
    this.asking = post;
    void session.takePost(post).then((taken) => {
      if (stint !== this.stint || this.asking !== post) return;
      this.asking = null;
      if (!taken) return this.interaction.announce(session.status === 'reconnecting' ? 'A conexão caiu: tente de novo' : `${holderOf(session, post)} já está aí`, this.now);
      // Entre o pedido e a resposta, ele pode ter saído dali.
      if (player.survival.dead || player.deck !== own || player.busy || (isHeavy(this.grip.item) && !post.startsWith('gun'))) return session.leavePost(post);
      this.seated = { post, since: this.now, sure: false };
      if (post === 'helm' || post === 'table') this.operator = assume(post);
      else this.grip = { ...this.grip, menu: null, gun: Number(post.slice(3)) };
      if (post !== 'table') player.view.stand(post === 'helm' ? own.object.getObjectByName('helm')!.position : own.data.guns[this.grip.gun!].post);
    });
  }

  private leave(): void {
    if (this.seated) this.session!.leavePost(this.seated.post);
    this.seated = null;
  }

  /** Cordas, cabrestante, timão, mesa e luminárias. */
  private operate(session: Session, own: Vessel, hands: ChartHands & Pick<Hands, 'target'>, t: number, dt: number): void {
    const was = this.operator;
    const asked = askPosts(was, { ...hands, moveX: hands.move.x });
    this.operator = asked.operator;
    if (holdsBody(was) && !holdsBody(this.operator)) this.leave();
    if (asked.want) this.take(asked.want, own);
    if (asked.lamp !== null) void this.order(session, own, { kind: 'lamp', lamp: asked.lamp });
    session.work(this.hand);
    if (asked.dropsAnchor) session.dropAnchor();
    if (!this.operator.reading) return;
    const { view, marks } = askChart(own.chart.view, hands, placeOf(own, t), dt);
    if (view !== own.chart.view) session.moveChart(view);
    if (marks) void session.toggleMarker(view).then((outcome) => {
      if (outcome === 'full') this.interaction.announce(`Só cabem ${MAX_MARKERS} marcadores`, this.now);
      else if (outcome === 'lost') this.interaction.announce('Não deu: tente de novo', this.now);
    });
  }
}

/** O nome de quem está no posto. A recusa pode chegar antes de se saber quem é. */
function holderOf({ ships, mates }: Session, post: ShipPost): string {
  const seat = ships.find((ship) => ship.own)?.posts[post];
  return mates.find((mate) => mate.seat === seat)?.nickname ?? 'Alguém';
}

/** O que dizer de um pedido que não deu, ou `null` se não há o que dizer. */
function refusalOf(order: GearOrder, { reason }: Extract<GearReply, { done: false }>, { stock }: Gear): string | null {
  if (reason === 'lost') return 'item' in order && typeof order.item === 'object' ? 'A conexão caiu, e o item se perdeu' : 'A conexão caiu: tente de novo';
  if (order.kind === 'lamp') return null;
  // Sem rede, nada chegou ao navio, e o que se pedia continua lá.
  if (order.kind === 'take') return stock.fresh[order.item] > 0 ? 'Não deu: tente de novo' : 'Acabou';
  if (order.kind === 'takeCooked' || order.kind === 'takeRoast') return 'Alguém pegou antes';
  return 'Não deu: alguém chegou antes';
}

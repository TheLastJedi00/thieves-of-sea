import { MAX_MARKERS } from '../controls/chart-markers';
import { handleChart, type ChartHands } from '../controls/chart-table';
import { holdsBody, IDLE_OPERATOR, letGoPosts, operate, type Hands, type Operator } from '../controls/operator';
import { advance } from '../controls/voyage';
import { NO_ACTIONS, NO_CHOICE, NO_LOOK, NO_MOVE, type ActionStates, type InputActions } from '../input/actions';
import { dropAll, EMPTY_GRIP, handleGear, letGoGun, type GearEvent, type Grip } from '../items/crew';
import { meatLabel } from '../items/galley';
import type { HoldTask } from '../player/hold-task';
import type { Post } from '../player/limits';
import type { Target } from '../player/targets';
import { heal } from '../player/vitals';
import type { SailTrim } from '../sea/sail-trim';
import { tendBeacon } from '../world/beacon-post';
import type { Battle } from './battle';
import type { InteractionHud } from './interaction-hud';
import type { Lighthouse } from './lighthouse';
import type { Seafarer } from './seafarer';
import { fighting, placeOf, type Vessel } from './vessel';

const RELEASE: ActionStates = { ...NO_ACTIONS, interact: { held: false, pressed: true } };

/** As mãos do jogador: o que ele segura, o posto que assumiu e o que isso faz ao navio dele. */
export class Deckhand {
  grip: Grip = EMPTY_GRIP;
  operator: Operator = IDLE_OPERATOR;
  /** Disparou ou arremessou no quadro anterior. */
  fought = false;
  /** Segurando para acender o farol. */
  private tending: HoldTask | null = null;

  constructor(
    private readonly player: Seafarer,
    private readonly battle: Battle,
    private readonly interaction: InteractionHud,
    private readonly lighthouse: Lighthouse,
  ) {}

  /** Mãos vazias, num navio novo. */
  reset(): void {
    this.operator = IDLE_OPERATOR;
    this.grip = EMPTY_GRIP;
  }

  /** O que as mãos já fazem com o corpo. */
  get post(): Post {
    if (holdsBody(this.operator) || this.grip.gun !== null) return 'held';
    return this.operator.task || this.holding ? 'work' : null;
  }

  /** O que se segura para concluir. */
  get holding(): HoldTask | null {
    return this.tending ?? this.player.survival.pull ?? this.grip.eating;
  }

  /** Mostra o que aconteceu nos baús, no fogão e nos canhões de `ship`. */
  react(ship: Vessel, event: GearEvent, now: number): void {
    const { player, battle } = this;
    if (event.kind === 'cannon') battle.fire(fighting(ship), event.gun, event.outcome, player.deck === ship ? player.room : null);
    else if (event.kind === 'served') this.interaction.announce(`${meatLabel(event.meat)}!`, now);
    else if (event.kind === 'thrown') battle.toss(player.origin, event.item, player.view.sight!, event.t);
    else if (event.kind === 'dropped') battle.drop(player.origin, event.item, player.view.sight!.eye, event.t);
    else if (event.kind === 'eaten') player.survival.vitals = heal(player.survival.vitals, event.amount, event.t);
    else if (event.kind === 'handBurst') battle.burstInHand(player.origin, player.deck && fighting(player.deck as Vessel), player.view.sight!, player.room, event.t);
  }

  /** Quem morre larga o posto onde ele está, e o item cai dali. */
  fallDead(own: Vessel, t: number): void {
    ({ operator: this.operator, controls: own.controls } = letGoPosts(this.operator, own.controls, own.data.handling, own.data.masts.map(() => 0), t));
    const left = dropAll(own.gear, this.grip, own.data.traverse, t);
    ({ gear: own.gear, grip: this.grip } = left);
    for (const event of left.events) this.react(own, event, t);
  }

  /** Larga tudo: o trabalho em curso para onde está. */
  letGo(own: Vessel, t: number): void {
    own.voyage = advance(own.voyage, own.controls, own.data, t).voyage;
    ({ gear: own.gear, grip: this.grip } = letGoGun(own.gear, { ...this.grip, menu: null }, own.data.traverse, t));
    this.operate(own, { target: null, actions: holdsBody(this.operator) ? RELEASE : NO_ACTIONS, move: NO_MOVE, look: NO_LOOK, choice: NO_CHOICE, people: 1 }, null, t, 0);
  }

  /** Baús, fogão, canhões e o que está na mão. */
  handle(own: Vessel, { target, hands, input, hungry }: { target: Target | null; hands: ActionStates; input: InputActions; hungry: boolean }, t: number): void {
    const { player } = this;
    const { gun } = this.grip;
    const { mode } = player.body;
    const turn = handleGear(own.gear, this.grip, { target, actions: holdsBody(this.operator) ? NO_ACTIONS : hands, move: input.move, ...input.choice, mode, hungry }, own.data.traverse, t);
    ({ gear: own.gear, grip: this.grip } = turn);
    if (this.grip.gun !== null && this.grip.gun !== gun) player.view.stand(own.data.guns[this.grip.gun].post);
    for (const event of turn.events) this.react(own, event, t);
    this.fought = turn.events.some(({ kind }) => kind === 'thrown' || kind === 'cannon');
  }

  /** Passa ao navio o que as mãos fazem nos postos. A rota já foi levada até `t` com os controles antigos. */
  operate(own: Vessel, hands: ChartHands & Pick<Hands, 'target'>, trims: readonly SailTrim[] | null, t: number, dt: number): void {
    const was = this.operator;
    const ideals = trims?.map(({ ideal }, i) => ideal / own.data.masts[i].swing);
    ({ operator: this.operator, controls: own.controls } = operate(was, own.controls, own.data.handling, { ...hands, moveX: hands.move.x, ideals }, t));
    if (this.operator.steering && !was.steering) this.player.view.stand(own.object.getObjectByName('helm')!.position);
    const { chart, outcome } = handleChart(own.chart, was, this.operator, hands, placeOf(own, t), dt);
    own.chart = chart;
    if (outcome === 'full') this.interaction.announce(`Só cabem ${MAX_MARKERS} marcadores`, t);
  }

  /** O Farol do Norte, para quem está diante dele. */
  tend(target: Target | null, hands: ActionStates, t: number): void {
    ({ task: this.tending, litAt: this.lighthouse.litAt } = tendBeacon(this.tending, this.lighthouse.litAt, this.grip.item ? 'item' : 'free', { target, ...hands.interact }, t));
  }
}

import { lowerSails, sailAt, type ShipControls } from '../controls/ship-controls';
import type { Prompt } from '../controls/operator';
import { BROKEN_YARD } from '../damage/balance';
import type { ShipDamage } from '../damage/damage';
import { handOf, jobAt, noticesOf, progressOf, sailRoom, sameJob, timeOf, type Job } from '../damage/repair';
import type { ActionStates } from '../input/actions';
import type { Station } from '../player/targeting';
import type { Deckhand } from './deckhand';
import { hullOf } from './flooding';
import type { DamageDesk } from './solo-damage';
import type { Vessel } from './vessel';

/** O que se passa neste quadro. */
export interface RepairFrame {
  readonly own: Vessel;
  /** O posto do navio dele na mira, ou `null`. */
  readonly target: Station | null;
  readonly actions: ActionStates;
}

/** O que os consertos pedem ao jogo. */
export interface RepairPort {
  announce(text: string, seconds: number): void;
  /** Os controles do navio do jogador mudam: o dano não deixa as velas tão abertas. */
  rig(controls: ShipControls): void;
}

/**
 * Os consertos nas mãos deste jogador e os avisos do que se quebrou. Só a mesa (`DamageDesk`) muda o dano: aqui se diz
 * a ela o que as mãos fazem e se mostra o que ela responde. Baixa-se depois do começo do jogo, com o dano.
 */
export class Repairs {
  private job: Job | null = null;
  private seen: ShipDamage | null = null;

  constructor(readonly desk: DamageDesk, private readonly deckhand: Deckhand, private readonly port: RepairPort) {}

  /** Um quadro das mãos no navio do jogador, depois das de `Deckhand`. */
  update({ own, target, actions }: RepairFrame, t: number): void {
    const { deckhand, desk } = this;
    const damage = own.flood?.damage ?? null;
    this.job = damage && this.hammer(damage, target, actions, t);
    if (desk.work(this.job, t)) {
      deckhand.grip = { ...deckhand.grip, item: null };
      deckhand.nailed = true;
      this.job = null;
    }
    const now = desk.damageOf(own.slot);
    const progress = now && this.job && progressOf(now, this.job, t);
    const duration = this.job ? timeOf(this.job, hullOf(own.config)) : 0;
    deckhand.mending = this.job && { hand: handOf(this.job), progress: { startedAt: t - (progress ?? 0) * duration, duration } };
    if (!now) return;
    const lowered = lowerSails(own.controls, { sails: sailRoom(now, t) }, t);
    if (lowered !== own.controls) this.port.rig(lowered);
    this.report(own, now);
  }

  /** O que as mãos pregam: começa com um toque diante do que está quebrado, com uma tábua, e segue enquanto se segura. */
  private hammer(damage: ShipDamage, target: Station | null, { interact }: ActionStates, t: number): Job | null {
    if (!interact.held || !target || this.deckhand.grip.item?.kind !== 'plank') return null;
    const job = jobAt(damage, target, t);
    if (!job) return null;
    return interact.pressed || (this.job && sameJob(this.job, job)) ? job : null;
  }

  private report(own: Vessel, now: ShipDamage): void {
    const before = this.seen;
    this.seen = now;
    if (now === before) return;
    const notices = noticesOf(before, now, hullOf(own.config));
    if (notices.length > 0) this.port.announce(notices.join(' · '), 3);
  }

  /** O aviso da mira, com o que o dano muda nele. */
  prompt(prompt: Prompt | null, target: Station | null, own: Vessel, t: number): Prompt | null {
    const damage = own.flood?.damage;
    if (!damage || !prompt || !target?.broken || target.idle) return prompt;
    const { kind, broken } = target;
    const { item } = this.deckhand.grip;
    if (item?.kind === 'plank') return jobAt(damage, target, t) ? prompt : { title: 'O mastro está caindo' };
    if (kind === 'hole') return { ...prompt, title: item ? broken : `${broken} · traga uma tábua` };
    if (kind === 'stump' || item) return prompt;
    // Na adriça, o estado da vela já se vê; com a verga quebrada, ela não abre além da metade.
    const { interact, ...rest } = prompt;
    const stuck = kind === 'sail' && damage.masts[target.index].yard && sailAt(own.controls, target.index, t) >= BROKEN_YARD - 0.01;
    return { ...rest, ...(stuck ? {} : interact && { interact }), title: broken };
  }
}

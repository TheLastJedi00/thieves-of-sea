import type { ActionState } from '../input/actions';
import type { BodyInput, Step, Surroundings } from './body';
import type { Blow } from './crossfire';
import { holdCurrent, isBusy, stepReturn, type Return } from './current';
import type { DamageCause } from './damage';
import { wakesUp } from './death';
import type { Body } from './frames';
import type { HoldTask } from './hold-task';
import { LAVA_WATCH, lavaWithin } from './lava';
import { stepVitals } from './life';
import type { NavSpace } from './nav';
import { STEP_TIME } from './player';
import { createVitals, FULL_HEALTH, healthAt, hurtByShot, settleVitals, type Vitals } from './vitals';

/** O que muda de lugar o corpo: acabou de morrer; acordou depois da morte; a corrente o trouxe de volta. */
export type Fate = 'died' | 'woke' | 'returned';

export interface Moment {
  readonly body: Body;
  readonly input: BodyInput;
  /** Se está fora do próprio navio. */
  readonly away: boolean;
  /** Se disparou ou arremessou neste quadro. */
  readonly fought: boolean;
  readonly land: NavSpace;
  /** Se o navio dele naufragou e ainda não voltou: até lá, ninguém acorda nem chega nele. */
  readonly adrift?: boolean;
}

/** De que se morre por um tiro. */
const SHOTS: readonly DamageCause[] = ['ball', 'splinters', 'bomb'];
/** Tempo sem passos do corpo a partir do qual ele esteve parado, e não só entre dois quadros, em segundos. */
const PAUSE = 0.1;

/** A mesma vida, contada `seconds` mais tarde. */
const postponed = (v: Vitals, seconds: number): Vitals => ({
  ...v,
  health: { ...v.health, since: v.health.since + seconds },
  breath: { ...v.breath, since: v.breath.since + seconds },
  cooledAt: v.cooledAt === null ? null : v.cooledAt + seconds,
  wound: v.wound && { ...v.wound, t: v.wound.t + seconds },
  death: v.death && { ...v.death, t: v.death.t + seconds },
});

/** A vida do jogador de um quadro ao outro: o que o fere, a morte, a volta e a lava por perto. */
export class Survival {
  vitals = createVitals();
  /** Lugar de quem deu o tiro que o matou, enquanto ele está morto. */
  killedBy: number | null = null;
  /** Espera da corrente de volta. */
  trip: Return | null = null;
  /** Segurando para se deixar levar. */
  pull: HoldTask | null = null;
  /** Metros até a lava viva mais próxima, em até 3 m, ou `null`. */
  lava: number | null = null;
  private lavaAt = -Infinity;
  private mourned = false;
  private last: number | null = null;

  /**
   * Cada passo do corpo. Com a aba escondida ou o relógio adiantado, o corpo não anda, e a vida espera com ele:
   * ninguém volta afogado.
   */
  step(step: Step, around: Surroundings, t: number): void {
    const pause = this.last === null ? 0 : t - this.last - STEP_TIME;
    if (pause > PAUSE) {
      this.vitals = postponed(this.vitals, pause);
      if (this.trip) this.trip = { since: this.trip.since + pause };
    }
    this.last = t;
    this.vitals = stepVitals(this.vitals, step, around, t);
  }

  /** Um tiro ou uma explosão o atinge. */
  struck(blow: Blow): void {
    if (this.dead) return;
    this.vitals = hurtByShot(this.vitals, blow);
    // O tiro pode chegar depois de ele já ter morrido de outra coisa.
    const { death } = this.vitals;
    if (death && SHOTS.includes(death.cause)) this.killedBy = blow.by;
  }

  get dead(): boolean {
    return this.vitals.death !== null;
  }

  hungry(t: number): boolean {
    return !this.dead && healthAt(this.vitals, t) < FULL_HEALTH;
  }

  /** Pede para voltar ao navio. */
  ask(t: number): void {
    if (!this.dead) this.trip ??= { since: t };
  }

  /** Segura a ação para se deixar levar. */
  hold(offered: boolean, action: ActionState, t: number): void {
    const { task, done } = holdCurrent(this.pull, offered && !this.dead && !this.trip, action, t);
    this.pull = task;
    if (done) this.ask(t);
  }

  /** Fecha o quadro, com os passos já dados. */
  update({ body, input, away, fought, land, adrift = false }: Moment, t: number): Fate | null {
    this.vitals = settleVitals(this.vitals, t);
    if (this.dead) {
      this.trip = this.pull = this.lava = null;
      if (!this.mourned) {
        this.mourned = true;
        return 'died';
      }
      if (adrift || !wakesUp(this.vitals, t)) return null;
      this.vitals = createVitals();
      this.killedBy = null;
      this.mourned = false;
      return 'woke';
    }
    if (Math.abs(t - this.lavaAt) >= LAVA_WATCH) {
      this.lavaAt = t;
      this.lava = lavaWithin(body, land);
    }
    const { trip, arrived } = stepReturn(this.trip, { vitals: this.vitals, away, moved: isBusy(input), fought }, t);
    // A corrente, já no fim, espera por ele.
    if (arrived && adrift) return null;
    this.trip = trip;
    return arrived ? 'returned' : null;
  }
}

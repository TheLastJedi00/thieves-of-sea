import { ANCHOR_SPEC, anchorAt, braceYards, dropAnchor, haulSail, HELM_SPEC, raiseAnchor, SAIL_SPEC, steer, yardSpec, type ShipControls, type Wounds, type Yard } from '../controls/ship-controls';
import { workAt, type Work, type WorkSpec } from '../controls/work';
import type { HandlingConfig } from '../ships/types';
import type { Hand, Hands } from './schema';

/**
 * As mãos de todos num navio. O responsável as soma por posto e lado e muda os controles; quem puxa faz a mesma conta
 * para ver o efeito sem esperar a rede.
 */

/** Pessoas num posto, contra as do lado oposto. `index` dos braços é o do posto: dois por mastro. */
const pullOn = (hands: readonly Hands[], on: (hand: Hand) => boolean): number => hands.reduce((sum, { work }) => sum + (work && on(work) ? work.dir : 0), 0);
export const mastOf = ({ post, index }: Hand): number => (post === 'brace' ? index >> 1 : index);

/** A posição de cada trabalho: velas, vergas, timão e âncora. */
const worksOf = ({ sails, yards, helm, anchor }: ShipControls): readonly (Work | Yard)[] => [...sails, ...yards, helm, anchor];
const specsOf = ({ sails, yards }: ShipControls): readonly WorkSpec[] => [...sails.map(() => SAIL_SPEC), ...yards.map(yardSpec), HELM_SPEC, ANCHOR_SPEC];
const withWorks = (controls: ShipControls, works: readonly (Work | Yard)[]): ShipControls => {
  const { length } = controls.sails;
  return { ...controls, sails: works.slice(0, length), yards: works.slice(length, 2 * length) as Yard[], helm: works[2 * length], anchor: works[2 * length + 1] };
};

/** Folga do arredondamento na rede, do ritmo e da posição. */
const SAME_RATE = 1e-5;
const UNSEEN = 1e-3;

/**
 * Os controles com o que as mãos de `t` pedem; os mesmos, se nada muda. Lados opostos se anulam. `ideals`: a posição
 * de cada mastro em que o vento pega melhor as velas. `wounds`: o dano, que pesa nas cordas e na roda. A ordem de soltar a âncora espera quem está no cabrestante.
 */
export function workTogether(controls: ShipControls, handling: HandlingConfig, hands: readonly Hands[], ideals: readonly number[], t: number, wounds?: Wounds): ShipControls {
  let next = controls;
  controls.sails.forEach((_, mast) => {
    const pull = pullOn(hands, (hand) => hand.post === 'sail' && mastOf(hand) === mast);
    next = haulSail(next, handling, mast, Math.sign(pull) as -1 | 0 | 1, Math.abs(pull), t, wounds);
    next = braceYards(next, handling, mast, pullOn(hands, (hand) => hand.post === 'brace' && mastOf(hand) === mast), ideals[mast] ?? 0, t, wounds);
  });
  next = steer(next, Math.sign(pullOn(hands, ({ post }) => post === 'helm')), t, wounds);
  const heaving = pullOn(hands, ({ post }) => post === 'capstan');
  const dropping = heaving <= 0 && hands.some((it) => it.dropAnchor) && !isDropped(next, t);
  next = dropping ? dropAnchor(next, t) : raiseAnchor(next, handling, Math.max(heaving, 0), t);
  const before = worksOf(controls);
  // O ritmo publicado foi arredondado: a diferença não é ordem nova.
  const works = worksOf(next).map((work, i) => (Math.abs(work.rate - before[i].rate) <= SAME_RATE ? before[i] : work));
  return works.every((work, i) => work === before[i]) ? controls : withWorks(controls, works);
}

/** Se a âncora já desce ou já está no fundo do cabo: a ordem de a soltar foi cumprida. */
export const isDropped = (controls: ShipControls, t: number): boolean => controls.anchor.rate > 0 || (controls.anchor.rate === 0 && anchorAt(controls, t) === 1);

/** Tempo em que a diferença para o valor oficial se desfaz, e quanto se espera por ele, em segundos. */
const SETTLE_TIME = 0.3;
const PATIENCE = 2;

/** O que se vê de um trabalho: o valor que vale e a diferença para o que se via, que se desfaz. */
interface Shown {
  readonly work: Work;
  readonly spec: WorkSpec;
  readonly gap: number;
  readonly since: number;
}
const shownAt = ({ work, spec, gap, since }: Shown, t: number): number => workAt(work, spec, t) + gap * Math.max(0, 1 - (t - since) / SETTLE_TIME);

/**
 * Os controles como se veem num navio de que não se é o responsável: o efeito das próprias mãos na hora, e a passagem
 * suave ao valor oficial quando ele chega.
 */
export class Rigging {
  private guess: readonly Work[] = [];
  private until: number[] = [];
  private shown: readonly Shown[] = [];

  /** As próprias mãos mudaram: o que elas movem segue a conta daqui até o oficial a confirmar. */
  pull(official: ShipControls, handling: HandlingConfig, hands: readonly Hands[], ideals: readonly number[], t: number, wounds?: Wounds): void {
    const now = this.controls(official, t);
    const next = worksOf(workTogether(now, handling, hands, ideals, t, wounds));
    worksOf(now).forEach((work, i) => {
      if (next[i] !== work) this.until[i] = t + PATIENCE;
    });
    this.guess = next;
    this.view(official, t);
  }

  /** O que mostrar em `t`. */
  view(official: ShipControls, t: number): ShipControls {
    const works = worksOf(this.controls(official, t));
    const specs = specsOf(official);
    this.shown = works.map((work, i) => {
      const last = this.shown[i];
      if (last?.work === work) return last;
      const gap = last ? shownAt(last, t) - workAt(work, specs[i], t) : 0;
      return { work, spec: specs[i], gap: Math.abs(gap) < UNSEEN ? 0 : gap, since: t };
    });
    if (this.shown.every(({ gap, since }) => gap === 0 || t >= since + SETTLE_TIME)) return works.every((work, i) => work === worksOf(official)[i]) ? official : withWorks(official, works);
    return withWorks(official, this.shown.map((it) => (it.gap === 0 || t >= it.since + SETTLE_TIME ? it.work : { ...it.work, value: shownAt(it, t), since: t })));
  }

  /** Esquece as previsões: o que vale é o oficial. */
  reset(): void {
    this.until = [];
  }

  private controls(official: ShipControls, t: number): ShipControls {
    const works = worksOf(official).map((work, i) => {
      const guess = this.guess[i];
      if (guess && t < (this.until[i] ?? 0) && Math.abs(guess.rate - work.rate) > SAME_RATE) return guess;
      this.until[i] = 0;
      return work;
    });
    return withWorks(official, works);
  }
}

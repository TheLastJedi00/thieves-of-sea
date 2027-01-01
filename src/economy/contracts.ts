import { mixOf } from './roll';
import { HARBORS } from '../world/harbors';
import { crateValue, LATE_SHARE } from './prices';
import { sailingTime, type Sailer } from './trip';

/** O mais longe que um contrato manda, em metros, e quanto dura uma oferta, em segundos. */
export const MAX_CONTRACT = 6000;
export const OFFER_TIME = 24 * 60;
/** Folga do prazo: tempo de carregar e descarregar, e quanto o total se alonga. */
const HANDLING = 6 * 60;
const SLACK = 1.5;

export interface Offer {
  /** Ids dos postos. */
  readonly from: string;
  readonly to: string;
  /** Em linha reta, entre os lugares de atracar. */
  readonly meters: number;
  /** O que paga cada caixote. */
  readonly value: number;
}

export interface Contract extends Omit<Offer, 'meters'> {
  /** Até quando paga tudo, no relógio do mar. */
  readonly dueAt: number;
}

const placeOf = (id: string) => HARBORS.find((harbor) => harbor.id === id)?.place ?? null;

/** Em linha reta, entre os lugares de atracar de dois postos. */
export function metersBetween(from: string, to: string): number | null {
  const [a, b] = [placeOf(from), placeOf(to)];
  return a && b && Math.hypot(a.x - b.x, a.z - b.z);
}

/** Os postos aonde um contrato de `from` pode mandar, do mais perto ao mais longe. */
export const destinationsOf = (from: string): { readonly to: string; readonly meters: number }[] =>
  HARBORS.flatMap(({ id }) => {
    const meters = metersBetween(from, id);
    return id !== from && meters !== null && meters <= MAX_CONTRACT ? [{ to: id, meters }] : [];
  }).sort((a, b) => a.meters - b.meters);

/** As três ofertas da Feitoria em `t`: uma perto, uma média e uma longe. Iguais para todos, só pelo relógio. */
export function offersAt(from: string, t: number): readonly Offer[] {
  const list = destinationsOf(from);
  const turn = Math.floor(t / OFFER_TIME);
  return list.length < 3 ? [] : [0, 1, 2].map((third) => {
    const [first, end] = [third, third + 1].map((k) => Math.round((k * list.length) / 3));
    const { to, meters } = list[first + Math.floor(mixOf(from, turn, third) * (end - first))];
    return { from, to, meters, value: crateValue(meters) };
  });
}

/** O contrato que se aceita em `t`, com o prazo deste navio, ou `null` se a Feitoria não o oferece. */
export function contractAt(from: string, to: string, ship: Sailer, t: number): Contract | null {
  const offer = offersAt(from, t).find((it) => it.to === to);
  if (!offer) return null;
  const sailing = sailingTime(ship, placeOf(from)!, placeOf(to)!, t);
  return { from, to, value: offer.value, dueAt: t + (sailing + HANDLING) * SLACK };
}

/** O que a Feitoria de `post` paga por um caixote, ou `null` se não o compra. `own`: de quem aceitou o contrato. */
export function cratePay({ from, to, value, dueAt }: Contract, { own, post, t }: { readonly own: boolean; readonly post: string; readonly t: number }): number | null {
  if (own) return post !== to ? null : t <= dueAt ? value : Math.round(value * LATE_SHARE);
  const meters = post === from ? null : metersBetween(from, post);
  return meters === null ? null : Math.min(value, Math.round(LATE_SHARE * crateValue(meters)));
}

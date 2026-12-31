import type { Meat, MeatKind } from './items';

/** Pontos da carne, do cru ao queimado. */
export type Doneness = 'raw' | 'rare' | 'done' | 'burnt';

/** Segundos de forno em que cada carne fica mal passada, ao ponto e torrada. */
export const COOKING: Readonly<Record<MeatKind, readonly [rare: number, done: number, burnt: number]>> = {
  pork: [5, 10, 17],
  chicken: [4, 8, 14],
  fish: [3, 6, 11],
  snake: [3, 6, 11],
};

/** Vida que cada ponto devolve. */
export const HEALING: Readonly<Record<Doneness, number>> = { raw: 5, rare: 20, done: 50, burnt: 5 };

/** Segundos da panela saindo, recebendo a carne e voltando ao forno. */
export const PAN_TIME = 0.6;

/** O fogão, com lugar para uma carne. */
export interface Stove {
  readonly meat: Meat | null;
  /** Quando a carne começou a assar (depois da animação da panela). */
  readonly since: number;
}
export const EMPTY_STOVE: Stove = { meat: null, since: 0 };

export function donenessOf({ kind, cooked }: Meat): Doneness {
  const [rare, done, burnt] = COOKING[kind];
  if (cooked < rare) return 'raw';
  if (cooked < done) return 'rare';
  return cooked < burnt ? 'done' : 'burnt';
}

/** Cor da carne, contínua: 0 crua, 1 quando fica mal passada, 2 ao chegar ao ponto e 3 ao torrar. */
export function browning({ kind, cooked }: Meat): number {
  const marks = [0, ...COOKING[kind]];
  const next = marks.findIndex((mark) => cooked < mark);
  if (next < 0) return 3;
  return next - 1 + (cooked - marks[next - 1]) / (marks[next] - marks[next - 1]);
}

/** Põe a carne no forno; `null` se ele está ocupado. */
export const cook = (stove: Stove, meat: Meat, t: number): Stove | null => (stove.meat ? null : { meat, since: t + PAN_TIME });

/** A carne que está no forno, assada até `t`. `outAt`: quando a água no porão apagou o fogo (`Flood.fireOutAt`). */
export const roasting = ({ meat, since }: Stove, t: number, outAt = Infinity): Meat | null => meat && { ...meat, cooked: meat.cooked + Math.max(Math.min(t, outAt) - since, 0) };

/** Grava o que já assou até `t`: faça isto antes de mudar a água a bordo, porque `outAt` só vale até ali. */
export function rest(stove: Stove, t: number, outAt = Infinity): Stove {
  const meat = roasting(stove, t, outAt);
  return meat && t > stove.since ? { meat, since: t } : stove;
}

/** Tira a carne, que guarda o tempo já passado e continua dali se voltar. */
export function takeOut(stove: Stove, t: number, outAt = Infinity): { stove: Stove; meat: Meat } | null {
  const meat = roasting(stove, t, outAt);
  return meat && { stove: EMPTY_STOVE, meat };
}

const NAMES: Readonly<Record<MeatKind, { name: string; feminine: boolean }>> = {
  pork: { name: 'Porco', feminine: false },
  chicken: { name: 'Frango', feminine: false },
  fish: { name: 'Peixe', feminine: false },
  snake: { name: 'Cobra', feminine: true },
};

/** "Porco ao ponto", "Cobra torrada". */
export function meatLabel(meat: Meat): string {
  const { name, feminine } = NAMES[meat.kind];
  const o = feminine ? 'a' : 'o';
  return `${name} ${{ raw: `cru${feminine ? 'a' : ''}`, rare: `mal passad${o}`, done: 'ao ponto', burnt: `torrad${o}` }[donenessOf(meat)]}`;
}

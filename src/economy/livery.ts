import { LOOKS, type Look, type LookId } from './prices';

/** As partes do navio que se pintam, na ordem em que viajam em `m/{m}/b/{n}/livery`. */
export const LIVERY_PARTS = ['flag', 'trim', 'sails', 'hull', 'emblem'] as const;
export type LiveryPart = (typeof LIVERY_PARTS)[number];
/** Um índice por parte: 0 é a de graça, depois vêm as opções dela e, por fim, os conjuntos dos mares. */
export type Livery = Readonly<Record<LiveryPart, number>>;

export const PLAIN: Livery = { flag: 0, trim: 0, sails: 0, hull: 0, emblem: 0 };

export const writeLivery = (livery: Livery): string => LIVERY_PARTS.map((part) => livery[part]).join('.');

/** `null` se não é uma aparência que existe. */
export function readLivery(raw: unknown): Livery | null {
  if (typeof raw !== 'string' || !/^\d{1,2}(\.\d{1,2}){4}$/.test(raw)) return null;
  const livery = Object.fromEntries(raw.split('.').map((index, i) => [LIVERY_PARTS[i], Number(index)])) as Record<LiveryPart, number>;
  const exists = LIVERY_PARTS.every((part) => livery[part] <= LOOKS[part].options + LOOKS.set.options);
  return exists && writeLivery(livery) === raw ? livery : null;
}

/** A compra que dá direito a um índice, ou `null` se ele é de graça. */
export function lookFor(part: Exclude<Look, 'set'>, index: number): LookId | null {
  const { options } = LOOKS[part];
  return index === 0 ? null : index <= options ? `${part}.${index}` : `set.${index - options}`;
}

/** O maior índice de uma parte: o do último conjunto. */
export const mostOf = (part: LiveryPart): number => LOOKS[part].options + LOOKS.set.options;

/** A aparência com mais uma escolha vestida. Um conjunto troca as cinco partes, e a opção 0 devolve a de graça. */
export function wear(livery: Livery, look: LiveryPart | 'set', option: number): Livery {
  if (look !== 'set') return { ...livery, [look]: option };
  return Object.fromEntries(LIVERY_PARTS.map((part) => [part, option && LOOKS[part].options + option])) as Livery;
}

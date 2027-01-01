import { LOOKS, type Look } from './prices';

/** A aparência de um navio, como a rede a leva. Puro, para o jogo e a API. */

/** As partes do navio que se vestem, na ordem do texto. */
export const LIVERY_PARTS = ['flag', 'trim', 'sails', 'hull', 'emblem'] as const satisfies readonly Look[];
export type LiveryPart = (typeof LIVERY_PARTS)[number];

/** A opção de cada parte: 0 é a de graça, e as dos conjuntos vêm depois das que se compram avulsas. */
export type Livery = Readonly<Record<LiveryPart, number>>;
export const PLAIN_LIVERY: Livery = { flag: 0, trim: 0, sails: 0, hull: 0, emblem: 0 };

/** O maior índice de uma parte: o do último conjunto. */
export const mostOf = (part: LiveryPart): number => LOOKS[part].options + LOOKS.set.options;

/** Cinco índices separados por ponto, cada um num caractere (de 10 em diante, `a`, `b` e `c`): sempre 9 caracteres. */
export const writeLivery = (livery: Livery): string => LIVERY_PARTS.map((part) => livery[part].toString(36)).join('.');

const indexOf = (digits: string, most: number): number => {
  const index = /^[0-9a-z]$/.test(digits) ? Number.parseInt(digits, 36) : /^\d\d$/.test(digits) ? Number(digits) : 0;
  return index <= most ? index : 0;
};

/** Lê o texto. O que falta ou não se entende é a cor de graça. */
export function readLivery(text: string | null | undefined): Livery {
  const pieces = text?.split('.') ?? [];
  if (pieces.length !== LIVERY_PARTS.length) return PLAIN_LIVERY;
  return Object.fromEntries(LIVERY_PARTS.map((part, i) => [part, indexOf(pieces[i], mostOf(part))])) as Livery;
}

/** A aparência com mais uma compra vestida. Um conjunto troca as cinco partes, e a opção 0 devolve a de graça. */
export function wear(livery: Livery, look: LiveryPart | 'set', option: number): Livery {
  if (look !== 'set') return { ...livery, [look]: option };
  return Object.fromEntries(LIVERY_PARTS.map((part) => [part, option && LOOKS[part].options + option])) as Livery;
}

/** A roupa de um jogador, de 0, a de graça, a 6. */
export const readOutfit = (outfit: number | null | undefined): number => (Number.isInteger(outfit) && outfit! >= 0 && outfit! <= LOOKS.outfit.options ? outfit! : 0);

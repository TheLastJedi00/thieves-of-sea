import type { Offer, Prompt } from '../controls/operator';
import { returnLeft, type Return } from './current';
import type { Body } from './frames';

/** Aviso de quem está numa escada ou com uma ao alcance, ou `null`. */
export function ladderPrompt({ mode, grounded, vault }: Pick<Body, 'mode' | 'grounded' | 'vault'>, inReach: boolean): Prompt | null {
  if (vault) return null;
  if (mode === 'ladder') return { title: 'Escada', interact: { label: 'Soltar', hold: false } };
  return inReach ? { title: 'Escada', interact: { label: grounded ? 'Descer' : 'Agarrar', hold: false } } : null;
}

/** A corrente, para quem nada longe do navio, e a espera dela. */
export const CURRENT_PROMPT: Prompt = { title: 'Longe do navio', interact: { label: 'Deixar-se levar', hold: true } };
export const returnLabel = (trip: Return, t: number): string => `Voltando ao navio em ${Math.ceil(returnLeft(trip, t))} s · mover-se cancela`;

/** O aviso `main`, que fica com a ação principal, e o que o item na mão ainda oferece na secundária. */
export const withItem = (main: Prompt, side: Offer | undefined): Prompt => (side ? { ...main, interactAlt: side } : main);

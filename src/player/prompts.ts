import type { Prompt } from '../controls/operator';
import type { Body } from './frames';

/** Aviso de quem está numa escada ou com uma ao alcance, ou `null`. */
export function ladderPrompt({ mode, grounded, vault }: Pick<Body, 'mode' | 'grounded' | 'vault'>, inReach: boolean): Prompt | null {
  if (vault) return null;
  if (mode === 'ladder') return { title: 'Escada', interact: { label: 'Soltar', hold: false } };
  return inReach ? { title: 'Escada', interact: { label: grounded ? 'Descer' : 'Agarrar', hold: false } } : null;
}

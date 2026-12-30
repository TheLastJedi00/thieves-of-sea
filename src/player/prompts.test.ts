import { describe, expect, it } from 'vitest';
import { CURRENT_PROMPT, ladderPrompt, returnLabel, withItem } from './prompts';

describe('avisos do corpo', () => {
  it('a escada diz o que a tecla faz de cada lugar, e nada durante a passagem da borda', () => {
    expect(ladderPrompt({ mode: 'walk', grounded: true, vault: null }, true)?.interact?.label).toBe('Descer');
    expect(ladderPrompt({ mode: 'swim', grounded: false, vault: null }, true)?.interact?.label).toBe('Agarrar');
    expect(ladderPrompt({ mode: 'ladder', grounded: false, vault: null }, false)?.interact?.label).toBe('Soltar');
    expect(ladderPrompt({ mode: 'walk', grounded: true, vault: null }, false)).toBeNull();
    expect(ladderPrompt({ mode: 'ladder', grounded: false, vault: {} as never }, true)).toBeNull();
  });

  it('a espera conta os segundos que faltam, e o item segue com a ação dele', () => {
    expect(returnLabel({ since: 100 }, 103.2)).toBe('Voltando ao navio em 7 s · mover-se cancela');
    expect(withItem(CURRENT_PROMPT, undefined)).toBe(CURRENT_PROMPT);
    expect(withItem(CURRENT_PROMPT, { label: 'Soltar', hold: false })).toEqual({ ...CURRENT_PROMPT, interactAlt: { label: 'Soltar', hold: false } });
  });
});

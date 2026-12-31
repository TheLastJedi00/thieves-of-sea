import { expect, it } from 'vitest';
import { CODE_ALPHABET } from '../net/schema';
import { FLAG, flagAt } from './pixels';

it('cada caractere dos códigos tem uma bandeira, e nenhuma se repete', () => {
  const cells = Array.from({ length: FLAG * FLAG }, (_, i) => [i % FLAG, Math.floor(i / FLAG)] as const);
  const drawn = [...CODE_ALPHABET].map((sign) => cells.map(([x, y]) => flagAt(sign, x, y) ?? '.').join(''));
  for (const [i, flag] of drawn.entries()) expect(flag.replaceAll('.', '').length, CODE_ALPHABET[i]).toBeGreaterThan(FLAG * FLAG * 0.5);
  expect(new Set(drawn).size).toBe(CODE_ALPHABET.length);
});

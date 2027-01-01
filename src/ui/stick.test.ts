import { expect, it } from 'vitest';
import { discCell } from './stick';

const SIZES = [15, 37, 56];

it.each(SIZES)('o disco de %i pixels é simétrico e toca os quatro lados', (n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    expect(discCell(n, x, y)).toBe(discCell(n, n - 1 - x, y));
    expect(discCell(n, x, y)).toBe(discCell(n, y, x));
  }
  expect(discCell(n, Math.floor(n / 2), 0)).toBe('rim');
  expect(discCell(n, 0, 0)).toBeNull();
  expect(discCell(n, Math.floor(n / 2), Math.floor(n / 2))).toBe('fill');
});

it.each(SIZES)('a borda do disco de %i pixels é fechada: o miolo nunca encosta no lado de fora', (n) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (discCell(n, x, y) !== 'fill') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) expect(discCell(n, x + dx, y + dy)).not.toBeNull();
  }
});

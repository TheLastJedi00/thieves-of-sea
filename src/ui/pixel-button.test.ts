import { expect, it } from 'vitest';
import { RING_SIZE, ringCells } from './pixel-button';

it('a borda de segurar dá uma volta inteira, no sentido do relógio, a partir do meio do alto', () => {
  const cells = ringCells(RING_SIZE);
  expect(cells).toHaveLength(4 * (RING_SIZE - 1));
  expect(new Set(cells.map(String)).size).toBe(cells.length);
  expect(cells[0]).toEqual([RING_SIZE / 2, 0]);
  expect(cells[1]).toEqual([RING_SIZE / 2 + 1, 0]);
  cells.forEach(([x, y], i) => {
    expect(x === 0 || y === 0 || x === RING_SIZE - 1 || y === RING_SIZE - 1).toBe(true);
    const [nextX, nextY] = cells[(i + 1) % cells.length]!;
    expect(Math.abs(nextX - x) + Math.abs(nextY - y)).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { trailProblems } from './content-suite';
import type { Island } from './islands';

const ISLE = { x: 100, z: 50, height: 20, trails: [{ path: [[0, 0], [40, 0]], width: 3 }] } as unknown as Island;

describe('trilhas', () => {
  it('aceita a que sobe da praia ao topo sem passar de 30°', () => {
    expect(trailProblems(ISLE, (x) => (x - 100) / 2)).toEqual([]);
  });

  it('acusa a íngreme, a que para no meio e a que falta', () => {
    expect(trailProblems(ISLE, (x) => (x > 120 ? 20 : 0))).toEqual([expect.stringMatching(/^trilha 0: \d+°$/)]);
    expect(trailProblems(ISLE, (x) => (x - 100) / 4)).toEqual(['nenhuma trilha da praia ao topo']);
    expect(trailProblems({ ...ISLE, trails: undefined }, () => 0)).toEqual(['nenhuma trilha da praia ao topo']);
  });
});

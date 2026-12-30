import { describe, expect, it } from 'vitest';
import { EYE_CLEARANCE, eyeSide, nearFor, type Side } from './waterline';
import { VIEW_RANGE } from './view-range';

describe('olho na linha da água', () => {
  it('nunca fica a menos da folga da superfície, e só troca de lado uma vez ao descer e uma ao subir', () => {
    let side: Side = 'above';
    const changes: number[] = [];
    const move = (depth: number): void => {
      const now = eyeSide(depth, side);
      expect(now.gap).toBeGreaterThanOrEqual(EYE_CLEARANCE);
      if (now.side !== side) changes.push(depth);
      side = now.side;
      // Longe da superfície, o olho não sai do lugar.
      if (Math.abs(depth) > EYE_CLEARANCE) expect(now.gap).toBeCloseTo(Math.abs(depth), 9);
    };
    for (let i = -100; i <= 100; i++) move(i / 100 + 0.02 * Math.sin(i * 7));
    for (let i = 100; i >= -100; i--) move(i / 100 + 0.02 * Math.sin(i * 7));
    expect(changes).toHaveLength(2);
    expect(changes[0]).toBeGreaterThan(0);
    expect(changes[1]).toBeLessThan(0);
  });

  it('os cantos do plano próximo ficam do mesmo lado que o olho, em qualquer tela', () => {
    for (const [fov, aspect] of [[75, 16 / 9], [75, 21 / 9], [75, 9 / 19.5], [50, 16 / 9]]) {
      const up = Math.tan((fov * Math.PI) / 360);
      for (const gap of [EYE_CLEARANCE, 0.15, 0.25, 0.5, 5]) {
        const near = nearFor(gap, fov, aspect);
        expect(near * Math.hypot(1, up, up * aspect)).toBeLessThan(gap / 1.3);
        expect(near).toBeGreaterThan(0.025);
        expect(near).toBeLessThanOrEqual(VIEW_RANGE.near);
      }
      expect(nearFor(1, fov, aspect)).toBe(VIEW_RANGE.near);
    }
  });
});

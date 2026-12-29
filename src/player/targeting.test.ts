import { describe, expect, it } from 'vitest';
import { REACH, aimAt, lookDirection, type Station } from './targeting';

const EYE = { x: 0, y: 1.7, z: 0 };
const AHEAD = lookDirection(0, 0);
const at = (x: number, y: number, z: number, room: string | null = null, index = 0): Station => ({ kind: 'lamp', index, position: { x, y, z }, room });

describe('alvo na mira', () => {
  it('a direção segue o yaw e o pitch da câmera', () => {
    expect(AHEAD.z).toBeCloseTo(-1);
    expect(lookDirection(Math.PI / 2, 0).x).toBeCloseTo(-1);
    expect(lookDirection(0, 0.5).y).toBeGreaterThan(0);
  });

  it('escolhe o mais perto do centro, e não o mais perto do jogador', () => {
    const [near, centered] = [at(0.25, 1.7, -0.9, null, 1), at(0.05, 1.7, -1.8, null, 2)];
    expect(aimAt([near, centered], EYE, AHEAD, null)).toBe(centered);
    expect(aimAt([centered, near], EYE, AHEAD, null)).toBe(centered);
  });

  it('só alcança o que está perto, à frente e no mesmo cômodo', () => {
    expect(aimAt([at(0, 1.7, -REACH - 0.01)], EYE, AHEAD, null)).toBeNull();
    expect(aimAt([at(0, 1.7, -REACH + 0.01)], EYE, AHEAD, null)).not.toBeNull();
    expect(aimAt([at(0, 1.7, 1)], EYE, AHEAD, null)).toBeNull();
    expect(aimAt([at(1, 1.7, -1)], EYE, AHEAD, null)).toBeNull();
    expect(aimAt([at(0, 1.7, -1, 'hold')], EYE, AHEAD, null)).toBeNull();
    expect(aimAt([at(0, 1.7, -1)], EYE, AHEAD, 'cabin')).toBeNull();
    expect(aimAt([at(0, 1.7, -1, 'cabin')], EYE, AHEAD, 'cabin')).not.toBeNull();
    expect(aimAt([], EYE, AHEAD, null)).toBeNull();
  });
});

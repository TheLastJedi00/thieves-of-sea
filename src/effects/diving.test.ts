import { describe, expect, it } from 'vitest';
import { BREATH, breath, breathsBetween, bubbleCloud, drips } from './diving';
import type { Particle } from './recipes';

const EYE = { x: 100, y: -0.4, z: -200 };
const AHEAD = { x: 0, y: 0, z: -1 };
/** Altura mais alta a que a partícula chega. */
const top = ({ position, velocity, life, drag }: Particle): number => position.y + velocity.y * (drag > 0 ? (1 - Math.exp(-drag * life)) / drag : life);

describe('bolhas e respingos de quem mergulha', () => {
  it('respira a cada 3 s, em instantes do relógio, seja qual for a taxa de quadros', () => {
    const at = (step: number): number[] => {
      const list: number[] = [];
      for (let i = 0; i * step < 30; i++) list.push(...breathsBetween(31_000_000 + i * step, 31_000_000 + (i + 1) * step, 1.2));
      return list;
    };
    expect(BREATH).toBe(3);
    expect(at(1 / 20)).toHaveLength(10);
    expect(at(1 / 20)).toEqual(at(1 / 60));
    // Depois de uma pausa, só a última.
    expect(breathsBetween(1000, 2000, 0)).toHaveLength(1);
  });

  it('as bolhas sobem e somem antes de passar da superfície', () => {
    for (const depth of [0.3, 1, 8]) {
      const mouth = { ...EYE, y: -depth };
      for (const list of [breath(mouth, depth, 5, 3), bubbleCloud(mouth, AHEAD, depth, 5, 3)]) {
        expect(list.length).toBeGreaterThan(3);
        expect(list.length).toBeLessThanOrEqual(16);
        for (const bubble of list) {
          expect(bubble.velocity.y).toBeGreaterThan(0);
          expect(top(bubble)).toBeLessThanOrEqual(0.001);
          expect(Math.max(...bubble.size)).toBeLessThan(0.25);
          expect(bubble.wind).toBe(0);
        }
      }
    }
  });

  it('a nuvem e os pingos passam diante dos olhos, sem tocá-los', () => {
    for (const list of [bubbleCloud(EYE, AHEAD, 0.4, 5, 3), drips(EYE, AHEAD, 5, 3)]) {
      for (const { position, size } of list) expect(EYE.z - position.z).toBeGreaterThan(0.25 + size[0] / 2);
    }
    for (const { gravity } of drips(EYE, AHEAD, 5, 3)) expect(gravity).toBeGreaterThan(5);
  });

  it('a mesma semente dá as mesmas bolhas', () => {
    expect(breath(EYE, 0.4, 5, 3)).toEqual(breath(EYE, 0.4, 5, 3));
    expect(breath(EYE, 0.4, 5, 4)).not.toEqual(breath(EYE, 0.4, 5, 3));
  });
});

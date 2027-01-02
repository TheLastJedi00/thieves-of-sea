import { describe, expect, it } from 'vitest';
import { both, CLEAR, farShare, hear, INDOORS, roomFor, UNDERWATER } from './mix';

const ears = { x: 0, y: 0, z: 0, heading: 0 };
const at = (x: number, z: number) => ({ x, y: 0, z });

describe('como se ouve', () => {
  it('cai até o silêncio no alcance', () => {
    expect(hear(at(0, -1), ears, 100).gain).toBeGreaterThan(hear(at(0, -50), ears, 100).gain);
    expect(hear(at(0, -100), ears, 100).gain).toBe(0);
  });

  it('vem do lado certo, também com a cabeça virada', () => {
    expect(hear(at(10, 0), ears, 100).pan).toBeGreaterThan(0.8);
    expect(hear(at(-10, 0), ears, 100).pan).toBeLessThan(-0.8);
    // Virado para o +X, o que está ao norte (-Z) fica à esquerda.
    expect(hear(at(0, -10), { ...ears, heading: Math.PI / 2 }, 100).pan).toBeLessThan(-0.8);
  });

  it('o trovão a 1.700 m chega 5 s depois', () => {
    expect(hear(at(0, -1700), ears, 4000, true).delay).toBeCloseTo(5, 5);
    expect(hear(at(0, -1700), ears, 4000).delay).toBe(0);
  });

  it('de longe perde o agudo, e dentro de um cômodo também', () => {
    expect(hear(at(0, -1), ears, 100).cutoff).toBeLessThanOrEqual(CLEAR);
    expect(hear(at(0, -80), ears, 100).cutoff).toBeLessThan(hear(at(0, -10), ears, 100).cutoff);
    expect(hear(at(0, -1), ears, 100, false, INDOORS).cutoff).toBe(INDOORS.cutoff);
    expect(both(INDOORS, UNDERWATER).cutoff).toBe(UNDERWATER.cutoff);
  });

  it('o tiro de longe entra aos poucos', () => {
    expect([farShare(100), farShare(210), farShare(400)]).toEqual([0, 0.5, 1]);
  });

  it('sem lugar, sai o menos importante', () => {
    const voices = [{ rank: 3, gain: 0.1 }, { rank: 0, gain: 0.9 }, { rank: 1, gain: 0.2 }];
    expect(roomFor(voices, { rank: 2, gain: 0.5 }, 4)).toBeNull();
    expect(roomFor(voices, { rank: 2, gain: 0.5 }, 3)).toBe(1);
    expect(roomFor([{ rank: 2, gain: 0.5 }], { rank: 1, gain: 1 }, 1)).toBe('no');
  });
});

import { describe, expect, it } from 'vitest';
import { nextDawn } from '../atmosphere/day';
import { ISLANDS } from './islands';
import { heightAt } from './terrain';
import { BEACON, LIGHTHOUSE_PERIOD, lighthouseLit, lighthousePulse } from './lighthouse';

/** Meia-noite de um dia qualquer, com o relógio alto. */
const MIDNIGHT = 24 * 60 * 21_500;

describe('Farol do Norte', () => {
  it('começa apagado', () => {
    expect(lighthouseLit(null, MIDNIGHT)).toBe(false);
  });

  it('arde do instante em que é aceso até o amanhecer seguinte', () => {
    const litAt = MIDNIGHT + 60;
    const dawn = nextDawn(litAt);
    expect(dawn - MIDNIGHT).toBeCloseTo(5.5 * 60);
    expect(lighthouseLit(litAt, litAt - 0.01)).toBe(false);
    expect(lighthouseLit(litAt, litAt)).toBe(true);
    expect(lighthouseLit(litAt, dawn - 0.01)).toBe(true);
    expect(lighthouseLit(litAt, dawn)).toBe(false);
    // Na noite seguinte, é preciso acender de novo.
    expect(lighthouseLit(litAt, litAt + 24 * 60)).toBe(false);
  });

  it('aceso de dia, atravessa a noite', () => {
    const noon = MIDNIGHT + 12 * 60;
    expect(lighthouseLit(noon, noon)).toBe(true);
    expect(lighthouseLit(noon, MIDNIGHT + 24 * 60)).toBe(true);
    expect(lighthouseLit(noon, MIDNIGHT + 29.6 * 60)).toBe(false);
  });

  it('o estado é só um número, que atravessa o JSON', () => {
    const litAt = MIDNIGHT + 1.25;
    expect(lighthouseLit(JSON.parse(JSON.stringify(litAt)), MIDNIGHT + 60)).toBe(true);
  });

  it('pulsa a cada 5 s, de 60% a 100%, sem saltos com o relógio alto', () => {
    const seen = Array.from({ length: 601 }, (_, i) => lighthousePulse(MIDNIGHT + i / 60));
    expect(Math.min(...seen)).toBeCloseTo(0.6, 3);
    expect(Math.max(...seen)).toBeCloseTo(1, 3);
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i] - seen[i - 1])).toBeLessThan(0.01);
    expect(lighthousePulse(MIDNIGHT + 1.3 + LIGHTHOUSE_PERIOD)).toBeCloseTo(lighthousePulse(MIDNIGHT + 1.3), 6);
  });

  it('a câmara do fogo fica no alto do platô da ilha dele, a 14,7 m do chão', () => {
    expect(ISLANDS.filter(({ beacon }) => beacon).map(({ id }) => id)).toEqual(['farol-do-norte']);
    const ground = heightAt(BEACON!.x, BEACON!.z);
    expect(ground).toBeGreaterThan(60);
    expect(BEACON!.y - ground).toBeGreaterThan(12);
    expect(BEACON!.y - ground).toBeLessThan(19);
  });
});

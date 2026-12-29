import { describe, expect, it } from 'vitest';
import { borderAt } from './border';
import { DESTINATIONS } from './destinations';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';
import { heightAt } from './terrain';

const find = (test: (id: string) => boolean) => DESTINATIONS.filter(({ id }) => test(id));

describe('destinos de desenvolvimento', () => {
  it('são os dez postos, as quatro quinas e um ponto além da borda, todos na água', () => {
    expect(DESTINATIONS).toHaveLength(15);
    expect(new Set(DESTINATIONS.map(({ id }) => id)).size).toBe(15);
    expect(find((id) => ISLANDS.some((island) => island.id === id && island.kind === 'outpost'))).toHaveLength(10);
    for (const { label, place } of DESTINATIONS) expect(heightAt(place.x, place.z), label).toBeLessThan(0);
  });

  it('as quinas ficam dentro do mapa, com a proa para fora dele', () => {
    const corners = find((id) => id.startsWith('corner'));
    expect(new Set(corners.map(({ place: { x, z } }) => `${Math.sign(x)},${Math.sign(z)}`)).size).toBe(4);
    for (const { place: { x, z, heading } } of corners) {
      expect(borderAt(x, z)).toBe(0);
      expect(Math.min(Math.abs(x), Math.abs(z))).toBeGreaterThan(MAP_HALF - 200);
      const ahead = 2000;
      expect(borderAt(x + Math.sin(heading) * ahead, z - Math.cos(heading) * ahead)).toBe(1);
    }
  });

  it('o ponto de fora já está na água preta, com a proa para o mapa', () => {
    const [{ place: { x, z, heading } }] = find((id) => id === 'beyond');
    expect(borderAt(x, z)).toBe(1);
    expect(borderAt(x + Math.sin(heading) * 1000, z - Math.cos(heading) * 1000)).toBe(0);
  });
});

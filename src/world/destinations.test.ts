import { describe, expect, it } from 'vitest';
import { stormsAt } from '../climate/storms';
import { borderAt } from './border';
import { DESTINATIONS, stormPlace } from './destinations';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';
import { harborOf } from './places';
import { clearanceAt } from './shore';
import { heightAt } from './terrain';

const find = (test: (id: string) => boolean) => DESTINATIONS.filter(({ id }) => test(id));

describe('destinos de desenvolvimento', () => {
  it('são as 82 ilhas, os dez postos vistos de longe, três marcos dos Rochedos, as quatro quinas e um ponto além da borda, todos na água', () => {
    expect(DESTINATIONS).toHaveLength(100);
    expect(new Set(DESTINATIONS.map(({ id }) => id)).size).toBe(100);
    for (const { id } of ISLANDS) expect(find((other) => other === id), id).toHaveLength(1);
    for (const { label, place } of DESTINATIONS) expect(heightAt(place.x, place.z), label).toBeLessThan(0);
  });

  it('fora dos postos, o navio para em água funda, de proa para a ilha', () => {
    for (const island of ISLANDS.filter(({ berth }) => !berth)) {
      const [{ place: { x, z, heading } }] = find((id) => id === island.id);
      expect(clearanceAt(x, z), island.name).toBeGreaterThan(0);
      const away = Math.hypot(island.x - x, island.z - z);
      expect(x + Math.sin(heading) * away).toBeCloseTo(island.x, 6);
      expect(z - Math.cos(heading) * away).toBeCloseTo(island.z, 6);
    }
  });

  it('diante de cada posto, o navio fica de 200 a 400 m da esplanada, em água funda', () => {
    const views = find((id) => id.startsWith('view-'));
    expect(views).toHaveLength(10);
    for (const { id, label, place: { x, z } } of views) {
      const { plaza } = harborOf(ISLANDS.find((island) => `view-${island.id}` === id)!)!;
      const away = Math.hypot(plaza.x - x, plaza.z - z);
      expect(away, label).toBeGreaterThan(200);
      expect(away, label).toBeLessThan(400);
      expect(clearanceAt(x, z), label).toBeGreaterThan(0);
    }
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

  it('a tempestade é sempre a formada mais próxima, vista da beirada e de proa para ela', () => {
    for (let t = 31_000_000; t < 31_006_000; t += 97) {
      const from = { x: 3000, z: -1000 };
      const { x, z, heading } = stormPlace(from, t);
      expect(borderAt(x, z)).toBe(0);
      const storms = stormsAt(t).filter(({ strength }) => strength === 1);
      const near = storms.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
      expect(x + Math.sin(heading) * near.radius).toBeCloseTo(near.x, 6);
      expect(z - Math.cos(heading) * near.radius).toBeCloseTo(near.z, 6);
    }
  });

  it('o ponto de fora já está na água preta, com a proa para o mapa', () => {
    const [{ place: { x, z, heading } }] = find((id) => id === 'beyond');
    expect(borderAt(x, z)).toBe(1);
    expect(borderAt(x + Math.sin(heading) * 1000, z - Math.cos(heading) * 1000)).toBe(0);
  });
});

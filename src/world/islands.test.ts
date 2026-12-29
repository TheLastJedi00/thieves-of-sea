import { describe, expect, it } from 'vitest';
import catalog from '../../.specs/011-mapa-mundo/ilhas.md?raw';
import { ISLANDS, type Island, type IslandKind } from './islands';
import { MAP_HALF, quadrantAt, REGIONS, regionAt } from './map';

const KINDS: Record<string, IslandKind> = { 'Posto avançado': 'outpost', Grande: 'large', Média: 'medium', Pequena: 'small' };

/** Mar entre duas costas, pelos raios. */
const gap = (a: Island, b: Island): number => Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius;

describe('catálogo', () => {
  it('são as 82 ilhas do anexo da spec, com os mesmos dados', () => {
    let sea = '';
    const rows: unknown[] = [];
    for (const line of catalog.split('\n')) {
      if (line.startsWith('## ')) sea = line.slice(3).replace(/ \(.*/, '').trim();
      const [, name, kind, quadrant, place, radius, height] = line.split('|').map((cell) => cell.trim());
      if (!KINDS[kind]) continue;
      const [x, z] = place.split(',').map(Number);
      rows.push({ name, kind: KINDS[kind], quadrant, x, z, radius: Number(radius), height: Number(height), sea });
    }
    expect(rows).toHaveLength(82);
    const own = ISLANDS.map(({ name, kind, x, z, radius, height, region }) => ({ name, kind, quadrant: quadrantAt(x, z), x, z, radius, height, sea: REGIONS[region] }));
    expect(own).toEqual(rows);
  });

  it('nomes e ids são únicos', () => {
    expect(new Set(ISLANDS.map(({ name }) => name)).size).toBe(82);
    expect(new Set(ISLANDS.map(({ id }) => id)).size).toBe(82);
    for (const { id } of ISLANDS) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('cada ilha está no mar da sua região, a 300 m ou mais da fronteira com outra', () => {
    for (const { name, region, x, z, radius } of ISLANDS) {
      expect(regionAt(x, z), name).toBe(region);
      if (region === 'middle') continue;
      for (const bearing of [60, 180, 300]) {
        const [dx, dz] = [Math.sin((bearing * Math.PI) / 180), -Math.cos((bearing * Math.PI) / 180)];
        const along = Math.max(0, x * dx + z * dz);
        expect(Math.hypot(x - along * dx, z - along * dz) - radius, `${name}, fronteira ${bearing}°`).toBeGreaterThan(299.99);
      }
    }
  });
});

describe('espaço entre as ilhas', () => {
  it('há de 350 m a 1 km até a costa vizinha mais próxima', () => {
    for (const island of ISLANDS) {
      const nearest = Math.min(...ISLANDS.filter((other) => other !== island).map((other) => gap(island, other)));
      expect(nearest, island.name).toBeGreaterThanOrEqual(350);
      expect(nearest, island.name).toBeLessThanOrEqual(1000);
    }
  });

  it('nenhum ponto navegável fica a mais de 800 m de uma ilha', () => {
    let farthest = 0;
    for (let x = -4500; x <= 4500; x += 50) {
      for (let z = -4500; z <= 4500; z += 50) farthest = Math.max(farthest, Math.min(...ISLANDS.map((i) => Math.hypot(x - i.x, z - i.z) - i.radius)));
    }
    expect(farthest).toBeLessThanOrEqual(800);
  });

  it('nenhuma ilha fica a menos de 500 m da borda', () => {
    for (const { name, x, z, radius } of ISLANDS) expect(MAP_HALF - Math.max(Math.abs(x), Math.abs(z)) - radius, name).toBeGreaterThanOrEqual(500);
  });
});

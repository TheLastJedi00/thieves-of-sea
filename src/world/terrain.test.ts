import { describe, expect, it } from 'vitest';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';
import { heightAt, islandAt, SEA_FLOOR } from './terrain';

const named = (name: string) => ISLANDS.find((island) => island.name === name)!;

describe('altura do terreno', () => {
  it('é zero em toda a costa', () => {
    for (const { name, x, z, coast } of ISLANDS) {
      coast.forEach(([ax, az], i) => {
        const [bx, bz] = coast[(i + 1) % coast.length];
        for (const t of [0, 0.3, 0.7]) expect(heightAt(x + ax + (bx - ax) * t, z + az + (bz - az) * t), name).toBeCloseTo(0, 6);
      });
    }
  });

  it('chega à altura do catálogo, com 5% de margem', () => {
    for (const { name, x, z, radius, height } of ISLANDS) {
      let top = -Infinity;
      for (let dx = -radius; dx <= radius; dx += 2) for (let dz = -radius; dz <= radius; dz += 2) top = Math.max(top, heightAt(x + dx, z + dz));
      expect(top, name).toBeGreaterThan(0.95 * height);
      expect(top, name).toBeLessThan(1.05 * height);
    }
  });

  it('só as lagoas têm água sem saída para o mar', () => {
    for (const { name, x, z, radius, forms } of ISLANDS) {
      const pools = forms.filter(({ kind, height }) => (kind === 'lagoon' || kind === 'crater') && height < 0);
      for (const pool of pools) expect(heightAt(x + pool.x, z + pool.z), name).toBeCloseTo(pool.height);
      for (let dx = -radius; dx <= radius; dx += 5) {
        for (let dz = -radius; dz <= radius; dz += 5) {
          if (pools.some((pool) => Math.hypot(dx - pool.x, dz - pool.z) < pool.radius)) continue;
          if (heightAt(x + dx, z + dz) < 0) expect(isOpenWater(x + dx, z + dz), `${name}, em ${dx}, ${dz}`).toBe(true);
        }
      }
    }
  });

  it('é negativa fora das ilhas: rasa no baixio e funda em mar aberto', () => {
    for (const { name, x, z, radius, shoal } of ISLANDS) {
      for (let bearing = 0; bearing < 360; bearing += 15) {
        const at = (away: number) => heightAt(x + away * Math.sin((bearing * Math.PI) / 180), z - away * Math.cos((bearing * Math.PI) / 180));
        expect(at(radius + 0.01), name).toBeLessThan(0);
        expect(at(radius + shoal), name).toBeLessThanOrEqual(-2.99);
      }
    }
    expect(heightAt(0, 4900)).toBe(SEA_FLOOR);
    for (const v of [MAP_HALF, -MAP_HALF, 20000]) expect(heightAt(v, v)).toBe(SEA_FLOOR);
  });

  it('não tem degraus sem largura, nem nos paredões', () => {
    for (const { name, x, z, radius, shoal } of ISLANDS) {
      const reach = radius + shoal + 200;
      for (const bearing of [0, 40, 90, 135]) {
        const at = (s: number) => heightAt(x + s * Math.sin((bearing * Math.PI) / 180), z - s * Math.cos((bearing * Math.PI) / 180));
        let worst = 0;
        for (let s = -reach; s < reach; s += 0.5) {
          let [from, to] = [s, s + 0.5];
          // Num degrau de verdade, a diferença não diminui com a distância.
          while (Math.abs(at(to) - at(from)) > 0.1 && to - from > 1e-6) {
            const middle = (from + to) / 2;
            if (Math.abs(at(middle) - at(from)) > Math.abs(at(to) - at(middle))) to = middle;
            else from = middle;
          }
          worst = Math.max(worst, Math.abs(at(to) - at(from)));
        }
        expect(worst, `${name}, rumo ${bearing}°`).toBeLessThanOrEqual(0.1);
      }
    }
  });

  it('segue o relevo do catálogo nos casos mais marcantes', () => {
    // A lagoa da Caldeira Partida se abre ao mar a oeste, e só ali.
    const { x, z, radius } = named('Caldeira Partida');
    for (let dx = -radius; dx <= -50; dx += 5) expect(heightAt(x + dx, z)).toBeLessThan(0);
    expect(heightAt(x + 190, z)).toBeGreaterThan(100);
    // O Monte Trovão tem uma cratera no alto.
    const volcano = named('Monte Trovão');
    const crater = volcano.forms.find(({ kind }) => kind === 'crater')!;
    expect(heightAt(volcano.x + crater.x, volcano.z + crater.z)).toBeLessThan(0.8 * volcano.height);
    expect(heightAt(volcano.x + crater.x + crater.radius, volcano.z + crater.z)).toBeGreaterThan(0.95 * volcano.height);
    // O Porto do Meio tem a enseada ao sul.
    expect(heightAt(0, 100)).toBeLessThan(0);
    expect(heightAt(0, -100)).toBeGreaterThan(0);
  });

  it('é barata: 50 mil consultas em terra cabem com folga em 0,25 s', () => {
    const start = performance.now();
    let sum = 0;
    for (let i = 0; i < 50_000; i++) {
      const { x, z, radius } = ISLANDS[i % ISLANDS.length];
      sum += heightAt(x + ((i * 37) % radius) / 2, z + ((i * 53) % radius) / 2);
    }
    expect(sum).toBeGreaterThan(0);
    expect(performance.now() - start).toBeLessThan(250);
  });
});

describe('ilha num ponto', () => {
  it('é a do raio em que ele está', () => {
    for (const island of ISLANDS) {
      expect(islandAt(island.x, island.z)).toBe(island);
      expect(islandAt(island.x + island.radius - 1, island.z)).toBe(island);
      expect(islandAt(island.x, island.z + island.radius + 1)).toBeNull();
      expect(islandAt(island.x, island.z + island.radius + 1, 20)).toBe(island);
    }
    expect(islandAt(0, 400)).toBeNull();
  });

  it('entre duas com folga, vale a mais próxima', () => {
    const [a, b] = [named('Porto do Meio'), named('Ponta do Caju')];
    expect(islandAt(-400, 0, 2000)).toBe(a);
    expect(islandAt(-900, 100, 2000)).toBe(b);
  });
});

/** Se dali se chega ao mar aberto sem pisar em terra, em passos de 5 m. */
function isOpenWater(x: number, z: number): boolean {
  return OPEN.has(key(x, z)) || flood(x, z);
}
const OPEN = new Set<string>();
const key = (x: number, z: number): string => `${x},${z}`;

function flood(x: number, z: number): boolean {
  const seen = new Set([key(x, z)]);
  const queue = [[x, z]];
  let open = false;
  while (queue.length > 0 && !open) {
    const [px, pz] = queue.pop()!;
    for (const [nx, nz] of [[px + 5, pz], [px - 5, pz], [px, pz + 5], [px, pz - 5]]) {
      const id = key(nx, nz);
      if (OPEN.has(id) || islandAt(nx, nz) === null) open = true;
      else if (!seen.has(id) && heightAt(nx, nz) < 0) {
        seen.add(id);
        queue.push([nx, nz]);
      }
    }
  }
  if (open) for (const id of seen) OPEN.add(id);
  return open;
}

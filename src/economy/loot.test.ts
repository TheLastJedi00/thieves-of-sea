import { describe, expect, it } from 'vitest';
import { BORDER_WIDTH } from '../world/border';
import { HARBORS } from '../world/harbors';
import { ISLANDS } from '../world/islands';
import { MAP_HALF } from '../world/map';
import { cycleStart, LOOT_CYCLE, lootAt, lootCycle, SEA_LOOT, SEA_REACH, seaLootAt, spotOf, type LootSpot } from './loot';
import { GOODS, type GoodsKind } from './prices';

const NOW = 31_589_000;
const SPOTS: readonly LootSpot[] = ISLANDS.flatMap(({ finds = [], id, x, z }) => finds.map((find) => ({ id: `${id}.${find.id}`, kind: find.kind, x: x + find.x, z: z + find.z })));
const RARE: readonly GoodsKind[] = ['reliquary', 'instrument'];
const share = (list: readonly unknown[], of: number): number => list.length / of;

describe('o que há nos pontos de achado', () => {
  const draws = (kinds: readonly string[]) => SPOTS.filter(({ kind }) => kinds.includes(kind)).flatMap((spot) => Array.from({ length: 200 }, (_, cycle) => lootAt(7, spot, cycle)));

  it('são os 177 das ilhas, com o lugar de cada um', () => {
    expect(SPOTS).toHaveLength(177);
    for (const spot of SPOTS) expect(spotOf(spot.id)).toEqual(spot);
    expect(spotOf('papagaio-rei.gruta.9')).toBeNull();
    expect(spotOf('mar.1')).toBeNull();
  });

  it('40% vazios; do resto, 40% comuns, 40% bons e 20% raros', () => {
    const all = draws(['beach', 'landmark']);
    const full = all.filter((kind) => kind !== null);
    expect(share(full, all.length)).toBeCloseTo(0.6, 1);
    expect(share(full.filter((kind) => GOODS[kind].gold === 65), full.length)).toBeCloseTo(0.4, 1);
    expect(share(full.filter((kind) => GOODS[kind].gold === 130), full.length)).toBeCloseTo(0.4, 1);
    expect(share(full.filter((kind) => RARE.includes(kind)), full.length)).toBeCloseTo(0.2, 1);
    expect(new Set(full).size).toBe(7);
  });

  it('grutas, ruínas e naufrágios têm o dobro de raros, e continuam 40% vazios', () => {
    for (const kind of ['grotto', 'ruin', 'wreck']) {
      const all = draws([kind]);
      const full = all.filter((it) => it !== null);
      expect(share(full, all.length), kind).toBeCloseTo(0.6, 1);
      expect(Math.abs(share(full.filter((it) => RARE.includes(it)), full.length) - 0.4), kind).toBeLessThan(0.04);
    }
  });

  it('a semente do mapa e o ciclo mudam tudo; repetir a conta, nada', () => {
    const at = (seed: number, cycle: number): string => SPOTS.map((spot) => lootAt(seed, spot, cycle)).join();
    expect(at(1, 5)).toBe(at(1, 5));
    expect(new Set([at(1, 5), at(2, 5), at(1, 6)]).size).toBe(3);
  });
});

describe('ciclos', () => {
  it('duram dois dias do jogo, e cada ilha vira numa hora', () => {
    expect(LOOT_CYCLE).toBe(48 * 60);
    const starts = ISLANDS.map(({ id }) => {
      const cycle = lootCycle(`${id}.praia.1`, NOW);
      const from = cycleStart(`${id}.praia.1`, cycle);
      expect(from).toBeLessThanOrEqual(NOW);
      expect(from + LOOT_CYCLE).toBeGreaterThan(NOW);
      expect(lootCycle(`${id}.praia.1`, from + LOOT_CYCLE + 0.01)).toBe(cycle + 1);
      return Math.floor(((NOW - from) / LOOT_CYCLE) * 8);
    });
    // Nenhum oitavo do ciclo junta mais de um quarto das ilhas.
    for (let k = 0; k < 8; k++) expect(starts.filter((it) => it === k).length).toBeLessThan(ISLANDS.length / 4);
  });

  it('os pontos de uma ilha viram juntos', () => {
    for (let t = NOW; t < NOW + LOOT_CYCLE; t += 60) expect(lootCycle('rede.ruina.1', t)).toBe(lootCycle('rede.praia.2', t));
  });
});

describe('objetos no mar', () => {
  it('doze por ciclo, em água livre, perto das rotas e dentro do mapa', () => {
    for (const seed of [1, 99, 4_000_000_000]) {
      for (let cycle = 10_960; cycle < 10_975; cycle++) {
        const list = seaLootAt(seed, cycle);
        expect(list.map(({ id }) => id)).toEqual(Array.from({ length: SEA_LOOT }, (_, i) => `mar.${i + 1}`));
        for (const { x, z, kind } of list) {
          expect(GOODS[kind]).toBeDefined();
          expect(Math.hypot(x, z)).toBeLessThan(MAP_HALF - BORDER_WIDTH);
          for (const island of ISLANDS) expect(Math.hypot(x - island.x, z - island.z), island.name).toBeGreaterThan(island.radius + island.shoal);
          const off = Math.min(...HARBORS.flatMap(({ place: a }, i) => HARBORS.slice(i + 1).map(({ place: b }) => {
            const [dx, dz] = [b.x - a.x, b.z - a.z];
            const along = Math.min(Math.max(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0), 1);
            return Math.hypot(x - a.x - along * dx, z - a.z - along * dz);
          })));
          expect(off).toBeLessThanOrEqual(SEA_REACH + 1e-6);
        }
      }
    }
  });

  it('mudam de lugar a cada ciclo', () => {
    const [a, b] = [seaLootAt(1, 100), seaLootAt(1, 101)];
    expect(a).toEqual(seaLootAt(1, 100));
    for (const [i, { x, z }] of a.entries()) expect(Math.hypot(x - b[i].x, z - b[i].z)).toBeGreaterThan(1);
  });
});

it('um ciclo inteiro vale por volta de 14 mil de ouro', () => {
  const worth = Array.from({ length: 30 }, (_, cycle) => {
    const kinds = [...SPOTS.map((spot) => lootAt(3, spot, cycle)), ...seaLootAt(3, cycle).map(({ kind }) => kind)];
    return kinds.reduce((sum, kind) => sum + (kind ? GOODS[kind].gold : 0), 0);
  });
  const mean = worth.reduce((a, b) => a + b, 0) / worth.length;
  expect(mean).toBeGreaterThan(13_000);
  expect(mean).toBeLessThan(18_500);
});

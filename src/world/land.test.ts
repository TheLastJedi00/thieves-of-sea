import { describe, expect, it } from 'vitest';
import { ISLANDS, type Island } from './islands';
import { landOf, landWith, terrainAt } from './land';
import { SAMPLE } from './sample-island';
import { stepOf, unpackHeight, type Sheet } from './sheet';
import { soilFrom } from './soil';
import { heightAt, RELIEF, reliefOf, SEA_FLOOR } from './terrain';
import { finish } from './work-queue';

const named = (name: string): Island => ISLANDS.find((island) => island.name === name)!;
/** Uma de cada passo e de cada região. */
const SOME = ['Porto do Meio', 'Ilha do Papagaio-Rei', 'Monte Trovão', 'Farol do Norte'].map(named);

/** Pontos espalhados pela folha, sempre os mesmos. */
function* scattered({ x, z, spacing, nodes }: Sheet, count: number): Generator<[number, number]> {
  const side = spacing * (nodes - 1);
  for (let i = 1; i <= count; i++) yield [x + ((i * 0.754877666) % 1) * side, z + ((i * 0.569840291) % 1) * side];
}

describe('folha de alturas', () => {
  it('o passo é de 4 m nas grandes e nas médias que não cabem em 512 m, e de 2 m nas outras', () => {
    const steps = (kind: string) => ISLANDS.filter((island) => island.kind === kind).map(stepOf);
    expect(new Set(steps('large'))).toEqual(new Set([4]));
    expect(new Set([...steps('small'), ...steps('outpost')])).toEqual(new Set([2]));
    expect(new Set(steps('medium'))).toEqual(new Set([2, 4]));
  });

  it('cobre a costa e o baixio de cada ilha, em nós alinhados ao mundo', () => {
    const land = landOf(RELIEF);
    for (const island of ISLANDS) {
      const { x, z, spacing } = finish(land.build(island, 17));
      const step = stepOf(island);
      expect(spacing).toBe(16 * step);
      expect([x % (2 * step), z % (2 * step)].map(Math.abs), island.name).toEqual([0, 0]);
      const [east, south] = [x + 256 * step, z + 256 * step];
      const margin = island.shoal + 20;
      for (const [cx, cz] of island.coast) {
        expect(Math.min(island.x + cx - x, east - island.x - cx), island.name).toBeGreaterThanOrEqual(margin);
        expect(Math.min(island.z + cz - z, south - island.z - cz), island.name).toBeGreaterThanOrEqual(margin);
      }
    }
  });

  it('cada folha só traz o fundo da própria ilha, também onde alcança a vizinha', () => {
    // Uma pequena posta com a costa na beira leste da folha da grande: o raso dela entra na folha.
    const big = named('Serra Calada');
    const corner = finish(landWith([big]).build(big, 17));
    const own = named('Ilhota da Gaivota');
    const small = { ...own, x: corner.x + 1024 + own.radius, z: corner.z + 512 };
    const relief = reliefOf([big, small]);
    const land = landOf(relief);
    const sheet = finish(land.build(big, 257));
    const [column, row, x, z] = [256, 128, corner.x + 1024, corner.z + 512];
    expect(unpackHeight(sheet.heights[row * 257 + column])).toBeLessThan(-15);
    land.keep(sheet);
    expect(land.terrainAt(x, z)).toBeGreaterThan(-6);
    expect(land.terrainAt(x, z)).toBeCloseTo(relief.heightAt(x, z), 0);
  });

  it('as três formas saem dos mesmos nós, e o ponto mais alto da ilha está em todas', () => {
    for (const island of SOME) {
      const land = landOf(RELIEF);
      const [sheet, far, farthest] = ([257, 33, 17] as const).map((nodes) => finish(land.build(island, nodes)));
      for (const form of [far, farthest]) {
        const every = 256 / (form.nodes - 1);
        expect([form.x, form.z, form.spacing]).toEqual([sheet.x, sheet.z, every * sheet.spacing]);
        for (let row = 0; row < form.nodes; row++) {
          for (let column = 0; column < form.nodes; column++) expect(form.heights[row * form.nodes + column]).toBe(sheet.heights[row * every * 257 + column * every]);
        }
        const side = (form.nodes + 1) / 2;
        for (let row = 0; row < side; row++) for (let column = 0; column < side; column++) expect(form.soil[row * side + column]).toBe(sheet.soil[row * every * 129 + column * every]);
      }
      const top = unpackHeight(Math.max(...farthest.heights));
      expect(top, island.name).toBeGreaterThan(0.95 * island.height);
      expect(top, island.name).toBeGreaterThan(0.99 * unpackHeight(sheet.heights.reduce((a, b) => Math.max(a, b))));
    }
  });

  it('toda ilha mantém a altura do catálogo na forma mais distante', () => {
    const land = landOf(RELIEF);
    for (const island of ISLANDS) {
      // As agulhas ficam fora das folhas: quem as mostra é a coluna.
      if (island.needles) continue;
      const top = unpackHeight(Math.max(...finish(land.build(island, 17)).heights));
      expect(top / island.height, island.name).toBeGreaterThan(0.94);
      expect(top / island.height, island.name).toBeLessThan(1.05);
    }
  });

  it('se monta em fatias curtas', () => {
    const work = landWith([SAMPLE]).build(SAMPLE, 257);
    let slices = 0;
    while (!work.next().done) slices++;
    expect(slices).toBeGreaterThan(257 + 129);
  });
});

describe('altura da malha', () => {
  it('é heightAt nos nós, com erro de até 5 mm, em todas as ilhas', () => {
    for (const island of ISLANDS) {
      const { x, z, radius } = island;
      const step = stepOf(island);
      for (let dx = -radius - 60; dx <= radius + 60; dx += 23) {
        for (let dz = -radius - 60; dz <= radius + 60; dz += 23) {
          const [nx, nz] = [Math.round((x + dx) / step) * step, Math.round((z + dz) / step) * step];
          if (island.needles?.some((needle) => Math.hypot(nx - x - needle.x, nz - z - needle.z) < needle.radius)) continue;
          expect(Math.abs(terrainAt(nx, nz) - heightAt(nx, nz))).toBeLessThanOrEqual(0.005);
        }
      }
    }
  });

  it('interpola os três nós do triângulo, com a diagonal de noroeste a sudeste', () => {
    const { terrainAt, slopeAt } = landWith([SAMPLE]);
    const [x, z] = [SAMPLE.x + 40, SAMPLE.z - 60];
    const [nw, ne, sw, se] = [[0, 0], [2, 0], [0, 2], [2, 2]].map(([dx, dz]) => terrainAt(x + dx, z + dz));
    expect(terrainAt(x + 1.5, z + 0.5)).toBeCloseTo(nw + 0.75 * (ne - nw) + 0.25 * (se - ne));
    expect(terrainAt(x + 0.5, z + 1.5)).toBeCloseTo(nw + 0.25 * (se - sw) + 0.75 * (sw - nw));
    expect(terrainAt(x + 1, z + 1)).toBeCloseTo((nw + se) / 2);
    expect(Math.tan(slopeAt(x + 1.5, z + 0.5))).toBeCloseTo(Math.hypot((ne - nw) / 2, (se - ne) / 2));
  });

  it('é o fundo do mar longe das ilhas', () => {
    expect(terrainAt(0, 4900)).toBe(SEA_FLOOR);
    expect(terrainAt(20000, -20000)).toBe(SEA_FLOOR);
  });

  it('altura, inclinação e solo são os mesmos com e sem a folha', () => {
    for (const island of [...SOME, SAMPLE]) {
      const [bare, loaded] = [0, 1].map(() => (island === SAMPLE ? landWith([SAMPLE]) : landOf(RELIEF)));
      const sheet = finish(loaded.build(island, 257));
      loaded.keep(sheet);
      const read = () => [...scattered(sheet, 3000)].map(([x, z]) => [loaded.terrainAt(x, z), loaded.slopeAt(x, z), loaded.soilAt(x, z)]);
      const [withSheet, without] = [read(), [...scattered(sheet, 3000)].map(([x, z]) => [bare.terrainAt(x, z), bare.slopeAt(x, z), bare.soilAt(x, z)])];
      expect(withSheet).toEqual(without);
      loaded.drop(island);
      expect(read()).toEqual(without);
    }
  });

  it('só a folha inteira serve de terreno', () => {
    const land = landWith([SAMPLE]);
    expect(() => land.keep(finish(land.build(SAMPLE, 33)))).toThrow();
  });
});

describe('solo do terreno', () => {
  const land = landWith([SAMPLE]);
  const kindAt = (dx: number, dz: number) => land.soilAt(SAMPLE.x + dx, SAMPLE.z + dz).kind;

  it('a mancha com altura mínima só pinta dali para cima', () => {
    const painted = landWith([{ ...SAMPLE, trails: [], soils: [{ kind: 'rock', x: 20, z: -85, radius: 60, above: 20 }] }]);
    let seen = 0;
    for (let dz = -130; dz <= -50; dz += 4) {
      const [x, z] = [SAMPLE.x + 20, SAMPLE.z + dz];
      const height = painted.terrainAt(x, z);
      if (Math.abs(height - 20) < 1.5) continue;
      expect(painted.soilAt(x, z).kind === 'rock', `${dz}: ${height}`).toBe(height > 20);
      seen |= height > 20 ? 1 : 2;
    }
    expect(seen).toBe(3);
  });

  it('é areia na praia e no fundo, capim no chão, mata e lodo onde a ilha pede', () => {
    expect(kindAt(0, 60)).toBe('sand');
    expect(kindAt(0, 47)).toBe('sand');
    expect(kindAt(100, 60)).toBe('grass');
    expect(kindAt(20, -60)).toBe('forest');
    expect(kindAt(-110, -40)).toBe('mud');
  });

  it('é rocha nas encostas íngremes, e a trilha é de terra', () => {
    const steep = landWith([{ ...SAMPLE, forms: [{ kind: 'spire', x: 20, z: -85, radius: 40, height: 60 }], soils: [], trails: [{ path: [[100, 0], [100, 60]], width: 3 }] }]);
    expect(steep.soilAt(SAMPLE.x + 55, SAMPLE.z - 85).kind).toBe('rock');
    for (let dz = 0; dz <= 60; dz += 2) expect(steep.soilAt(SAMPLE.x + 100, SAMPLE.z + dz).kind).toBe('forest');
  });

  it('só há calor na lava', () => {
    const lava: Island = { ...SAMPLE, region: 'embers', soils: [{ kind: 'lava', heat: 0.4, x: 100, z: 60, radius: 20 }, { kind: 'cinder', heat: 1, x: 100, z: 0, radius: 20 }] };
    const land = landWith([lava]);
    const { kind, heat } = land.soilAt(lava.x + 100, lava.z + 60);
    expect(kind).toBe('lava');
    expect(heat).toBeCloseTo(0.4, 1);
    const sheet = finish(land.build(lava, 257));
    for (const node of sheet.soil) {
      const soil = soilFrom('embers', node);
      if (soil.kind !== 'lava') expect(soil.heat).toBe(0);
    }
    expect(land.soilAt(lava.x + 100, lava.z)).toEqual({ kind: 'cinder', heat: 0 });
  });
});

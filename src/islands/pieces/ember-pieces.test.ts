import { describe, expect, it } from 'vitest';
import { QUALITY } from '../../atmosphere/quality';
import { ISLANDS } from '../../world/islands';
import { lavaEdge } from '../../world/lava';
import type { KitPiece } from '../../world/pieces';
import { sectionAt, type GrottoPiece } from '../../world/pieces/grotto';
import { GRAY_WOOD, type WreckPiece } from '../../world/pieces/wreck';
import { findSpotsOf } from '../../world/places';
import { placed, SOLIDS } from '../../world/solids';
import { drawnPiece } from './drawn-piece';
import type { RuinPart, RuinPiece } from '../../world/pieces/ruin';
import { ruinPiece } from '../../world/pieces/ruin';
import { expectSolid, expectSound, meshOf, trianglesOf } from './piece-suite';

const islands = ISLANDS.filter(({ region }) => region === 'embers');
const pieces = islands.flatMap((island) => SOLIDS.piecesOf(island).filter((piece) => 'plan' in piece) as readonly KitPiece[]);
const grottos = pieces.filter(({ kind }) => kind === 'grotto') as GrottoPiece[];

describe('grutas do Mar das Brasas', () => {
  it('são oito, quatro quentes e uma a nado, com até 8 furos por ilha', () => {
    expect(grottos).toHaveLength(8);
    expect(grottos.filter(({ plan }) => plan.lava).map(({ id }) => id).sort()).toEqual(['brasa.tubo', 'forja-velha.fornalha', 'garganta-do-diabo.sela', 'monte-trovao.garganta']);
    expect(grottos.filter(({ plan }) => plan.wet)).toHaveLength(1);
    for (const island of islands) expect(SOLIDS.piecesOf(island).reduce((sum, { holes }) => sum + holes.length, 0), island.name).toBeLessThanOrEqual(8);
  });

  it.each(grottos.filter(({ plan }) => plan.lava).map((piece) => [piece.id, piece] as const))('%s: as pregas só acendem no fio, e a rocha em volta dele não passa do clarão', (_, piece) => {
    const { lava, sections } = piece.plan;
    const mesh = meshOf(piece, 0).getAttribute('position');
    const { heat } = drawnPiece(piece)!;
    let live = 0;
    for (let i = 0; i < mesh.count; i++) {
      const [x, y, z] = [mesh.getX(i), mesh.getY(i), mesh.getZ(i)];
      const value = heat!({ x, y, z } as Parameters<NonNullable<typeof heat>>[0]);
      if (value >= 0.7) {
        live++;
        expect(lavaEdge([lava!], x, z)).toBeLessThan(0.02);
        expect(y - sectionAt(sections, z).floor).toBeCloseTo(0.05, 1);
      } else expect(value).toBeLessThanOrEqual(0.4);
    }
    expect(live).toBeGreaterThan(100);
  });
});

describe('achados das grutas quentes', () => {
  it.each(grottos.filter(({ plan }) => plan.lava).map((piece) => [piece.id, piece] as const))('%s: há um, a 1,5 m ou mais do fio', (_, piece) => {
    const { localX, localZ } = placed(piece);
    const found = findSpotsOf(ISLANDS.find(({ id }) => id === piece.island)!).filter(({ kind, y }) => kind === 'grotto' && Math.abs(y - piece.y) < 25);
    const inside = found.map(({ x, z }) => [localX(x, z), localZ(x, z)] as const).filter(([, z]) => z < 0 && z > piece.plan.sections.at(-1)!.z);
    expect(inside).toHaveLength(1);
    for (const [x, z] of inside) expect(lavaEdge([piece.plan.lava!], x, z)).toBeGreaterThanOrEqual(1.5);
  });
});

describe('ruínas dos Fundidores', () => {
  const ruins = pieces.filter(({ kind }) => kind === 'ruin') as RuinPiece[];

  it('são seis, com o símbolo da forja, e a Fundição tem seis fornos', () => {
    expect(ruins.map(({ island }) => island).sort()).toEqual(['caldeira-partida', 'cinzeiro', 'enxofre', 'forja-velha', 'monte-trovao', 'pico-rubro']);
    for (const { plan } of ruins) {
      expect(plan.symbol).toBe('forge');
      expect(plan.boxes.some(({ symbols }) => symbols?.length)).toBe(true);
    }
    expect(ruins.find(({ island }) => island === 'forja-velha')!.plan.kilns).toHaveLength(6);
  });

  it.each(ruins.map((piece) => [piece.id, piece] as const))('%s: desenho e colisão são a mesma pedra', (_, piece) => expectSolid(piece, meshOf(piece, 0), 0.16));

  it.each([{ part: 'kiln', at: [0, 0] }, { part: 'kiln', at: [0, 0], broken: true }, { part: 'trough', at: [0, 0], length: 8 }, { part: 'anvil', at: [0, 0] }, { part: 'gate', at: [0, 0] }] as const satisfies readonly RuinPart[])('peça nova $part: até 150 triângulos', (part) => {
    const piece = ruinPiece({ kind: 'ruin', id: 'r', x: 0, z: 0, heading: 0, symbol: 'forge', parts: [part] }, islands[0], { terrainAt: () => 3 });
    const rubble = 10 * piece.plan.rubble.length;
    expect(trianglesOf(meshOf(piece, 0)) - rubble).toBeLessThanOrEqual(150);
    expect(trianglesOf(meshOf(piece, 1))).toBeLessThan(trianglesOf(meshOf(piece, 0)) + 1);
  });
});

describe('naufrágios das Brasas', () => {
  const wrecks = pieces.filter(({ kind }) => kind === 'wreck') as WreckPiece[];

  it('são cinco, de madeira queimada, um deles partido em dois', () => {
    expect(wrecks.map(({ island }) => island).sort()).toEqual(['caldeira-partida', 'carvao', 'costa-negra', 'costa-negra', 'garganta-do-diabo', 'unha-de-lava']);
    for (const { plan } of wrecks) expect(plan.wood).not.toBe(GRAY_WOOD);
    expect(wrecks.find(({ island }) => island === 'carvao')!.plan.heaps.length).toBeGreaterThan(1);
  });

  it('o da lagoa fica a 14 m de fundo, fora dos 90 m do meio, por onde os navios passam', () => {
    const { y, z, plan, heading, obstacles } = wrecks.find(({ island }) => island === 'caldeira-partida')!;
    const { z: middle } = ISLANDS.find(({ id }) => id === 'caldeira-partida')!;
    expect(y).toBeLessThan(-12);
    for (const { p } of plan.hull!.points.flat(2)) expect(z + p[0] * Math.sin(heading) + p[2] * Math.cos(heading) - middle).toBeGreaterThan(45);
    // Nada dele chega ao calado de um navio.
    for (const { y1 } of obstacles) expect(y1).toBeLessThan(-7);
  });

  it('do que o derrame cobriu, só o fundo do casco está de fora', () => {
    const { plan } = wrecks.find(({ island }) => island === 'garganta-do-diabo')!;
    expect(Math.max(...plan.hull!.points.flat(2).map(({ p }) => p[1]))).toBeLessThan(2.3);
  });
});

describe('orçamento das peças do Mar das Brasas', () => {
  it.each(pieces.map((piece) => [piece.id, piece] as const))('%s cabe nele, sem face defeituosa', (_, piece) => {
    const { plan } = piece;
    const near = meshOf(piece, 0);
    const budget = plan.kind === 'grotto' ? 1500 * Math.max(1, -plan.sections[plan.sections.length - 1].z / 45) : 1200;
    expect(trianglesOf(near)).toBeLessThanOrEqual(budget);
    expectSound(near, { grotto: 1.65, wreck: 1.3, ruin: 1.2, tower: 1.2 }[plan.kind]);
  });

  it('somadas, as peças de cada ilha cabem no nível Baixo, mesmo de perto e com o render submerso', () => {
    const rows = islands.map((island) => {
      // As construções dos postos têm malha e limite próprios.
      const drawn = SOLIDS.piecesOf(island).filter(({ kind }) => kind !== 'outpost').flatMap((piece) => {
        const [near, middle, far] = ([0, 1, 2] as const).map((level) => meshOf(piece, level));
        near.computeBoundingBox();
        // Entram também no render submerso as que têm algo abaixo de 1 m.
        const wet = piece.y + near.boundingBox!.min.y < 1 ? trianglesOf(near) : 0;
        return [[trianglesOf(near), trianglesOf(middle), trianglesOf(far), trianglesOf(near) + wet]];
      });
      return [island.id, ...[0, 1, 2, 3].map((k) => drawn.reduce((sum, row) => sum + row[k], 0))] as const;
    });
    console.info(`Triângulos das peças por ilha (perto, médio, longe, perto com a água):\n${rows.filter(([, near]) => near > 0).map((row) => row.join(' ')).join('\n')}`);
    for (const [id, , , , total] of rows) expect(total, id).toBeLessThanOrEqual(QUALITY.low.pieceTriangles);
  });
});

import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../../world/islands';
import { lavaEdge } from '../../world/lava';
import type { KitPiece } from '../../world/pieces';
import { sectionAt, type GrottoPiece } from '../../world/pieces/grotto';
import { SOLIDS } from '../../world/solids';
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

describe('orçamento das peças do Mar das Brasas', () => {
  it.each(pieces.map((piece) => [piece.id, piece] as const))('%s cabe nele, sem face defeituosa', (_, piece) => {
    const { plan } = piece;
    const near = meshOf(piece, 0);
    const budget = plan.kind === 'grotto' ? 1500 * Math.max(1, -plan.sections[plan.sections.length - 1].z / 45) : 1200;
    expect(trianglesOf(near)).toBeLessThanOrEqual(budget);
    expectSound(near, { grotto: 1.65, wreck: 1.3, ruin: 1.2 }[plan.kind]);
  });
});

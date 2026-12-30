import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../../world/islands';
import { LAND } from '../../world/land';
import { withSheet } from '../../world/land-suite';
import { isKitPiece, type KitPiece } from '../../world/pieces';
import type { GrottoPiece } from '../../world/pieces/grotto';
import type { RuinPiece } from '../../world/pieces/ruin';
import type { WreckPiece } from '../../world/pieces/wreck';
import { SOLIDS } from '../../world/solids';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { packPiece } from './packed-mesh';
import { expectSolid, meshOf, trianglesOf } from './piece-suite';

const islands = ISLANDS.filter(({ id }) => ['porto-rochedo', 'farol-do-norte', 'porto-da-quilha', 'muralha-do-gigante', 'dentes-da-baleia', 'trono-partido', 'serra-calada'].includes(id));
const pieces = islands.flatMap((island) => SOLIDS.piecesOf(island).filter(isKitPiece));
const of = <T extends KitPiece>(kind: KitPiece['plan']['kind']): T[] => pieces.filter(({ plan }) => plan.kind === kind) as T[];
const named = <T extends { readonly id: string }>(list: readonly T[]) => list.map((piece) => [piece.id, piece] as const);

describe('peças dos postos e das grandes dos Rochedos', () => {
  const [grottos, ruins, wrecks, towers] = [of<GrottoPiece>('grotto'), of<RuinPiece>('ruin'), of<WreckPiece>('wreck'), of('tower')];

  it('são seis grutas, duas delas a nado, quatro muros e portais, três torres e um navio partido em dois', () => {
    expect(grottos).toHaveLength(6);
    expect(grottos.filter(({ plan }) => plan.wet).map(({ island }) => island).sort()).toEqual(['dentes-da-baleia', 'muralha-do-gigante']);
    expect(ruins).toHaveLength(4);
    for (const { plan } of ruins) expect(plan.symbol).toBe('watch');
    expect(towers.map(({ island }) => island).sort()).toEqual(['farol-do-norte', 'trono-partido', 'trono-partido']);
    expect(wrecks.map(({ island }) => island)).toEqual(['dentes-da-baleia', 'dentes-da-baleia']);
  });

  it.each(named([...grottos, ...ruins, ...wrecks]))('%s: cabe no limite de triângulos', (_, piece) => {
    expect(trianglesOf(meshOf(piece, 0))).toBeLessThanOrEqual(piece.plan.kind === 'grotto' ? 1500 : 1200);
  });

  it.each(islands.map((island) => [island.name, island] as const))('%s: toda peça cabe nos 16 bits da malha, também a parede mais alta', (_, island) => {
    withSheet(island, LAND, () => {
      for (const solid of SOLIDS.piecesOf(island)) {
        const piece = drawnPiece(solid);
        if (piece) expect(() => finish(packPiece(piece)), solid.id).not.toThrow();
      }
    });
  });

  it.each(named(ruins))('%s: desenho e colisão são a mesma pedra', (_, piece) => expectSolid(piece, meshOf(piece, 0), 0.16));
});

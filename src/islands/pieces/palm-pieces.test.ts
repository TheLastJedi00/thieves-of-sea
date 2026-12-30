import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../../world/islands';
import { SOLIDS } from '../../world/solids';
import type { KitPiece } from '../../world/pieces';
import { expectSound, meshOf, trianglesOf } from './piece-suite';

const islands = ISLANDS.filter(({ region }) => region === 'middle' || region === 'palms');
const pieces = islands.flatMap((island) => SOLIDS.piecesOf(island) as readonly KitPiece[]);

describe('conteúdo do Mar das Palmeiras e do Porto do Meio', () => {
  it('soma 62 achados, 6 grutas, 8 ruínas e 6 naufrágios', () => {
    const finds = islands.flatMap((island) => (island.finds ?? []).map(({ id, kind }) => ({ id: `${island.id}.${id}`, kind, island: island.id })));
    expect(finds).toHaveLength(62);
    expect(new Set(finds.map(({ id }) => id)).size).toBe(62);
    // Por ilha: o anfiteatro do Violeiro e um navio partido são várias peças.
    const count = (...kinds: string[]): number => new Set(pieces.filter(({ kind }) => kinds.includes(kind)).map(({ island }) => island)).size;
    expect(count('grotto')).toBe(6);
    expect(count('ruin', 'landmark')).toBe(8);
    // A jangada e a canoa são só restos: conta a ilha com achado de naufrágio.
    expect(new Set(finds.filter(({ kind }) => kind === 'wreck').map(({ island }) => island)).size).toBe(6);
  });
});

describe('orçamento das peças do Mar das Palmeiras', () => {
  it.each(pieces.map((piece) => [piece.id, piece] as const))('%s cabe nele, sem face defeituosa', (_, piece) => {
    const { plan } = piece;
    const near = meshOf(piece, 0);
    const budget = plan.kind === 'grotto' ? 1500 * Math.max(1, -plan.sections[plan.sections.length - 1].z / 45) : 1200;
    expect(trianglesOf(near)).toBeLessThanOrEqual(budget);
    expectSound(near, { grotto: 1.65, wreck: 1.3, ruin: 1.2, tower: 1.2 }[plan.kind]);
  });
});

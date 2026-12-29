import { describe, expect, it } from 'vitest';
import { landWith } from '../land';
import { landSpaceOf } from '../land-space';
import { describeLandNav } from '../land-suite';
import { placed, solidsOf } from '../solids';
import { reliefOf } from '../terrain';
import { finish } from '../work-queue';
import { ruinPiece, ruinProblems, type RuinData, type RuinPart, type RuinPiece } from './ruin';
import { PIECES_ISLE } from './sample-pieces';

const isle = { ...PIECES_ISLE, pieces: PIECES_ISLE.pieces!.filter(({ kind }) => kind === 'ruin' || kind === 'landmark') };
const land = landWith([isle]);
land.keep(finish(land.build(isle, 257)));
const solids = solidsOf(reliefOf([isle]), land);
const [temple, landmark, portal] = solids.piecesOf(isle) as RuinPiece[];

const flat = { terrainAt: () => 3 };
const ruin = (parts: readonly RuinPart[], change: Partial<RuinData> = {}, ground = flat): RuinPiece => ruinPiece({ kind: 'ruin', id: 'r', x: 0, z: 0, heading: 0, parts, ...change }, { ...isle, x: 0, z: 0 }, ground);

describe('kit de ruínas', () => {
  it('as de exemplo assentam no chão', () => {
    for (const piece of [temple, landmark, portal]) expect(ruinProblems(piece, land), piece.id).toEqual([]);
  });

  it('acusa pedra no ar, pedra enterrada e verga baixa', () => {
    const problems = (parts: readonly RuinPart[], ground = flat): string => ruinProblems(ruin(parts, {}, ground), ground).join('; ');
    expect(problems([{ part: 'wall', at: [0, 0], length: 4, height: 2 }])).toBe('');
    expect(problems([{ part: 'portal', at: [0, 0] }])).toBe('');
    expect(problems([{ part: 'portal', at: [0, 0], height: 1.75 }])).toContain('verga');
    expect(problems([{ part: 'altar', at: [0, 0], up: 3 }])).toContain('no ar');
    expect(problems([{ part: 'wall', at: [0, 0], length: 4, height: 1, up: -3 }])).toContain('enterrada');
  });

  it('o giro leva o comprimento, a frente e o símbolo', () => {
    const [wall] = ruin([{ part: 'wall', at: [2, 1], turn: 90, length: 4, height: 2 }]).nav.blocks;
    expect(wall).toMatchObject({ x0: 1.75, x1: 2.25, z0: -1, z1: 3, y1: 2 });
    const [step] = ruin([{ part: 'stairs', at: [0, 0], turn: 90, width: 2, rise: 0.75 }]).plan.boxes;
    // Sobe para leste: o degrau mais baixo fica a oeste.
    expect(step.y1).toBe(0.25);
    expect(step.x1).toBeLessThan(0);
    const [block] = ruin([{ part: 'block', at: [0, 0], turn: 90, symbol: true }]).plan.boxes;
    expect([...block.symbols!].sort()).toEqual([0, 1]);
  });

  it('o pórtico em trapézio se abre embaixo, a boca do forno é baixa sem ser verga, e só a calha se pula', () => {
    const forge: readonly RuinPart[] = [{ part: 'gate', at: [0, 0], width: 2 }, { part: 'kiln', at: [8, 0] }, { part: 'kiln', at: [8, 8], broken: true }, { part: 'trough', at: [0, 6], length: 6 }, { part: 'anvil', at: [-6, 0] }, { part: 'corner', at: [-6, 6], foot: 1.5, height: 5 }];
    const piece = ruin(forge, { symbol: 'forge' });
    expect(ruinProblems(piece, flat)).toEqual([]);
    const space = landSpaceOf({ ...flat, slopeAt: () => 0, soilAt: () => ({ kind: 'cinder', heat: 0 }) as const }, solidsOf(reliefOf([{ ...isle, x: 0, z: 0 }]), land, { pieces: [() => [piece]], obstacles: [] }));
    expect(space.ceilingAt(0, 0, 3, 0.3) - 3).toBeGreaterThan(2.1);
    const barrier = (part: RuinPart, x: number, z: number): number => Math.max(...ruin([part]).nav.blocks.filter((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1).map(({ y1 }) => y1), -Infinity);
    expect(barrier({ part: 'trough', at: [0, 0], length: 6 }, 0, 0.4)).toBe(0.5);
    expect(barrier({ part: 'anvil', at: [0, 0] }, 0, 0)).toBeGreaterThan(1.3);
    // O forno barra em toda a volta, até o alto, sem degrau em que se fique de pé.
    const rings = piece.obstacles.filter(({ x, z }) => Math.hypot(x - 8, z) < 0.01).sort((a, b) => a.y0 - b.y0);
    expect(rings[rings.length - 1].y1).toBeCloseTo(8);
    for (let k = 1; k < rings.length; k++) expect(rings[k - 1].radius - rings[k].radius).toBeLessThan(0.25);
  });

  it('o muro quebrado desce de uma altura à outra em fiadas de 0,25 m', () => {
    const { boxes } = ruin([{ part: 'wall', at: [0, 0], length: 6, height: 3, end: 0.5 }]).plan;
    expect(boxes[0]).toMatchObject({ x0: -3, y1: 3 });
    expect(boxes[boxes.length - 1]).toMatchObject({ x1: 3, y1: 0.5 });
    for (const { y1 } of boxes) expect((y1 * 4) % 1).toBeCloseTo(0, 6);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0).toBeCloseTo(boxes[i - 1].x1, 6);
  });

  it('sobe-se a escada até a plataforma e passa-se pelo portal; o muro barra', () => {
    const space = landSpaceOf(land, solids);
    const { worldX, worldZ } = placed(temple);
    const top = space.supportAt(worldX(0, 1), worldZ(0, 1), temple.y + 0.8, 0.3);
    expect(top!.y - temple.y).toBeCloseTo(0.75, 1);
    expect(space.ceilingAt(worldX(0, 3), worldZ(0, 3), temple.y + 0.75, 0.3) - temple.y - 0.75).toBeGreaterThan(2.1);
  });

  it('só à beira da água a pedra vira obstáculo do casco', () => {
    expect(temple.obstacles).toHaveLength(temple.plan.columns.length);
    expect(portal.obstacles.length).toBeGreaterThan(4);
    expect(landmark.plan.skyline).toBe(true);
    expect(temple.plan.skyline).toBe(false);
  });
});

describeLandNav('ruínas dos kits', [isle], {
  land,
  solids,
  goals: () => {
    const { worldX, worldZ } = placed(temple);
    return [{ name: 'altar', x: worldX(0, -1), y: temple.y + 0.75, z: worldZ(0, -1) }];
  },
});

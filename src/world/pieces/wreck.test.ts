import { describe, expect, it } from 'vitest';
import { landWith } from '../land';
import { describeLandNav } from '../land-suite';
import { placed, solidsOf } from '../solids';
import { reliefOf } from '../terrain';
import { finish } from '../work-queue';
import { PIECES_ISLE } from './sample-pieces';
import { hullWidth, wreckPiece, wreckProblems, type WreckData, type WreckPiece } from './wreck';

const isle = { ...PIECES_ISLE, pieces: PIECES_ISLE.pieces!.filter(({ kind }) => kind === 'wreck') };
const land = landWith([isle]);
land.keep(finish(land.build(isle, 257)));
const solids = solidsOf(reliefOf([isle]), land);
const [sloop, shelter, sunk] = solids.piecesOf(isle) as WreckPiece[];

const flat = { terrainAt: () => 3 };
const wreck = (change: Partial<WreckData>): WreckPiece => wreckPiece({ kind: 'wreck', id: 'w', x: 0, z: 0, heading: 0, ...change }, { ...isle, x: 0, z: 0 }, flat);

describe('kit de naufrágios', () => {
  it('os de exemplo assentam no chão, e o do baixio fica quase todo debaixo d\'água', () => {
    for (const piece of [sloop, shelter, sunk]) expect(wreckProblems(piece, land), piece.id).toEqual([]);
    expect(sunk.y).toBeLessThan(-1);
  });

  it('enterra o que os dados pedem, tombado ou emborcado', () => {
    for (const roll of [0, 25, 180]) {
      const { points } = wreck({ hull: { ship: 'sloop', from: 0.3, to: 1, buried: 0.8, roll } }).plan.hull!;
      expect(Math.min(...points.flat(2).map(({ p }) => p[1]))).toBeCloseTo(-0.8, 6);
    }
  });

  it('a proa fica no rumo da peça, e o tombo é para estibordo', () => {
    const { points } = wreck({ hull: { ship: 'sloop', from: 0, to: 1, buried: 1.4, roll: 20 } }).plan.hull!;
    const [starboard, port] = points;
    const top = starboard[0].length - 1;
    expect(starboard[starboard.length - 1][top].p[2]).toBeLessThan(-5);
    expect(starboard[4][top].p[1]).toBeLessThan(port[4][top].p[1]);
  });

  it('acusa casco no ar e casco enterrado', () => {
    const hull = { ship: 'sloop', from: 0.2, to: 0.9 } as const;
    expect(wreckProblems(wreck({ hull: { ...hull, buried: 1 } }), flat)).toEqual([]);
    expect(wreckProblems(wreck({ hull: { ...hull, buried: -1 } }), flat).join()).toContain('no ar');
    expect(wreckProblems(wreck({ hull: { ...hull, buried: -1, wedged: true } }), flat).join()).toContain('no ar');
    const tilted = { ...hull, buried: 0.4, pitch: 12 };
    expect(wreckProblems(wreck({ hull: tilted }), flat).join()).toContain('no ar');
    expect(wreckProblems(wreck({ hull: { ...tilted, wedged: true } }), flat)).toEqual([]);
    expect(wreckProblems(wreck({ hull: { ...hull, buried: 4 } }), flat).join()).toContain('enterrado');
  });

  it('sabe a largura do casco em cada ponto, e zero fora do trecho', () => {
    const hull = wreck({ hull: { ship: 'sloop', from: 0.3, to: 0.8, buried: 1 } }).plan.hull!;
    const [aft, fore] = [hull.profiles[0].z, hull.profiles[hull.profiles.length - 1].z];
    expect(hullWidth(hull, 1, (aft + fore) / 2)).toBeGreaterThan(1.5);
    expect(hullWidth(hull, 1, aft + 1)).toBe(0);
    expect(hullWidth(hull, 1, fore - 1)).toBe(0);
    expect(hullWidth(hull, 9, (aft + fore) / 2)).toBe(0);
  });

  it('só dentro d\'água o contorno barra outro navio', () => {
    expect(sunk.obstacles.length).toBeGreaterThan(20);
    expect(shelter.obstacles).toHaveLength(0);
  });
});

describeLandNav('naufrágios dos kits', [isle], {
  land,
  solids,
  goals: () => {
    const { worldX, worldZ } = placed(shelter);
    const [x, z] = [worldX(-0.6, 3), worldZ(-0.6, 3)];
    return [{ name: 'debaixo do casco emborcado', x, y: land.terrainAt(x, z), z }];
  },
});

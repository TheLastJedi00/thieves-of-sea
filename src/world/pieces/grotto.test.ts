import { describe, expect, it } from 'vitest';
import { PLAYER_HEIGHT, STEP_HEIGHT } from '../../player/nav';
import { landWith } from '../land';
import { landSpaceOf } from '../land-space';
import { describeLandNav, summitOf } from '../land-suite';
import { solidsOf } from '../solids';
import { reliefOf } from '../terrain';
import { RUN_SPEED, stride, walkerAt } from '../test-walker';
import { finish } from '../work-queue';
import { grottoPiece, grottoProblems, sectionAt, type GrottoData, type GrottoPiece } from './grotto';
import { PIECES_ISLE } from './sample-pieces';

const land = landWith([PIECES_ISLE]);
land.keep(finish(land.build(PIECES_ISLE, 257)));
const solids = solidsOf(reliefOf([PIECES_ISLE]), land);
const grottos = solids.piecesOf(PIECES_ISLE).filter(({ kind }) => kind === 'grotto') as GrottoPiece[];
const [dry, wet] = grottos;

/** Ponto da peça no mundo, com a altura a partir da origem dela. */
const at = ({ x, y, z, heading }: GrottoPiece, px: number, py: number, pz: number) => ({
  x: x + px * Math.cos(heading) - pz * Math.sin(heading),
  y: y + py,
  z: z + px * Math.sin(heading) + pz * Math.cos(heading),
});
/** Lugar para ficar de pé a `ahead` metros da boca. */
const inside = (piece: GrottoPiece, ahead: number) => {
  const { center, floor } = sectionAt(piece.plan.sections, -ahead);
  return at(piece, center, floor, -ahead);
};

describe('medidas das grutas', () => {
  it('as de exemplo cumprem as da spec, com rocha por cima e soleira ao nível do chão', () => {
    expect(grottos.map(({ plan }) => plan.wet)).toEqual([false, true]);
    for (const piece of grottos) expect(grottoProblems(piece, land), piece.id).toEqual([]);
  });

  /** Morro comprido, de encosta em 45°, sobre um chão a 2 m do mar. */
  const ridge = (top: number, floor = 2) => ({ terrainAt: (_: number, z: number) => Math.min(top, Math.max(floor, floor + Math.min(20 - z, 40 + z))) });
  const straight = (change: Partial<GrottoData>): GrottoData => ({ kind: 'grotto', id: 'gruta', x: 0, z: 20, heading: 0, path: [{ ahead: 0, half: 1.2, roof: 2.6 }, { ahead: 25, half: 1.2, roof: 2.6 }], ...change });
  const on = { ...PIECES_ISLE, x: 0, z: 0 };
  const problems = (data: GrottoData, ground = ridge(15)): string => grottoProblems(grottoPiece(data, on, ground), ground).join('; ');

  it('acusam boca, teto, rocha, soleira e comprimento fora do limite', () => {
    expect(problems(straight({}))).toBe('');
    expect(problems(straight({ path: [{ ahead: 0, half: 0.8, roof: 2.2 }, { ahead: 25, half: 1.2, roof: 2.6 }] }))).toMatch(/largura.*altura/);
    expect(problems(straight({ path: [{ ahead: 0, half: 1.2, roof: 2.6 }, { ahead: 20, half: 3, roof: 2.6 }] }))).toContain('teto a 2.6 m');
    expect(problems(straight({}), ridge(5.5))).toMatch(/gola|rocha sobre o teto/);
    expect(problems(straight({ path: [{ ahead: 0, half: 1.2, roof: 2.6, floor: 2.6 }, { ahead: 20, half: 1.2, roof: 2.6 }] }))).toContain('soleira');
    expect(problems(straight({ path: [{ ahead: 0, half: 1.2, roof: 2.6 }, { ahead: 95, half: 1.2, roof: 2.6 }] }))).toContain('comprida demais');
    expect(problems(straight({ path: [{ ahead: 0, half: 2.6, roof: 4.2, floor: -2 }, { ahead: 25, half: 2.6, roof: 3.6 }] }), ridge(15, -2))).toContain('sem praia');
  });

  it('acusam a passagem estreita ao lado da lava e a claraboia baixa, estreita ou sem terreno', () => {
    const wide = (change: Partial<GrottoData>, roof = 3.4) => straight({ path: [{ ahead: 0, half: 1.6, roof: 3 }, { ahead: 8, half: 2.6, roof }, { ahead: 25, half: 2.6, roof }], ...change });
    const thread = { from: 10, to: 22, side: 1 } as const;
    expect(problems(wide({ thread, skylights: [{ ahead: 18, long: 3 }] }))).toBe('');
    expect(problems(straight({ path: [{ ahead: 0, half: 1.2, roof: 2.6 }, { ahead: 25, half: 1.2, roof: 2.6 }], thread }))).toContain('1.4 m ao lado da lava');
    expect(problems(wide({ skylights: [{ ahead: 18, long: 0.8 }] }))).toContain('estreita demais');
    expect(problems(wide({ skylights: [{ ahead: 18, long: 3 }] }, 3.05), ridge(4.5))).toContain('o terreno não a cobre');
  });

  it('o fio de lava fere só na linha dele, e a claraboia abre o terreno até o teto', () => {
    const piece = grottoPiece(straight({ soil: 'lava', path: [{ ahead: 0, half: 1.6, roof: 3 }, { ahead: 8, half: 2.6, roof: 3.4 }, { ahead: 25, half: 2.6, roof: 3.4 }], thread: { from: 10, to: 22, side: 1 }, skylights: [{ ahead: 18, long: 3 }] }), on, ridge(15));
    const soil = (px: number, ahead: number) => piece.soil!(at(piece, px, 0, -ahead).x, at(piece, px, 0, -ahead).z)!;
    expect(soil(2.1, 15)).toMatchObject({ kind: 'lava' });
    expect(soil(2.1, 15).heat).toBeGreaterThanOrEqual(0.7);
    expect(soil(0, 15).heat).toBeLessThanOrEqual(0.4);
    expect(soil(2.1, 5).heat).toBeLessThanOrEqual(0.4);
    const [, sky] = piece.holes;
    expect([sky.width, sky.depth]).toEqual([expect.closeTo(2.6, 1), expect.closeTo(3)]);
    expect(sky.y0 - piece.y).toBeGreaterThan(3.3);
    expect(sky.y1).toBeGreaterThan(15);
    // Quem cai nela desce até o piso.
    const ground = { ...ridge(15), slopeAt: () => 0, soilAt: () => ({ kind: 'grass', heat: 0 }) as const };
    const space = landSpaceOf(ground, solidsOf(reliefOf([on]), land, { pieces: [() => [piece]], obstacles: [] }));
    let walker = walkerAt(space, { x: sky.x, y: 17, z: sky.z });
    for (let i = 0; i < 300; i++) walker = stride(space, walker, { heading: 0, speed: 0 });
    expect(walker.ground).toBeTruthy();
    expect(walker.y).toBeCloseTo(2, 1);
  });

  it('de lado a lado, há uma boca e um furo em cada ponta, e se atravessa a pé', () => {
    const piece = grottoPiece(straight({ through: true, path: [{ ahead: 0, half: 1.3, roof: 2.6 }, { ahead: 30, side: 4, half: 1.3, roof: 2.8 }, { ahead: 60, half: 1.3, roof: 2.6 }] }), on, ridge(15));
    expect(grottoProblems(piece, ridge(15))).toEqual([]);
    expect(piece.holes).toHaveLength(2);
    const ground = { ...ridge(15), slopeAt: () => 0, soilAt: () => ({ kind: 'grass', heat: 0 }) as const };
    const space = landSpaceOf(ground, solidsOf(reliefOf([on]), land, { pieces: [() => [piece]], obstacles: [] }));
    let walker = walkerAt(space, { x: 0, y: 2, z: 23 });
    for (let i = 0; i < 1200 && walker.z > -43; i++) {
      const goal = sectionAt(piece.plan.sections, walker.z - 21.5).center;
      walker = stride(space, walker, { heading: Math.atan2(goal - walker.x, 1.5), speed: RUN_SPEED });
      expect(Math.abs(walker.y - 2)).toBeLessThan(0.3);
    }
    expect(walker.z).toBeLessThan(-43);
  });
});

describe('dentro da gruta', () => {
  const space = landSpaceOf(land, solids);

  it('o terreno some na boca e continua por cima do resto', () => {
    const mouth = inside(dry, 2);
    expect(space.supportAt(mouth.x, mouth.z, mouth.y, STEP_HEIGHT)).toMatchObject({ kind: 'floor', soil: { kind: 'mud' } });
    const deep = inside(dry, 25);
    expect(space.supportAt(deep.x, deep.z, 60, 0)).toMatchObject({ kind: 'terrain' });
    expect(space.pieceAt(deep.x, deep.y, deep.z)).toMatchObject({ piece: { id: dry.id } });
    expect(space.pieceAt(deep.x, deep.y, deep.z)!.sky).toBeLessThan(0.05);
  });

  it('a cabeça de quem salta 0,90 m não toca o teto do salão nem passa pela rocha em lugar nenhum', () => {
    const hall = inside(dry, 26);
    expect(space.ceilingAt(hall.x, hall.z, hall.y, STEP_HEIGHT)).toBeGreaterThan(hall.y + PLAYER_HEIGHT + 0.9);
    for (let ahead = 0; ahead <= 36; ahead += 0.5) {
      const spot = inside(dry, ahead);
      const { floor, roof, crown } = sectionAt(dry.plan.sections, -ahead);
      const ceiling = space.ceilingAt(spot.x, spot.z, spot.y, STEP_HEIGHT) - spot.y;
      expect(ceiling).toBeGreaterThanOrEqual(2.5);
      expect(ceiling, `${ahead} m`).toBeLessThanOrEqual(crown - floor + 0.05);
      expect(ceiling).toBeGreaterThanOrEqual(roof - floor - 0.6);
    }
  });

  it('a marinha tem água na boca, praia no fim e barra também o casco', () => {
    expect(inside(wet, 0).y).toBeLessThan(-1.5);
    expect(inside(wet, 32).y).toBeGreaterThan(0.5);
    const mouth = inside(wet, 1);
    expect(solids.obstaclesNear(mouth.x, mouth.z, 6).length).toBeGreaterThan(4);
    expect(solids.obstaclesNear(mouth.x, mouth.z, 2)).toHaveLength(0);
  });
});

const goals = grottos.map((piece, i) => ({ name: piece.id, ...inside(piece, i === 0 ? 30 : 31) }));
describeLandNav('grutas dos kits', [PIECES_ISLE], { land, solids, goals: (island) => [summitOf(island, land), ...goals] });

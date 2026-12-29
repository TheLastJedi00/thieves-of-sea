import { describe, expect, it } from 'vitest';
import type { NavBlock, NavFloor, ShipNav } from '../player/nav';
import type { Island, Point } from './islands';
import { landWith } from './land';
import { LandReach } from './land-reach';
import { describeLandNav, goalProblems, solidProblems, summitOf, trapProblems, wanderProblems, withSheet } from './land-suite';
import { SAMPLE } from './sample-island';
import { SAMPLE_SOLIDS } from './sample-solids';
import { solidsOf, type HoleBox, type Obstacle, type SolidPiece } from './solids';
import { reliefOf } from './terrain';

const land = landWith([SAMPLE]);
describeLandNav('ilha de exemplo', [SAMPLE], {
  land,
  solids: solidsOf(reliefOf([SAMPLE]), land, SAMPLE_SOLIDS),
  goals: (island) => [summitOf(island, land)],
});

/** Ilhota plana, a 2 m do mar, para pôr uma peça defeituosa de cada vez. */
const ISLET: Island = {
  id: 'ilhota', name: 'Ilhota', region: 'palms', kind: 'small', x: 500, z: 500, radius: 40, height: 2, rise: 15, ground: 2, shoal: 20,
  coast: Array.from({ length: 16 }, (_, i): Point => [40 * Math.sin((i * Math.PI) / 8), -40 * Math.cos((i * Math.PI) / 8)]),
  forms: [{ kind: 'plateau', x: 0, z: 0, radius: 20, top: 0.9, height: 2 }],
  trails: [{ path: [[0, 0]], width: 60 }],
};
const islet = landWith([ISLET]);

const piece = (nav: Partial<ShipNav>, holes: HoleBox[] = []): SolidPiece => ({
  id: 'ilhota.peca', island: 'ilhota', kind: 'ruin', x: 500, y: 2, z: 500, heading: 0.4, obstacles: [], holes,
  nav: { floors: [], ramps: [], walls: [], blocks: [], ...nav },
});
const solidsWith = (pieces: SolidPiece[], obstacles: Obstacle[] = []) => solidsOf(reliefOf([ISLET]), islet, { pieces: [() => pieces], obstacles: [() => obstacles] });
const reachWith = (pieces: SolidPiece[], obstacles: Obstacle[] = []) => withSheet(ISLET, islet, () => new LandReach(ISLET, islet, solidsWith(pieces, obstacles)));

/** Bloco de 2 m de lado, com o topo a `top` metros do chão e o centro a `x` metros do meio da peça. */
const block = (x: number, top: number): NavBlock => ({ x0: x - 1, x1: x + 1, z0: -1, z1: 1, y0: -1, y1: top });
const onBlock = (x: number, top: number) => ({ x: 500 + x * Math.cos(0.4), y: 2 + top, z: 500 + x * Math.sin(0.4) });

describe('aonde se chega', () => {
  it('sobe de um salto numa borda de 1,1 m, e não numa de 1,3 m', () => {
    expect(reachWith([piece({ blocks: [block(0, 1.1)] })]).reaches(onBlock(0, 1.1))).toBe(true);
    expect(reachWith([piece({ blocks: [block(0, 1.3)] })]).reaches(onBlock(0, 1.3))).toBe(false);
  });

  it('vence correndo um vão de 3,8 m entre dois topos, e não um de 5 m', () => {
    const across = (gap: number) => {
      const far = 2 + gap;
      return reachWith([piece({ blocks: [block(0, 1.1), block(far, 1.5)] })]).reaches(onBlock(far, 1.5));
    };
    expect(across(3.8)).toBe(true);
    expect(across(5)).toBe(false);
  });

  it('o que só se alcança saltando não serve de achado', () => {
    const reach = reachWith([piece({ blocks: [block(0, 1.1)] })]);
    expect(goalProblems(reach, [{ name: 'bloco', ...onBlock(0, 1.1) }])).toEqual([expect.stringContaining('não se chega a pé')]);
    expect(goalProblems(reach, [{ name: 'chão', ...onBlock(4, 0) }])).toEqual([]);
    expect(goalProblems(reach, [{ name: 'dentro', ...onBlock(0, 0) }])).toEqual([expect.stringContaining('sem lugar')]);
  });
});

describe('armadilhas', () => {
  /** Fosso de 4 m de lado, com o fundo a `depth` metros do chão. */
  const pit = (depth: number): SolidPiece => {
    const floor: NavFloor = { id: 'fundo', z0: -2, z1: 2, height: () => -depth, halfWidth: () => 2, holes: [] };
    return piece({ floors: [floor] }, [{ x: 500, z: 500, heading: 0.4, width: 4, depth: 4, y0: 0, y1: 4 }]);
  };

  it('acusa um fosso de 1,6 m, e não um de 1 m, de onde se sai saltando', () => {
    const deep = reachWith([pit(1.6)]);
    expect(trapProblems(deep)).toEqual([expect.stringMatching(/^sem volta em \(.*, 0\.4, .*\), com \d+ nós$/)]);
    expect(wanderProblems(deep).join()).toContain('sem volta');
    const shallow = reachWith([pit(1)]);
    expect(trapProblems(shallow)).toEqual([]);
    expect(wanderProblems(shallow)).toEqual([]);
    // Mas a pé não se volta dele.
    expect(goalProblems(shallow, [{ name: 'fundo', x: 500, y: 1, z: 500 }])).toEqual([expect.stringContaining('não se volta a pé')]);
  });

  it('de dentro de uma roda de pedras sem passagem se sai saltando por cima delas', () => {
    const ring = Array.from({ length: 12 }, (_, i) => ({ x: 500 + 4 * Math.sin((i * Math.PI) / 6), z: 500 + 4 * Math.cos((i * Math.PI) / 6), radius: 1.1, y0: 0, y1: 3 }));
    const reach = reachWith([], ring);
    const middle = { name: 'meio', x: 500, y: 2, z: 500 };
    expect(reach.reaches(middle)).toBe(true);
    expect(trapProblems(reach)).toEqual([]);
    expect(goalProblems(reach, [middle])).toEqual([expect.stringContaining('não se chega a pé')]);
  });
});

describe('lugar do que é sólido', () => {
  it('nada fica fora do baixio, com o nome errado, no lugar de cavar nem na esplanada', () => {
    const at = (x: number, z: number): Obstacle => ({ x: SAMPLE.x + x, z: SAMPLE.z + z, radius: 0.5, y0: 0, y1: 5 });
    const problems = (obstacles: Obstacle[], pieces: SolidPiece[] = []) =>
      solidProblems(SAMPLE, land, solidsOf(reliefOf([SAMPLE]), land, { pieces: [() => pieces], obstacles: [() => obstacles] })).join('; ');
    expect(problems([at(60, 60)])).toBe('');
    expect(problems([at(229.8, 0)])).toContain('fora do baixio');
    expect(problems([at(101, 61)])).toContain('ilha-de-exemplo.cavar.1: tronco ou pedra');
    expect(problems([at(10, 14)])).toContain('na esplanada');
    const lost = { ...piece({ blocks: [block(0, 1)] }), x: SAMPLE.x + 229.5, z: SAMPLE.z };
    expect(problems([], [lost])).toMatch(/é da ilha ilhota; .*fora do padrão; .*passa do baixio/);
  });
});

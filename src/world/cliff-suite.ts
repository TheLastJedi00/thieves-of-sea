import { describe, expect, it } from 'vitest';
import { type NavSpace, type Vec3 } from '../player/nav';
import { walk } from '../player/reach';
import { isOver, JUT, massifsOf, type Side } from './cliffs';
import { landDistance } from './coast';
import type { Climb, Island } from './islands';
import { LAND, type Land } from './land';
import { landSpaceOf } from './land-space';
import { summitOf, withSheet } from './land-suite';
import { pathDistance } from './path';
import { archProblems, type ArchPiece } from './pieces/arch';
import { isCliff } from './pieces/cliff';
import { isRockPiece } from './pieces/rock';
import { walkwayProblems, type WalkwayPiece } from './pieces/walkway';
import { stepOf } from './sheet';
import { placed, SOLIDS, type Solids } from './solids';
import { surfShoreOf } from './surf-points';

/** Regras do caminho principal: inclinação dos vales e da saída da água, em graus, e onde ele começa e acaba. */
export const CLIMB_RULES = { slope: 25, start: 1, top: 0.85, drop: 3, edge: 1 } as const;
/** Largura livre de um vale, pelo passo da folha. */
export const valleyWidth = (step: number): number => 3 * step;
/** Rocha rasa à frente das paredes do mar, em metros além da saliência. */
const SHELF = { width: 4, depth: 1 };
/** A partir desta distância da beira de uma escavação, a sapata é cobrada. */
const DUG = 12;
/** Folga ao redor das escadas, onde se passa junto da queda. */
const APPROACH = 3;

/** Encosta acima até a qual ainda é chão ao lado, e não uma queda. */
const UPHILL = 1.5;

/** Quanto a ponta de um arco pode fugir da linha da parede. */
const ARCH_GAP = 0.5;
/** Parede mais longa que isto passa das posições de 16 bits da malha, com as pontas das quinas. */
const LONGEST = 210;
const offLine = ({ ax, az, bx, bz }: Side, x: number, z: number): number => {
  const [ex, ez] = [bx - ax, bz - az];
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(x - ax - ex * t, z - az - ez * t);
};

const degrees = (rise: number, run: number): number => (Math.atan2(Math.abs(rise), run) * 180) / Math.PI;

/** O que há de errado com o relevo a prumo: contornos, vales, passagens, terreno atrás das paredes e sapata. */
export function cliffProblems(island: Island, land: Pick<Land, 'terrainAt'>, solids: Pick<Solids, 'piecesOf'>): string[] {
  const problems: string[] = [];
  const step = stepOf(island);
  const massifs = massifsOf(island);
  const masses = massifs.flatMap((massif) => massif.masses);
  masses.forEach(({ sides, height }, i) => {
    if (sides.reduce((sum, { ax, az, bx, bz }) => sum + ax * bz - bx * az, 0) <= 0) problems.push(`maciço ${i + 1}: contorno no sentido anti-horário`);
    if (sides.some(({ ax, az, bx, bz }) => Math.hypot(bx - ax, bz - az) < 2)) problems.push(`maciço ${i + 1}, de ${height} m: lado de menos de 2 m`);
  });
  for (const { a, b } of massifs.flatMap(({ walls }) => walls)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > LONGEST) problems.push(`parede de ${length.toFixed(0)} m, a partir de (${a.join(', ')})`);
  }
  (island.valleys ?? []).forEach(({ path, width }, i) => {
    if (width < valleyWidth(step)) problems.push(`vale ${i + 1}: ${width} m de largura`);
    path.slice(1).forEach((to, k) => {
      const slope = degrees(to[2] - path[k][2], Math.hypot(to[0] - path[k][0], to[1] - path[k][1]));
      if (slope > CLIMB_RULES.slope) problems.push(`vale ${i + 1}: ${slope.toFixed(0)}°`);
    });
  });

  const pieces = solids.piecesOf(island).filter(isRockPiece).map((piece) => ({ piece, at: placed(piece) }));
  const sides = masses.flatMap((mass) => mass.sides);
  for (const { piece, at } of pieces) {
    const { rock } = piece;
    const own = rock.kind === 'walkway' ? walkwayProblems(piece as WalkwayPiece) : rock.kind === 'arch' ? archProblems(piece as ArchPiece, land) : [];
    if (rock.kind === 'arch') {
      // As quatro quinas do vão ficam na linha das paredes: nem fresta nem pilar no caminho.
      const corners = [-1, 1].flatMap((end) => [-1, 1].map((side) => [(side * rock.depth) / 2, (end * rock.length) / 2] as const));
      const gap = Math.max(...corners.map(([px, pz]) => Math.min(...sides.map((side) => offLine(side, at.worldX(px, pz) - island.x, at.worldZ(px, pz) - island.z)))));
      if (gap > ARCH_GAP) own.push(`ponta a ${gap.toFixed(1)} m da linha da parede`);
    }
    problems.push(...own.map((problem) => `${piece.id}: ${problem}`));
  }

  // Todo ponto de um maciço tem piso na altura dele: o platô ou a beirada que cobre o degrau recuado.
  const decks = pieces.flatMap(({ piece, at }) => (piece.deck ? [{ deck: piece.deck, at }] : []));
  let [gaps, first] = [0, ''];
  for (let x = -island.radius; masses.length > 0 && x <= island.radius; x += 1.5) {
    for (let z = -island.radius; z <= island.radius; z += 1.5) {
      const top = masses.reduce((highest, mass) => (mass.height > highest && isOver(mass, x, z) ? mass.height : highest), 0);
      if (top === 0) continue;
      const [wx, wz] = [island.x + x, island.z + z];
      if (land.terrainAt(wx, wz) > top - 1.1 || decks.some(({ deck, at }) => deck.y > top - 1 && deck.covers(at.localX(wx, wz), at.localZ(wx, wz)))) continue;
      if (gaps++ === 0) first = `(${x.toFixed(1)}, ${z.toFixed(1)})`;
    }
  }
  if (gaps > 0) problems.push(`buraco no topo de um maciço, em ${first} e mais ${gaps - 1} pontos`);

  for (const { piece, at } of pieces) {
    if (!isCliff(piece) || !piece.rock.line.sea) continue;
    const { length } = piece.rock;
    for (let along = 1; along < length; along += 2) {
      const out = (away: number): [number, number] => [at.worldX(-away, length / 2 - along), at.worldZ(-away, length / 2 - along)];
      const [px, pz] = out(JUT);
      if ((island.channels ?? []).some(({ path, width }) => pathDistance(path.map(([cx, cz]) => [cx, cz] as const), px - island.x, pz - island.z) < width / 2 + DUG)) continue;
      const deepest = Math.min(...[0, 1, 2, 3, SHELF.width].map((away) => land.terrainAt(...out(JUT + away))));
      if (deepest > -SHELF.depth - 0.02) continue;
      problems.push(`${piece.id}: ${(-deepest).toFixed(1)} m de água na sapata, a ${along} m da ponta`);
      break;
    }
  }
  return problems;
}

/**
 * Sobe e desce o caminho andando, sem saltar, e diz onde para, onde passa junto de uma queda sem ser em escada ou
 * bancada, e se não vai da água ao alto.
 */
export function climbProblems(island: Island, { path }: Climb, land: Pick<Land, 'terrainAt' | 'slopeAt'>, space: NavSpace, solids: Pick<Solids, 'near'>, summit: number): string[] {
  const problems: string[] = [];
  const points = path.map(([x, z]) => ({ x: island.x + x, z: island.z + z }));
  const [start] = points;
  const where = ({ x, y, z }: Vec3): string => `(${(x - island.x).toFixed(1)}, ${y.toFixed(1)}, ${(z - island.z).toFixed(1)})`;
  let at: Vec3 = { ...start, y: land.terrainAt(start.x, start.z) };
  if (at.y > CLIMB_RULES.start) problems.push(`começa a ${at.y.toFixed(1)} m do mar`);
  const exit = (land.slopeAt(start.x, start.z) * 180) / Math.PI;
  if (exit > CLIMB_RULES.slope) problems.push(`sai da água por ${exit.toFixed(0)}°`);

  const onRock = ({ x, z }: Vec3): boolean =>
    solids.near(x, z).pieces.some(({ piece, area, localX, localZ }) => {
      if (!isRockPiece(piece) || isCliff(piece)) return false;
      const [px, pz] = [localX(x, z), localZ(x, z)];
      return px > area.x0 - APPROACH && px < area.x1 + APPROACH && pz > area.z0 - APPROACH && pz < area.z1 + APPROACH;
    });
  const isExposed = (p: Vec3): boolean =>
    Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).some((angle) => {
      const support = space.supportAt(p.x + Math.sin(angle) * CLIMB_RULES.edge, p.z - Math.cos(angle) * CLIMB_RULES.edge, p.y, UPHILL);
      return !support || support.y < p.y - CLIMB_RULES.drop;
    });

  let highest = at.y;
  let exposed: Vec3 | null = null;
  for (const goals of [points.slice(1), points.slice(0, -1).reverse()]) {
    for (const goal of goals) {
      const [from, length] = [at, Math.hypot(goal.x - at.x, goal.z - at.z)];
      const count = Math.max(1, Math.ceil(length));
      for (let i = 1; i <= count; i++) {
        const [x, z] = [from.x + ((goal.x - from.x) * i) / count, from.z + ((goal.z - from.z) * i) / count];
        const end = walk(space, at, x, z);
        if (!end.ground || Math.hypot(end.x - x, end.z - z) > 0.3) return [...problems, `para em ${where(end)}`];
        at = end;
        highest = Math.max(highest, at.y);
        if (!exposed && at.y > 0 && isExposed(at) && !onRock(at)) exposed = at;
      }
    }
  }
  if (exposed) problems.push(`junto de uma queda, em ${where(exposed)}`);
  if (highest < CLIMB_RULES.top * summit) problems.push(`só sobe até ${highest.toFixed(1)} m`);
  return problems;
}

/** Boca de um sopro: até onde fica da costa e quanto acima da água, em metros, e quanto o mar dele se vira contra o vento comum dos Rochedos, que vai para 285°. */
const BLOWHOLE = { inland: 12, height: 2, exposure: 0.3 };
const WIND = (285 * Math.PI) / 180;

/** Sopro longe da água, baixo demais ou num lado abrigado, em que quase nunca sairia jato. */
export function blowholeProblems(island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): string[] {
  return surfShoreOf(island).points.filter(({ blowhole }) => blowhole).flatMap(({ key, x, z, outX, outZ }) => {
    const [inland, height, exposure] = [landDistance(island, x - island.x, z - island.z), terrainAt(x, z), outZ * Math.cos(WIND) - outX * Math.sin(WIND)];
    return [
      ...(inland < 0 || inland > BLOWHOLE.inland ? [`${key}: a ${inland.toFixed(1)} m da costa`] : []),
      ...(height < BLOWHOLE.height ? [`${key}: a ${height.toFixed(1)} m de altura`] : []),
      ...(exposure < BLOWHOLE.exposure ? [`${key}: virado para o lado abrigado`] : []),
    ];
  });
}

export interface CliffSuiteOptions {
  readonly land?: Land;
  readonly solids?: Solids;
}

/** Relevo a prumo e caminhos até o alto de um grupo de ilhas. O primeiro caminho de cada uma vai ao topo dela. */
export function describeCliffs(title: string, islands: readonly Island[], { land = LAND, solids = SOLIDS }: CliffSuiteOptions = {}): void {
  describe(`Relevo rochoso: ${title}`, () => {
    it.each(islands.map((island) => [island.name, island] as const))('%s: paredes, vales, sapata e caminho ao alto, na ida e na volta', (_, island) => {
      withSheet(island, land, () => {
        expect(cliffProblems(island, land, solids)).toEqual([]);
        expect(blowholeProblems(island, land)).toEqual([]);
        const space = landSpaceOf(land, solids);
        const climbs = island.climbs ?? [];
        const summit = climbs.length > 0 ? summitOf(island, land).y : 0;
        climbs.forEach((climb, i) => expect(climbProblems(island, climb, land, space, solids, i === 0 ? summit : 0), `caminho ${i + 1}`).toEqual([]));
      });
    });
  });
}

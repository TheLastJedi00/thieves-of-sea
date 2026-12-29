import { Color, type Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { isOver, JUT } from '../../world/cliffs';
import type { RegionId } from '../../world/map';
import type { CliffPiece } from '../../world/pieces/cliff';
import { jitterOf } from '../../world/pieces/jitter';
import { RETREAT_RANGE } from '../retreat';
import { REGION_LOOKS } from '../soil-looks';
import { islandPaint, type IslandPiece, type PieceLevel } from './piece';
import { columnCuts, gullyAt, rockFace, STEADY, type FaceColumn } from './rock-face';

/**
 * Até onde as paredes são desenhadas, em metros. Vai além da folha: com o terreno recuado atrás delas, a primeira forma
 * distante serve igual, e a ilha só perde o prumo quando já é pequena na tela.
 */
export const WALL_REACH = RETREAT_RANGE[1];
/**
 * Forro do topo: uma laje debaixo do platô, da beirada até tantos metros para dentro em cada nível. Só aparece onde
 * a malha grossa do terreno se recolheu para trás da parede (`terrain-material.ts`).
 */
const LINING = { reach: [32, 52, 95], sink: 1.15, under: 1.5 } as const;
/** Quanto a beirada sobe com a distância, para o terreno não disputar o lugar com ela. */
const RAISE = [0, 0.12, 0.35] as const;
/** Raio que as posições de 16 bits alcançam, com folga. */
const SPAN = 122;

/** Pinturas do relevo rochoso de uma região. */
export function cragPaints(region: RegionId): { readonly face: Paint; readonly top: Paint; readonly lining: Paint } {
  const { soils } = REGION_LOOKS[region];
  const [rock, high] = [soils.rock!, soils.heath ?? soils.grass!];
  const [face, top] = [soils.cliff ?? rock, soils.slab ?? rock];
  return { face: islandPaint(face.surface, new Color(face.color)), top: islandPaint(top.surface, top.color), lining: islandPaint(high.surface, high.color) };
}

/** O paredão desenhado, das mesmas medidas que a colisão lê. */
export function drawnCliff(piece: CliffPiece): IslandPiece {
  const { rock: plan } = piece;
  const { line, length, top, foot, bottom, openings, stations, depthAt } = plan;
  const { mass } = line;
  const jitter = jitterOf(piece.id);
  const paints = cragPaints(plan.region);
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  const worldX = (x: number, z: number): number => piece.x + x * cos - z * sin;
  const worldZ = (x: number, z: number): number => piece.z + x * sin + z * cos;
  /** Centro da ilha: a linha da parede conta dele. */
  const [centerX, centerZ] = [piece.x - (line.a[0] + line.b[0]) / 2, piece.z - (line.a[1] + line.b[1]) / 2];
  const [faceA, faceB] = [line.face[0] / JUT, line.face[1] / JUT];

  /** Na quina, a face se alonga com a saliência, até o encontro com a do trecho vizinho. */
  const column = (along: number, from: number): FaceColumn => {
    const end = along === 0 ? -faceA : along === length ? faceB : 0;
    const corner = along === 0 || along === length;
    const fixed = corner || openings.some((mouth) => mouth.from === along || mouth.to === along);
    const z = length / 2 - along;
    return {
      ...(fixed ? STEADY : gullyAt(along, jitter)),
      x: worldX(0, z), z: worldZ(0, z), bottom: from, top, u: length - along,
      place: (y, out) => v3(-out, y - piece.y, z - end * out),
    };
  };

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    const marks = [0, ...openings.flatMap(({ from, to }) => [from, to]), length];
    const cuts = columnCuts(marks, level, jitter);
    for (let i = 1; i < marks.length; i++) {
      const own = cuts.filter((at) => at >= marks[i - 1] && at <= marks[i]);
      const from = i % 2 === 0 ? openings[i / 2 - 1].top : bottom;
      // De quem olha do mar, o começo da linha fica à direita.
      rockFace(b, own.reverse().map((at) => column(at, from)), { level, paint: paints.face, jitter, cap: true, foot });
    }
    ledge(b, level, cuts);
  };

  /** Saliência da beira do topo em qualquer ponto da parede. */
  const edgeAt = (along: number, cuts: readonly number[]): number => {
    if (along <= 0 || along >= length) return JUT;
    let i = 1;
    while (cuts[i] < along) i++;
    const [a, c] = [cuts[i - 1], cuts[i]];
    const [from, to] = [a, c].map((at) => column(at, bottom).edge);
    return from + ((to - from) * (along - a)) / (c - a);
  };
  const flat = (b: MeshBuilder, points: readonly (readonly [x: number, along: number])[], y: number, paint: Paint): void => {
    // Textura presa ao mundo: a beirada, o forro e os vizinhos na mesma altura mostram o mesmo desenho.
    const [mx, mz] = [2 * Math.round(piece.x / 2), 2 * Math.round(piece.z / 2)];
    const at = points.map(([x, along]): [Vector3, UV] => [v3(x, y - piece.y, length / 2 - along), [worldX(x, length / 2 - along) - mx, mz - worldZ(x, length / 2 - along)]]);
    for (let k = 1; k + 1 < at.length; k++) {
      const [p, q, r] = [at[0], at[k], at[k + 1]];
      if (q[0].clone().sub(p[0]).cross(r[0].clone().sub(p[0])).length() < 1e-3) continue;
      b.tri(p[0], q[0], r[0], paint, { uvs: [p[1], q[1], r[1]] });
    }
  };

  const ledge = (b: MeshBuilder, level: PieceLevel, cuts: readonly number[]): void => {
    const reach = reachWithin(level);
    const [start, end] = [stations[0], stations[stations.length - 1]];
    const spans = [...new Set([start, end, ...stations, ...cuts, ...bends(depthAt, stations, undefined), ...bends(depthAt, stations, reach)])].filter((at) => at >= start && at <= end).sort((p, q) => p - q);
    for (let i = 1; i < spans.length; i++) {
      const [a, c] = [spans[i - 1], spans[i]];
      if (c - a < 1e-3) continue;
      const [da, dc] = [depthAt(a + 1e-4), depthAt(c - 1e-4)];
      flat(b, [[-edgeAt(a, cuts), a], [da, a], [dc, c], [-edgeAt(c, cuts), c]], top + RAISE[level], paints.top);
      const [fa, fc] = [depthAt(a + 1e-4, reach), depthAt(c - 1e-4, reach)];
      if (fa - da < 0.1 && fc - dc < 0.1) continue;
      const under = (depth: number): number => Math.max(0, depth - LINING.under);
      flat(b, [[under(da), a], [fa, a - shear(0, reach) * (i === 1 ? 1 : 0)], [fc, c + shear(1, reach) * (i === spans.length - 1 ? 1 : 0)], [under(dc), c]], top - LINING.sink, paints.lining);
    }
  };

  /** Quanto do forro cabe no alcance das posições. */
  const reachWithin = (level: PieceLevel): number => Math.min(LINING.reach[level], Math.sqrt(Math.max(0, SPAN ** 2 - (length / 2 + 2 * line.ledge[0] + 2 * line.ledge[1]) ** 2 - ((top - bottom) / 2) ** 2)));

  /** Numa quina para dentro, o forro abre em leque até o do trecho vizinho, sem sair do maciço. */
  const shear = (at: 0 | 1, reach: number): number => {
    if (line.face[at] > 0 || line.ledge[at] === 0) return 0;
    const from = at === 0 ? stations[0] : stations[stations.length - 1];
    for (let far = Math.min(reach, SPAN - length / 2 - line.ledge[at]); far > 2; far /= 2) {
      const over = (share: number): boolean => {
        const along = from + (at === 0 ? -1 : 1) * far * share;
        const deep = Math.max(0.5, reach * share);
        return isOver(mass, worldX(deep, length / 2 - along) - centerX, worldZ(deep, length / 2 - along) - centerZ);
      };
      if ([0.25, 0.5, 0.75, 1].every(over) && depthAt(from, reach) > reach - 1) return far;
    }
    return 0;
  };
  return { ...piece, build, reach: WALL_REACH };
}

/** Onde a largura do topo passa do alcance: ali a beira de dentro dobra. */
function bends(depthAt: CliffPiece['rock']['depthAt'], stations: readonly number[], reach: number | undefined): number[] {
  const found: number[] = [];
  const full = reach ?? Math.max(...stations.slice(1).flatMap((to, i) => [depthAt(stations[i] + 1e-4), depthAt(to - 1e-4), depthAt((stations[i] + to) / 2)]));
  for (let i = 1; i < stations.length; i++) {
    const inside = (along: number): boolean => depthAt(along, reach) < full - 1e-6;
    let [a, c] = [stations[i - 1] + 1e-4, stations[i] - 1e-4];
    const from = inside(a);
    if (from === inside(c)) continue;
    for (let k = 0; k < 24; k++) {
      const middle = (a + c) / 2;
      if (inside(middle) === from) a = middle;
      else c = middle;
    }
    found.push(a);
  }
  return found;
}

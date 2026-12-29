import { Vector3 } from 'three';
import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { JUT } from '../../world/cliffs';
import { jitterOf } from '../../world/pieces/jitter';
import type { WalkwayPart, WalkwayPiece } from '../../world/pieces/walkway';
import { cragPaints } from './cliff-mesh';
import type { IslandPiece, PieceLevel } from './piece';
import { columnCuts, gullyAt, rockFace, STEADY, topFace, type FaceColumn } from './rock-face';

/** Quanto o flanco recua sob a beira do piso, no ponto mais fundo, e quanto o lado da parede entra na rocha. */
const RECESS = 0.4;
const EMBED = 1.35;

/** Escada talhada ou bancada: piso, espelhos e flancos de rocha, das medidas em que se anda. */
export function drawnWalkway(piece: WalkwayPiece): IslandPiece {
  const { rock: plan } = piece;
  const { length, width, thick, bottom, parts, against } = plan;
  const jitter = jitterOf(piece.id);
  const paints = cragPaints(plan.region);
  const [sin, cos] = [Math.sin(piece.heading), Math.cos(piece.heading)];
  const half = width / 2;
  const [left, right] = [-half - (against < 0 ? EMBED : 0), half + (against > 0 ? EMBED : 0)];
  const [start, end] = [parts[0].from, parts[parts.length - 1].to];
  const zOf = (along: number): number => length / 2 - along;

  const heightAt = (along: number): number => {
    const { from, to, y0, y1 } = parts.find((part) => along <= part.to + 1e-6)!;
    return y0 + ((y1 - y0) * (along - from)) / (to - from);
  };
  /** Coluna de um flanco. `nx` e `nz` dizem para que lados a face recua: os dois numa quina. */
  const column = (x: number, along: number, nx: number, nz: number, steady: boolean): FaceColumn => {
    const z = zOf(along);
    const top = heightAt(along);
    return {
      ...(steady ? STEADY : gullyAt(along + 40 * nx, jitter)), edge: JUT,
      x: piece.x + x * cos - z * sin, z: piece.z + x * sin + z * cos,
      bottom: thick === null ? bottom : top - thick, top, u: along + 3 * x,
      place: (y, out) => {
        const inset = (RECESS * (JUT - out)) / JUT;
        return v3(x - nx * inset, y - piece.y, z - nz * inset);
      },
    };
  };

  const steps = (b: MeshBuilder, { from, to, y0, y1, steps: count }: WalkwayPart): void => {
    const run = (to - from) / count;
    const rise = (y1 - y0) / count;
    for (let k = 0; k < count; k++) {
      const [a, c] = [from + k * run, from + (k + 1) * run];
      const [low, high] = [y0 + rise * (rise > 0 ? k : k + 1), y0 + rise * (rise > 0 ? k + 1 : k)];
      topFace(b, piece, [[left, zOf(a)], [right, zOf(a)], [right, zOf(c)], [left, zOf(c)]], high, paints.top);
      // O espelho fica do lado baixo do degrau.
      const foot = zOf(rise > 0 ? a : c);
      const [p, q] = rise > 0 ? [left, right] : [right, left];
      const [y, top] = [low - piece.y, high - piece.y];
      b.quad(v3(p, y, foot), v3(q, y, foot), v3(q, top, foot), v3(p, top, foot), paints.face);
      // Entre a linha da rampa, onde o flanco acaba, e o degrau.
      for (const side of [-1, 1]) {
        if (side === against) continue;
        const x = side * half;
        const corners = [v3(x, y, foot), v3(x, top, zOf(rise > 0 ? c : a)), v3(x, top, foot)];
        if (side > 0 === rise > 0) b.tri(corners[0], corners[1], corners[2], paints.face);
        else b.tri(corners[0], corners[2], corners[1], paints.face);
      }
    }
  };

  const build = (b: MeshBuilder, level: PieceLevel): void => {
    for (const part of parts) {
      if (part.steps === 0) topFace(b, piece, [[left, zOf(part.from)], [right, zOf(part.from)], [right, zOf(part.to)], [left, zOf(part.to)]], part.y0, paints.top);
      else if (level === 0) steps(b, part);
      else b.quad(v3(left, part.y0 - piece.y, zOf(part.from)), v3(right, part.y0 - piece.y, zOf(part.from)), v3(right, part.y1 - piece.y, zOf(part.to)), v3(left, part.y1 - piece.y, zOf(part.to)), paints.top);
      if (thick !== null) {
        const under = (x: number, along: number, y: number): Vector3 => v3(x, y - thick - piece.y, zOf(along));
        b.quad(under(right, part.from, part.y0), under(left, part.from, part.y0), under(left, part.to, part.y1), under(right, part.to, part.y1), paints.face);
      }
    }
    const options = { level, paint: paints.face, jitter };
    const cuts = columnCuts([start, ...parts.map(({ to }) => to)], level, jitter);
    const bends = new Set(parts.map(({ to }) => to));
    const corner = (x: number, along: number): FaceColumn => column(x, along, Math.sign(x), along === start ? 1 : -1, true);
    for (const side of [-1, 1]) {
      if (side === against) continue;
      const own = cuts.map((along) => (along === start || along === end ? corner(side * half, along) : column(side * half, along, side, 0, bends.has(along))));
      // De quem olha de fora, o caminho segue para a direita do lado +X e para a esquerda do outro.
      rockFace(b, side > 0 ? own : own.reverse(), options);
    }
    rockFace(b, [corner(left, start), corner(right, start)], options);
    rockFace(b, [corner(right, end), corner(left, end)], options);
  };
  return { ...piece, build };
}

import type { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { v3 } from '../../core/mesh-builder';
import { Rng } from '../../textures/pixel-art';
import { landWith } from '../../world/land';
import { LIP, sectionAt, type GrottoPiece } from '../../world/pieces/grotto';
import { PIECES_ISLE } from '../../world/pieces/sample-pieces';
import { inHole, placed, solidsOf } from '../../world/solids';
import { reliefOf } from '../../world/terrain';
import { finish } from '../../world/work-queue';
import { drawnPiece } from './drawn-piece';
import { expectSound, meshOf, rayOn, trianglesOf } from './piece-suite';

const land = landWith([PIECES_ISLE]);
land.keep(finish(land.build(PIECES_ISLE, 257)));
const grottos = solidsOf(reliefOf([PIECES_ISLE]), land).piecesOf(PIECES_ISLE).filter(({ kind }) => kind === 'grotto') as GrottoPiece[];

describe.each(grottos.map((piece) => [piece.id, piece] as const))('desenho de %s', (_, piece) => {
  const { sections, hoods } = piece.plan;
  const near = meshOf(piece, 0);
  const end = sections[sections.length - 1];

  it('cabe no orçamento, com a densidade da textura e sem face defeituosa', () => {
    const budget = 1500 * Math.max(1, -end.z / 45);
    console.info(`${piece.id}: ${trianglesOf(near)} triângulos de perto, ${trianglesOf(meshOf(piece, 1))} de longe`);
    expect(trianglesOf(near)).toBeLessThanOrEqual(budget);
    expect(trianglesOf(meshOf(piece, 1))).toBeLessThanOrEqual(400);
    expectSound(near, 1.65);
    expectSound(meshOf(piece, 1), 1.65);
  });

  it('nenhuma rocha entra no espaço por onde se anda', () => {
    const position = near.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const { center, half, floor, roof } = sectionAt(sections, z);
      if (z > 0 || z < end.z) continue;
      const inside = Math.abs(x - center) < half - 0.06 && y > floor + 0.05 && y < roof - 0.02;
      expect(inside, `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`).toBe(false);
    }
  });

  it('de dentro só se vê o lado de fora pela boca', () => {
    const cast = rayOn(near);
    const rng = new Rng(7);
    let out = 0;
    for (let i = 0; i < 400; i++) {
      const z = rng.range(end.z + 0.5, 0);
      const { center, half, floor, roof } = sectionAt(sections, z);
      const eye = v3(center + rng.range(-0.8, 0.8) * half, floor + rng.range(0.2, 0.9) * (roof - floor), z);
      const way = v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      if (cast(eye, eye.clone().add(way)) < Infinity) continue;
      // O raio que escapa passa pela soleira de uma boca.
      out++;
      const through = hoods.some(({ mouth, inward }) => {
        const front = mouth - inward * LIP;
        const t = (front - z) / way.z;
        const [x, y] = [eye.x + way.x * t, eye.y + way.y * t];
        const at = sectionAt(sections, mouth);
        return t > 0 && Math.abs(x - at.center) < at.half + 0.4 && y > at.floor - 0.01 && y < at.crown + 0.3;
      });
      expect(through, `de ${eye.toArray().map((k) => k.toFixed(1))} para ${way.toArray().map((k) => k.toFixed(2))}`).toBe(true);
    }
    expect(out).toBeGreaterThan(0);
  });

  it('a gola cobre todo o terreno que some, visto de qualquer lado', () => {
    const cast = rayOn(near);
    const { localX, localZ, worldX, worldZ } = placed(piece);
    const removedAt = (x: number, y: number, z: number): boolean => piece.holes.some((hole) => inHole(hole, x, y, z));
    /** Se o terreno que resta tapa a vista. */
    const hidden = (eye: Vector3, target: Vector3): boolean =>
      Array.from({ length: 249 }, (_, i) => eye.clone().lerp(target, i / 250)).some((p) => {
        const [x, z] = [worldX(p.x, p.z), worldZ(p.x, p.z)];
        const top = land.terrainAt(x, z);
        return top > p.y + piece.y && !removedAt(x, top, z);
      });
    const rng = new Rng(11);
    let removed = 0;
    for (const hole of piece.holes) {
      const reach = Math.hypot(hole.width, hole.depth) / 2;
      for (let i = 0; i < 3000 && removed < 400; i++) {
        const [x, z] = [hole.x + rng.range(-reach, reach), hole.z + rng.range(-reach, reach)];
        const y = land.terrainAt(x, z);
        if (!inHole(hole, x, y, z)) continue;
        const target = v3(localX(x, z), y - piece.y, localZ(x, z));
        const away = v3(rng.range(-1, 1), rng.range(0.05, 1), rng.range(-1, 1)).normalize().multiplyScalar(25);
        const eye = target.clone().add(away);
        if (hidden(eye, target)) continue;
        removed++;
        expect(cast(eye, target), `(${target.toArray().map((k) => k.toFixed(2))})`).toBeLessThan(Infinity);
      }
    }
    expect(removed).toBeGreaterThan(100);
  });

  it('com o furo fechado, uma face escura ocupa a boca', () => {
    const cast = rayOn(meshOf(piece, 1));
    for (const { mouth, inward } of hoods) {
      const { center, floor, roof } = sectionAt(sections, mouth);
      for (const up of [0.2, 0.5, 0.85]) {
        const at = v3(center, floor + up * (roof - floor), mouth - inward * 8);
        expect(cast(at, at.clone().setZ(mouth))).toBeLessThan(8);
      }
    }
  });

  it('o céu some para dentro: claro na boca, quase nada no fundo, e inteiro por fora', () => {
    const sky = drawnPiece(piece)!.sky!;
    const up = v3(0, 1, 0);
    const at = (z: number): number => sky(v3(sectionAt(sections, z).center, sectionAt(sections, z).floor + 0.1, z), up);
    expect(at(0)).toBeGreaterThan(0.7);
    expect(at(-8)).toBeLessThan(0.5);
    expect(at(-20)).toBeLessThan(0.12);
    expect(sky(v3(0, hoods[0].top + 1, -2), up)).toBe(1);
  });
});

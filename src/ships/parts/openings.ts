import { Vector3 } from 'three';
import { v3, type Paint } from '../../core/mesh-builder';
import { FRAME_WIDTH, openingAxes, type WallOpening } from '../openings';
import { paint, PAINTS } from '../paints';
import type { PartContext } from './context';

/** Distância da fresta da tábua, em metros, onde começa a UV das molduras. */
const SEAM = 0.02;
/** Vermelho fosco por dentro das portinholas. */
export const PORT_RED = '#9c3a30';

/**
 * Batente ou moldura de um vão: fecha a espessura entre a face de fora e o forro e cobre a borda
 * do recorte dos dois lados. Portas e passagens não têm soleira, para o piso seguir por elas.
 */
export function buildFrame(ctx: PartContext, opening: WallOpening, face: Paint, reveal = face): void {
  const { solid } = ctx;
  const { center, normal, width, height, depth, kind, openTop = false } = opening;
  const { right, up } = openingAxes(opening);
  const at = (x: number, y: number, z: number) => center.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(normal, z);
  const [w, h] = [width / 2, height / 2];
  const open = kind === 'door' || kind === 'passage';
  // Cantos do vão e da moldura, em volta dele; sem soleira, os montantes descem até o piso.
  const inner = [[-w, -h], [w, -h], [w, h], [-w, h]] as const;
  const drop = open ? 0 : FRAME_WIDTH;
  const outer = [[-w - FRAME_WIDTH, -h - drop], [w + FRAME_WIDTH, -h - drop], [w + FRAME_WIDTH, h + (openTop ? 0 : FRAME_WIDTH)], [-w - FRAME_WIDTH, h + (openTop ? 0 : FRAME_WIDTH)]] as const;
  const [back, front] = depth;
  // O veio segue cada peça (u ao longo dela), dentro de uma só tábua da textura.
  const piece = (corners: [Vector3, Vector3, Vector3, Vector3], length: number, across: number, paint: Paint) =>
    solid.quad(...corners, paint, { uvs: [[0, SEAM], [length, SEAM], [length, SEAM + across], [0, SEAM + across]] });
  if (openTop) {
    // Topo dos dois montantes, rente ao alcatrate.
    for (const side of [1, -1]) {
      const [a, b] = side > 0 ? [w, w + FRAME_WIDTH] : [-w - FRAME_WIDTH, -w];
      piece([at(a, h, front), at(b, h, front), at(b, h, back), at(a, h, back)], FRAME_WIDTH, front - back, face);
    }
  }
  for (let k = open ? 1 : 0; k < 4; k++) {
    if (openTop && k === 2) continue;
    const next = (k + 1) % 4;
    const [a, b, c, d] = [inner[k], inner[next], outer[next], outer[k]];
    const length = k % 2 === 0 ? width : height;
    const thickness = front - back;
    piece([at(...a, front), at(...b, front), at(...b, back), at(...a, back)], length, thickness, reveal);
    piece([at(...b, front), at(...a, front), at(...d, front), at(...c, front)], length, FRAME_WIDTH, face);
    piece([at(...a, back), at(...b, back), at(...c, back), at(...d, back)], length, FRAME_WIDTH, face);
    piece([at(...d, back), at(...c, back), at(...c, front), at(...d, front)], length + 2 * FRAME_WIDTH, thickness, face);
  }
}

/** Molduras de todos os vãos do navio. */
export function buildFrames(ctx: PartContext): void {
  const trim = paint('trim', ctx.config.colors.trim);
  for (const opening of ctx.layout.wallOpenings) {
    if (opening.kind === 'gunport') buildFrame(ctx, opening, PAINTS.darkWood, paint('trim', PORT_RED));
    else if (opening.kind === 'window') buildFrame(ctx, opening, trim, PAINTS.darkWood);
    else buildFrame(ctx, opening, PAINTS.darkWood);
  }
}

/** Escuro por trás de vidraças e portinholas. */
const DIM = '#20262b';

/** Os vãos vistos de longe: pintados na parede, com a moldura das janelas num quadro por trás. */
export function paintOpenings(ctx: PartContext): void {
  const trim = paint('trim', ctx.config.colors.trim);
  for (const opening of ctx.layout.wallOpenings) {
    const { kind, center, normal, width, height, depth } = opening;
    const { right, up } = openingAxes(opening);
    const panel = (grow: number, lift: number, paint: Paint) => {
      const at = (x: number, y: number) => center.clone().addScaledVector(right, x * (width / 2 + grow)).addScaledVector(up, y * (height / 2 + grow)).addScaledVector(normal, depth[1] + lift);
      ctx.solid.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), paint);
    };
    if (kind === 'window') panel(FRAME_WIDTH, 0.02, trim);
    panel(0, 0.06, kind === 'door' ? PAINTS.darkWood : paint('iron', DIM));
  }
}

/** Corrimão de madeira ao longo de `points` (nos cantos de uma abertura do piso), com balaústres. */
export function buildRailing(ctx: PartContext, points: readonly Vector3[], height: number): void {
  const { solid } = ctx;
  const rail = paint('trim', ctx.config.colors.trim);
  points.forEach((p, i) => {
    solid.cylinder(p, p.clone().add(v3(0, height, 0)), 0.03, 0.03, 4, PAINTS.darkWood);
    if (i > 0) solid.cylinder(points[i - 1].clone().add(v3(0, height, 0)), p.clone().add(v3(0, height, 0)), 0.035, 0.035, 4, rail, true);
  });
}

import { Vector3 } from 'three';
import { DECALS, TEXELS_PER_METER } from '../../textures/surfaces';
import { holdWall, type HoleSlot } from '../hole-slots';
import type { HullShape } from '../hull-shape';
import type { Room } from '../layout';
import { paint } from '../paints';
import type { PartContext } from './context';

/** Furos e remendos: em cada vaga, um recorte por dentro e outro por fora, que só aparecem quando ela é furada. */

export const holePart = (slot: number): string => `hole_${slot}`;

/** Quanto o recorte fica à frente do forro e do costado: o que o bojo avança no meio dele, e uma folga. */
const PROUD = { inside: 0.036, outside: 0.03 };
/** A tábua de fora é mais escura: ali ela tem breu e está molhada. */
const WET = '#b3a79c';
const px = (pixels: number): number => pixels / TEXELS_PER_METER;

/** Cantos do recorte, encostados no casco, que é curvo: da popa à proa e de baixo para cima. */
export function holeCorners(shape: HullShape, hold: Room, { side, position, outside }: HoleSlot, face: 'inside' | 'outside'): Vector3[] {
  const [w, h] = [px(DECALS.hole.w) / 2, px(DECALS.hole.h) / 2];
  const z = face === 'inside' ? position.z : outside.z;
  return ([[1, -1], [-1, -1], [-1, 1], [1, 1]] as const).map(([aft, up]) => {
    const y = position.y + up * h;
    const s = shape.sAtZ(z + aft * w, y);
    const [p, n] = [face === 'inside' ? holdWall(shape, hold, y, z + aft * w) : shape.sectionPointAt(s, y), shape.sideNormal(s, y)];
    const out = face === 'inside' ? -PROUD.inside : PROUD.outside;
    return new Vector3(side * (p.x + n.x * out), y, p.z + n.z * out);
  });
}

export function buildHoles(ctx: PartContext): void {
  const { x, y, w, h } = DECALS.hole;
  ctx.layout.holeSlots.forEach((slot, i) => {
    // De duas em duas vagas, o desenho vira: a repetição não se nota.
    const [u0, u1] = i % 2 ? [px(x), px(x + w)] : [px(x + w), px(x)];
    const uvs = [[u0, px(y)], [u1, px(y)], [u1, px(y + h)], [u0, px(y + h)]] as [number, number][];
    ctx.part(holePart(i), (b) => {
      for (const face of ['inside', 'outside'] as const) {
        const corners = holeCorners(ctx.shape, ctx.layout.room('hold')!, slot, face);
        const turned = slot.side > 0 === (face === 'inside');
        const [c, uv] = turned ? [corners.reverse(), [...uvs].reverse()] : [corners, uvs];
        b.quad(c[0], c[1], c[2], c[3], paint(DECALS.hole.surface, face === 'inside' ? undefined : WET), { uvs: uv });
      }
    });
  });
}

/** Quanto a textura corre para mostrar o remendo no lugar do furo. */
export const PATCH_SLIDE = px(DECALS.patch.y - DECALS.hole.y);

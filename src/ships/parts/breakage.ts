import { Vector3 } from 'three';
import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER } from '../../textures/surfaces';
import { PAINTS } from '../paints';
import type { MastConfig } from '../types';
import type { PartContext } from './context';

/** Alturas das pontas do toco, em volta dele, em metros. */
const SPIKES = [0.42, 0.24, 0.5, 0.3, 0.46, 0.2];
/** Losangos da rachadura: meio, embaixo e em cima, a partir do convés. Juntos, fazem um zigue-zague. */
const CRACKS = [
  { x: -0.012, y0: 0.95, y1: 1.59 },
  { x: 0.014, y0: 1.42, y1: 2.06 },
] as const;
const CRACK_HALF = 0.036;
/** Lados do mastro: a rachadura fica no meio de um deles. */
const FACET = Math.PI / 12;

/** Lasca de madeira: um triângulo de base `a` → `b` e ponta `tip`, com as fibras na direção da ponta. */
export function shard(b: MeshBuilder, from: Vector3, to: Vector3, tip: Vector3): void {
  const { x, y, w } = DECALS.tornWood;
  const [u, v] = [(x + w / 2) / TEXELS_PER_METER, y / TEXELS_PER_METER];
  const base = to.clone().sub(from);
  const half = base.length() / 2;
  const along = tip.clone().sub(from).dot(base.normalize()) - half;
  const height = tip.distanceTo(from.clone().addScaledVector(base, half + along));
  b.tri(from, to, tip, PAINTS.tackle, { uvs: [[u - half, v], [u + half, v], [u + along, v + height]] });
}

/** Pontas do toco. Com o mastro inteiro, ficam dentro dele. */
export function buildSpikes({ solid }: PartContext, top: Vector3, radius: number): void {
  SPIKES.forEach((height, k) => {
    const at = (turn: number, r: number, y: number) => {
      const angle = ((k + turn) / SPIKES.length) * Math.PI * 2;
      return top.clone().add(v3(Math.sin(angle) * r, y, Math.cos(angle) * r));
    };
    shard(solid, at(0.04, radius * 0.9, 0), at(0.96, radius * 0.9, 0), at(0.35, radius * 0.72, height));
  });
}

/** Rachadura no pé do mastro, dos dois lados que o lampião e a adriça deixam livres. `radiusAt` é o do mastro à altura dada. */
export function buildCrack(ctx: PartContext, part: string, mast: number, { s }: MastConfig, radiusAt: (y: number) => number): void {
  const { layout, shape } = ctx;
  const { dir } = layout.halyards.find((halyard) => halyard.mast === mast)!;
  const deck = layout.deckAt(s);
  const decal = DECALS.crack;
  const [u, v] = [(decal.x + decal.w / 2) / TEXELS_PER_METER, decal.y / TEXELS_PER_METER];
  ctx.part(part, (b) => {
    for (const side of [1, -1]) {
      const angle = Math.atan2(dir.x, dir.z) + side * (Math.PI / 2 - FACET);
      const [out, across] = [v3(Math.sin(angle), 0, Math.cos(angle)), v3(Math.cos(angle), 0, -Math.sin(angle))];
      for (const { x, y0, y1 } of CRACKS) {
        const middle = (y0 + y1) / 2;
        const at = (dx: number, y: number) =>
          v3(0, deck + y, shape.z(s)).addScaledVector(out, radiusAt(deck + y) * Math.cos(FACET) + 0.012).addScaledVector(across, dx);
        const points = [[x * side * 2, y0], [x + CRACK_HALF, middle], [-x * side * 2, y1], [x - CRACK_HALF, middle]];
        const [a, c, d, e] = points.map(([dx, y]) => at(dx, y));
        b.quad(a, c, d, e, PAINTS.tackle, { uvs: points.map(([dx, y]) => [u + dx - x, v + y - y0] as const) as never });
      }
    }
  });
}

/** Lascas em volta de um ponto de uma verga ou retranca, abertas ao longo dela. */
export function buildSplint(ctx: PartContext, part: string, at: Vector3, along: Vector3, radius: number): void {
  const axis = along.clone().normalize();
  const side = axis.clone().cross(v3(0, 1, 0)).normalize();
  const up = side.clone().cross(axis);
  ctx.part(part, (b) => {
    for (const [lift, out, lean] of [[1, 0.3, 1], [0.7, -0.8, -1], [-1, 0.4, -1], [-0.6, -0.9, 1]]) {
      const away = up.clone().multiplyScalar(lift).addScaledVector(side, out).normalize();
      const foot = at.clone().addScaledVector(away, radius * 0.8);
      shard(b, foot.clone().addScaledVector(axis, -0.1), foot.clone().addScaledVector(axis, 0.1), foot.clone().addScaledVector(away, 0.24).addScaledVector(axis, lean * 0.38));
    }
  });
}

import { Matrix4, Vector3 } from 'three';
import { v3, type UV } from '../../core/mesh-builder';
import { decalUvs, decalPaint, propBox } from './props';
import { BUCKET } from '../bucket';
import { PROP_SIZE, type PropSpot, type ShipLayout } from '../layout';
import { PAINTS } from '../paints';
import type { PartContext } from './context';

/** O que conserta o navio, no porão: a pilha de tábuas, que baixa com o estoque, e os baldes nos ganchos ao pé da escada. */

export const PLANKS_PART = 'planks';
export const bucketPart = (index: number): string => `bucket_${index}`;

const pileOf = (layout: ShipLayout): PropSpot => layout.holdProps.find(({ kind }) => kind === 'planks')!;
/** Onde se mira a pilha. */
export const pileSpot = (layout: ShipLayout): Vector3 => pileOf(layout).position.clone().add(v3(0, PROP_SIZE.planks.y, 0));
/** Onde se miram os baldes: o meio da fila, com todos ou nenhum. */
export function hookSpot({ bucketHooks }: ShipLayout): Vector3 {
  const middle = bucketHooks.reduce<Vector3>((sum, { x, y, z }) => sum.add(v3(x, y, z)), v3(0, 0, 0)).divideScalar(bucketHooks.length);
  return middle.add(v3(-BUCKET.rim, -BUCKET.height / 2, 0));
}

export function buildTools(ctx: PartContext): void {
  const { layout } = ctx;
  const { position, side } = pileOf(layout);
  // Tábuas soltas: o próprio piso de tábuas, correndo ao longo da pilha.
  ctx.part(PLANKS_PART, (b) => propBox(b, position, PROP_SIZE.planks, { top: PAINTS.deck, front: PAINTS.darkWood, sides: PAINTS.darkWood, back: null }, v3(-side, 0, 0)));

  const { height, rim, base } = BUCKET;
  /** Meio balde à vista, com as costas na escada: um passo a cada 60°. */
  const ring = (at: Readonly<Vector3>, radius: number, y: number) => [0, 1, 2, 3].map((k) => v3(at.x - radius * 1.6 * Math.sin((k * Math.PI) / 3), y, at.z - radius * Math.cos((k * Math.PI) / 3)));
  const [[u0, v0], , [u1, v1]] = decalUvs('bucketSide');
  const [[l, d], , [r, u]] = decalUvs('bucketTop');
  layout.bucketHooks.forEach((hook, i) => {
    const at = v3(hook.x, hook.y, hook.z);
    const [top, foot] = [ring(at, rim, at.y), ring(at, base, at.y - height)];
    ctx.part(bucketPart(i), (b) => {
      for (let k = 0; k < 3; k++) {
        const [a, c] = [u0 + ((u1 - u0) * k) / 3, u0 + ((u1 - u0) * (k + 1)) / 3];
        b.quad(foot[k], foot[k + 1], top[k + 1], top[k], decalPaint('bucketSide'), { uvs: [[a, v0], [c, v0], [c, v1], [a, v1]] });
      }
      const uvs = top.map(({ x, z }): UV => [(l + r) / 2 + (z - at.z), (d + u) / 2 + (at.x - rim * 0.8 - x)]);
      b.quad(top[0], top[1], top[2], top[3], decalPaint('bucketTop'), { uvs: [uvs[0], uvs[1], uvs[2], uvs[3]] });
    });
  });
}

/** A pilha com `share` do estoque cheio: baixa até sumir. */
export function pilePose(layout: ShipLayout, share: number): Matrix4 {
  const { y } = pileOf(layout).position;
  return new Matrix4().makeTranslation(0, y, 0).multiply(new Matrix4().makeScale(1, Math.min(share, 1), 1)).multiply(new Matrix4().makeTranslation(0, -y, 0));
}

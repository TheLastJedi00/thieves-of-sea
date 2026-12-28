import { v3 } from '../../core/mesh-builder';
import type { PartContext } from './context';

/** Pontos do casco que batem nas ondas: a proa e as duas amuras. */
export const SLAM_ANCHORS = ['slam_bow', 'slam_starboard', 'slam_port'] as const;
/** Posição (s) das amuras: onde a bochecha já abre bem para os lados. */
const SHOULDER_S = 0.88;

/** Publica os pontos de impacto na linha d'água, com a direção para fora do costado. */
export function buildSlamPoints(ctx: PartContext): void {
  const { shape } = ctx;
  ctx.anchor('slam_bow', v3(0, 0, shape.z(1)), v3(0, 0, -1));
  const { x, z } = shape.sectionPointAt(SHOULDER_S, 0);
  const out = shape.sideNormal(SHOULDER_S, 0);
  ctx.anchor('slam_starboard', v3(x, 0, z), v3(out.x, 0, out.z));
  ctx.anchor('slam_port', v3(-x, 0, z), v3(-out.x, 0, out.z));
}

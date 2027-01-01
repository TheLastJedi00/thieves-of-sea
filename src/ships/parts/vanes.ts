import type { Matrix4, Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { detailScale, type ShipLayout } from '../layout';
import { FLAG_COLOR, paint, TRUCE_COLOR } from '../paints';
import { turnAbout, type PartPoses } from '../part-poses';
import { rippleClock } from '../sail-shape';
import type { ShipConfig } from '../types';
import type { PartContext } from './context';
import { shroudLines } from './rig';

/** Pano que mostra o vento: preso por um lado e livre para girar em torno de uma vertical. */
export interface Vane {
  readonly part: string;
  /** Mastro que a leva quando cai. A fita vai com o ponto da enxárcia em que está: o alto dela e a parte do caminho até lá. */
  readonly mast: number;
  readonly ride?: { readonly top: Vector3; readonly along: number };
  /** Meio da borda presa. */
  readonly at: Vector3;
  /** Altura da borda presa e da ponta, e comprimento, em metros. */
  readonly hoist: number;
  readonly tip: number;
  readonly fly: number;
}

/** Altura das fitas acima do alcatrate: na linha dos olhos de quem puxa os braços, e fora do caminho. */
const RIBBON_HEIGHT = 1.2;
const SEGMENTS = 4;
/** No nível mais distante. */
const FAR_SEGMENTS = 2;
/** A flâmula de trégua, que toma o lugar da bandeira: estreita, em ponta e mais comprida que ela. */
export const TRUCE_PART = 'truce';
export const FLAG_PART = 'flag';

/** Bandeira e flâmula de trégua no mastro mais alto, e uma fita por bordo na primeira enxárcia de cada mastro. */
export function windVanes(config: ShipConfig, shape: HullShape, layout: ShipLayout): Vane[] {
  const size = detailScale(config);
  const headOf = ({ s, height }: ShipConfig['masts'][number]) => shape.mainDeckY(s) + height;
  const tallest = config.masts.reduce((a, b) => (headOf(b) > headOf(a) ? b : a));
  const flag: Vane = { part: FLAG_PART, mast: config.masts.indexOf(tallest), at: v3(0, headOf(tallest) + 0.1 - 0.6 * size, shape.z(tallest.s)), hoist: 1.2 * size, tip: 0, fly: 2.6 * size };
  const truce: Vane = { ...flag, part: TRUCE_PART, hoist: 1 * size, fly: 4 * size };
  const ribbons = config.masts.flatMap((mast, i) =>
    [1, -1].map((side): Vane => {
      const [top, foot] = shroudLines(mast, shape, layout, size, side)[0];
      const along = RIBBON_HEIGHT / (top.y - foot.y);
      const at = foot.clone().lerp(top, along);
      return { part: `ribbon_${side > 0 ? 'starboard' : 'port'}_${i}`, mast: i, ride: { top, along }, at, hoist: 0.12, tip: 0.07, fly: 0.75 };
    }),
  );
  return [flag, truce, ...ribbons];
}

/** Desenha os panos apontados para a popa. */
export function buildVanes(ctx: PartContext): void {
  const vanes = windVanes(ctx.config, ctx.shape, ctx.layout);
  const segments = ctx.level === 'far' ? FAR_SEGMENTS : SEGMENTS;
  // As fitas só interessam a quem está a bordo.
  for (const { part, at, hoist, tip, fly } of ctx.level === 'full' ? vanes : vanes.slice(0, 2)) {
    const cloth = part === TRUCE_PART ? paint('cloth', TRUCE_COLOR) : paint('cloth', FLAG_COLOR, 'flag');
    const edge = (k: number, dir: number) => {
      const u = k / segments;
      return at.clone().add(v3(0, (dir * (hoist + (tip - hoist) * u)) / 2, fly * u));
    };
    ctx.cloth(
      part,
      (b) => {
        for (let k = 0; k < segments; k++) {
          const [a, c, d, e] = [edge(k, 1), edge(k, -1), edge(k + 1, -1), edge(k + 1, 1)];
          if (tip === 0 && k === segments - 1) b.tri(a, c, d, cloth);
          else b.quad(a, c, d, e, cloth);
        }
      },
      (p) => ({ flutter: (p.z - at.z) * 0.12, phase: ((p.z - at.z) / fly) * 5.7 }),
    );
  }
}

/** Aponta os panos para onde o vento vai: `wind` é relativo à proa, e `carry` diz para onde o mastro caindo levou cada um. */
export function poseVanes(poses: PartPoses, vanes: readonly Vane[], wind: number, t: number, carry: (vane: Vane) => Matrix4): void {
  const billow = { fill: 1, flutter: 1, phase: rippleClock(t) };
  for (const vane of vanes) {
    const { part, at } = vane;
    // Construídos para a popa (+Z), que é para onde vai o vento de frente.
    poses.move(part, turnAbout(at, 'y', Math.PI - wind).premultiply(carry(vane)));
    poses.blow(part, billow);
  }
}

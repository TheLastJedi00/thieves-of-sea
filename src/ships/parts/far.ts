import { v3, type Paint } from '../../core/mesh-builder';
import { BARREL, BARREL_RADIUS, CARRIAGE, cannonFrame } from '../cannon-geometry';
import { BOW_START, PLANK, type HullShape } from '../hull-shape';
import { FRAME_WIDTH, openingAxes } from '../openings';
import { paint, PAINTS } from '../paints';
import type { ShipLevel } from '../ship-level';
import { barrelPart, carriagePart } from './cannons';
import type { PartContext } from './context';
import type { HullDetail } from './hull';

/** Distância (em s) entre as cavernas de longe: no corpo do navio e na proa, onde a curva fecha. */
const STEP: Record<Exclude<ShipLevel, 'full'>, readonly [body: number, bow: number]> = { mid: [0.09, 0.04], far: [0.2, 0.11] };

/** O casco com menos cavernas e fiadas, conforme o nível. */
export function thinHull(shape: HullShape, level: keyof typeof STEP): HullDetail {
  const [stations, all] = [shape.stations(), shape.levels.map((_, i) => i)];
  const [body, bow] = STEP[level];
  // Os degraus dos castelos fazem a silhueta: ficam sempre.
  const edges = shape.castles.flatMap(({ from, to }) => [from, to]).filter((s) => s > 0 && s < 1);
  const nearEdge = (s: number) => edges.some((edge) => Math.abs(s - edge) * shape.length < 0.6);
  const kept: number[] = [];
  for (const s of stations) if (s === 0 || s === 1 || nearEdge(s) || s - kept[kept.length - 1] >= (s > BOW_START ? bow : body)) kept.push(s);
  const [strip, top] = [shape.levels.indexOf(PLANK), all.length - 1];
  // Do fundo só se vê o que o balanço mostra.
  const rows = level === 'mid' ? [0, ...all.slice(Math.min(2, shape.counterLevel))] : [0, shape.counterLevel, strip, top];
  return { stations: kept, rows: [...new Set(rows)], facets: level === 'mid' ? 4 : 2, trimmed: level === 'mid' };
}

/** Escuro por trás de vidraças e portinholas. */
const DIM = '#20262b';

/** Os canhões vistos de longe: o tubo num cone só e, no convés, a carreta numa caixa. */
export function buildFarCannons(ctx: PartContext): void {
  ctx.layout.guns.forEach((gun, i) => {
    const { scale } = gun;
    const frame = cannonFrame(gun);
    const [[breech, r0], [muzzle, r1]] = [BARREL[0], BARREL[BARREL.length - 1]];
    const radius = BARREL_RADIUS * scale;
    ctx.part(barrelPart(i), (b) => b.with(frame, () => b.cylinder(v3(breech * scale, 0, 0), v3(muzzle * scale, 0, 0), r0 * radius, r1 * radius, 5, PAINTS.iron, 'to')));
    if (ctx.config.cannons.style === 'port') return;
    const [back, front] = [CARRIAGE.back * scale, CARRIAGE.front * scale];
    ctx.part(carriagePart(i), (b) => b.with(frame, () => b.box(v3((back + front) / 2, -0.28 * scale, 0), v3(front - back, 0.3 * scale, 2 * CARRIAGE.inner * scale + 0.1), PAINTS.darkWood)));
  });
}

/** Os vãos vistos de longe: pintados na parede, com a moldura das janelas num quadro por trás. */
export function paintOpenings(ctx: PartContext): void {
  const trim = paint('trim', ctx.config.colors.trim, 'trim');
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

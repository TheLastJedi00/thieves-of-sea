import { Matrix4, Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';

/** Onde (s) ficam os turcos das âncoras: na bochecha da proa, à ré das balaustradas do beque. */
const ANCHOR_S = 0.87;
/** Barras do cabrestante, nos navios em que elas cabem armadas. */
const CAPSTAN_BARS = 6;

/** Fainas de fundeio: âncoras penduradas nas bochechas da proa e cabrestante no convés principal. */
export function buildGroundTackle(ctx: PartContext): void {
  for (const side of [1, -1].slice(0, ctx.config.anchors)) buildAnchor(ctx, side);
  buildCapstan(ctx);
}

/**
 * Âncora no turco (viga que sai da borda, na direção da normal do costado). O cepo e os braços
 * ficam paralelos ao costado, que é convexo e se fecha para baixo: assim nada encosta nele.
 */
function buildAnchor(ctx: PartContext, side: number): void {
  const { shape, solid } = ctx;
  const k = ctx.detailScale;
  // Num castelo, o turco atravessa a amurada rente ao convés; sem ele, assenta no alcatrate.
  const y = shape.underCastle(ANCHOR_S) ? shape.deckY(ANCHOR_S) + 0.15 : shape.gunwaleY(ANCHOR_S) + 0.06;
  const edgeY = Math.min(y, shape.gunwaleY(ANCHOR_S));
  const edge = shape.sectionPointAt(ANCHOR_S, edgeY);
  const normal = shape.sideNormal(ANCHOR_S, edgeY);
  // Espaço local: origem na borda do casco, +X para fora, Y para cima e Z ao longo do costado.
  const out = v3(side * normal.x, 0, normal.z);
  const up = v3(0, 1, 0);
  const local = new Matrix4().makeBasis(out, up, new Vector3().crossVectors(out, up)).setPosition(side * edge.x, y, edge.z);

  const reach = 0.25 + 0.2 * k;
  const length = 0.75 + 0.45 * k;
  const ringY = -0.3;
  const crownY = ringY - length;
  const { iron } = PAINTS;
  solid.with(local, () => {
    solid.box(v3((reach + 0.1 - 0.45) / 2, 0, 0), v3(reach + 0.1 + 0.45, 0.13, 0.13), PAINTS.darkWood);
    solid.cylinder(v3(reach, ringY, 0), v3(reach, crownY, 0), 0.035 + 0.01 * k, 0.05 + 0.015 * k, 4, iron);
    solid.box(v3(reach, ringY - 0.1, 0), v3(0.09, 0.11, 0.84 * length), PAINTS.darkWood);
    for (const dir of [1, -1]) {
      const at = (z: number, dy: number) => v3(reach, crownY + dy * length, dir * z * length);
      const [elbow, tip] = [at(0.26, 0.09), at(0.43, 0.32)];
      solid.cylinder(at(0, -0.01), elbow, 0.06 + 0.01 * k, 0.05, 4, iron);
      solid.cylinder(elbow, tip, 0.05, 0.02, 4, iron);
      // Unha: a farpa no plano dos braços e a pata, de través.
      solid.tri(tip, at(0.24, 0.27), at(0.36, 0.14), iron);
      const [a, b] = [at(0.4, 0.27), at(0.27, 0.13)];
      const half = v3(0.08 + 0.03 * k, 0, 0);
      solid.quad(a.clone().sub(half), b.clone().sub(half), b.clone().add(half), a.clone().add(half), iron);
    }
  });
  // Aparelho do turco e a amarra, que entra no casco pelo escovém.
  const world = (x: number, dy: number, z: number) => v3(x, dy, z).applyMatrix4(local);
  for (const dz of [-0.06, 0.06]) ctx.line(world(reach, -0.06, dz), world(reach, ringY, 0));
  const hawseS = ANCHOR_S + 0.03;
  const hawse = shape.sectionPointAt(hawseS, y - 0.9);
  ctx.line(world(reach, ringY, 0), v3(side * hawse.x, y - 0.9, hawse.z));
  ctx.anchor(`anchor_${side > 0 ? 'starboard' : 'port'}`, world(reach, crownY, 0), out);
}

/** Cabrestante: base, tambor cinturado, chapéu e, onde há espaço, as barras armadas na altura do peito. */
function buildCapstan(ctx: PartContext): void {
  const { solid, layout } = ctx;
  const { position, radius, reach, bars } = layout.capstan;
  const at = (y: number) => v3(position.x, position.y + y, position.z);
  const wood = PAINTS.darkWood;
  // A base entra 4 cm no convés, que acompanha o tosado.
  solid.cylinder(at(-0.04), at(0.1), radius * 1.35, radius * 1.35, 8, wood, 'to');
  solid.cylinder(at(0.1), at(0.45), radius, radius * 0.75, 8, PAINTS.mastWood);
  solid.cylinder(at(0.45), at(0.78), radius * 0.75, radius, 8, PAINTS.mastWood);
  solid.cylinder(at(0.78), at(0.98), radius * 1.2, radius * 1.2, 8, wood, true);
  solid.cylinder(at(0.98), at(1.02), radius * 0.6, radius * 0.5, 8, paint('trim', ctx.config.colors.trim), 'to');
  for (let k = 0; bars && k < CAPSTAN_BARS; k++) {
    const angle = (k / CAPSTAN_BARS) * Math.PI * 2;
    const point = (r: number) => at(0.88).add(v3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    solid.cylinder(point(radius), point(reach), 0.04, 0.03, 4, PAINTS.mastWood, 'to');
  }
  ctx.anchor('capstan', position);
}

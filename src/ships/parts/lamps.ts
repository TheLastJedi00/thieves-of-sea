import { Vector3 } from 'three';
import { glowing, v3, type MeshBuilder } from '../../core/mesh-builder';
import { DECALS, decalSize } from '../../textures/surfaces';
import { lampPart } from '../lamps';
import type { LampSpot } from '../layout';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';
import { decalUvs } from './props';

/** Lampião de ferro: fundo, quatro vidraças e chapéu em pirâmide, com o meio das vidraças em `center`. */
function buildLantern(b: MeshBuilder, center: Vector3, large: boolean, trim: string): void {
  const name = large ? 'lampPaneLarge' : 'lampPane';
  const { width, height } = decalSize(DECALS[name]);
  const [w, h] = [width / 2, height / 2];
  const metal = paint('iron', trim);
  const glass = glowing(PAINTS.tackle);
  const at = (x: number, y: number, z: number) => center.clone().add(v3(x, y, z));
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
  const [rim, peak] = [w + 0.03, h + 0.11];
  corners.forEach(([x, z], k) => {
    const [nx, nz] = corners[(k + 1) % 4];
    b.quad(at(x * w, -h, z * w), at(nx * w, -h, nz * w), at(nx * w, h, nz * w), at(x * w, h, z * w), glass, { uvs: decalUvs(name) });
    b.tri(at(x * rim, h, z * rim), at(nx * rim, h, nz * rim), at(0, peak, 0), metal);
  });
  const plate = (y: number, r: number) => b.quad(at(-r, y, -r), at(r, y, -r), at(r, y, r), at(-r, y, r), metal);
  plate(-h - 0.01, rim);
  plate(h - 0.005, rim);
}

/** Todas as luminárias, menos a de popa, que fica com o espelho. Cada uma é uma peça, para acender e se destacar. */
export function buildLamps(ctx: PartContext): void {
  const { trim } = ctx.config.colors;
  ctx.layout.lamps.forEach((spot, i) => {
    if (spot.mount !== 'stern') ctx.part(lampPart(i), (b) => buildLantern(b, spot.position, spot.large, trim));
    buildMount(ctx, spot);
    ctx.anchor(lampPart(i), spot.position);
  });
}

/** O que segura o lampião: gancho no teto, braço no mastro ou poste no convés. */
function buildMount(ctx: PartContext, { mount, position, from, large }: LampSpot): void {
  const { solid } = ctx;
  const top = position.clone().setY(position.y + (large ? 0.26 : 0.23));
  if (mount === 'hanging') solid.cylinder(top, from, 0.015, 0.015, 4, PAINTS.iron);
  if (mount === 'mast') {
    // O braço sai do mastro acima do lampião, com uma escora.
    const root = from.clone().setY(top.y + 0.06);
    const tip = top.clone().setY(root.y);
    solid.cylinder(root, tip.clone().lerp(root, -0.15), 0.025, 0.02, 4, PAINTS.iron, 'to');
    solid.cylinder(tip, top, 0.012, 0.012, 4, PAINTS.iron);
  }
  if (mount === 'post') solid.cylinder(from, position.clone().setY(position.y - 0.16), 0.06, 0.045, 6, PAINTS.darkWood);
}

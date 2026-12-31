import { Matrix4, Vector3 } from 'three';
import { v3, type MeshBuilder } from '../../core/mesh-builder';
import { BARREL, BARREL_RADIUS, CARRIAGE, cannonFrame } from '../cannon-geometry';
import { FRAME_WIDTH, type WallOpening } from '../openings';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';
import { PORT_RED } from './openings';

/** Degraus dos lados da carreta, da culatra para o costado: fim do degrau e altura (fração da altura do eixo). */
const CHEEK_STEPS: readonly (readonly [number, number])[] = [
  [-0.92, 0.45],
  [-0.74, 0.7],
  [CARRIAGE.front, 1],
];
const MUZZLE_DARK = '#1a1a1e';

export const carriagePart = (index: number): string => `carriage_${index}`;
export const barrelPart = (index: number): string => `barrel_${index}`;

/** Quanto a tampa da portinhola fica erguida além da horizontal, para o tubo inclinado não a tocar. */
export const LID_ANGLE = 0.28;

/** Tampa da portinhola, presa acima do vão e aberta para fora. */
function buildPortLid(ctx: PartContext, { center, normal, width, height, depth }: WallOpening): void {
  const { solid } = ctx;
  const side = Math.sign(normal.x);
  const lid = new Matrix4().makeRotationZ(side * LID_ANGLE).setPosition(center.x + side * depth[1], center.y + height / 2 + FRAME_WIDTH, center.z);
  solid.with(lid, () => {
    const reach = side * height;
    const half = width / 2;
    const corner = (x: number, y: number, z: number) => v3(x, y, side * z);
    solid.quad(corner(0, 0.04, half), corner(reach, 0.04, half), corner(reach, 0.04, -half), corner(0, 0.04, -half), PAINTS.hullPlanks);
    solid.quad(corner(0, 0, -half), corner(reach, 0, -half), corner(reach, 0, half), corner(0, 0, half), paint('trim', PORT_RED));
    solid.quad(corner(reach, 0, half), corner(reach, 0, -half), corner(reach, 0.04, -half), corner(reach, 0.04, half), PAINTS.hullPlanks);
    for (const z of [half, -half]) solid.quad(corner(0, 0, z), corner(reach, 0, z), corner(reach, 0.04, z), corner(0, 0.04, z), PAINTS.hullPlanks);
  });
}

/** Canhões nas portinholas e canhoneiras: o tubo e a carreta de cada um são peças móveis. */
export function buildCannons(ctx: PartContext): void {
  const { shape, config, layout } = ctx;
  const { style } = config.cannons;
  const floorAt = (s: number) => (style === 'deck' ? shape.mainDeckY(s) : layout.holdFloorY(s));

  layout.guns.forEach((gun, i) => {
    const { side, hullX, y, z, scale, name } = gun;
    const frame = cannonFrame(gun);
    ctx.part(barrelPart(i), (b) => b.with(frame, () => buildBarrel(b, scale)));
    ctx.part(carriagePart(i), (b) => b.with(frame, () => buildCarriage(b, scale, (dz) => floorAt(shape.sAtZ(z + side * dz, y)) - y)));
    if (style === 'port') buildPortLid(ctx, layout.wallOpenings.find((o) => o.name === `gunport_${name}`)!);
    ctx.anchor(`cannon_${name}`, v3(side * (hullX + 0.45 * scale), y, z), v3(side, 0, 0));
  });
}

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

/** Tubo escalonado ao longo de +X, com a culatra fechada, o botão dela, os munhões e a boca escura. */
function buildBarrel(b: MeshBuilder, scale: number): void {
  const { iron } = PAINTS;
  const radius = BARREL_RADIUS * scale;
  const at = (x: number) => v3(x * scale, 0, 0);
  for (let k = 0; k < BARREL.length - 1; k++) {
    const [[x0, r0], [x1, r1]] = [BARREL[k], BARREL[k + 1]];
    b.cylinder(at(x0), at(x1), r0 * radius, r1 * radius, 8, iron, k === 0 && 'from');
  }
  const [breech] = BARREL[0];
  b.cylinder(at(breech - 0.1), at(breech), 0.4 * radius, 0.3 * radius, 4, iron, 'from');
  // Boca: o anel da frente e o escuro da alma dentro dele.
  const [muzzle, lip] = BARREL[BARREL.length - 1];
  b.cylinder(at(muzzle), at(muzzle - 0.01), lip * radius, 0.6 * radius, 8, iron);
  const bore = Array.from({ length: 8 }, (_, k) => {
    const angle = (-k / 8) * Math.PI * 2;
    return at(muzzle - 0.01).add(v3(0, Math.sin(angle) * 0.6 * radius, Math.cos(angle) * 0.6 * radius));
  });
  b.polygon(bore, paint('iron', MUZZLE_DARK));
}

/**
 * Carreta naval: dois lados em degraus que abraçam o tubo, o leito baixo entre eles, para a culatra
 * descer, e quatro rodas maciças no piso, dado por `floorAt` a `dz` metros do eixo do canhão.
 */
function buildCarriage(b: MeshBuilder, scale: number, floorAt: (dz: number) => number): void {
  const wood = PAINTS.darkWood;
  const wheel = 0.12;
  const bottom = floorAt(0) + wheel;
  const inner = CARRIAGE.inner * scale;
  const outer = inner + CARRIAGE.cheek;
  const back = CARRIAGE.back * scale;
  const topOf = (fraction: number) => bottom * (1 - fraction);
  for (const side of [1, -1]) {
    // Do lado de -Z a ordem dos cantos inverte, para a face continuar voltada para fora.
    const quad = (a: Vector3, c: Vector3, d: Vector3, e: Vector3) => (side > 0 ? b.quad(a, c, d, e, wood) : b.quad(e, d, c, a, wood));
    const [zi, zo] = [side * inner, side * outer];
    let x0 = back;
    let below = bottom;
    for (const [end, fraction] of CHEEK_STEPS) {
      const x1 = end * scale;
      const y = topOf(fraction);
      quad(v3(x0, bottom, zo), v3(x1, bottom, zo), v3(x1, y, zo), v3(x0, y, zo));
      quad(v3(x0, y, zo), v3(x1, y, zo), v3(x1, y, zi), v3(x0, y, zi));
      quad(v3(x0, below, zi), v3(x0, below, zo), v3(x0, y, zo), v3(x0, y, zi));
      x0 = x1;
      below = y;
    }
    quad(v3(x0, bottom, zo), v3(x0, bottom, zi), v3(x0, below, zi), v3(x0, below, zo));
    for (const x of [back + 0.16 * scale, x0 - 0.16 * scale]) {
      const y = floorAt(side * (outer + 0.04)) + wheel;
      b.cylinder(v3(x, y, zo), v3(x, y, zo + side * CARRIAGE.wheel), wheel, wheel, 6, wood, 'to');
    }
  }
  // Leito, à altura dos eixos das rodas, e a travessa de trás.
  const bed = bottom - 0.03;
  const front = CARRIAGE.front * scale;
  b.quad(v3(back, bed, inner), v3(front, bed, inner), v3(front, bed, -inner), v3(back, bed, -inner), wood);
}

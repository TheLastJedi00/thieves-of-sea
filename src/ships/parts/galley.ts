import { Matrix4, Plane, Vector3 } from 'three';
import { glowing, v3, type MeshBuilder, type Paint } from '../../core/mesh-builder';
import type { CutVolume } from '../../core/cut';
import { MEATS, type ChestKind, type MeatKind } from '../../items/items';
import { STOVE_MOUTH } from '../../textures/atlas-art';
import { FIRE_FRAMES } from '../../textures/items-art';
import { DECALS, TEXELS_PER_METER } from '../../textures/surfaces';
import { buildItem, buildPan } from '../item-models';
import { PROP_SIZE, type PropSpot, type ShipLayout } from '../layout';
import { turnAbout } from '../part-poses';
import { PAINTS, paint } from '../paints';
import type { PartContext } from './context';
import { decalPaint, propBox } from './props';

/** Fogão aberto, panela e baús com tampa: a cozinha e a munição do porão. */

export const FIRE_PART = 'fire';
export const PAN_PART = 'pan';
export const roastPart = (kind: MeatKind): string => `roast_${kind}`;
export const lidPart = (chest: ChestKind, index: number): string => `lid_${chest}_${index}`;

export const CHEST_OF: Partial<Record<PropSpot['kind'], ChestKind>> = { chest: 'food', ammo: 'ammo' };
/** Baús de cada tipo, na ordem dos postos. */
export const chestsOf = (layout: ShipLayout, chest: ChestKind): PropSpot[] => layout.holdProps.filter(({ kind }) => CHEST_OF[kind] === chest);

const STOVE_BASE = 0.31;
const STOVE_BODY = { x: 0.6, y: 0.625, z: 0.75 };
/** Profundidade da fornalha e onde ficam o fogo e a panela, medidos da frente. */
const FIREBOX = 0.42;
const FIRE_AT = 0.4;
/** O pé das chamas fica à frente do topo: o jogador olha para o fogão de cima. */
const FIRE_FRONT = 0.03;
const PAN_AT = 0.07;
const PAN_HEIGHT = 0.075;
/** Quanto a panela sai para receber a carne. */
const PAN_OUT = 0.24;
const SOOT = '#3d3431';

const px = (pixels: number): number => pixels / TEXELS_PER_METER;
const MOUTH = { half: px(STOVE_MOUTH.w) / 2, bottom: px(STOVE_MOUTH.y), top: px(STOVE_MOUTH.y + STOVE_MOUTH.h), arch: px(STOVE_MOUTH.arch) };

/** Leva a frente do fogão (+X para fora, Y do piso do corpo) ao espaço do navio. */
export function stoveFrame({ position, side }: PropSpot): Matrix4 {
  const front = PROP_SIZE.stove.x / 2 - (PROP_SIZE.stove.x - STOVE_BODY.x);
  return new Matrix4().makeRotationY(side > 0 ? Math.PI : 0).setPosition(position.x - side * front, position.y + STOVE_BASE, position.z);
}

/** Vão da boca, em arco. */
function mouthVolume(frame: Matrix4): CutVolume {
  const spring = MOUTH.top - MOUTH.arch;
  const outline = [v3(0, MOUTH.bottom, -MOUTH.half), v3(0, MOUTH.bottom, MOUTH.half)];
  for (let i = 0; i <= 6; i++) outline.push(v3(0, spring + Math.sin((i / 6) * Math.PI) * MOUTH.arch, Math.cos((i / 6) * Math.PI) * MOUTH.half));
  const planes = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    // Contorno anti-horário visto de -X: a normal para fora é a aresta girada no plano.
    const edge = b.clone().sub(a);
    return new Plane().setFromNormalAndCoplanarPoint(v3(0, -edge.z, edge.y).normalize(), a);
  });
  planes.push(new Plane(v3(1, 0, 0), -0.05), new Plane(v3(-1, 0, 0), -0.05));
  return planes.map((plane) => plane.applyMatrix4(frame));
}

/** Quad voltado para `toward`. */
function facing(b: MeshBuilder, corners: [Vector3, Vector3, Vector3, Vector3], toward: Vector3, paint: Paint): void {
  const n = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0]));
  if (n.dot(toward) < 0) corners.reverse();
  b.quad(...corners, paint);
}

export function buildStove(ctx: PartContext, spot: PropSpot): void {
  const { solid, config } = ctx;
  const { position, side } = spot;
  const out = v3(-side, 0, 0);
  const size = PROP_SIZE.stove;
  propBox(solid, position, { x: size.x, y: STOVE_BASE, z: size.z }, { top: PAINTS.iron, front: 'stoveBase', sides: PAINTS.darkWood, back: null }, out);
  const frame = stoveFrame(spot);
  const top = position.clone().setY(position.y + STOVE_BASE).addScaledVector(out, -(size.x - STOVE_BODY.x) / 2);
  solid.cutting([mouthVolume(frame)], () => propBox(solid, top, STOVE_BODY, { top: PAINTS.iron, front: 'stoveFront', sides: paint('iron', config.colors.trim, 'trim'), back: null }, out));

  const soot = paint('iron', SOOT);
  const { half, bottom, top: high } = MOUTH;
  solid.with(frame, () => {
    const [near, far] = [-0.001, -FIREBOX];
    const p = (x: number, y: number, z: number) => v3(x, y, z);
    facing(solid, [p(far, bottom, -half), p(far, bottom, half), p(far, high, half), p(far, high, -half)], v3(1, 0, 0), soot);
    for (const y of [bottom, high]) facing(solid, [p(near, y, -half), p(near, y, half), p(far, y, half), p(far, y, -half)], v3(0, y === bottom ? 1 : -1, 0), soot);
    for (const s of [1, -1]) facing(solid, [p(near, bottom, s * half), p(far, bottom, s * half), p(far, high, s * half), p(near, high, s * half)], v3(0, 0, -s), soot);
  });

  ctx.part(FIRE_PART, (b) =>
    b.with(frame, () => {
      const { x, y } = DECALS.fire;
      const [u0, v0, u1, v1] = [px(x + 3), px(y), px(x + 3) + 2 * half, px(y) + high - bottom];
      b.quad(v3(-FIRE_FRONT, bottom + 0.005, half), v3(-FIRE_FRONT, bottom + 0.005, -half), v3(-FIRE_AT, high, -half), v3(-FIRE_AT, high, half), glowing(decalPaint('fire')), { uvs: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    }),
  );
  const pan = frame.clone().multiply(new Matrix4().makeTranslation(-PAN_AT, bottom + PAN_HEIGHT, 0));
  ctx.part(PAN_PART, (b) => b.with(pan, () => buildPan(b)));
  const roast = pan.clone().multiply(new Matrix4().makeRotationY(Math.PI / 2)).multiply(new Matrix4().makeTranslation(0, 0.06, 0)).multiply(new Matrix4().makeScale(0.72, 0.72, 0.72));
  for (const kind of MEATS) ctx.part(roastPart(kind), (b) => b.with(roast, () => buildItem(b, kind)));
}

/** Lugar da panela na frente do fogão, para mirar e soltar vapor. */
export const panSpot = (spot: PropSpot): Vector3 => v3(-PAN_AT, MOUTH.bottom + PAN_HEIGHT + 0.06, 0).applyMatrix4(stoveFrame(spot));

/** A panela sai e volta enquanto `u` vai de 0 a 1. */
export const panPose = ({ side }: PropSpot, u: number): Matrix4 => new Matrix4().makeTranslation(-side * PAN_OUT * Math.sin(Math.PI * Math.min(Math.max(u, 0), 1)), 0, 0);

/** Quanto a textura do fogo corre no instante `t`. */
export const fireSlide = (t: number): number => (((Math.floor(t * 7) % FIRE_FRAMES) + FIRE_FRAMES) % FIRE_FRAMES) * px(DECALS.fire.h / FIRE_FRAMES);

const LID = 0.045;
/** Baú de comida ou caixa de munição: corpo aberto, o conteúdo à mostra e a tampa numa peça móvel. */
export function buildChest(ctx: PartContext, spot: PropSpot, index: number): void {
  const { solid } = ctx;
  const chest = CHEST_OF[spot.kind]!;
  const size = PROP_SIZE[spot.kind];
  const { position, side } = spot;
  const out = v3(-side, 0, 0);
  const body = { ...size, y: size.y - LID };
  const [front, content] = chest === 'food' ? (['chestFront', 'foodTop'] as const) : (['ammoSide', 'ammoTop'] as const);
  // O conteúdo é o próprio tampo, rebaixado; as paredes sobem até a tampa.
  propBox(solid, position, { ...size, y: body.y - 0.07 }, { top: content, front: null, sides: null }, out);
  propBox(solid, position, body, { top: null, front, sides: PAINTS.darkWood }, out);
  ctx.part(lidPart(chest, index), (b) => {
    const base = position.clone().setY(position.y + body.y);
    propBox(b, base, { x: size.x + 0.02, y: LID, z: size.z + 0.02 }, { top: PAINTS.darkWood, front: PAINTS.darkWood, sides: PAINTS.darkWood }, out);
    const [hx, hz] = [size.x / 2 + 0.01, size.z / 2 + 0.01];
    b.quad(base.clone().add(v3(-hx, 0, -hz)), base.clone().add(v3(hx, 0, -hz)), base.clone().add(v3(hx, 0, hz)), base.clone().add(v3(-hx, 0, hz)), PAINTS.darkWood);
    // Duas cintas de ferro de um lado ao outro.
    for (const z of [-0.6, 0.6]) {
      const at = z * hz;
      const y = LID + 0.004;
      b.quad(base.clone().add(v3(-hx, y, at + 0.03)), base.clone().add(v3(hx, y, at + 0.03)), base.clone().add(v3(hx, y, at - 0.03)), base.clone().add(v3(-hx, y, at - 0.03)), PAINTS.iron);
    }
  });
}

/** Tampa erguida de 0 a 1, com a dobradiça junto à parede. */
export const lidPose = (spot: PropSpot, open: number): Matrix4 =>
  turnAbout({ x: spot.position.x + (spot.side * PROP_SIZE[spot.kind].x) / 2, y: spot.position.y + PROP_SIZE[spot.kind].y - LID, z: spot.position.z }, 'z', -spot.side * open * 1.25);

import { Color, Vector3 } from 'three';
import { MeshBuilder, v3, type Paint, type UV } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER, surfaceLayer, type DecalName } from '../../textures/surfaces';
import { PROP_SIZE, type PropSpot } from '../layout';
import { PAINTS, paint } from '../paints';

/** Tinta dos interiores: mais escura, para sugerir a sombra sem luzes novas. */
export const INTERIOR_TINT = '#a8a8a8';
/** Tinta dos objetos dos interiores (um pouco mais claros que as paredes, para se destacarem). */
const PROP_TINT = new Color('#c8c8c8');

/** Uma face de objeto: pintura com UV pelo plano, ou um decalque esticado exatamente na face. */
type Face = Paint | DecalName;

const decalPaint = (name: DecalName): Paint => ({ layer: surfaceLayer(DECALS[name].surface), tint: PROP_TINT });

/** Cantos da UV (em metros) de um decalque: inferior esquerdo, inferior direito, superior direito, superior esquerdo. */
export function decalUvs(name: DecalName): UV[] {
  const d = DECALS[name];
  const u0 = d.x / TEXELS_PER_METER;
  const v0 = d.y / TEXELS_PER_METER;
  const u1 = (d.x + d.w) / TEXELS_PER_METER;
  const v1 = (d.y + d.h) / TEXELS_PER_METER;
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}

/** Quad com uma face: decalque (UV do recorte) ou pintura (UV pelo plano). Cantos em ordem anti-horária vista de fora. */
function faceQuad(b: MeshBuilder, corners: Vector3[], face: Face): void {
  const [a, c, d, e] = corners;
  if (typeof face === 'string') b.quad(a, c, d, e, decalPaint(face), { uvs: decalUvs(face) });
  else b.quad(a, c, d, e, face);
}

/**
 * Caixa sem a face de baixo (apoiada no piso), com o centro da base em `base`. `front` é a
 * face voltada para `facing` (±X ou ±Z); `sides` são as outras três faces verticais.
 */
export function propBox(
  b: MeshBuilder,
  base: Vector3,
  size: { x: number; y: number; z: number },
  faces: { top: Face; front: Face; sides: Face },
  facing: Vector3,
): void {
  const hx = size.x / 2;
  const hz = size.z / 2;
  const y0 = base.y;
  const y1 = base.y + size.y;
  const p = (sx: number, y: number, sz: number) => v3(base.x + sx * hx, y, base.z + sz * hz);
  // Faces verticais: [direção para fora, cantos (de fora: esquerda-baixo, direita-baixo, direita-cima, esquerda-cima)].
  const walls: [Vector3, Vector3[]][] = [
    [v3(0, 0, 1), [p(-1, y0, 1), p(1, y0, 1), p(1, y1, 1), p(-1, y1, 1)]],
    [v3(0, 0, -1), [p(1, y0, -1), p(-1, y0, -1), p(-1, y1, -1), p(1, y1, -1)]],
    [v3(1, 0, 0), [p(1, y0, 1), p(1, y0, -1), p(1, y1, -1), p(1, y1, 1)]],
    [v3(-1, 0, 0), [p(-1, y0, -1), p(-1, y0, 1), p(-1, y1, 1), p(-1, y1, -1)]],
  ];
  for (const [out, corners] of walls) faceQuad(b, corners, out.dot(facing) > 0.5 ? faces.front : faces.sides);
  faceQuad(b, [p(-1, y1, 1), p(1, y1, 1), p(1, y1, -1), p(-1, y1, -1)], faces.top);
}

/** Barril de 6 aduelas: cilindro sem tampa de baixo, com a lateral e a tampa recortadas do atlas. */
function barrel(b: MeshBuilder, base: Vector3): void {
  const { x: width, y: height } = PROP_SIZE.barrel;
  const r = width / 2;
  const sides = 6;
  b.cylinder(base, base.clone().setY(base.y + height), r, r, sides, decalPaint('barrelSide'));
  const [[u0, v0], , [u1, v1]] = decalUvs('barrelTop');
  const uc = (u0 + u1) / 2;
  const vc = (v0 + v1) / 2;
  const ring = Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * Math.PI * 2;
    return { p: v3(base.x + Math.cos(a) * r, base.y + height, base.z + Math.sin(a) * r), uv: [uc + Math.cos(a) * r, vc - Math.sin(a) * r] as UV };
  });
  for (let k = 1; k < sides - 1; k++) {
    const [a, c, d] = [ring[0], ring[k + 1], ring[k]];
    b.tri(a.p, c.p, d.p, decalPaint('barrelTop'), { uvs: [a.uv, c.uv, d.uv] });
  }
}

/** Beliche: dois estrados com a cama no topo, presos a quatro pés. */
function buildBunk(b: MeshBuilder, base: Vector3): void {
  const { x, y, z } = PROP_SIZE.bunk;
  const wood = paint('darkWood', PROP_TINT);
  const slab = 0.2;
  for (const top of [0.45, y - 0.1]) {
    propBox(b, base.clone().setY(base.y + top - slab), { x, y: slab, z }, { top: 'bunkTop', front: wood, sides: wood }, v3(1, 0, 0));
    // O estrado visto de baixo.
    const under = base.y + top - slab;
    b.quad(v3(base.x - x / 2, under, base.z - z / 2), v3(base.x + x / 2, under, base.z - z / 2), v3(base.x + x / 2, under, base.z + z / 2), v3(base.x - x / 2, under, base.z + z / 2), wood);
  }
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const foot = v3(base.x + sx * (x / 2 - 0.04), base.y, base.z + sz * (z / 2 - 0.04));
    b.cylinder(foot, foot.clone().setY(base.y + y), 0.045, 0.045, 4, wood, 'to');
  }
}

/** Constrói um objeto de interior na posição do layout, de frente para o meio do cômodo. */
export function buildProp(b: MeshBuilder, spot: PropSpot, trimColor: string): void {
  const { kind, position, side } = spot;
  const size = PROP_SIZE[kind];
  const facing = side === 0 ? v3(0, 0, 1) : v3(-side, 0, 0);
  const wood = paint('darkWood', PROP_TINT);
  // Objetos encostados na parede têm a largura em x; a face da frente olha para o meio.
  switch (kind) {
    case 'barrel':
      barrel(b, position);
      return;
    case 'crate':
      propBox(b, position, size, { top: 'crate', front: 'crate', sides: 'crate' }, facing);
      return;
    case 'ammo':
      propBox(b, position, size, { top: 'ammoTop', front: 'ammoSide', sides: wood }, facing);
      return;
    case 'chest':
    case 'captainChest':
      propBox(b, position, size, { top: wood, front: 'chestFront', sides: wood }, facing);
      return;
    case 'planks':
      // Tábuas soltas: o próprio piso de tábuas, correndo ao longo da pilha.
      propBox(b, position, size, { top: paint('deck', PROP_TINT), front: wood, sides: wood }, facing);
      return;
    case 'mapTable':
      propBox(b, position, size, { top: 'mapTop', front: wood, sides: wood }, facing);
      return;
    case 'shelf':
      propBox(b, position, size, { top: wood, front: 'shelf', sides: wood }, facing);
      return;
    case 'desk':
      propBox(b, position, size, { top: 'deskTop', front: wood, sides: wood }, facing);
      return;
    case 'bed':
      propBox(b, position, size, { top: 'bunkTop', front: wood, sides: wood }, facing);
      return;
    case 'bunk':
      buildBunk(b, position);
      return;
    case 'stove': {
      // Base de tijolos e fogão de ferro por cima, recuado para a parede; chaminé à parte.
      const baseSize = { x: size.x, y: 0.31, z: size.z };
      propBox(b, position, baseSize, { top: paint('iron', PROP_TINT), front: 'stoveBase', sides: paint('darkWood', PROP_TINT) }, facing);
      const body = { x: 0.6, y: 0.625, z: 0.75 };
      const top = position.clone().setY(position.y + baseSize.y).addScaledVector(facing, -(size.x - body.x) / 2);
      propBox(b, top, body, { top: PAINTS.iron, front: 'stoveFront', sides: paint('iron', trimColor) }, facing);
      return;
    }
  }
}

/** Chaminé do fogão: do topo do fogão até acima do convés de cima. */
export function buildChimney(b: MeshBuilder, spot: PropSpot, deckY: number): void {
  const size = PROP_SIZE.stove;
  const facing = v3(-spot.side, 0, 0);
  const foot = spot.position.clone().addScaledVector(facing, -(size.x - 0.6) / 2).setY(spot.position.y + size.y);
  b.cylinder(foot, foot.clone().setY(deckY + 0.7), 0.1, 0.09, 4, PAINTS.iron, true);
}

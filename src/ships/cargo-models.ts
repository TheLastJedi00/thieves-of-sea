import { Vector3, type BufferGeometry } from 'three';
import { MeshBuilder, SURFACE_AO_ATTRIBUTE, v3, type UV } from '../core/mesh-builder';
import { decalPaint, decalUvs, propBox } from './parts/props';
import { paint, PAINTS } from './paints';
import { TREASURE_HULLS, TREASURE_MODELS } from './treasure-models';

/** Triângulos de um volume de perto, e da caixa simples que ele é de longe. */
export const NEAR_TRIANGLES = 150;
export const FAR_TRIANGLES = 12;
export type CargoDetail = 'near' | 'far';

interface CargoModel {
  near(b: MeshBuilder): void;
  far(b: MeshBuilder): void;
}

const SEA_GREEN = paint('deck', '#5f9088');
/** Os modelos, com o centro da base na origem. */
const MODELS: Readonly<Record<string, CargoModel>> = {
  crate: { near: (b) => crate(b), far: plainCrate },
  // O das entregas: tábuas escuras com ripas claras e o lacre de cera, que se reconhecem de longe.
  contract: { near: sealedCrate, far: (b) => propBox(b, v3(0, 0, 0), CRATE, { top: SEA_GREEN, front: SEA_GREEN, sides: SEA_GREEN }, v3(0, 0, 1)) },
  ...Object.fromEntries(Object.entries(TREASURE_MODELS).map(([kind, near]) => {
    const [x, y, z, skin] = TREASURE_HULLS[kind as keyof typeof TREASURE_HULLS];
    return [kind, { near, far: (b: MeshBuilder) => propBox(b, v3(0, 0, 0), { x, y, z }, { top: skin, front: skin, sides: skin }, v3(0, 0, 1)) }];
  })),
};

const CRATE = { x: 0.64, y: 0.56, z: 0.64 } as const;
/** Largura das ripas da moldura, e quanto as tábuas ficam para dentro delas. */
const BATTEN = 0.075;
const INSET = 0.03;

const known = new Map<string, BufferGeometry>();

/** A malha de um volume, feita uma vez só. Tipo desconhecido se vê como um caixote. */
export function cargoGeometry(kind: string, detail: CargoDetail): BufferGeometry {
  const name = kind in MODELS ? kind : 'crate';
  const key = `${name}/${detail}`;
  let geometry = known.get(key);
  if (!geometry) {
    const b = new MeshBuilder();
    MODELS[name][detail](b);
    known.set(key, (geometry = grounded(b.toGeometry())));
  }
  return geometry;
}

/** Põe o meio da base na origem e escurece o pé do volume: sem sombra própria, é o que o assenta no chão. */
function grounded(geometry: BufferGeometry): BufferGeometry {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  geometry.translate(-(min.x + max.x) / 2, 0, -(min.z + max.z) / 2);
  const [position, ao] = [geometry.getAttribute('position'), geometry.getAttribute(SURFACE_AO_ATTRIBUTE)];
  for (let i = 0; i < position.count; i++) ao.setX(i, Math.min(0.55 + position.getY(i) * 1.6, 1));
  return geometry;
}

/** Caixote de tábuas com moldura de ripas, uma travessa em cada lado e duas alças de corda. */
function crate(b: MeshBuilder, planks = paint('deck', '#d9b98c'), wood = paint('trim', '#a87a48')): void {
  const [hx, hz, top] = [CRATE.x / 2, CRATE.z / 2, CRATE.y];
  /** Face de um lado do caixote: `u` ao longo dela, para a direita de quem a olha de fora, e `out` para fora. */
  const sides = [[v3(1, 0, 0), v3(0, 0, 1), hx, hz], [v3(-1, 0, 0), v3(0, 0, -1), hx, hz], [v3(0, 0, -1), v3(1, 0, 0), hz, hx], [v3(0, 0, 1), v3(-1, 0, 0), hz, hx]] as const;
  for (const [u, out, half, away] of sides) {
    const at = (x: number, y: number, depth = 0): Vector3 => v3(0, y, 0).addScaledVector(u, x).addScaledVector(out, away - depth);
    const [inner, low, high] = [half - BATTEN, BATTEN, top - BATTEN];
    b.quad(at(-inner, low, INSET), at(inner, low, INSET), at(inner, high, INSET), at(-inner, high, INSET), planks);
    // Ripas de cima e de baixo, de quina a quina, e as de pé entre elas, com a quina de dentro.
    b.quad(at(-half, high), at(half, high), at(half, top), at(-half, top), wood);
    b.quad(at(-inner, high), at(-inner, high, INSET), at(inner, high, INSET), at(inner, high), wood);
    b.quad(at(-half, 0), at(half, 0), at(half, low), at(-half, low), wood);
    b.quad(at(-inner, low), at(inner, low), at(inner, low, INSET), at(-inner, low, INSET), wood);
    for (const side of [1, -1]) {
      const [a, c] = side > 0 ? [inner, half] : [-half, -inner];
      // O veio corre ao longo da ripa, e não de través.
      const upright = (width: number): UV[] => [[0, 0], [0, width], [high - low, width], [high - low, 0]];
      b.quad(at(a, low), at(c, low), at(c, high), at(a, high), wood, { uvs: upright(BATTEN) });
      const [near, far] = side > 0 ? [INSET, 0] : [0, INSET];
      b.quad(at(side * inner, low, near), at(side * inner, low, far), at(side * inner, high, far), at(side * inner, high, near), wood, { uvs: upright(INSET) });
    }
    // Travessa, de um canto ao outro das tábuas.
    const lean = new Vector3(high - low, -2 * inner, 0).normalize().multiplyScalar(BATTEN / 2);
    const proud = INSET - 0.015;
    const [x0, y0, x1, y1] = [-inner + Math.abs(lean.x) * 0.9, low + Math.abs(lean.y) * 0.9, inner - Math.abs(lean.x) * 0.9, high - Math.abs(lean.y) * 0.9];
    const length = Math.hypot(x1 - x0, y1 - y0);
    b.quad(at(x0 + lean.x, y0 + lean.y, proud), at(x1 + lean.x, y1 + lean.y, proud), at(x1 - lean.x, y1 - lean.y, proud), at(x0 - lean.x, y0 - lean.y, proud), wood, { uvs: [[0, 0], [length, 0], [length, BATTEN], [0, BATTEN]] });
  }
  // Tampa e fundo: o fundo se vê nas ondas e nos braços.
  b.quad(v3(-hx, top, hz), v3(hx, top, hz), v3(hx, top, -hz), v3(-hx, top, -hz), planks);
  b.quad(v3(-hx, 0, -hz), v3(hx, 0, -hz), v3(hx, 0, hz), v3(-hx, 0, hz), PAINTS.darkWood);
  // Duas ripas atravessam a tampa.
  for (const z of [-0.17, 0.17]) {
    const [y, w] = [top + 0.025, BATTEN / 2];
    b.quad(v3(-hx, y, z + w), v3(hx, y, z + w), v3(hx, y, z - w), v3(-hx, y, z - w), wood);
    for (const s of [1, -1]) b.quad(v3(-s * hx, top, z + s * w), v3(s * hx, top, z + s * w), v3(s * hx, y, z + s * w), v3(-s * hx, y, z + s * w), wood);
  }
  for (const side of [1, -1]) {
    const [a, c, d] = [v3(side * (hx - 0.005), 0.44, -0.12), v3(side * (hx + 0.012), 0.36, 0), v3(side * (hx - 0.005), 0.44, 0.12)];
    rope(b, a, c, side);
    rope(b, c, d, side);
  }
}

/** O caixote da Feitoria: o mesmo, em verde-mar, com o lacre de cera na tampa. */
function sealedCrate(b: MeshBuilder): void {
  crate(b, SEA_GREEN, paint('trim', '#e2c890'));
  const [y, r, sides] = [CRATE.y + 0.032, 0.07, 6];
  const rim = Array.from({ length: sides }, (_, k) => v3(Math.cos((k * Math.PI * 2) / sides) * r, y, -Math.sin((k * Math.PI * 2) / sides) * r));
  b.polygon(rim, paint('trim', '#b02a24'));
}

/** Trecho de corda de três lados, com uma quina virada para fora: `out` é o lado do caixote. */
function rope(b: MeshBuilder, from: Vector3, to: Vector3, out: number): void {
  const [[u0, v0]] = decalUvs('rope');
  const axis = to.clone().sub(from).normalize();
  const side = new Vector3().crossVectors(axis, v3(0, 1, 0)).normalize();
  if (side.x * out < 0) side.negate();
  const up = new Vector3().crossVectors(side, axis);
  const r = 0.016;
  const ring = [0, 1, 2, 3].map((k) => side.clone().multiplyScalar(Math.cos((k * Math.PI * 2) / 3) * r).addScaledVector(up, Math.sin((k * Math.PI * 2) / 3) * r));
  const [length, width] = [from.distanceTo(to), r * Math.sqrt(3)];
  for (let k = 0; k < 3; k++) {
    const [p, q] = [ring[k], ring[k + 1]];
    b.quad(from.clone().add(p), to.clone().add(p), to.clone().add(q), from.clone().add(q), decalPaint('rope'), { uvs: [[u0 + k * width, v0], [u0 + k * width, v0 + length], [u0 + (k + 1) * width, v0 + length], [u0 + (k + 1) * width, v0]] });
  }
}

/** O mesmo caixote ao longe: uma caixa com o desenho dele. */
function plainCrate(b: MeshBuilder): void {
  propBox(b, v3(0, 0, 0), CRATE, { top: 'crate', front: 'crate', sides: 'crate' }, v3(0, 0, 1));
}

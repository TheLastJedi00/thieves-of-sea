import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../../core/mesh-builder';
import type { Outpost, OutpostPiece } from '../../outposts/outposts';
import { blocksOf, type Part } from '../../outposts/parts';
import type { Work } from '../../world/work-queue';
import { VertexTable, type PackedMesh } from '../pieces/packed-mesh';
import type { Lod } from './brush';
import { drawPart } from './kit-mesh';
import { LOOKS, OUTPOST_CODE } from './looks';
import { skyUnder } from './shelter';

/** Como o vértice se mexe: nada, roda do moinho, bandeira (gira com o vento) e pano pendurado. */
export const MOTIONS = { still: 0, spin: 1, flag: 2, hang: 3 } as const;
export type Motion = keyof typeof MOTIONS;

/** Triângulos de um posto, no máximo: a silhueta, o nível Baixo e os outros dois. Cabem nos 6.500, 9.500 e 12.500 da spec. */
export const OUTPOST_BUDGET: readonly [number, number, number] = [1_500, 6_500, 9_500];
/** Até que altura, em metros, uma peça aparece pela transparência da água. */
const WET_TOP = 0.6;

export interface OutpostMesh extends Omit<PackedMesh, 'levels'> {
  readonly index: Uint32Array;
  /** Os triângulos que entram na água. */
  readonly wet: Uint32Array;
}

/** A origem da malha, no mundo: perto de todas as construções, para as posições caberem em 16 bits. */
export const originOf = ({ harbor: { plaza, quay } }: Outpost): Vector3 => new Vector3(Math.round((plaza.x + quay.x) / 2), 0, Math.round((plaza.z + quay.z) / 2));

/** A malha de uma parte, por tipo de movimento, no espaço da construção. */
export function partGeometry(piece: OutpostPiece, part: Part, lod: Lod): [Motion, BufferGeometry][] {
  const [b, spinning, flying] = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
  drawPart({ b, spinning, flying, look: LOOKS[piece.building.region], lod }, part);
  return ([['still', b], ['spin', spinning], ['flag', flying]] as const).flatMap(([motion, builder]): [Motion, BufferGeometry][] => (builder.triangleCount > 0 ? [[motion, builder.toGeometry()]] : []));
}

const [point, normal, facing] = [new Vector3(), new Vector3(), new Vector3()];
/** Vértices por fatia. */
const SLICE = 48;
const CLOTH = 3;

/**
 * Monta e empacota o posto inteiro, aos poucos. `average` dá a cor média de cada superfície: com ela, a cor vai toda no
 * vértice, e a silhueta não precisa de textura.
 */
export function* packOutpost(post: Outpost, lod: Lod, average?: (code: number) => readonly number[]): Work<OutpostMesh> {
  const origin = originOf(post);
  const rows = new VertexTable();
  const [index, wet]: [number[], number[]] = [[], []];
  let count = 0;
  for (const piece of post.pieces) {
    const { parts } = piece.building;
    const world = new Matrix4().makeRotationY(-piece.heading).setPosition(piece.x - origin.x, piece.y, piece.z - origin.z);
    const solids = parts.map(blocksOf);
    for (const [which, part] of parts.entries()) {
      // A própria parte não se tapa: o telhado e o marco são desenhados por dentro e por fora das caixas.
      const around = solids.flatMap((blocks, k) => (k === which ? [] : blocks));
      for (const [motion, geometry] of partGeometry(piece, part, lod)) {
        const [positions, normals, colors, uvs, layers] = ['position', 'normal', 'color', SURFACE_UV_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE].map((name) => geometry.getAttribute(name).array);
        const known = new Map<string, readonly [number, number]>();
        const skyAt = (): readonly [number, number] => {
          const key = `${Math.round(20 * point.x)},${Math.round(20 * point.y)},${Math.round(20 * point.z)},${Math.round(4 * normal.x)},${Math.round(4 * normal.y)},${Math.round(4 * normal.z)}`;
          let sky = known.get(key);
          if (!sky) known.set(key, (sky = [1, -1].map((side) => Math.round(255 * skyUnder(around, point, facing.copy(normal).multiplyScalar(side)))) as [number, number]));
          return sky;
        };
        let shift = [0, 0];
        for (let i = 0; i < layers.length; i++) {
          if (++count % SLICE === 0) yield;
          const code = layers[i];
          const cloth = code < OUTPOST_CODE && code >> 5 === CLOTH;
          if (i % 3 === 0) shift = cloth || average ? [0, 0] : [0, 1].map((k) => 2 * Math.floor(Math.min(uvs[2 * i + k], uvs[2 * i + 2 + k], uvs[2 * i + 4 + k]) / 2));
          point.fromArray(positions, 3 * i);
          normal.fromArray(normals, 3 * i);
          const sky = skyAt();
          const tone = average?.(code);
          const tint = [0, 1, 2].map((k) => colors[3 * i + k] * (tone?.[k] ?? 1));
          point.applyMatrix4(world);
          normal.transformDirection(world);
          const kind = MOTIONS[motion === 'still' && cloth ? 'hang' : motion];
          index.push(rows.add(point.toArray(), normal.toArray(), tint, kind / 255, average && !cloth ? [0, 0] : [uvs[2 * i] - shift[0], uvs[2 * i + 1] - shift[1]], [code, ...sky]));
          if (i % 3 === 2 && Math.min(positions[3 * i + 1], positions[3 * i - 2], positions[3 * i - 5]) + piece.y < WET_TOP) wet.push(...index.slice(-3));
        }
        geometry.dispose();
      }
    }
  }
  yield;
  return { ...rows.split(), index: Uint32Array.from(index), wet: Uint32Array.from(wet), low: rows.low, high: rows.high };
}

/** As malhas prontas para a placa de vídeo: a inteira e a que se vê pela água, com os mesmos vértices. */
export function geometriesOf({ vertices, position, normal: normals, tint, uv, look, index, wet }: OutpostMesh): readonly [BufferGeometry, BufferGeometry] {
  const shared = {
    position: new BufferAttribute(position, 4),
    normal: new BufferAttribute(normals, 4, true),
    pieceTint: new BufferAttribute(tint, 4, true),
    pieceUv: new BufferAttribute(uv, 2),
    pieceLook: new BufferAttribute(look, 4),
  };
  const make = (list: Uint32Array): BufferGeometry => {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(shared)) geometry.setAttribute(name, attribute);
    geometry.setIndex(new BufferAttribute(vertices < 0x10000 ? Uint16Array.from(list) : list, 1));
    return geometry;
  };
  return [make(index), make(wet)];
}

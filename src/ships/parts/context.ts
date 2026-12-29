import { BufferGeometry, Color, Float32BufferAttribute, Vector3, type ColorRepresentation } from 'three';
import { MeshBuilder, SURFACE_UV_ATTRIBUTE, type Paint } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER, decalSize, surfaceLayer, type DecalName } from '../../textures/surfaces';
import type { HullShape } from '../hull-shape';
import { ShipLayout, detailScale } from '../layout';
import { openingVolume, type WallOpening } from '../openings';
import { FIXED_PART, PART_ATTRIBUTE } from '../part-poses';
import { FLUTTER, SAIL_BULGE_ATTRIBUTE, SAIL_FLAT_ATTRIBUTE, flutterAt, ripplePhase, type SailEdges, type SailVertex } from '../sail-shape';
import type { ShipConfig } from '../types';

const UP = new Vector3(0, 1, 0);
const WHITE = new Color('#ffffff');

export interface AnchorSpec {
  name: string;
  position: Vector3;
  /** Direção para onde o ponto "olha" (ex.: boca do canhão). */
  direction?: Vector3;
}

/** Atributos da vela recolhida: posição, normal e UV de cada vértice (nos cabos, só a posição). */
export const FURLED_ATTRIBUTE = 'furledPosition';
export const FURLED_NORMAL_ATTRIBUTE = 'furledNormal';
export const FURLED_UV_ATTRIBUTE = 'furledUv';

/** Vergas e velas de um mastro, que se movem juntas. */
export const yardsPart = (mast: number): string => `yards_${mast}`;
/** Bujarrona: abre com o mastro de proa, mas não gira com ele. */
export const JIB_PART = 'jib';

/** Ponta de um cabo: presa ao navio ou a uma peça móvel e, no punho de uma vela, com o lugar dela recolhida. */
export type RopeEnd = Vector3 | { readonly at: Vector3; readonly part: string; readonly furled?: Vector3 };

/** Vela entre quatro cantos, como em `MeshBuilder.surface`. */
export interface SailSpec {
  part: string;
  corners: readonly [p00: Vector3, p10: Vector3, p01: Vector3, p11: Vector3];
  grid: readonly [nu: number, nv: number];
  bulge: Vector3;
  paint: Paint;
  /** Borda presa, onde ela se enrola: a de cima (p01 → p11) ou a da testa (p00 → p01). */
  furl: 'head' | 'luff';
  /** Raio do rolo da vela recolhida. */
  roll: number;
  edges: SailEdges;
}

/** Tudo o que as peças precisam para se construir: um builder por material, cordame e pontos de referência. */
export class PartContext {
  /** Peças opacas (casco, convés, mastros, canhões...). */
  readonly solid = new MeshBuilder();
  /** Velas e bandeira (dupla face, cor clara). */
  readonly sails = new MeshBuilder();
  /** Peças que se movem: portas, roda do timão, cabrestante e âncora. Construídas com `part()`. */
  readonly moving = new MeshBuilder();
  /** Pares de pontos do cordame (LineSegments). */
  readonly rigging: number[] = [];
  readonly anchors: AnchorSpec[] = [];
  /** Nomes das peças móveis, na ordem das linhas da textura de poses. */
  readonly partNames: string[] = [FIXED_PART];
  private readonly movingParts: number[] = [];
  private readonly sailParts: number[] = [];
  private readonly furled = { position: [] as number[], normal: [] as number[], uv: [] as number[] };
  /** Bojo e tremulação de cada vértice de `sails`. */
  private readonly windward = { bulge: [] as number[], flat: [] as number[] };
  private readonly ropeParts: number[] = [];
  private readonly ropeFurled: number[] = [];
  /** Fator de escala de detalhes em relação a um navio de 22 m. */
  readonly detailScale: number;
  /** Disposição de canhões, escotilha, escadas e aberturas, calculada antes da geometria. */
  readonly layout: ShipLayout;

  constructor(
    readonly config: ShipConfig,
    readonly shape: HullShape,
  ) {
    this.detailScale = detailScale(config);
    this.layout = new ShipLayout(config, shape);
  }

  line(...ends: [RopeEnd, RopeEnd]): void {
    for (const end of ends) {
      const { at, part, furled = at } = end instanceof Vector3 ? { at: end, part: FIXED_PART } : end;
      this.rigging.push(...at.toArray());
      this.ropeFurled.push(...furled.toArray());
      this.ropeParts.push(this.partRow(part));
    }
  }

  /** Constrói em `moving`, no lugar de repouso, geometria que se move como a peça `name`. */
  part(name: string, build: (b: MeshBuilder) => void): void {
    build(this.moving);
    this.fill(this.movingParts, this.moving, name);
  }

  /** Geometria solta em `sails` (bandeira e fitas), presa a uma peça e sem forma recolhida. `wave` dá a tremulação de cada ponto. */
  cloth(part: string, build: (b: MeshBuilder) => void, wave: (p: Vector3) => Pick<SailVertex, 'flutter' | 'phase'>): void {
    const from = this.sails.vertexCount;
    build(this.sails);
    const geometry = this.sails.toGeometry();
    const { position, normal } = geometry.attributes;
    const uv = geometry.getAttribute(SURFACE_UV_ATTRIBUTE);
    for (let i = from; i < this.sails.vertexCount; i++) {
      this.furled.position.push(position.getX(i), position.getY(i), position.getZ(i));
      this.furled.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.furled.uv.push(uv.getX(i), uv.getY(i));
      const { flutter, phase } = wave(new Vector3().fromBufferAttribute(position, i));
      this.sway({ bulge: new Vector3(), flat: new Vector3().fromBufferAttribute(normal, i), flutter, phase });
    }
    this.fill(this.sailParts, this.sails, part);
  }

  /** Vela com a forma recolhida: um rolo ao longo da borda presa. Retorna os punhos p00 e p10 para os cabos. */
  sail({ part, corners: [p00, p10, p01, p11], grid, bulge, paint, furl, roll, edges }: SailSpec): [RopeEnd, RopeEnd] {
    const [from, to] = furl === 'head' ? [p01, p11] : [p00, p01];
    const axis = to.clone().sub(from).normalize();
    // Da borda presa para dentro do pano, no plano da vela.
    const inward = (furl === 'head' ? p00 : p10).clone().sub(from);
    inward.addScaledVector(axis, -inward.dot(axis)).normalize();
    const out = new Vector3().crossVectors(axis, inward);
    // Os mesmos eixos da UV de `surface`.
    const axisU = p10.clone().sub(p00).normalize();
    const plane = new Vector3().crossVectors(p10.clone().sub(p00), p01.clone().add(p11).multiplyScalar(0.5).sub(p00)).normalize();
    const axisV = new Vector3().crossVectors(plane, axisU);
    const rolled = (u: number, v: number) => {
      const [along, around] = furl === 'head' ? [u, 1 - v] : [v, u];
      const angle = around * Math.PI * 2;
      const edge = from.clone().lerp(to, along);
      const normal = inward.clone().multiplyScalar(-Math.cos(angle)).addScaledVector(out, Math.sin(angle));
      const flat = edge.clone().addScaledVector(inward, roll * angle).sub(p00);
      return { p: edge.addScaledVector(inward, roll).addScaledVector(normal, roll), normal, uv: [flat.dot(axisU), flat.dot(axisV)] };
    };
    this.sails.surface(p00, p10, p01, p11, grid[0], grid[1], bulge, paint, (u, v) => {
      const { p, normal, uv } = rolled(u, v);
      this.furled.position.push(...p.toArray());
      this.furled.normal.push(...normal.toArray());
      this.furled.uv.push(...uv);
      const swell = bulge.clone().multiplyScalar(Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
      this.sway({ bulge: swell, flat: plane, flutter: flutterAt(edges, u, v) * FLUTTER * p10.distanceTo(p00), phase: ripplePhase(u, v) });
    });
    this.fill(this.sailParts, this.sails, part);
    return [{ at: p00, part, furled: rolled(0, 0).p }, { at: p10, part, furled: rolled(1, 0).p }];
  }

  private sway({ bulge, flat, flutter, phase }: SailVertex): void {
    this.windward.bulge.push(...bulge.toArray(), flutter);
    this.windward.flat.push(...flat.toArray(), phase);
  }

  movingGeometry(): BufferGeometry {
    return this.moving.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(this.movingParts, 1));
  }

  sailGeometry(): BufferGeometry {
    const { position, normal, uv } = this.furled;
    return this.sails
      .toGeometry()
      .setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(this.sailParts, 1))
      .setAttribute(FURLED_ATTRIBUTE, new Float32BufferAttribute(position, 3))
      .setAttribute(FURLED_NORMAL_ATTRIBUTE, new Float32BufferAttribute(normal, 3))
      .setAttribute(FURLED_UV_ATTRIBUTE, new Float32BufferAttribute(uv, 2))
      .setAttribute(SAIL_BULGE_ATTRIBUTE, new Float32BufferAttribute(this.windward.bulge, 4))
      .setAttribute(SAIL_FLAT_ATTRIBUTE, new Float32BufferAttribute(this.windward.flat, 4));
  }

  riggingGeometry(): BufferGeometry {
    return new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(this.rigging, 3))
      .setAttribute(FURLED_ATTRIBUTE, new Float32BufferAttribute(this.ropeFurled, 3))
      .setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(this.ropeParts, 1));
  }

  /** Linha da peça na textura de poses, criada no primeiro uso. */
  private partRow(name: string): number {
    const row = this.partNames.indexOf(name);
    return row >= 0 ? row : this.partNames.push(name) - 1;
  }

  /** Marca com a peça os vértices que entraram no builder desde a última vez. */
  private fill(parts: number[], builder: MeshBuilder, name: string): void {
    const row = this.partRow(name);
    while (parts.length < builder.vertexCount) parts.push(row);
  }

  /**
   * Peça única recortada de uma camada (janela, porta, portinhola), em um quad vertical
   * voltado para `normal`, com o tamanho exato do recorte a 64 px/m. Fica 3 cm à frente
   * de `center` para não disputar profundidade com a parede. `tint` tinge o recorte.
   */
  decal(name: DecalName, center: Vector3, normal: Vector3, tint: ColorRepresentation = WHITE): void {
    const decal = DECALS[name];
    const { width, height } = decalSize(decal);
    const n = normal.clone().normalize();
    const right = new Vector3().crossVectors(UP, n).normalize();
    const up = new Vector3().crossVectors(n, right);
    const origin = center.clone().addScaledVector(n, 0.03);
    const corner = (sx: number, sy: number) => origin.clone().addScaledVector(right, (sx * width) / 2).addScaledVector(up, (sy * height) / 2);
    const u0 = decal.x / TEXELS_PER_METER;
    const v0 = decal.y / TEXELS_PER_METER;
    const u1 = u0 + width;
    const v1 = v0 + height;
    this.solid.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), { layer: surfaceLayer(decal.surface), tint: new Color(tint) }, {
      uvs: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]],
    });
  }

  /** Executa `build` abrindo, na geometria, os vãos das paredes indicadas. */
  withOpenings(walls: readonly WallOpening['wall'][], build: () => void): void {
    const openings = this.layout.wallOpenings.filter((o) => walls.includes(o.wall));
    this.solid.cutting(openings.map(openingVolume), build);
  }

  anchor(name: string, position: Vector3, direction?: Vector3): void {
    this.anchors.push({ name, position: position.clone(), direction: direction?.clone() });
  }
}

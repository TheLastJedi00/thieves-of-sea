import { BufferGeometry, Color, Float32BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three';
import { subtract, type CutVertex, type CutVolume } from './cut';

/** Atributo com a UV da face em metros (vec2). */
export const SURFACE_UV_ATTRIBUTE = 'surfaceUv';
/** Atributo com o índice da camada da superfície (float). */
export const SURFACE_LAYER_ATTRIBUTE = 'surfaceLayer';
/** Atributos com a oclusão de ambiente da frente e do verso da face (float): 1 = céu aberto, 0 = fechado. */
export const SURFACE_AO_ATTRIBUTE = 'surfaceAo';
export const SURFACE_AO_BACK_ATTRIBUTE = 'surfaceAoBack';
/** Zonas de luz dos dois lados da face: a da frente + 5 × a do verso (`ships/lamp-zones.ts`). */
export const SURFACE_ZONES_ATTRIBUTE = 'surfaceZones';

/** Como pintar uma face: camada da texture array e tinta multiplicada pela textura. */
export interface Paint {
  readonly layer: number;
  readonly tint: Color;
  /** A parte da pintura que pode mudar de cor depois, sem refazer a malha: o `MeshBuilder` anota onde ela ficou. */
  readonly part?: string;
}

/** Vértices seguidos de uma mesma parte da pintura. */
export interface PaintRun {
  readonly part: string;
  readonly start: number;
  count: number;
}
/** Os trechos pintados de uma geometria. */
export const paintRunsOf = (geometry: BufferGeometry): readonly PaintRun[] => geometry.userData.paintRuns ?? [];

/** Pintura que brilha à noite: a tinta passa de 1, e o material a reconhece por isso, sem outro atributo. */
export const glowing = ({ layer, tint }: Paint): Paint => ({ layer, tint: new Color(tint.r + 1, tint.g + 1, tint.b + 1) });

/** Coordenada de textura em metros. */
export type UV = readonly [number, number];

/** Dados opcionais por vértice; sem eles, a face recebe normal plana e UV projetada no seu plano. */
export interface FaceOptions {
  uvs?: readonly UV[];
  normals?: readonly Vector3[];
}

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _ab = new Vector3();
const _ac = new Vector3();
const _n = new Vector3();
const _t = new Vector3();
const _bt = new Vector3();
const _vn = new Vector3();
/** Variação do raio por metro a partir da qual um cilindro é tratado como cone aberto na UV. */
const STEEP_CONE = 0.3;
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);

export const isDegenerate = (a: Vector3, b: Vector3, c: Vector3): boolean =>
  _n.crossVectors(_ab.subVectors(b, a), _ac.subVectors(c, a)).lengthSq() < 1e-12;

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * Base (tangente, bitangente) do plano de uma face para a UV automática. Paredes usam a
 * horizontal como u e a subida como v; faces quase horizontais usam X como u, de modo que
 * a textura fica presa ao navio e continua entre faces vizinhas do mesmo plano.
 */
export function planarBasis(normal: Vector3, tangent: Vector3, bitangent: Vector3): void {
  if (Math.abs(normal.y) < 0.9) tangent.crossVectors(AXIS_Y, normal).normalize();
  else tangent.copy(AXIS_X).addScaledVector(normal, -normal.x).normalize();
  bitangent.crossVectors(normal, tangent);
}

/** Ajustes de um cilindro. */
export interface CylinderOptions {
  /** Tampas com um vértice a cada tantos: as que quase ninguém vê ficam com menos triângulos. */
  readonly capStep?: number;
  /** Volta da textura, em metros, e onde ela começa ao longo do eixo: um cilindro em trechos se vê como um só. */
  readonly around?: number;
  readonly along?: number;
}

interface Frame {
  matrix: Matrix4;
  normalMatrix: Matrix3;
}

/**
 * Acumula triângulos não indexados em um único buffer (um draw call por builder). Cada face
 * tem uma camada de textura e uma tinta; cada vértice tem UV em metros e normal (plana por
 * padrão, ou suave quando informada). Suporta uma pilha de transformações aplicada a todo
 * ponto adicionado.
 */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly layers: number[] = [];
  private readonly runs: PaintRun[] = [];
  private cuts: readonly CutVolume[] = [];

  /** `maxSides`: teto dos lados das peças redondas, para o que se vê de longe. */
  constructor(private readonly maxSides = Infinity) {}

  private readonly stack: Frame[] = [{ matrix: new Matrix4(), normalMatrix: new Matrix3() }];

  get triangleCount(): number {
    return this.positions.length / 9;
  }

  get vertexCount(): number {
    return this.layers.length;
  }

  private get frame(): Frame {
    return this.stack[this.stack.length - 1];
  }

  /** Executa `fn` com `transform` aplicado sobre a transformação atual. */
  with(transform: Matrix4, fn: () => void): void {
    const matrix = this.frame.matrix.clone().multiply(transform);
    this.stack.push({ matrix, normalMatrix: new Matrix3().getNormalMatrix(matrix) });
    try {
      fn();
    } finally {
      this.stack.pop();
    }
  }

  /**
   * Executa `fn` abrindo vãos: o que cair dentro de algum volume (no espaço do builder, sem a
   * pilha de transformações) é recortado das faces, e o resto mantém UV e normais.
   */
  cutting(volumes: readonly CutVolume[], fn: () => void): void {
    const previous = this.cuts;
    this.cuts = [...previous, ...volumes];
    try {
      fn();
    } finally {
      this.cuts = previous;
    }
  }

  tri(a: Vector3, b: Vector3, c: Vector3, paint: Paint, options: FaceOptions = {}): void {
    const { matrix, normalMatrix } = this.frame;
    const points = [_a.copy(a).applyMatrix4(matrix), _b.copy(b).applyMatrix4(matrix), _c.copy(c).applyMatrix4(matrix)];
    _n.crossVectors(_ab.subVectors(_b, _a), _ac.subVectors(_c, _a)).normalize();
    if (!options.uvs) planarBasis(_n, _t, _bt);

    const vertex = (k: number): CutVertex => ({
      p: points[k],
      n: options.normals ? _vn.copy(options.normals[k]).applyMatrix3(normalMatrix).normalize().clone() : _n,
      uv: options.uvs ? options.uvs[k] : [points[k].dot(_t), points[k].dot(_bt)],
    });
    const triangle = [vertex(0), vertex(1), vertex(2)];
    if (this.cuts.length === 0) {
      this.push(triangle, paint);
      return;
    }
    // O recorte guarda os vértices em mais de um polígono: precisa de cópias dos temporários.
    const own = triangle.map((v) => ({ p: v.p.clone(), n: v.n.clone(), uv: v.uv }));
    let pieces: CutVertex[][] = [own];
    for (const volume of this.cuts) pieces = pieces.flatMap((piece) => subtract(piece, volume));
    for (const piece of pieces) {
      for (let k = 1; k < piece.length - 1; k++) {
        if (!isDegenerate(piece[0].p, piece[k].p, piece[k + 1].p)) this.push([piece[0], piece[k], piece[k + 1]], paint);
      }
    }
  }

  private push(vertices: readonly CutVertex[], paint: Paint): void {
    const { part } = paint;
    if (part) {
      const last = this.runs.at(-1);
      if (last?.part === part && last.start + last.count === this.vertexCount) last.count += vertices.length;
      else this.runs.push({ part, start: this.vertexCount, count: vertices.length });
    }
    for (const { p, n, uv } of vertices) {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      this.colors.push(paint.tint.r, paint.tint.g, paint.tint.b);
      this.uvs.push(uv[0], uv[1]);
      this.layers.push(paint.layer);
    }
  }

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, paint: Paint, options: FaceOptions = {}): void {
    const pick = <T>(list: readonly T[] | undefined, idx: number[]) => (list ? idx.map((i) => list[i]) : undefined);
    this.tri(a, b, c, paint, { uvs: pick(options.uvs, [0, 1, 2]), normals: pick(options.normals, [0, 1, 2]) });
    this.tri(a, c, d, paint, { uvs: pick(options.uvs, [0, 2, 3]), normals: pick(options.normals, [0, 2, 3]) });
  }

  /** Polígono convexo triangulado em leque a partir do centróide. */
  polygon(points: Vector3[], paint: Paint | ((a: Vector3, b: Vector3) => Paint)): void {
    const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      this.tri(center, a, b, typeof paint === 'function' ? paint(a, b) : paint);
    }
  }

  /** Caixa alinhada aos eixos locais (12 triângulos). */
  box(center: Vector3, size: Vector3, paint: Paint): void {
    const hx = size.x / 2;
    const hy = size.y / 2;
    const hz = size.z / 2;
    const p = (sx: number, sy: number, sz: number) => v3(center.x + sx * hx, center.y + sy * hy, center.z + sz * hz);
    const [a, b, c, d] = [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)];
    const [e, f, g, h] = [p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1)];
    this.quad(a, b, c, d, paint);
    this.quad(f, e, h, g, paint);
    this.quad(b, f, g, c, paint);
    this.quad(e, a, d, h, paint);
    this.quad(d, c, g, h, paint);
    this.quad(e, f, b, a, paint);
  }

  /**
   * Cilindro (ou tronco de cone) entre dois pontos, com normais suaves: poucos lados, mas
   * a luz o mostra redondo. A UV envolve a circunferência (u) e segue o eixo (v), em metros.
   * 2 triângulos por segmento, mais tampas planas opcionais (as duas, ou só a de uma ponta).
   */
  cylinder(from: Vector3, to: Vector3, radiusFrom: number, radiusTo: number, sides: number, paint: Paint, caps: boolean | 'from' | 'to' = false, { capStep = 1, around = Math.PI * (radiusFrom + radiusTo), along = 0 }: CylinderOptions = {}): void {
    const segments = Math.min(sides, this.maxSides);
    const length = from.distanceTo(to);
    const axis = to.clone().sub(from).normalize();
    const helper = Math.abs(axis.y) < 0.95 ? v3(0, 1, 0) : v3(1, 0, 0);
    const u = new Vector3().crossVectors(axis, helper).normalize();
    const w = new Vector3().crossVectors(axis, u).normalize();
    const slope = length > 0 ? (radiusFrom - radiusTo) / length : 0;

    const radial = Array.from({ length: segments + 1 }, (_, i) => {
      const angle = (i / segments) * Math.PI * 2;
      return u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(w, Math.sin(angle));
    });
    const normals = radial.map((r) => r.clone().addScaledVector(axis, slope).normalize());
    const bottom = radial.map((r) => from.clone().addScaledVector(r, radiusFrom));
    const top = radial.map((r) => to.clone().addScaledVector(r, radiusTo));

    for (let i = 0; i < segments; i++) {
      const u0 = (i / segments) * around;
      const u1 = ((i + 1) / segments) * around;
      const middle = (u0 + u1) / 2;
      // Cone aberto: cada face recebe o próprio trapézio, com a largura real em cada ponta, porque
      // a circunferência média esticaria a textura na ponta larga.
      const steep = Math.abs(slope) > STEEP_CONE;
      const [half0, half1] = steep ? [radiusFrom, radiusTo].map((r) => r * Math.sin(Math.PI / segments)) : [middle - u0, middle - u0];
      const height = steep ? Math.hypot(length, radiusFrom - radiusTo) : length;
      this.quad(bottom[i], bottom[i + 1], top[i + 1], top[i], paint, {
        uvs: [
          [middle - half0, along],
          [middle + half0, along],
          [middle + half1, along + height],
          [middle - half1, along + height],
        ],
        normals: [normals[i], normals[i + 1], normals[i + 1], normals[i]],
      });
    }
    // UV das tampas perto do começo da camada, longe das cintas de ferro do mastro e do canhão.
    const capUv = (i: number, radius: number): UV => {
      const angle = (i / segments) * Math.PI * 2;
      return [Math.cos(angle) * radius, 0.25 + Math.sin(angle) * radius];
    };
    const cap = (ring: Vector3[], radius: number, order: number[]) =>
      this.tri(ring[order[0]], ring[order[1]], ring[order[2]], paint, { uvs: order.map((i) => capUv(i, radius)) });
    const step = segments > 3 * capStep ? capStep : 1;
    for (let i = step; i < segments - step; i += step) {
      if (caps === true || caps === 'from') cap(bottom, radiusFrom, [0, i + step, i]);
      if (caps === true || caps === 'to') cap(top, radiusTo, [0, i, i + step]);
    }
  }

  /**
   * Anel de seção retangular em volta do eixo Y (corrimão redondo, aro de roda): `radius` é o
   * raio do meio da seção, `width` a espessura radial e `height` a altura. O veio segue a volta:
   * em u ou, com `grainV`, em v, sem passar de 1,5 m (a cinta de ferro do mastro fica acima).
   * 8 triângulos por segmento.
   */
  ring(center: Vector3, radius: number, width: number, height: number, segments: number, paint: Paint, grainV = false): void {
    const [inner, outer, h] = [radius - width / 2, radius + width / 2, height / 2];
    const arc = 2 * radius * Math.sin(Math.PI / segments);
    const repeat = Math.max(Math.floor(1.5 / arc), 1);
    const up = v3(0, 1, 0);
    // Começa a meio segmento: o anel tem faces planas para vante, ré e bordos.
    const radial = Array.from({ length: segments + 1 }, (_, k) => {
      const angle = ((k + 0.5) / segments) * Math.PI * 2;
      return v3(Math.sin(angle), 0, Math.cos(angle));
    });
    const at = (k: number, r: number, y: number) => center.clone().addScaledVector(radial[k], r).setY(center.y + y);
    for (let k = 0; k < segments; k++) {
      const u0 = grainV ? (k % repeat) * arc : k * arc;
      const face = (r0: number, y0: number, r1: number, y1: number, n0: Vector3, n1: Vector3) => {
        const across = Math.hypot(r1 - r0, y1 - y0);
        const uv = (u: number, v: number): UV => (grainV ? [v, u] : [u, v]);
        this.quad(at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1), paint, {
          uvs: [uv(u0, 0), uv(u0 + arc, 0), uv(u0 + arc, across), uv(u0, across)],
          normals: [n0, n1, n1, n0],
        });
      };
      const [out0, out1] = [radial[k], radial[k + 1]];
      face(outer, -h, outer, h, out0, out1);
      face(inner, h, inner, -h, out0.clone().negate(), out1.clone().negate());
      face(outer, h, inner, h, up, up);
      face(inner, -h, outer, -h, up.clone().negate(), up.clone().negate());
    }
  }

  /**
   * Superfície bilinear entre quatro cantos, subdividida em `nu` × `nv` quads e estufada
   * em `bulge` (máximo no centro). Cantos repetidos geram uma vela triangular. Normais
   * suaves pela curvatura; UV em metros pela projeção no plano dos cantos, com u ao longo
   * da borda de baixo (p00 → p10), o que mantém a densidade também em velas triangulares.
   * `each` recebe os parâmetros (u, v) e a UV de cada vértice, na ordem em que entram no buffer.
   */
  surface(p00: Vector3, p10: Vector3, p01: Vector3, p11: Vector3, nu: number, nv: number, bulge: Vector3, paint: Paint, each?: (u: number, v: number) => void): void {
    const point = (u: number, v: number) => {
      const bottom = p00.clone().lerp(p10, u);
      const top = p01.clone().lerp(p11, u);
      return bottom.lerp(top, v).addScaledVector(bulge, Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
    };
    const e = 1e-3;
    const normalAt = (u: number, v: number) => {
      // Perto do vértice de uma vela triangular, a derivada em u some: mede um pouco abaixo.
      const vv = Math.min(v, 0.97);
      const du = point(Math.min(u + e, 1), vv).sub(point(Math.max(u - e, 0), vv));
      const dv = point(u, Math.min(vv + e, 1)).sub(point(u, Math.max(vv - e, 0)));
      return du.cross(dv).normalize();
    };
    const axisU = p10.clone().sub(p00).normalize();
    const planeNormal = new Vector3().crossVectors(p10.clone().sub(p00), p01.clone().add(p11).multiplyScalar(0.5).sub(p00)).normalize();
    const axisV = new Vector3().crossVectors(planeNormal, axisU);
    const vertex = (i: number, j: number) => {
      const u = i / nu;
      const v = j / nv;
      const p = point(u, v);
      const local = p.clone().sub(p00);
      return { u, v, p, n: normalAt(u, v), uv: [local.dot(axisU), local.dot(axisV)] as UV };
    };

    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = vertex(i, j);
        const b = vertex(i + 1, j);
        const c = vertex(i + 1, j + 1);
        const d = vertex(i, j + 1);
        // Pula triângulos degenerados (cantos coincidentes em velas triangulares).
        for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
          if (isDegenerate(p.p, q.p, r.p)) continue;
          this.tri(p.p, q.p, r.p, paint, { uvs: [p.uv, q.uv, r.uv], normals: [p.n, q.n, r.n] });
          for (const corner of [p, q, r]) each?.(corner.u, corner.v);
        }
      }
    }
  }

  toGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute(SURFACE_UV_ATTRIBUTE, new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute(SURFACE_LAYER_ATTRIBUTE, new Float32BufferAttribute(this.layers, 1));
    // A céu aberto até alguém calcular a oclusão (`ships/ambient-occlusion.ts`).
    for (const name of [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE]) {
      geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(this.layers.length).fill(1), 1));
    }
    geometry.setAttribute(SURFACE_ZONES_ATTRIBUTE, new Float32BufferAttribute(new Float32Array(this.layers.length), 1));
    geometry.userData.paintRuns = this.runs.map((run) => ({ ...run }));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

import { Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE } from '../core/mesh-builder';

/** Direções fixas da meia esfera; cada uma vale também pela oposta. */
const DIRECTIONS = 32;
/** Lado do texel dos mapas de profundidade, em metros. */
const TEXEL = 0.1;
/**
 * Afastamento do ponto medido para fora da face. Maior que meia diagonal do texel: a própria face
 * nunca encobre o ponto, em nenhuma direção.
 */
const LIFT = 0.08;
/** Recuo do ponto para dentro da face: os vértices ficam exatamente sobre as arestas de outras peças. */
const INSET = 0.15;
/** Lado, em metros, a partir do qual os cantos não representam a face e ela é medida por inteiro. */
const LONG_EDGE = 2.5;
/** Diferença até a qual vértices no mesmo ponto dividem o valor; acima dela, há uma parede entre eles. */
const SAME = 0.2;

/** Espiral de Fibonacci na meia esfera de cima: x, y, z seguidos. */
const RAYS = Array.from({ length: DIRECTIONS }, (_, i) => {
  const angle = Math.PI * (3 - Math.sqrt(5)) * i;
  const y = 1 - (i + 0.5) / DIRECTIONS;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(angle) * r, y, Math.sin(angle) * r] as const;
});

type Weights = readonly [number, number, number];

/** Pontos de uma face longa, em pesos dos três cantos, e o ajuste de um plano aos valores deles. */
const THIRDS = [1 / 12, 5 / 12, 9 / 12];
const FACE_POINTS: Weights[] = THIRDS.flatMap((a) => THIRDS.map((b): Weights => [a, b, 1 - a - b])).filter(([, , c]) => c > 0);
const FACE_FIT = planeFit(FACE_POINTS);

/** Mínimos quadrados: para cada canto, o peso do valor de cada ponto. */
function planeFit(points: readonly Weights[]): number[][] {
  const axes = [0, 1, 2];
  const m = axes.map((i) => axes.map((j) => points.reduce((sum, p) => sum + p[i] * p[j], 0)));
  const cofactor = (i: number, j: number) => m[(i + 1) % 3][(j + 1) % 3] * m[(i + 2) % 3][(j + 2) % 3] - m[(i + 1) % 3][(j + 2) % 3] * m[(i + 2) % 3][(j + 1) % 3];
  const det = axes.reduce((sum, j) => sum + m[0][j] * cofactor(0, j), 0);
  return axes.map((i) => points.map((p) => axes.reduce((sum, j) => sum + (cofactor(i, j) / det) * p[j], 0)));
}

/**
 * Malha vista de uma direção, sem perspectiva: em cada texel, a superfície mais próxima e a mais
 * distante. Com elas se sabe se um ponto vê o céu na direção `d` e na oposta.
 */
class DepthMap {
  private near = new Float32Array(0);
  private far = new Float32Array(0);
  private width = 0;
  private height = 0;
  private u0 = 0;
  private v0 = 0;
  /** Eixos do plano do mapa, em texels por metro. */
  private u: readonly number[] = [0, 0, 0];
  private v: readonly number[] = [0, 0, 0];

  constructor(private readonly positions: ArrayLike<number>) {}

  render([dx, dy, dz]: readonly number[]): void {
    // `y` nunca é 0 nas direções usadas, então (0, -dz, dy) não degenera.
    const scale = 1 / (Math.hypot(dy, dz) * TEXEL);
    this.u = [0, -dz * scale, dy * scale];
    this.v = [(dy * dy + dz * dz) * scale, -dx * dy * scale, -dx * dz * scale];
    const p = this.positions;
    const count = p.length / 3;
    const projected = new Float64Array(count * 3);
    let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count * 3; i += 3) {
      const a = p[i + 1] * this.u[1] + p[i + 2] * this.u[2];
      const b = p[i] * this.v[0] + p[i + 1] * this.v[1] + p[i + 2] * this.v[2];
      projected[i] = a;
      projected[i + 1] = b;
      projected[i + 2] = p[i] * dx + p[i + 1] * dy + p[i + 2] * dz;
      if (a < u0) u0 = a;
      if (a > u1) u1 = a;
      if (b < v0) v0 = b;
      if (b > v1) v1 = b;
    }
    this.u0 = u0;
    this.v0 = v0;
    this.width = Math.max(Math.ceil(u1 - u0), 1);
    this.height = Math.max(Math.ceil(v1 - v0), 1);
    const size = this.width * this.height;
    if (this.near.length < size) {
      this.near = new Float32Array(size);
      this.far = new Float32Array(size);
    }
    this.near.fill(-Infinity, 0, size);
    this.far.fill(Infinity, 0, size);
    for (let t = 0; t < count * 3; t += 9) this.triangle(projected, t);
  }

  /** Preenche os texels cujo centro cai no triângulo, linha por linha. */
  private triangle(q: Float64Array, t: number): void {
    const { near, far, width, height } = this;
    const ax = q[t] - this.u0 - 0.5;
    const ay = q[t + 1] - this.v0 - 0.5;
    const az = q[t + 2];
    const bx = q[t + 3] - this.u0 - 0.5;
    const by = q[t + 4] - this.v0 - 0.5;
    const cx = q[t + 6] - this.u0 - 0.5;
    const cy = q[t + 7] - this.v0 - 0.5;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    // De perfil, a face não cobre nada.
    if (det > -1e-6 && det < 1e-6) return;
    const bz = q[t + 5] - az;
    const cz = q[t + 8] - az;
    const du = (bz * (cy - ay) - cz * (by - ay)) / det;
    const dv = (cz * (bx - ax) - bz * (cx - ax)) / det;
    const y0 = Math.max(Math.ceil(Math.min(ay, by, cy)), 0);
    const y1 = Math.min(Math.floor(Math.max(ay, by, cy)), height - 1);
    for (let y = y0; y <= y1; y++) {
      let x0 = Infinity;
      let x1 = -Infinity;
      if (ay <= y !== by <= y) {
        const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
      if (by <= y !== cy <= y) {
        const x = bx + ((y - by) / (cy - by)) * (cx - bx);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
      if (cy <= y !== ay <= y) {
        const x = cx + ((y - cy) / (ay - cy)) * (ax - cx);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
      }
      const from = Math.max(Math.ceil(x0), 0);
      const to = Math.min(Math.floor(x1), width - 1);
      let z = az + (from - ax) * du + (y - ay) * dv;
      for (let i = y * width + from, end = y * width + to; i <= end; i++, z += du) {
        if (z > near[i]) near[i] = z;
        if (z < far[i]) far[i] = z;
      }
    }
  }

  private texel(x: number, y: number, z: number): number {
    const a = Math.floor(y * this.u[1] + z * this.u[2] - this.u0);
    const b = Math.floor(x * this.v[0] + y * this.v[1] + z * this.v[2] - this.v0);
    return a < 0 || b < 0 || a >= this.width || b >= this.height ? -1 : b * this.width + a;
  }

  /** O ponto, a `depth` na direção do mapa, vê o céu nessa direção (`1`) ou na oposta (`-1`)? */
  open(x: number, y: number, z: number, depth: number, sense: 1 | -1): boolean {
    const i = this.texel(x, y, z);
    if (i < 0) return true;
    return sense > 0 ? this.near[i] <= depth : this.far[i] >= depth;
  }
}

/**
 * Grava em cada vértice quanto céu ele vê (1 = aberto, 0 = fechado), pela frente da face
 * (`surfaceAo`) e pelo verso (`surfaceAoBack`). Os dois lados são necessários porque as
 * superfícies do navio não têm espessura: o convés é também o teto do porão.
 *
 * Em vez de lançar raios, desenha `occluders` (posições de uma malha sem índices) em mapas de
 * profundidade, um por direção: o custo quase não depende do número de vértices. As direções são
 * fixas, e o resultado é sempre o mesmo.
 */
export function bakeAmbientOcclusion(occluders: ArrayLike<number>, geometries: readonly BufferGeometry[]): void {
  const surfaces = geometries.map((geometry) => new Samples(geometry));
  const map = new DepthMap(occluders);
  for (const direction of RAYS) {
    map.render(direction);
    for (const surface of surfaces) surface.accumulate(map, direction);
  }
  for (const surface of surfaces) surface.write();
}

/** Iguala o céu nos vértices escolhidos por `seam` que duas malhas têm no mesmo ponto, com a mesma normal: a emenda não aparece. */
export function joinOcclusion(geometries: readonly BufferGeometry[], seam: (x: number, y: number, z: number) => boolean): void {
  const groups = new Map<string, [BufferGeometry, number][]>();
  for (const geometry of geometries) {
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      if (!seam(x, y, z)) continue;
      const key = [x, y, z, normal.getX(i), normal.getY(i), normal.getZ(i)].map((c) => Math.round(c * 100)).join();
      groups.set(key, [...(groups.get(key) ?? []), [geometry, i]]);
    }
  }
  for (const name of [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE]) {
    for (const group of groups.values()) {
      const mean = group.reduce((sum, [geometry, i]) => sum + geometry.getAttribute(name).getX(i), 0) / group.length;
      for (const [geometry, i] of group) (geometry.getAttribute(name) as BufferAttribute).setX(i, mean);
    }
  }
}

/** Céu aberto nos vértices escolhidos: os que outra peça cobria na medida e que só se veem sem ela. */
export function clearOcclusion(geometry: BufferGeometry, bare: (p: Vector3, normal: Vector3, i: number) => boolean): void {
  const { position, normal } = geometry.attributes as Record<string, BufferAttribute>;
  for (let i = 0; i < position.count; i++) {
    if (!bare(new Vector3().fromBufferAttribute(position, i), new Vector3().fromBufferAttribute(normal, i), i)) continue;
    for (const name of [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE]) (geometry.getAttribute(name) as BufferAttribute).setX(i, 1);
  }
}

/** Pontos onde se mede o céu de uma malha: um por canto e, nas faces longas, vários pela face. */
class Samples {
  private readonly position: ArrayLike<number>;
  private readonly normal: ArrayLike<number>;
  /** Por ponto: posição e normal. */
  private readonly points: number[] = [];
  /** Primeiro ponto de cada triângulo. */
  private readonly first: number[] = [];
  private readonly long: boolean[] = [];
  /** Por ponto: céu visto pela frente, pelo verso e total possível de cada lado. */
  private readonly sums: Float64Array;

  constructor(private readonly geometry: BufferGeometry) {
    this.position = geometry.getAttribute('position').array;
    this.normal = geometry.getAttribute('normal').array;
    const p = this.position;
    for (let t = 0; t < p.length; t += 9) {
      const edge = (a: number, b: number) => Math.hypot(p[t + a] - p[t + b], p[t + a + 1] - p[t + b + 1], p[t + a + 2] - p[t + b + 2]);
      const long = Math.max(edge(0, 3), edge(3, 6), edge(6, 0)) > LONG_EDGE;
      this.long.push(long);
      this.first.push(this.points.length / 6);
      if (long) for (const weights of FACE_POINTS) this.add(t, weights);
      else for (let k = 0; k < 3; k++) this.add(t, this.corner(t, k));
    }
    this.sums = new Float64Array((this.points.length / 6) * 3);
  }

  /** Pesos do ponto recuado do canto `k` em direção ao meio do triângulo. */
  private corner(t: number, k: number): Weights {
    const p = this.position;
    const toCenter = Math.hypot(...[0, 1, 2].map((j) => (p[t + j] + p[t + 3 + j] + p[t + 6 + j]) / 3 - p[t + k * 3 + j]));
    const inset = Math.min(INSET / toCenter, 0.5) / 3;
    const at = (i: number) => (i === k ? 1 - 2 * inset : inset);
    return [at(0), at(1), at(2)];
  }

  private add(t: number, [a, b, c]: Weights): void {
    const mix = (from: ArrayLike<number>, j: number) => a * from[t + j] + b * from[t + 3 + j] + c * from[t + 6 + j];
    const [x, y, z] = [mix(this.normal, 0), mix(this.normal, 1), mix(this.normal, 2)];
    const length = Math.hypot(x, y, z) || 1;
    this.points.push(mix(this.position, 0), mix(this.position, 1), mix(this.position, 2), x / length, y / length, z / length);
  }

  accumulate(map: DepthMap, [dx, dy, dz]: readonly number[]): void {
    const { points, sums } = this;
    for (let i = 0, s = 0; i < points.length; i += 6, s += 3) {
      const nx = points[i + 3];
      const ny = points[i + 4];
      const nz = points[i + 5];
      const cos = dx * nx + dy * ny + dz * nz;
      const weight = Math.abs(cos);
      // A direção do mapa está de um lado da face, e a oposta, do outro.
      for (const side of [0, 1]) {
        const lift = side === 0 ? LIFT : -LIFT;
        const x = points[i] + nx * lift;
        const y = points[i + 1] + ny * lift;
        const z = points[i + 2] + nz * lift;
        const sense = cos > 0 === (side === 0) ? 1 : -1;
        if (map.open(x, y, z, x * dx + y * dy + z * dz, sense)) sums[s + side] += weight;
      }
      sums[s + 2] += weight;
    }
  }

  write(): void {
    [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE].forEach((name, side) => {
      const attribute = this.geometry.getAttribute(name) as BufferAttribute;
      (attribute.array as Float32Array).set(this.smooth(this.corners(side)));
      attribute.needsUpdate = true;
    });
  }

  /** Valor de cada canto de cada triângulo, sem olhar os vizinhos. */
  private corners(side: number): Float32Array {
    const out = new Float32Array(this.first.length * 3);
    // Triângulos sem área não têm normal, e o total deles é 0.
    const value = (point: number) => (this.sums[point * 3 + 2] > 0 ? this.sums[point * 3 + side] / this.sums[point * 3 + 2] : 1);
    this.first.forEach((first, t) => {
      for (let k = 0; k < 3; k++) {
        // Face longa: um mastro com o pé no porão ficaria escuro até o tope se só os cantos contassem.
        const v = this.long[t] ? FACE_FIT[k].reduce((sum, weight, i) => sum + weight * value(first + i), 0) : value(first + k);
        out[t * 3 + k] = Math.min(Math.max(v, 0), 1);
      }
    });
    return out;
  }

  /** Média entre os vértices no mesmo ponto e com a mesma normal, exceto os que uma parede separa. */
  private smooth(values: Float32Array): Float32Array {
    const out = new Float32Array(values.length);
    const { position: p, normal: n } = this;
    const groups = new Map<string, number[]>();
    for (let i = 0; i < values.length; i++) {
      const j = i * 3;
      const at = (k: number) => Math.round(p[j + k] * 1000);
      const to = (k: number) => Math.round(n[j + k] * 50);
      const key = `${at(0)},${at(1)},${at(2)},${to(0)},${to(1)},${to(2)}`;
      const group = groups.get(key);
      if (group) group.push(i);
      else groups.set(key, [i]);
    }
    for (const group of groups.values()) {
      for (const i of group) {
        let [sum, count] = [0, 0];
        for (const j of group) {
          if (Math.abs(values[j] - values[i]) > SAME) continue;
          sum += values[j];
          count++;
        }
        out[i] = sum / count;
      }
    }
    return out;
  }
}

import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Vector3 } from 'three';

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _ab = new Vector3();
const _ac = new Vector3();
const _n = new Vector3();

const isDegenerate = (a: Vector3, b: Vector3, c: Vector3): boolean =>
  _n.crossVectors(_ab.subVectors(b, a), _ac.subVectors(c, a)).lengthSq() < 1e-12;

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * Acumula triângulos não indexados com cor por face, para gerar geometria low-poly
 * com flat shading em um único buffer (um draw call por builder).
 * Suporta uma pilha de transformações aplicada a todo ponto adicionado.
 */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly stack: Matrix4[] = [new Matrix4()];

  get triangleCount(): number {
    return this.positions.length / 9;
  }

  private get matrix(): Matrix4 {
    return this.stack[this.stack.length - 1];
  }

  /** Executa `fn` com `transform` aplicado sobre a transformação atual. */
  with(transform: Matrix4, fn: () => void): void {
    this.stack.push(this.matrix.clone().multiply(transform));
    try {
      fn();
    } finally {
      this.stack.pop();
    }
  }

  tri(a: Vector3, b: Vector3, c: Vector3, color: Color): void {
    const m = this.matrix;
    for (const p of [_a.copy(a).applyMatrix4(m), _b.copy(b).applyMatrix4(m), _c.copy(c).applyMatrix4(m)]) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Polígono convexo triangulado em leque a partir do centróide. */
  polygon(points: Vector3[], color: Color | ((a: Vector3, b: Vector3) => Color)): void {
    const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      this.tri(center, a, b, typeof color === 'function' ? color(a, b) : color);
    }
  }

  /** Caixa alinhada aos eixos locais (12 triângulos). */
  box(center: Vector3, size: Vector3, color: Color): void {
    const hx = size.x / 2;
    const hy = size.y / 2;
    const hz = size.z / 2;
    const p = (sx: number, sy: number, sz: number) => v3(center.x + sx * hx, center.y + sy * hy, center.z + sz * hz);
    const [a, b, c, d] = [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)];
    const [e, f, g, h] = [p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1)];
    this.quad(a, b, c, d, color);
    this.quad(f, e, h, g, color);
    this.quad(b, f, g, c, color);
    this.quad(e, a, d, h, color);
    this.quad(d, c, g, h, color);
    this.quad(e, f, b, a, color);
  }

  /** Cilindro (ou tronco de cone) entre dois pontos; 2 triângulos por segmento, mais tampas opcionais. */
  cylinder(from: Vector3, to: Vector3, radiusFrom: number, radiusTo: number, segments: number, color: Color, caps = false): void {
    const axis = to.clone().sub(from).normalize();
    const helper = Math.abs(axis.y) < 0.95 ? v3(0, 1, 0) : v3(1, 0, 0);
    const u = new Vector3().crossVectors(axis, helper).normalize();
    const w = new Vector3().crossVectors(axis, u).normalize();
    const ring = (origin: Vector3, radius: number) =>
      Array.from({ length: segments }, (_, i) => {
        const angle = (i / segments) * Math.PI * 2;
        return origin.clone().addScaledVector(u, Math.cos(angle) * radius).addScaledVector(w, Math.sin(angle) * radius);
      });
    const bottom = ring(from, radiusFrom);
    const top = ring(to, radiusTo);
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      this.quad(bottom[i], bottom[j], top[j], top[i], color);
    }
    if (caps) {
      for (let i = 1; i < segments - 1; i++) {
        this.tri(bottom[0], bottom[i + 1], bottom[i], color);
        this.tri(top[0], top[i], top[i + 1], color);
      }
    }
  }

  /**
   * Superfície bilinear entre quatro cantos, subdividida em `nu` × `nv` quads e estufada
   * em `bulge` (máximo no centro). Cantos repetidos geram uma vela triangular.
   */
  surface(p00: Vector3, p10: Vector3, p01: Vector3, p11: Vector3, nu: number, nv: number, bulge: Vector3, color: Color): void {
    const point = (u: number, v: number) => {
      const bottom = p00.clone().lerp(p10, u);
      const top = p01.clone().lerp(p11, u);
      return bottom.lerp(top, v).addScaledVector(bulge, Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = point(i / nu, j / nv);
        const b = point((i + 1) / nu, j / nv);
        const c = point((i + 1) / nu, (j + 1) / nv);
        const d = point(i / nu, (j + 1) / nv);
        // Pula triângulos degenerados (cantos coincidentes em velas triangulares).
        if (!isDegenerate(a, b, c)) this.tri(a, b, c, color);
        if (!isDegenerate(a, c, d)) this.tri(a, c, d, color);
      }
    }
  }

  toGeometry(): BufferGeometry {
    const normals = new Float32Array(this.positions.length);
    for (let i = 0; i < this.positions.length; i += 9) {
      _a.fromArray(this.positions, i);
      _b.fromArray(this.positions, i + 3);
      _c.fromArray(this.positions, i + 6);
      _n.crossVectors(_ab.subVectors(_b, _a), _ac.subVectors(_c, _a)).normalize();
      for (let k = 0; k < 3; k++) _n.toArray(normals, i + k * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

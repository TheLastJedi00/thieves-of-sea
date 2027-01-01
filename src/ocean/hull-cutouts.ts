import {
  DataArrayTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  RGBAFormat,
  Vector4,
  type Object3D,
  Vector3,
} from 'three';
import { CUTOUT_COLUMNS, CUTOUT_ROWS, cutoutHalfWidth, type HullCutout } from '../ships/hull-cutout';

/** Navios que a água reconhece ao mesmo tempo. */
export const MAX_HULLS = 4;
/**
 * Folga para dentro do costado ao recortar a água: menor que a do forro interno (6 cm), para a
 * borda da água ficar escondida entre os dois.
 */
export const HULL_INSET = 0.03;

/** Navio na água. */
export interface OceanShip {
  object: Object3D;
  length: number;
  beam: number;
  cutout: HullCutout;
  /** Se o mar já entra nele, porque afunda: a água não se recorta mais ali. */
  awash?(): boolean;
}

/**
 * Recorte da água dentro dos cascos e distância até eles, para o fragment shader. Pontos a partir do
 * centro da malha do mar, nos eixos do mundo: vale com o navio em qualquer posição, rumo e inclinação.
 */
export const HULL_CUTOUTS_GLSL = /* glsl */ `
uniform int hullCount;
uniform mat4 hullInverses[${MAX_HULLS}];
uniform vec4 hullBounds[${MAX_HULLS}]; // meia-boca, meio comprimento, yMin, yMax; o mar entra em quem tem as duas alturas iguais
uniform float hullLevels[${MAX_HULLS}]; // altura do navio no mundo
uniform highp sampler2DArray hullProfiles;

bool insideHull(vec3 point) {
  for (int i = 0; i < ${MAX_HULLS}; i++) {
    if (i >= hullCount) break;
    vec3 p = (hullInverses[i] * vec4(point, 1.0)).xyz;
    vec4 bounds = hullBounds[i];
    if (bounds.w <= bounds.z || abs(p.x) > bounds.x * 1.2 || abs(p.z) > bounds.y * 1.5) continue;
    float v = (clamp((p.y - bounds.z) / (bounds.w - bounds.z), 0.0, 1.0) * ${CUTOUT_ROWS - 1}.0 + 0.5) / ${CUTOUT_ROWS}.0;
    vec2 ends = textureLod(hullProfiles, vec3(0.5, v, float(i)), 0.0).yz;
    float u = (p.z - ends.x) / (ends.y - ends.x);
    if (u < 0.0 || u > 1.0) continue;
    float halfWidth = textureLod(hullProfiles, vec3((u * ${CUTOUT_COLUMNS - 1}.0 + 0.5) / ${CUTOUT_COLUMNS}.0, v, float(i)), 0.0).x;
    if (abs(p.x) < halfWidth - ${HULL_INSET}) return true;
  }
  return false;
}

/** Distância horizontal até o contorno (retangular) do casco mais próximo; 0 junto dele ou dentro. */
float hullDistance(vec2 point) {
  float nearest = 1e4;
  for (int i = 0; i < ${MAX_HULLS}; i++) {
    if (i >= hullCount) break;
    vec4 bounds = hullBounds[i];
    vec2 p = (hullInverses[i] * vec4(point.x, hullLevels[i], point.y, 1.0)).xz;
    nearest = min(nearest, length(max(abs(p) - bounds.xy, 0.0)));
  }
  return nearest;
}
`;

/** Navios na água e os uniforms de `HULL_CUTOUTS_GLSL`. */
export class HullCutouts {
  private ships: readonly OceanShip[] = [];
  private readonly local = new Vector3();
  private readonly texels = new Uint16Array(CUTOUT_COLUMNS * CUTOUT_ROWS * MAX_HULLS * 4);
  readonly uniforms = {
    hullCount: { value: 0 },
    hullInverses: { value: Array.from({ length: MAX_HULLS }, () => new Matrix4()) },
    hullBounds: { value: Array.from({ length: MAX_HULLS }, () => new Vector4()) },
    hullLevels: { value: new Array<number>(MAX_HULLS).fill(0) },
    hullProfiles: { value: this.createTexture() },
  };

  set(ships: readonly OceanShip[]): void {
    if (ships.length > MAX_HULLS) throw new Error(`A água aceita até ${MAX_HULLS} navios`);
    this.ships = ships;
    this.uniforms.hullCount.value = ships.length;
    ships.forEach(({ length, beam, cutout }, i) => {
      this.uniforms.hullBounds.value[i].set(beam / 2, length / 2, cutout.yMin, cutout.yMax);
      const offset = i * cutout.data.length;
      cutout.data.forEach((value, k) => (this.texels[offset + k] = DataUtils.toHalfFloat(value)));
    });
    this.uniforms.hullProfiles.value.needsUpdate = true;
  }

  /** Acompanha a posição e o balanço dos navios, com a malha do mar em `center`. */
  update(center: Vector3): void {
    const toWorld = new Matrix4().makeTranslation(center);
    this.ships.forEach(({ object, cutout, awash }, i) => {
      this.uniforms.hullBounds.value[i].w = awash?.() ? cutout.yMin : cutout.yMax;
      object.updateMatrixWorld();
      this.uniforms.hullInverses.value[i].copy(object.matrixWorld).invert().multiply(toWorld);
      this.uniforms.hullLevels.value[i] = object.matrixWorld.elements[13];
    });
  }

  /** O ponto do mundo está dentro de um dos cascos, onde não há água. */
  contains(point: Readonly<Vector3>): boolean {
    return this.ships.some(({ object, cutout, awash }) => {
      if (awash?.()) return false;
      const { x, y, z } = object.worldToLocal(this.local.copy(point));
      return y > cutout.yMin && y < cutout.yMax && Math.abs(x) < cutoutHalfWidth(cutout, z, y);
    });
  }

  private createTexture(): DataArrayTexture {
    const texture = new DataArrayTexture(this.texels, CUTOUT_COLUMNS, CUTOUT_ROWS, MAX_HULLS);
    texture.format = RGBAFormat;
    texture.type = HalfFloatType;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}

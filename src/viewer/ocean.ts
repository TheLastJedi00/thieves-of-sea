import { BufferAttribute, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, type Object3D } from 'three';

/** Número de amostras da linha d'água do casco (mais uma), igual a `WATERLINE_SAMPLES` dos navios. */
const HULL_SAMPLES = 24;
/**
 * Folga para dentro do costado ao recortar a água: menor que a do forro interno (6 cm), para a
 * borda da água ficar escondida entre os dois.
 */
const HULL_INSET = 0.03;

interface Wave {
  amplitude: number;
  /** Número de onda (2π / comprimento). */
  k: number;
  dirX: number;
  dirZ: number;
  speed: number;
}

const WAVES: Wave[] = [
  { amplitude: 0.4, k: 0.08, dirX: 0.8, dirZ: 0.6, speed: 0.9 },
  { amplitude: 0.25, k: 0.15, dirX: -0.3, dirZ: 0.95, speed: 1.3 },
  { amplitude: 0.12, k: 0.31, dirX: 0.7, dirZ: -0.7, speed: 2.1 },
];

/** Soma das amplitudes: altura máxima que a água pode atingir acima ou abaixo de y = 0. */
export const MAX_WAVE_HEIGHT = WAVES.reduce((sum, w) => sum + w.amplitude, 0);

/** Altura da superfície da água no ponto (x, z) no instante t. */
export function oceanHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const w of WAVES) h += w.amplitude * Math.sin(w.k * (x * w.dirX + z * w.dirZ) + t * w.speed);
  return h;
}

interface HullCutout {
  ship: Object3D;
  length: number;
  waterline: number[];
}

/**
 * Plano de água low-poly cujos vértices seguem `oceanHeight`; as faces planas vêm do flat
 * shading. A água é recortada dentro da linha d'água do navio exibido (no shader, sem draw
 * call extra), para não invadir o porão e os interiores abaixo da linha d'água.
 */
export class Ocean extends Mesh<PlaneGeometry, MeshLambertMaterial> {
  private hull: HullCutout | null = null;
  private readonly uniforms = {
    hullInverse: { value: new Matrix4() },
    hullLength: { value: 0 },
    hullWaterline: { value: new Array<number>(HULL_SAMPLES + 1).fill(0) },
  };

  constructor(size = 600, segments = 48) {
    const geometry = new PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    super(geometry, new MeshLambertMaterial({ color: '#2f7896', flatShading: true }));
    this.name = 'ocean';
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOceanWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvOceanWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vOceanWorld;
uniform mat4 hullInverse;
uniform float hullLength;
uniform float hullWaterline[${HULL_SAMPLES + 1}];`,
        )
        .replace(
          'void main() {',
          `void main() {
  if (hullLength > 0.0) {
    vec3 local = (hullInverse * vec4(vOceanWorld, 1.0)).xyz;
    float s = 0.5 - local.z / hullLength;
    if (s > 0.0 && s < 1.0) {
      float f = s * ${HULL_SAMPLES}.0;
      int i = int(floor(f));
      float hw = mix(hullWaterline[i], hullWaterline[min(i + 1, ${HULL_SAMPLES})], fract(f));
      if (abs(local.x) < hw - ${HULL_INSET.toFixed(2)}) discard;
    }
  }`,
        );
    };
    this.onBeforeRender = () => {
      if (!this.hull) return;
      this.uniforms.hullInverse.value.copy(this.hull.ship.matrixWorld).invert();
    };
    this.update(0);
  }

  /** Navio cujo interior fica sem água (ou `null`). */
  setHull(ship: Object3D | null, length = 0, waterline: number[] = []): void {
    this.hull = ship && waterline.length === HULL_SAMPLES + 1 ? { ship, length, waterline } : null;
    this.uniforms.hullLength.value = this.hull ? length : 0;
    if (this.hull) this.uniforms.hullWaterline.value = [...waterline];
  }

  update(time: number): void {
    const position = this.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      position.setY(i, oceanHeight(position.getX(i), position.getZ(i), time));
    }
    position.needsUpdate = true;
  }
}

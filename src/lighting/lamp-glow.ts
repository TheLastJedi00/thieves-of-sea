import { CustomBlending, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector3, type Object3D, type PerspectiveCamera, type WebGLRenderer } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { glowSight, lightSight } from '../atmosphere/sight';
import { invLerp } from '../core/math';
import type { GlowPoint } from '../ships/glow-points';
import type { ShipLamps } from '../ships/lamps';

export interface GlowingShip {
  object: Object3D;
  glow: readonly GlowPoint[];
  lamps: ShipLamps;
  /** O navio do jogador só mostra o halo das luminárias de fora: das janelas, ele vê o cômodo. */
  own: boolean;
}

/** Uma luz avulsa no mapa: a boca de um vulcão ou um farol. */
export interface Beacon {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Até onde se vê, em metros. Na Tempestade, vale o das luminárias. */
  readonly reach: number;
  /** Raio do halo, em metros. */
  readonly radius: number;
  /** De 0 a 1, sem ele 1: para uma luz que pulsa ou gira. */
  readonly power?: number;
  /** Quanto as tempestades do caminho a encobrem, de 0 a 1 (`coverTo`). */
  readonly cover?: number;
  /** Força pronta, no lugar da conta com alcance e tempestades: a do farol. */
  readonly sight?: number;
  /** O clarão sobe de uma cratera: nada aparece da metade de baixo, com ou sem o morro na frente. */
  readonly rising?: boolean;
}

/** Lugares das luzes avulsas: quatro dos vulcões, um do Farol do Norte, até oito do posto avançado mais perto e três livres. */
export const MAX_BEACONS = 16;
/** Pontos de luz desenhados ao mesmo tempo: quatro navios e as luzes avulsas, que têm lugar garantido. */
export const MAX_GLOWS = 128 + MAX_BEACONS;
/** De perto, a própria lava se vê, e o clarão que sobe dela some: entre estas distâncias, em metros além do raio dele. */
const RISING_FADE = [60, 160] as const;
/** Parte da luz de uma luminária que sai por uma janela. */
const WINDOW_SHARE = 0.6;
/** Perto da câmera o halo some, para não cobrir o lampião na mão. */
const NEAR_FADE = [1.2, 5] as const;
const NEAR_SHARE = 0.35;

const VERTEX = /* glsl */ `
attribute vec3 center; // a partir da câmera, onde a malha fica
attribute vec2 strength; // força e raio, em metros: negativo no clarão que sobe, zero nas luminárias
uniform vec2 screen; // altura em pixels, tangente do meio campo de visão
varying vec2 vPoint;
varying float vStrength;
varying float vRadius; // em pixels
varying float vRising;
void main() {
  vec4 view = modelViewMatrix * vec4(center, 1.0);
  float distance = max(-view.z, 0.01);
  float pixel = 2.0 * distance * screen.y / screen.x;
  // De longe o halo encolhe menos que o navio: a luz se espalha no ar, e nunca some entre os pixels.
  float radius = max(strength.y == 0.0 ? 0.3 + 0.013 * distance : abs(strength.y), 1.6 * pixel);
  vPoint = position.xy;
  vStrength = strength.x;
  vRising = strength.y < 0.0 ? 1.0 : 0.0;
  vRadius = radius / pixel;
  view.xy += position.xy * radius;
  // À frente do próprio lampião, sem atravessar o que está mais perto.
  view.xyz *= 1.0 - min(0.4 / distance, 0.5);
  gl_Position = projectionMatrix * view;
  // O brilho do marco passa do corte da câmera.
  gl_Position.z = min(gl_Position.z, gl_Position.w * (1.0 - 1e-6));
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vPoint;
varying float vStrength;
varying float vRadius;
varying float vRising;
void main() {
  // Disco em degraus, como o resto do pixel art; pequeno, é só o miolo.
  vec2 p = vRadius > 8.0 ? (floor(vPoint * 8.0) + 0.5) / 8.0 : vPoint;
  float r = length(p);
  float core = vRadius < 3.0 ? 1.0 - smoothstep(0.55, 1.0, r) : 1.0 - smoothstep(0.18, 0.3, r);
  float halo = floor(max(1.0 - r, 0.0) * 5.0 + 0.5) / 5.0;
  float cover = max(core, halo * halo * 0.6) * vStrength;
  if (vRising > 0.0 && vRadius > 3.0) cover *= smoothstep(-0.35, 0.05, p.y);
  // Cor já multiplicada: cobre o céu claro da Tempestade, em vez de só somar a ele.
  gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.72, 0.3), core) * cover, cover * 0.8);
  #include <colorspace_fragment>
}
`;

/** Pontos de luz de todos os navios e as luzes avulsas, em um draw call. A névoa os encobre menos que ao casco (`lightSight`). */
export class LampGlow extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly centers = new InstancedBufferAttribute(new Float32Array(MAX_GLOWS * 3), 3).setUsage(DynamicDrawUsage);
  private readonly strengths = new InstancedBufferAttribute(new Float32Array(MAX_GLOWS * 2), 2).setUsage(DynamicDrawUsage);

  constructor() {
    const geometry = new InstancedBufferGeometry();
    super(
      geometry,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { screen: { value: new Vector2(1, 1) } },
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('center', this.centers);
    geometry.setAttribute('strength', this.strengths);
    geometry.instanceCount = 0;
    this.name = 'lamp-glow';
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  /** Quantos pontos estão no quadro. */
  get shown(): number {
    return this.geometry.instanceCount;
  }

  /** Chamar com os navios e a câmera já no lugar. Das avulsas, até `MAX_BEACONS`. */
  update(ships: readonly GlowingShip[], a: Atmosphere, eye: Vector3, beacons: readonly Beacon[] = []): void {
    let count = 0;
    this.position.copy(eye);
    const [at, facing] = [new Vector3(), new Vector3()];
    const add = (strength: number, size: number): void => {
      if (strength < 0.004) return;
      this.centers.setXYZ(count, at.x - eye.x, at.y - eye.y, at.z - eye.z);
      this.strengths.setXY(count++, strength, size);
    };
    for (const { x, y, z, reach, radius, power = 1, cover, sight, rising } of beacons.slice(0, MAX_BEACONS)) {
      const distance = at.set(x, y, z).distanceTo(eye);
      add((sight ?? power * glowSight(a, distance, reach, cover)) * (rising ? invLerp(...RISING_FADE, distance - radius) : 1), rising ? -radius : radius);
    }
    for (const { object, glow, lamps, own } of ships) {
      object.updateMatrixWorld();
      for (const { position, normal, source } of glow) {
        if (count === MAX_GLOWS || (own && normal)) continue;
        if (!(typeof source === 'number' ? lamps.isLit(source) : lamps.litIn(source))) continue;
        at.copy(position).applyMatrix4(object.matrixWorld);
        const toEye = facing.copy(eye).sub(at);
        const distance = toEye.length();
        let strength = lightSight(a, distance);
        if (normal) strength *= WINDOW_SHARE * Math.max(normal.clone().transformDirection(object.matrixWorld).dot(toEye.divideScalar(distance)), 0);
        if (own) strength *= NEAR_SHARE * Math.min(Math.max((distance - NEAR_FADE[0]) / (NEAR_FADE[1] - NEAR_FADE[0]), 0), 1);
        add(strength, 0);
      }
    }
    this.centers.needsUpdate = true;
    this.strengths.needsUpdate = true;
    this.geometry.instanceCount = count;
    this.visible = count > 0;
  }

  override onBeforeRender = (renderer: WebGLRenderer, _scene: unknown, camera: unknown): void => {
    const height = renderer.getDrawingBufferSize(new Vector2()).y;
    this.material.uniforms.screen.value.set(height, 1 / (camera as PerspectiveCamera).projectionMatrix.elements[5]);
  };
}

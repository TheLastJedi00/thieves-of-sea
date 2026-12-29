import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial, type Vector3 } from 'three';
import { landmarkContrast, silhouetteShare, type LandmarkView } from '../atmosphere/landmark';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { LANDMARK_GLSL, LANDMARK_UNIFORMS } from '../lighting/landmark-glsl';
import type { Island } from '../world/islands';
import type { Land } from '../world/land';
import { REGION_LOOKS } from './soil-looks';
import { DITHER_GLSL } from './terrain-material';

/** Direções em volta do cume e alturas em cada uma, do mar à borda da cratera. */
const DIRECTIONS = 24;
const HEIGHTS = [0, 0.14, 0.32, 0.55, 0.8, 1] as const;
/** Quanto a borda da cratera avança para o centro na silhueta: a forma distante da ilha real é mais pontuda que ela. */
const RIM_PULL = 0.5;
/** Passo da procura de cada altura, em metros. */
const STEP = 3;
/** Contraste abaixo do qual o marco não se distingue do céu. */
const UNSEEN = 0.005;
/** Números do índice na faixa entre duas direções. */
const SECTOR = 6 * (HEIGHTS.length - 1);

type Ground = Pick<Land, 'terrainAt' | 'soilAt'>;

/** Contorno da ilha visto de longe: em cada direção, o ponto mais de fora de cada altura. A cor é a do solo dali. */
export function silhouetteGeometry(island: Island, { terrainAt, soilAt }: Ground): BufferGeometry {
  const peak = island.forms.reduce((a, b) => (b.kind !== 'crater' && b.height > a.height ? b : a));
  const [x, z] = [island.x + peak.x, island.z + peak.z];
  const [positions, colors, color]: [number[], number[], Color] = [[], [], new Color()];
  const steps = Math.ceil((island.radius + island.shoal) / STEP);
  const looks = REGION_LOOKS[island.region].soils;
  for (let i = 0; i < DIRECTIONS; i++) {
    const turn = (2 * Math.PI * i) / DIRECTIONS;
    const [dx, dz] = [Math.sin(turn), -Math.cos(turn)];
    const profile = Array.from({ length: steps + 1 }, (_, k) => terrainAt(x + dx * k * STEP, z + dz * k * STEP));
    const top = Math.max(...profile);
    for (const share of HEIGHTS) {
      const y = share * top;
      let out = profile.length - 1;
      while (profile[out] < y) out--;
      const [inside, outside] = [profile[out], profile[out + 1] ?? profile[out]];
      const edge = STEP * (out + (inside > outside ? Math.min(1, (inside - y) / (inside - outside)) : 0));
      const away = share === 1 ? (1 - RIM_PULL) * edge : edge;
      positions.push(x - island.x + dx * away, y, z - island.z + dz * away);
      // Média em volta: um solo só no ponto exato mancharia a face inteira.
      const sum = new Color(0);
      for (const [ex, ez] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]]) sum.add(color.set((looks[soilAt(x + dx * away + ex, z + dz * away + ez).kind] ?? looks.rock!).color));
      colors.push(sum.r / 5, sum.g / 5, sum.b / 5);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < DIRECTIONS; i++) {
    const [a, b] = [i * HEIGHTS.length, ((i + 1) % DIRECTIONS) * HEIGHTS.length];
    for (let k = 0; k < HEIGHTS.length - 1; k++) index.push(a + k, a + k + 1, b + k + 1, a + k, b + k + 1, b + k);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  geometry.computeVertexNormals();
  return geometry;
}

const VERTEX = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vAtmosphereRay;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vAtmosphereRay = mvPosition.xyz * mat3(viewMatrix);
  vColor = color;
  vNormal = normal;
  gl_Position = projectionMatrix * mvPosition;
  // No plano de fundo: tudo a cobre, e o corte da câmera não a alcança.
  gl_Position.z = gl_Position.w;
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
${LANDMARK_GLSL}
${DITHER_GLSL}
uniform float share;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vAtmosphereRay;
void main() {
  // Os pontos que a ilha real deixou.
  if (!terrainHidden(1.0 - share)) discard;
  // A luz direta entra em \`atmosphereFlatLight\` com 60%; aqui, com a inclinação da face.
  vec3 light = atmosphereFlatLight + atmosphereSunLight * RECIPROCAL_PI * (max(dot(normalize(vNormal), atmosphereSun), 0.0) - 0.6);
  float seen = landmarkSeen(vAtmosphereRay);
  vec3 air = atmosphereSky(normalize(vAtmosphereRay));
  // Onde ela some no ar ou atrás de uma tempestade, fica o céu já desenhado, com astros e nuvens.
  gl_FragColor = vec4(mix(air, vColor * max(light, 0.0), seen), smoothstep(0.0, 0.06, seen) * (1.0 - landmarkCover));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** O marco do mapa além do alcance das ilhas: um contorno sobre o céu, em 1 draw call. */
export class Silhouette extends Mesh<BufferGeometry, ShaderMaterial> {
  private readonly sectors: Uint16Array;
  private facing = -1;

  constructor(readonly island: Island, land: Ground) {
    super(
      silhouetteGeometry(island, land),
      new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...ATMOSPHERE_UNIFORMS, ...LANDMARK_UNIFORMS, share: { value: 0 } }, transparent: true, depthWrite: false }),
    );
    this.name = 'silhouette';
    this.position.set(island.x, 0, island.z);
    this.sectors = (this.geometry.index!.array as Uint16Array).slice();
    // Além do corte da câmera, o Three.js a tiraria do quadro.
    this.frustumCulled = false;
    // A primeira do que tem transparência: logo depois do céu.
    this.renderOrder = -1;
    this.visible = false;
  }

  /** Quanto da ilha real se desenha nesta distância, de 0 a 1: a troca é fixa, e a névoa não a antecipa. */
  sightAt(view: LandmarkView, eye: Readonly<Vector3>): number {
    const distance = this.awayFrom(eye);
    return landmarkContrast(view, distance, this.island.height) > UNSEEN ? 1 - silhouetteShare(distance) : 0;
  }

  /** `real` é quanto da ilha real está no quadro: a silhueta fica com o resto do pontilhado. */
  update(view: LandmarkView, eye: Readonly<Vector3>, real: number): void {
    this.visible = real < 1 && landmarkContrast(view, this.awayFrom(eye), this.island.height) > UNSEEN;
    this.material.uniforms.share.value = 1 - real;
    if (this.visible) this.sort(eye);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private awayFrom({ x, z }: Readonly<Vector3>): number {
    return Math.hypot(x - this.position.x, z - this.position.z);
  }

  /** Sem profundidade gravada, a ordem das faixas é que põe o lado de cá na frente. */
  private sort({ x, z }: Readonly<Vector3>): void {
    const turn = Math.atan2(x - this.position.x, this.position.z - z) / (2 * Math.PI);
    const facing = Math.round(turn * DIRECTIONS);
    if (facing === this.facing) return;
    this.facing = facing;
    const index = this.geometry.index!;
    const gap = (sector: number): number => {
      const off = Math.abs((((sector + 0.5 - facing) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS);
      return Math.min(off, DIRECTIONS - off);
    };
    const order = Array.from({ length: DIRECTIONS }, (_, i) => i).sort((a, b) => gap(b) - gap(a));
    order.forEach((sector, i) => (index.array as Uint16Array).set(this.sectors.subarray(sector * SECTOR, (sector + 1) * SECTOR), i * SECTOR));
    index.needsUpdate = true;
  }
}

import { BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, ShaderMaterial, ZeroFactor, type Vector3 } from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS } from '../../lighting/atmosphere-glsl';
import type { Vec3 } from '../../player/nav';
import { openingAxes, type WallOpening } from '../openings';

/** Comprimento máximo de um feixe, em metros: com o astro baixo, ele se perde na poeira antes do piso. */
export const SHAFT_REACH = 6;
/** Descida mínima da luz por metro, para a conta do piso não dividir por zero. */
const MIN_DESCENT = 0.02;
/** Inclinação da luz para dentro da janela em que o feixe chega à força total. */
const FULL_ENTRY = 0.35;
const STRENGTH = 0.035;

export interface ShaftWindow {
  opening: WallOpening;
  /** Piso do cômodo sob a janela, no espaço do navio. */
  floorY: number;
}

/** Quanto o feixe anda na direção `light` (unitária, para baixo) a partir da altura `y`, sem passar do piso. */
export const shaftLength = (y: number, floorY: number, light: Readonly<Vec3>): number =>
  Math.min(Math.max(y - floorY, 0) / Math.max(-light.y, MIN_DESCENT), SHAFT_REACH);

/** Força do feixe, de 0 a 1: zero se a luz não entra pela janela. `outward` aponta para fora do cômodo. */
export const shaftEntry = (outward: Readonly<Vec3>, light: Readonly<Vec3>): number => {
  const into = -(outward.x * light.x + outward.y * light.y + outward.z * light.z);
  return Math.min(Math.max(into / FULL_ENTRY, 0), 1);
};

const VERTEX = /* glsl */ `
attribute vec3 outward;
attribute float floorY;
attribute float along; // 0 na janela, 1 no fim do feixe
uniform vec3 atmosphereSun;
varying float vAlong;
varying float vEntry;
varying vec3 vView;

void main() {
  // Direção da luz no espaço do navio (vetor × rotação = pela inversa).
  vec3 light = -(atmosphereSun * mat3(modelMatrix));
  vEntry = clamp(-dot(outward, light) / ${FULL_ENTRY}, 0.0, 1.0);
  float reach = min(max(position.y - floorY, 0.0) / max(-light.y, ${MIN_DESCENT}), ${SHAFT_REACH.toFixed(1)});
  vec3 p = position + light * reach * along;
  vAlong = along;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vView = mvPosition.xyz;
  // Sem luz entrando, o feixe sai da tela.
  gl_Position = vEntry > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMOSPHERE_GLSL}
varying float vAlong;
varying float vEntry;
varying vec3 vView;

void main() {
  // As faces do feixe somem de perfil: ele parece cheio, e não uma caixa oca.
  vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
  float facing = abs(dot(normal, normalize(vView)));
  float fade = (1.0 - vAlong) * (1.0 - vAlong) * vEntry * smoothstep(0.0, 0.6, facing) * smoothstep(0.3, 1.2, length(vView));
  gl_FragColor = vec4(atmosphereSunLight * atmosphereSunClear * ${STRENGTH} * fade, 1.0);
}
`;

const material = new ShaderMaterial({
  vertexShader: VERTEX,
  fragmentShader: FRAGMENT,
  uniforms: ATMOSPHERE_UNIFORMS,
  transparent: true,
  // Soma a cor sem mexer no alfa, que no Ultra diz o que emite luz.
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneFactor,
  blendSrcAlpha: ZeroFactor,
  depthWrite: false,
  side: DoubleSide,
  forceSinglePass: true,
});

/**
 * Feixes de luz das janelas, em um só draw call: quatro faces por janela, esticadas no vertex
 * shader da vidraça até o piso, na direção do astro. Começa invisível; quem desenha liga com o
 * jogador dentro de um cômodo.
 */
export function buildShafts(windows: readonly ShaftWindow[]): Mesh<BufferGeometry, ShaderMaterial> {
  const position: number[] = [];
  const outward: number[] = [];
  const floor: number[] = [];
  const along: number[] = [];
  for (const { opening, floorY } of windows) {
    const { center, normal, width, height, depth } = opening;
    const { right, up } = openingAxes(opening);
    const corner = (x: number, y: number): Vector3 =>
      center.clone().addScaledVector(right, (x * width) / 2).addScaledVector(up, (y * height) / 2).addScaledVector(normal, depth[0]);
    const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 4];
      for (const [p, t] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]] as const) {
        position.push(p.x, p.y, p.z);
        outward.push(normal.x, normal.y, normal.z);
        floor.push(floorY);
        along.push(t);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('outward', new Float32BufferAttribute(outward, 3));
  geometry.setAttribute('floorY', new Float32BufferAttribute(floor, 1));
  geometry.setAttribute('along', new Float32BufferAttribute(along, 1));
  const mesh = new Mesh(geometry, material);
  mesh.name = 'shafts';
  // As faces só existem esticadas na GPU.
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

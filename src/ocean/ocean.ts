import { Mesh, MeshLambertMaterial, Vector2, type BufferGeometry, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { WAVES, seaMoment, type SeaMix } from '../sea/waves';
import { HullCutouts, HULL_CUTOUTS_GLSL, type OceanShip } from './hull-cutouts';
import { CENTER_STEP, createOceanGrid } from './ocean-grid';
import { WAVES_GLSL } from './wave-glsl';

const inject = (source: string, chunk: string, code: string): string => {
  const include = `#include <${chunk}>`;
  if (!source.includes(include)) throw new Error(`Shader sem ${include}`);
  return source.replace(include, code);
};

/**
 * Superfície do mar: uma malha em anéis, deslocada no vertex shader pelas mesmas ondas que a
 * lógica usa (`src/sea`). A parte fina acompanha o navio em foco, e a água é recortada dentro
 * dos cascos.
 */
export class Ocean extends Mesh<BufferGeometry, MeshLambertMaterial> {
  private readonly cutouts = new HullCutouts();
  private readonly uniforms = {
    ...this.cutouts.uniforms,
    waveAmplitudes: { value: new Array<number>(WAVES.length).fill(0) },
    wavePhases: { value: new Array<number>(WAVES.length).fill(0) },
    /** Navio em foco, relativo ao centro da malha. */
    waveFocus: { value: new Vector2() },
  };

  constructor() {
    super(createOceanGrid(), new MeshLambertMaterial({ color: '#2f7896' }));
    this.name = 'ocean';
    // O deslocamento só existe na GPU, e a malha cerca sempre o navio em foco.
    this.frustumCulled = false;
    this.material.onBeforeCompile = (shader) => this.compile(shader);
  }

  /** Navios na água (até `MAX_HULLS`), que ficam secos por dentro. */
  setShips(ships: readonly OceanShip[]): void {
    this.cutouts.set(ships);
  }

  /** Leva a malha ao navio em foco e as ondas ao instante `t`. Chamar depois de mover os navios. */
  update(mix: SeaMix, t: number, focus: Vector3): void {
    const x = Math.round(focus.x / CENTER_STEP) * CENTER_STEP;
    const z = Math.round(focus.z / CENTER_STEP) * CENTER_STEP;
    this.position.set(x, 0, z);
    // Fases relativas ao centro da malha: a GPU só vê coordenadas pequenas.
    const sea = seaMoment(mix, t, { originX: x, originZ: z });
    this.uniforms.waveAmplitudes.value = [...sea.amplitudes];
    this.uniforms.wavePhases.value = [...sea.phases];
    this.uniforms.waveFocus.value.set(focus.x - x, focus.z - z);
    this.cutouts.update();
  }

  private compile(shader: WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, this.uniforms);
    let vertex = shader.vertexShader;
    vertex = inject(vertex, 'common', `#include <common>\n${WAVES_GLSL}\nuniform vec2 waveFocus;\nvarying vec3 vOceanWorld;`);
    vertex = inject(
      vertex,
      'beginnormal_vertex',
      `vec3 objectNormal;
float oceanCompression;
vec3 oceanOffset = oceanWave(position.xz, length(position.xz - waveFocus), objectNormal, oceanCompression);`,
    );
    vertex = inject(vertex, 'begin_vertex', 'vec3 transformed = position + oceanOffset;');
    vertex = inject(vertex, 'project_vertex', '#include <project_vertex>\nvOceanWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.vertexShader = vertex;
    shader.fragmentShader = inject(shader.fragmentShader, 'common', `#include <common>\nvarying vec3 vOceanWorld;\n${HULL_CUTOUTS_GLSL}`).replace(
      'void main() {',
      'void main() {\n  if (insideHull(vOceanWorld)) discard;',
    );
  }
}

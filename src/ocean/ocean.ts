import { Mesh, Vector2, Vector3, type BufferGeometry, type Camera, type MeshLambertMaterial, type Scene, type WebGLRenderer } from 'three';
import { ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { seaWeather, type SeaState } from '../sea/sea-state';
import { seaMoment, surfaceAt, type SeaMoment } from '../sea/waves';
import { HullCutouts, type OceanShip } from './hull-cutouts';
import { CENTER_STEP, createOceanGrid, drawnIndices } from './ocean-grid';
import { SHORE } from './shore-map';
import { surfPhase } from './surf';
import { createWaterMaterial, createWaterUniforms, updateWaterUniforms } from './water-material';
import { WaterPasses } from './water-passes';
import { createWaveUniforms, setWaveUniforms } from './wave-glsl';

/**
 * Superfície do mar: uma malha em anéis, deslocada no vertex shader pelas mesmas ondas que a
 * lógica usa (`src/sea`). A parte fina acompanha o navio em foco, e a água é recortada dentro
 * dos cascos.
 */
export class Ocean extends Mesh<BufferGeometry, MeshLambertMaterial> {
  /** Renders extras da transparência e do reflexo: chamar `passes.render` antes de cada quadro. */
  readonly passes = new WaterPasses();
  private readonly cutouts = new HullCutouts();
  private focusShip: OceanShip | null = null;
  private last: number | null = null;
  private readonly grid = createOceanGrid();
  private readonly uniforms = {
    ...this.cutouts.uniforms,
    ...this.passes.uniforms,
    ...createWaterUniforms(),
    ...createWaveUniforms(),
    /** Navio em foco, relativo ao centro da malha. */
    waveFocus: { value: new Vector2() },
  };

  constructor() {
    super();
    this.geometry = this.grid.geometry;
    this.name = 'ocean';
    // O deslocamento só existe na GPU, e a malha cerca sempre o navio em foco.
    this.frustumCulled = false;
    this.material = createWaterMaterial(this.uniforms);
    this.receiveShadow = true;
  }

  /** Navios na água (até `MAX_HULLS`), que ficam secos por dentro. O primeiro é o do reflexo. */
  setShips(ships: readonly OceanShip[]): void {
    this.focusShip = ships[0] ?? null;
    this.cutouts.set(ships);
    this.passes.setShips(ships.map(({ object }) => object));
  }

  /** Leva a malha ao navio em foco e as ondas ao instante `t`. Chamar depois de mover os navios. */
  update(state: SeaState, t: number, focus: Vector3): void {
    const x = Math.round(focus.x / CENTER_STEP) * CENTER_STEP;
    const z = Math.round(focus.z / CENTER_STEP) * CENTER_STEP;
    this.position.set(x, 0, z);
    SHORE.follow(focus.x, focus.z);
    // Fases relativas ao centro da malha: a GPU só vê coordenadas pequenas.
    const sea = seaMoment(state, t, { originX: x, originZ: z });
    setWaveUniforms(this.uniforms, sea);
    this.uniforms.waveFocus.value.set(focus.x - x, focus.z - z);
    updateWaterUniforms(this.uniforms, seaWeather(state, t, focus.x, focus.z), t - (this.last ?? t), x, z);
    this.uniforms.surfPhase.value = surfPhase(t);
    this.last = t;
    this.cutouts.update(this.position);
    this.passes.center.copy(this.position);
    this.passes.mirrorHeight = this.waterUnderShip(sea);
  }

  /** O Three.js chama antes de desenhar a malha, já com a câmera do quadro no lugar. */
  override onBeforeRender = (_renderer: WebGLRenderer, _scene: Scene, camera: Camera): void => {
    const [x, y, z] = camera.matrixWorld.elements.slice(12, 15);
    const { x: fogDensity, y: fogHeight, z: fogStart, w: fogEnd } = ATMOSPHERE_UNIFORMS.atmosphereFog.value;
    this.uniforms.waterEye.value.set(x, y, z).sub(this.position);
    this.geometry.setDrawRange(0, drawnIndices(this.grid, { fogDensity, fogHeight, fogStart, fogEnd }, x - this.position.x, z - this.position.z, y));
  };

  /** Altura média da água ao longo do navio em foco. */
  private waterUnderShip(sea: SeaMoment): number {
    if (!this.focusShip) return 0;
    const { object, length } = this.focusShip;
    const points = [-0.4, -0.2, 0, 0.2, 0.4].map((s) => object.localToWorld(new Vector3(0, 0, s * length)).sub(this.position));
    return points.reduce((sum, p) => sum + surfaceAt(sea, p.x, p.z).height, 0) / points.length;
  }
}

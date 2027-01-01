import { Mesh, Vector2, Vector3, type BufferGeometry, type Camera, type MeshBasicMaterial, type MeshLambertMaterial, type Scene, type Texture, type WebGLRenderer } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { ATMOSPHERE_UNIFORMS } from '../lighting/atmosphere-glsl';
import { seaWeather, type SeaState } from '../sea/sea-state';
import { seaMoment, surfaceAt } from '../sea/waves';
import { HullCutouts, type OceanShip } from './hull-cutouts';
import { CENTER_STEP, createOceanGrid, drawnIndices } from './ocean-grid';
import { SHORE } from './shore-map';
import { surfPhase } from './surf';
import { createAirUniforms, createUndersideMaterial, setAir } from './underside-material';
import { createWaterMaterial, createWaterUniforms, updateWaterUniforms } from './water-material';
import { WaterPasses } from './water-passes';
import { createWaveUniforms, setWaveUniforms } from './wave-glsl';

/**
 * Superfície do mar: uma malha em anéis, deslocada no vertex shader pelas mesmas ondas que a
 * lógica usa (`src/sea`). A parte fina, o detalhe e a janela da costa acompanham o foco, e a água é
 * recortada dentro dos cascos.
 */
export class Ocean extends Mesh<BufferGeometry, MeshLambertMaterial | MeshBasicMaterial> {
  /** Renders extras da transparência e do reflexo: chamar `passes.render` antes de cada quadro. */
  readonly passes = new WaterPasses();
  private readonly cutouts = new HullCutouts();
  private mirroredShip: OceanShip | null = null;
  private last: number | null = null;
  private readonly grid = createOceanGrid();
  private readonly uniforms = {
    ...this.cutouts.uniforms,
    ...this.passes.uniforms,
    ...createWaterUniforms(),
    ...createWaveUniforms(),
    /** O foco, a partir do centro da malha. */
    waveFocus: { value: new Vector2() },
    ...createAirUniforms(),
  };
  private readonly surface = createWaterMaterial(this.uniforms);
  private readonly underside = createUndersideMaterial(this.uniforms);

  constructor() {
    super();
    this.geometry = this.grid.geometry;
    this.name = 'ocean';
    // O deslocamento só existe na GPU, e a malha cerca sempre o foco.
    this.frustumCulled = false;
    this.material = this.surface;
    this.receiveShadow = true;
  }

  /** Navios na água (até `MAX_HULLS`), que ficam secos por dentro. O primeiro é o do reflexo. */
  setShips(ships: readonly OceanShip[]): void {
    this.mirroredShip = ships[0] ?? null;
    this.cutouts.set(ships);
    this.passes.setShips(ships.map(({ object }) => object));
  }

  /**
   * Leva a malha ao foco e as ondas ao instante `t`. O foco vem de `focusOf`: o navio ou, longe
   * dele, quem olha. Os cascos têm detalhe em volta de qualquer jeito. Chamar depois de mover os navios.
   */
  update(state: SeaState, t: number, focus: { readonly x: number; readonly z: number }): void {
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
    this.passes.mirrorHeight = this.waterUnderShip(state, t);
  }

  /** A esteira dos navios, ou `null` sem nenhum em marcha por perto. `x` e `z` são o centro do mapa no mundo. */
  setWake(wake: { readonly texture: Texture; readonly x: number; readonly z: number; readonly reach: number; readonly detail: boolean } | null): void {
    const { wakeMap, wakeFrame } = this.uniforms;
    if (!wake) return void wakeFrame.value.setZ(0);
    wakeMap.value = wake.texture;
    wakeFrame.value.set(wake.x - this.position.x, wake.z - this.position.z, 1 / wake.reach, wake.detail ? 1 : 0);
  }

  /** O desenho das marolas, para a água do porão. */
  get ripples(): Pick<ReturnType<typeof createWaterUniforms>, 'waterTexture' | 'waterDrift'> {
    return this.uniforms;
  }

  /** O ponto está dentro do casco de um navio, onde não há água. */
  isInsideHull(point: Readonly<Vector3>): boolean {
    return this.cutouts.contains(point);
  }

  /** Mostra a superfície por dentro, com o céu `air` do lado de fora, ou, com `null`, por cima. É sempre um draw call. */
  seeFromBelow(air: Atmosphere | null): void {
    this.material = air ? this.underside : this.surface;
    if (air) setAir(this.uniforms, air);
  }

  /** O Three.js chama antes de desenhar a malha, já com a câmera do quadro no lugar. */
  override onBeforeRender = (_renderer: WebGLRenderer, _scene: Scene, camera: Camera): void => {
    const [x, y, z] = camera.matrixWorld.elements.slice(12, 15);
    const { x: fogDensity, y: fogHeight, z: fogStart, w: fogEnd } = ATMOSPHERE_UNIFORMS.atmosphereFog.value;
    this.uniforms.waterEye.value.set(x, y, z).sub(this.position);
    this.geometry.setDrawRange(0, drawnIndices(this.grid, { fogDensity, fogHeight, fogStart, fogEnd }, x - this.position.x, z - this.position.z, y));
  };

  /** Altura média da água ao longo do navio do reflexo, que pode estar longe do foco. */
  private waterUnderShip(state: SeaState, t: number): number {
    if (!this.mirroredShip) return 0;
    const { object, length } = this.mirroredShip;
    const { x: originX, z: originZ } = object.position;
    const sea = seaMoment(state, t, { originX, originZ });
    const points = [-0.4, -0.2, 0, 0.2, 0.4].map((s) => object.localToWorld(new Vector3(0, 0, s * length)).sub(object.position));
    return points.reduce((sum, p) => sum + surfaceAt(sea, p.x, p.z).height, 0) / points.length;
  }
}

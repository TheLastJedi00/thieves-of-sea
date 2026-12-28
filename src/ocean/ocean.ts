import { Mesh, Vector2, type BufferGeometry, type MeshLambertMaterial, type Vector3 } from 'three';
import { WAVES, seaMoment, type SeaMix } from '../sea/waves';
import { HullCutouts, type OceanShip } from './hull-cutouts';
import { CENTER_STEP, createOceanGrid } from './ocean-grid';
import { createWaterMaterial, createWaterUniforms, updateWaterUniforms } from './water-material';
import { WaterPasses } from './water-passes';

/**
 * Superfície do mar: uma malha em anéis, deslocada no vertex shader pelas mesmas ondas que a
 * lógica usa (`src/sea`). A parte fina acompanha o navio em foco, e a água é recortada dentro
 * dos cascos.
 */
export class Ocean extends Mesh<BufferGeometry, MeshLambertMaterial> {
  /** Renders extras da transparência: chamar `passes.render` antes de cada quadro. */
  readonly passes = new WaterPasses();
  private readonly cutouts = new HullCutouts();
  private readonly uniforms = {
    ...this.cutouts.uniforms,
    ...this.passes.uniforms,
    ...createWaterUniforms(),
    waveAmplitudes: { value: new Array<number>(WAVES.length).fill(0) },
    wavePhases: { value: new Array<number>(WAVES.length).fill(0) },
    /** Navio em foco, relativo ao centro da malha. */
    waveFocus: { value: new Vector2() },
  };

  constructor() {
    super(createOceanGrid());
    this.name = 'ocean';
    // O deslocamento só existe na GPU, e a malha cerca sempre o navio em foco.
    this.frustumCulled = false;
    this.material = createWaterMaterial(this.uniforms);
  }

  /** Navios na água (até `MAX_HULLS`), que ficam secos por dentro. */
  setShips(ships: readonly OceanShip[]): void {
    this.cutouts.set(ships);
    this.passes.setShips(ships.map(({ object }) => object));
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
    updateWaterUniforms(this.uniforms, mix, t, x, z, sea.amplitudes);
    this.cutouts.update();
  }
}

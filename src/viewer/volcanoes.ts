import type { Scene, Vector3 } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import { coverTo, type LandmarkView } from '../atmosphere/landmark';
import type { StormSky } from '../atmosphere/storm-sky';
import type { Weather } from '../climate/climate';
import type { Storm } from '../climate/storms';
import { Effects } from '../effects/effects';
import type { VolcanoField } from '../effects/volcanoes';
import { isPulsing, setPulse } from '../islands/heat-glow';
import type { Beacon } from '../lighting/lamp-glow';
import type { Terrain } from '../islands/terrain';
import { Silhouette } from '../islands/silhouette';
import { setLandmark } from '../lighting/landmark-glsl';
import { LAND } from '../world/land';
import { GLOW_PEAK, haloRadius, LANDMARK_ID, volcanoAt, volcanoes } from '../world/volcano';

const MOUNTAIN = volcanoes().find(({ id }) => id === LANDMARK_ID)!;
/** Lugares das partículas: 168 ocupados no pior caso, ou 88 no nível Baixo. */
export const VOLCANO_PARTICLES = 192;

/** O que há em volta de quem olha, no quadro. */
export interface VolcanoWeather {
  readonly atmosphere: Atmosphere;
  readonly sky: StormSky;
  readonly weather: Weather;
  readonly border: number;
  readonly storms: readonly Storm[];
  /** Quanto do mar vem do clima do lugar (ver `wallsInSight`). */
  readonly share: number;
}

/** Os vulcões na cena: atividade, fumaça, faíscas e o véu do Monte Trovão. Tudo sai do relógio. */
export class Volcanoes {
  readonly effects: Effects;
  /** De onde nasce cada partícula: baixado depois do começo (`kindle`). */
  private field: VolcanoField | null = null;
  private coarse: boolean;
  readonly silhouette = new Silhouette(MOUNTAIN.island, LAND);
  private view: LandmarkView | null = null;
  private readonly peak = MOUNTAIN.mouth!;
  private readonly pulsing = volcanoes().map(({ id }) => id).filter(isPulsing);
  private last = -Infinity;
  /** O olho está debaixo d'água: nem o marco nem a fumaça se veem. */
  submerged = false;
  /** O brilho de cada boca, para `LampGlow`. */
  beacons: readonly Beacon[] = [];

  constructor(scene: Scene, start: number, coarse = false) {
    this.effects = new Effects(start, { capacity: VOLCANO_PARTICLES, volcanic: true });
    this.low = this.coarse = coarse;
    scene.add(this.effects, this.silhouette);
  }

  /** Traz a fumaça e as faíscas. Elas já entram como se sempre tivessem estado lá. */
  async kindle(): Promise<void> {
    const { VolcanoField } = await import('../effects/volcanoes');
    this.field = new VolcanoField(volcanoes(), LAND.terrainAt, this.coarse);
  }

  /** Metade das partículas, no nível Baixo. */
  set low(coarse: boolean) {
    this.coarse = coarse;
    if (this.field) this.field.low = coarse;
    this.field?.reset();
    this.effects.reset();
    this.effects.limit = coarse ? VOLCANO_PARTICLES / 2 : VOLCANO_PARTICLES;
  }

  /** Leva tudo até `t`. Chamar com a câmera já no lugar, antes das ilhas. */
  update(t: number, eye: Vector3, { atmosphere, sky, weather, border, storms, share }: VolcanoWeather): void {
    for (const id of this.pulsing) setPulse(id, volcanoAt(id, t).glow);

    const { peak, effects, field } = this;
    const top = { x: peak.x, y: peak.rim, z: peak.z };
    const view: LandmarkView = { atmosphere, weather, border, cover: coverTo(storms, eye, top, share), eyeY: eye.y };
    this.view = view;
    setLandmark(view, coverTo(storms.filter(({ id }) => !sky.walls.some((wall) => wall.id === id)), eye, top, share));

    this.beacons = volcanoes().flatMap(({ id, glow }): Beacon[] => {
      if (!glow) return [];
      const activity = volcanoAt(id, t);
      return [{ x: glow.x, y: glow.y, z: glow.z, reach: glow.reach, radius: haloRadius(glow, activity), power: activity.glow / GLOW_PEAK, cover: coverTo(storms, eye, glow, share), rising: true }];
    });

    // Com o relógio de volta, `advance` devolve de novo o que está no ar.
    if (t < this.last) effects.reset();
    this.last = t;
    effects.follow(eye);
    if (field) effects.put(field.advance(t, eye));
    effects.update(t, atmosphere);
    effects.visible &&= !this.submerged;
  }

  /** Desenha as ilhas com `draw`, com o marco na distância dele, e deixa à silhueta o que falta dele. */
  drawLandmark(terrain: Terrain, eye: Vector3, draw: () => void): void {
    const { silhouette, view } = this;
    if (this.submerged) {
      terrain.landmark = null;
      silhouette.visible = false;
      draw();
      return;
    }
    terrain.landmark = { island: silhouette.island, sight: silhouette.sightAt(view!, eye) };
    draw();
    silhouette.update(view!, eye, terrain.sightOf(silhouette.island));
  }
}

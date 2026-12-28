import { Color, Vector3, type ColorRepresentation } from 'three';
import { MeshBuilder } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER, decalSize, surfaceLayer, type DecalName } from '../../textures/surfaces';
import type { HullShape } from '../hull-shape';
import { ShipLayout, detailScale } from '../layout';
import { openingVolume, type WallOpening } from '../openings';
import type { ShipConfig } from '../types';

const UP = new Vector3(0, 1, 0);
const WHITE = new Color('#ffffff');

export interface AnchorSpec {
  name: string;
  position: Vector3;
  /** Direção para onde o ponto "olha" (ex.: boca do canhão). */
  direction?: Vector3;
}

/** Tudo o que as peças precisam para se construir: um builder por material, cordame e pontos de referência. */
export class PartContext {
  /** Peças opacas (casco, convés, mastros, canhões...). */
  readonly solid = new MeshBuilder();
  /** Velas e bandeira (dupla face, cor clara). */
  readonly sails = new MeshBuilder();
  /** Pares de pontos do cordame (LineSegments). */
  readonly rigging: number[] = [];
  readonly anchors: AnchorSpec[] = [];
  /** Fator de escala de detalhes em relação a um navio de 22 m. */
  readonly detailScale: number;
  /** Disposição de canhões, escotilha, escadas e aberturas, calculada antes da geometria. */
  readonly layout: ShipLayout;

  constructor(
    readonly config: ShipConfig,
    readonly shape: HullShape,
  ) {
    this.detailScale = detailScale(config);
    this.layout = new ShipLayout(config, shape);
  }

  line(a: Vector3, b: Vector3): void {
    this.rigging.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  /**
   * Peça única recortada de uma camada (janela, porta, portinhola), em um quad vertical
   * voltado para `normal`, com o tamanho exato do recorte a 64 px/m. Fica 3 cm à frente
   * de `center` para não disputar profundidade com a parede. `tint` tinge o recorte.
   */
  decal(name: DecalName, center: Vector3, normal: Vector3, tint: ColorRepresentation = WHITE): void {
    const decal = DECALS[name];
    const { width, height } = decalSize(decal);
    const n = normal.clone().normalize();
    const right = new Vector3().crossVectors(UP, n).normalize();
    const up = new Vector3().crossVectors(n, right);
    const origin = center.clone().addScaledVector(n, 0.03);
    const corner = (sx: number, sy: number) => origin.clone().addScaledVector(right, (sx * width) / 2).addScaledVector(up, (sy * height) / 2);
    const u0 = decal.x / TEXELS_PER_METER;
    const v0 = decal.y / TEXELS_PER_METER;
    const u1 = u0 + width;
    const v1 = v0 + height;
    this.solid.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), { layer: surfaceLayer(decal.surface), tint: new Color(tint) }, {
      uvs: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]],
    });
  }

  /** Executa `build` abrindo, na geometria, os vãos das paredes indicadas. */
  withOpenings(walls: readonly WallOpening['wall'][], build: () => void): void {
    const openings = this.layout.wallOpenings.filter((o) => walls.includes(o.wall));
    this.solid.cutting(openings.map(openingVolume), build);
  }

  anchor(name: string, position: Vector3, direction?: Vector3): void {
    this.anchors.push({ name, position: position.clone(), direction: direction?.clone() });
  }
}

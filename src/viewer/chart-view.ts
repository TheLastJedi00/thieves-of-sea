import { Color, DataArrayTexture, Mesh, SRGBColorSpace, type BufferAttribute, type MeshLambertMaterial, type Vector3 } from 'three';
import { CHART, inChart, shipOnChart, snapView, toChart, type ChartView as View } from '../controls/chart';
import { MAX_MARKERS } from '../controls/chart-markers';
import { viewOf, type Chart } from '../controls/chart-table';
import { MeshBuilder, SURFACE_AO_ATTRIBUTE, SURFACE_ZONES_ATTRIBUTE, v3, type UV } from '../core/mesh-builder';
import type { ShipPlace } from '../sea/ship-motion';
import { LAMP_ZONES, zoneOf } from '../ships/lamp-zones';
import { CHART_TEXTURE, createChartPixels, drawChart, SPRITES, type Sprite } from '../textures/chart-art';
import { createSurfaceMaterial, type LampUniforms } from '../textures/surface-material';
import { LAYER_SIZE, TEXELS_PER_METER } from '../textures/surfaces';

/** O pergaminho sobre o tampo de 1 × 0,75 m, em metros: sobra uma beira de madeira. */
export const CHART_SIZE = { x: 0.94, z: (0.94 * CHART.height) / CHART.width } as const;
const PIXEL = CHART_SIZE.x / CHART.width;
/** Alturas sobre o tampo: o papel, os marcadores e o navio. */
const LIFT = { map: 0.003, marker: 0.004, ship: 0.005 } as const;
/** Céu que o tampo vê, pelas janelas de popa. */
const TABLE_SKY = 0.05;

const PAINT = { layer: 0, tint: new Color(1, 1, 1) };
/** Vértices de um quad, sem índice. */
const QUAD = 6;

/** UV do material de superfície, que conta em metros a 64 px/m. */
const uvAt = (x: number, y: number): UV => [((x / CHART_TEXTURE.width) * LAYER_SIZE) / TEXELS_PER_METER, ((y / CHART_TEXTURE.height) * LAYER_SIZE) / TEXELS_PER_METER];

/** Relevo nenhum: a luz sobre o papel é lisa. */
const flatNormals = (): DataArrayTexture => {
  const texture = new DataArrayTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, 1);
  texture.needsUpdate = true;
  return texture;
};

/** Mapa, marcadores e navio, nesta ordem. As figuras são postas no lugar a cada quadro. */
function chartGeometry() {
  const b = new MeshBuilder();
  const place = ({ x, y, w, h }: Sprite) =>
    b.quad(v3(0, 0, 0), v3(-1, 0, 0), v3(-1, 0, 1), v3(0, 0, 1), PAINT, { uvs: [uvAt(x, y + h), uvAt(x + w, y + h), uvAt(x + w, y), uvAt(x, y)] });
  place({ x: 0, y: 0, w: CHART.width, h: CHART.height });
  for (let i = 0; i < MAX_MARKERS; i++) place(SPRITES.marker);
  place(SPRITES.ship);
  const geometry = b.toGeometry();
  (geometry.getAttribute(SURFACE_ZONES_ATTRIBUTE) as BufferAttribute).array.fill(zoneOf('cabin') * (1 + LAMP_ZONES.length));
  (geometry.getAttribute(SURFACE_AO_ATTRIBUTE) as BufferAttribute).array.fill(TABLE_SKY);
  return geometry;
}

/**
 * Para quem lê, a luz do papel fica entre estes limites, também à noite e com a luminária apagada, e
 * quase sem a cor da chama, que confundiria as cores dos mares.
 */
const READING_LIGHT = { min: 0.45, max: 0.8, neutral: 0.75 } as const;
const FRAGMENT_READING = /* glsl */ `
{
  vec3 paper = max(diffuseColor.rgb, vec3(1e-3));
  vec3 light = outgoingLight / paper;
  float level = dot(light, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = light / max(level, 1e-3);
  vec3 steady = clamp(level, ${READING_LIGHT.min}, ${READING_LIGHT.max}) * mix(tinted, vec3(1.0), ${READING_LIGHT.neutral});
  outgoingLight = paper * mix(light, steady, chartReading);
}
`;

function readableMaterial(material: MeshLambertMaterial, reading: { value: number }): MeshLambertMaterial {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.chartReading = reading;
    const include = '#include <opaque_fragment>';
    shader.fragmentShader = `uniform float chartReading;\n${shader.fragmentShader}`.replace(include, `${FRAGMENT_READING}${include}`);
  };
  material.customProgramCacheKey = () => `${key}|chart`;
  // As figuras e a beira rasgada são recortadas.
  material.alphaTest = 0.5;
  return material;
}

/**
 * O mapa aberto na mesa do capitão, em 1 draw call, no espaço do navio. O norte fica do lado da popa,
 * para quem lê de pé entre a porta e a mesa. A textura só é redesenhada quando a vista muda.
 */
export class ChartView extends Mesh {
  readonly texture: DataArrayTexture;
  private readonly normals: DataArrayTexture;
  private readonly pixels: Uint32Array;
  /** Quanto se está lendo o mapa, de 0 a 1. */
  readonly reading: { value: number };
  private drawn: View | null = null;

  /** `table`: meio do tampo. */
  constructor(
    lamps: LampUniforms,
    private readonly table: Vector3,
  ) {
    const pixels = createChartPixels();
    const texture = new DataArrayTexture(new Uint8Array(pixels.buffer), CHART_TEXTURE.width, CHART_TEXTURE.height, 1);
    texture.colorSpace = SRGBColorSpace;
    const normals = flatNormals();
    const reading = { value: 0 };
    super(chartGeometry(), readableMaterial(createSurfaceMaterial({ lamps, textures: { color: texture, normal: normals, bytes: pixels.byteLength } }), reading));
    this.name = 'chart';
    this.texture = texture;
    this.normals = normals;
    this.pixels = pixels;
    this.reading = reading;
    this.receiveShadow = true;
    // As figuras mudam de lugar sem refazer os limites.
    this.frustumCulled = false;
    this.put(0, { x: 0, y: 0, w: CHART.width, h: CHART.height }, { x: CHART.width / 2, y: CHART.height / 2 }, LIFT.map);
  }

  update(chart: Chart, ship: ShipPlace): void {
    const view = snapView(viewOf(chart, ship));
    const { drawn } = this;
    if (!drawn || view.x !== drawn.x || view.z !== drawn.z || view.zoom !== drawn.zoom) {
      drawChart(view, this.pixels);
      this.texture.needsUpdate = true;
      this.drawn = view;
    }
    for (let i = 0; i < MAX_MARKERS; i++) {
      const marker = chart.markers[i];
      this.put(1 + i, SPRITES.marker, marker ? toChart(view, marker.x, marker.z) : null, LIFT.marker);
    }
    const spot = shipOnChart(view, ship);
    this.put(1 + MAX_MARKERS, SPRITES.ship, spot, LIFT.ship, spot.heading);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.normals.dispose();
  }

  /** Põe uma figura num ponto do desenho, girada pelo rumo. Fora do desenho, ela some. */
  private put(quad: number, { w, h }: Sprite, at: { readonly x: number; readonly y: number } | null, lift: number, heading = 0): void {
    const position = this.geometry.getAttribute('position');
    const scale = at && inChart(at) ? 1 : 0;
    const [sin, cos] = [Math.sin(heading) * scale, Math.cos(heading) * scale];
    const corners = [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2]];
    [0, 1, 2, 0, 2, 3].forEach((corner, k) => {
      const [u, v] = corners[corner];
      const x = (at?.x ?? 0) + u * cos - v * sin;
      const y = (at?.y ?? 0) + u * sin + v * cos;
      // Do lado de quem lê, o leste do mapa é o bombordo do navio.
      position.setXYZ(quad * QUAD + k, this.table.x - (x - CHART.width / 2) * PIXEL, this.table.y + lift, this.table.z - (y - CHART.height / 2) * PIXEL);
    });
  }
}

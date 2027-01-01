import { Color, DataArrayTexture, Mesh, SRGBColorSpace, Vector4, type BufferAttribute, type MeshLambertMaterial, type Vector3 } from 'three';
import { ACTIVE_STORMS, type Storm } from '../climate/storms';
import { CHART, CHART_SIZE, inChart, metersPerPixel, shipOnChart, snapView, toChart, type ChartView as View } from '../controls/chart';
import { MAX_MARKERS } from '../controls/chart-markers';
import { viewOf, type Chart } from '../controls/chart-table';
import { MeshBuilder, SURFACE_AO_ATTRIBUTE, SURFACE_ZONES_ATTRIBUTE, v3, type UV } from '../core/mesh-builder';
import type { ShipPlace } from '../sea/ship-motion';
import { LAMP_ZONES, zoneOf } from '../ships/lamp-zones';
import { BAND, CHART_TEXTURE, createChartPixels, drawChart, ROSE, SPRITES, type Sprite } from '../textures/chart-art';
import { createSurfaceMaterial, type LampUniforms } from '../textures/surface-material';
import { LAYER_SIZE, TEXELS_PER_METER } from '../textures/surfaces';

/** O desenho das ilhas, adiantado uma por quadro. */
export { prepareChart } from '../textures/chart-art';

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

/** O destino da entrega em curso: a cruz dos marcadores, noutra cor e maior. */
const GOAL = { ...PAINT, tint: new Color('#ffd23e') };
const GOAL_SCALE = 1.5;

/** Mapa, marcadores, navio e destino, nesta ordem. As figuras são postas no lugar a cada quadro. */
function chartGeometry() {
  const b = new MeshBuilder();
  const place = ({ x, y, w, h }: Sprite, paint = PAINT) =>
    b.quad(v3(0, 0, 0), v3(-1, 0, 0), v3(-1, 0, 1), v3(0, 0, 1), paint, { uvs: [uvAt(x, y + h), uvAt(x + w, y + h), uvAt(x + w, y), uvAt(x, y)] });
  place({ x: 0, y: 0, w: CHART.width, h: CHART.height });
  for (let i = 0; i < MAX_MARKERS; i++) place(SPRITES.marker);
  place(SPRITES.ship);
  place(SPRITES.marker, GOAL);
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

/**
 * As tempestades por cima do desenho, como as nuvens das cartas antigas: contorno de gomos a tinta, voltas
 * por dentro e aguada, em pixels inteiros. Elas andam sem tocar na textura. Ao se formar e ao se desfazer, somem pixel a pixel.
 */
const FRAGMENT_STORMS = /* glsl */ `
{
  vec2 spot = floor(vSurfaceUv * vec2(${CHART_TEXTURE.width}.0, ${CHART_TEXTURE.height}.0)) + 0.5;
  bool onSea = all(greaterThan(spot, vec2(${BAND.left}.0, ${BAND.top}.0))) && all(lessThan(spot, vec2(${CHART.width - BAND.other}.0, ${CHART.height - BAND.other}.0)))
    && distance(spot, vec2(${ROSE.x}.5, ${ROSE.y}.5)) > ${ROSE.radius}.8;
  for (int i = 0; onSea && i < ${ACTIVE_STORMS}; i++) {
    vec4 storm = chartStorms[i];
    vec2 off = spot - floor(storm.xy) - 0.5;
    float away = length(off);
    if (away > storm.z || fract(sin(dot(off, vec2(12.9898, 78.233))) * 43758.5453) >= storm.w) continue;
    float turn = atan(off.y, off.x);
    // Beira de fora e duas voltas por dentro, cada uma com os seus gomos, uns largos e outros estreitos.
    turn += 0.3 * sin(2.0 * turn + 1.0) + 0.16 * sin(3.0 * turn);
    vec3 rims = storm.z * vec3(1.0, 0.68, 0.34) * (vec3(0.88, 0.86, 0.82) + vec3(0.12, 0.14, 0.18) * abs(cos(turn * vec3(5.5, 4.0, 2.5) + vec3(0.4, 1.3, 2.2))));
    if (away > rims.x) continue;
    float side = off.x + off.y;
    vec3 shade = away > rims.y ? vec3(0.66, 0.7, 0.8) : away > rims.z ? vec3(0.56, 0.6, 0.72) : vec3(0.46, 0.5, 0.64);
    // A chuva, em riscos, do lado da sombra.
    if (side > 0.0 && away > rims.y && mod(floor(spot.x) - floor(spot.y) * 0.5, 4.0) < 1.0) shade *= 0.72;
    diffuseColor.rgb *= shade;
    bool curl = (abs(away - rims.y) < 0.55 && cos(turn - 0.9) > -0.45) || (abs(away - rims.z) < 0.55 && cos(turn + 2.2) > -0.3);
    if (rims.x - away < 1.1 || curl) diffuseColor.rgb = vec3(0.028, 0.026, 0.045);
  }
}
`;

function readableMaterial(material: MeshLambertMaterial, reading: { value: number }, storms: { value: Vector4[] }): MeshLambertMaterial {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.chartReading = reading;
    shader.uniforms.chartStorms = storms;
    shader.fragmentShader = `uniform float chartReading;\nuniform vec4 chartStorms[${ACTIVE_STORMS}];\n${shader.fragmentShader}`;
    for (const [include, code] of [['#include <color_fragment>', FRAGMENT_STORMS], ['#include <opaque_fragment>', FRAGMENT_READING]]) shader.fragmentShader = shader.fragmentShader.replace(include, `${code}${include}`);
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
  /** Tempestades no desenho: centro e raio, em pixels, e força. */
  readonly storms: { value: Vector4[] };
  private drawn: View | null = null;

  /** `table`: meio do tampo. */
  constructor(
    lamps: LampUniforms,
    readonly table: Vector3,
  ) {
    const pixels = createChartPixels();
    const texture = new DataArrayTexture(new Uint8Array(pixels.buffer), CHART_TEXTURE.width, CHART_TEXTURE.height, 1);
    texture.colorSpace = SRGBColorSpace;
    const normals = flatNormals();
    const reading = { value: 0 };
    const storms = { value: Array.from({ length: ACTIVE_STORMS }, () => new Vector4()) };
    super(chartGeometry(), readableMaterial(createSurfaceMaterial({ lamps, textures: { color: texture, normal: normals, bytes: pixels.byteLength } }), reading, storms));
    this.name = 'chart';
    this.texture = texture;
    this.normals = normals;
    this.pixels = pixels;
    this.reading = reading;
    this.storms = storms;
    this.receiveShadow = true;
    // As figuras mudam de lugar sem refazer os limites.
    this.frustumCulled = false;
    this.put(0, { x: 0, y: 0, w: CHART.width, h: CHART.height }, { x: CHART.width / 2, y: CHART.height / 2 }, LIFT.map);
  }

  /** `goal`: aonde vai a entrega em curso. */
  update(chart: Chart, ship: ShipPlace, storms: readonly Storm[] = [], goal: { readonly x: number; readonly z: number } | null = null): void {
    const view = snapView(viewOf(chart, ship));
    const { drawn } = this;
    if (!drawn || view.x !== drawn.x || view.z !== drawn.z || view.zoom !== drawn.zoom) {
      drawChart(view, this.pixels);
      this.texture.needsUpdate = true;
      this.drawn = view;
    }
    this.storms.value.forEach((spot, i) => {
      const storm = storms[i];
      if (!storm) return spot.setW(0);
      const { x, y } = toChart(view, storm.x, storm.z);
      return spot.set(x, y, storm.radius / metersPerPixel(view), storm.strength);
    });
    for (let i = 0; i < MAX_MARKERS; i++) {
      const marker = chart.markers[i];
      this.put(1 + i, SPRITES.marker, marker ? toChart(view, marker.x, marker.z) : null, LIFT.marker);
    }
    const spot = shipOnChart(view, ship);
    this.put(1 + MAX_MARKERS, SPRITES.ship, spot, LIFT.ship, spot.heading);
    const { w, h } = SPRITES.marker;
    this.put(2 + MAX_MARKERS, { ...SPRITES.marker, w: w * GOAL_SCALE, h: h * GOAL_SCALE }, goal && toChart(view, goal.x, goal.z), LIFT.marker);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  /** Memória de GPU do desenho. */
  get bytes(): number {
    return this.pixels.byteLength;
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

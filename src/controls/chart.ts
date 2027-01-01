import { clamp } from '../core/math';
import type { ShipPlace } from '../sea/ship-motion';
import { MAP_HALF, QUADRANT } from '../world/map';

/**
 * O mapa da mesa: a vista e a conversão entre o mundo, em metros, e o desenho, em pixels a partir do
 * canto noroeste. O norte fica no alto.
 */

/** Tamanho do desenho, em pixels, na proporção do tampo da mesa. */
export const CHART = { width: 256, height: 192 } as const;

/** Aproximações: em 1×, a altura do desenho é a do mapa todo. */
export const ZOOMS = [1, 2, 4, 8] as const;
export type Zoom = (typeof ZOOMS)[number];

/** O pergaminho sobre o tampo de 1 × 0,75 m, em metros: sobra uma beira de madeira. */
export const CHART_SIZE = { x: 0.94, z: (0.94 * CHART.height) / CHART.width } as const;

/** O que o mapa mostra. O centro é o ponto na mira. Serializável. */
export interface ChartView {
  readonly x: number;
  readonly z: number;
  readonly zoom: Zoom;
}

/** Destino marcado pela tripulação, em metros inteiros no mundo. */
export interface Marker {
  readonly x: number;
  readonly z: number;
}

export const MAX_MARKERS = 8;

interface Spot {
  readonly x: number;
  readonly z: number;
}
/** Ponto do desenho, em pixels, com y para baixo. */
export interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

const inside = (v: number): number => clamp(v, -MAP_HALF, MAP_HALF);

/** Altura do mundo que a vista mostra, em metros. */
export const spanOf = ({ zoom }: ChartView): number => (2 * MAP_HALF) / zoom;
export const metersPerPixel = (view: ChartView): number => spanOf(view) / CHART.height;

export const toChart = (view: ChartView, x: number, z: number): ChartPoint => ({
  x: CHART.width / 2 + ((x - view.x) * CHART.height) / spanOf(view),
  y: CHART.height / 2 + ((z - view.z) * CHART.height) / spanOf(view),
});

export const toWorld = (view: ChartView, { x, y }: ChartPoint): Spot => ({
  x: view.x + (x - CHART.width / 2) * metersPerPixel(view),
  z: view.z + (y - CHART.height / 2) * metersPerPixel(view),
});

/**
 * A vista que se desenha: com o centro na grade de pixels do mundo, a menos de meio pixel do pedido. O
 * desenho anda em pixels inteiros, sem tremer, e o que se põe sobre ele usa a mesma vista.
 */
export function snapView(view: ChartView): ChartView {
  const meters = metersPerPixel(view);
  return { ...view, x: Math.round(view.x / meters) * meters, z: Math.round(view.z / meters) * meters };
}

/** Se o ponto cai dentro do desenho. */
export const inChart = ({ x, y }: ChartPoint): boolean => x >= 0 && x <= CHART.width && y >= 0 && y <= CHART.height;

/** Leva o ponto da mira `dx` metros para leste e `dz` para sul, sem sair do mapa. */
export function pan(view: ChartView, dx: number, dz: number): ChartView {
  const [x, z] = [inside(view.x + dx), inside(view.z + dz)];
  return x === view.x && z === view.z ? view : { ...view, x, z };
}

/** Escolhe a aproximação pela posição em `ZOOMS`. Fora da lista, nada muda. */
export function zoomTo(view: ChartView, index: number): ChartView {
  const zoom = ZOOMS[index] ?? view.zoom;
  return zoom === view.zoom ? view : { ...view, zoom };
}

/** Aproxima `steps` níveis, ou afasta se negativo, com o mesmo ponto na mira. */
export const zoomBy = (view: ChartView, steps: number): ChartView => zoomTo(view, clamp(ZOOMS.indexOf(view.zoom) + steps, 0, ZOOMS.length - 1));

/** Vista de quem abre o mapa: o navio no centro, em 2×. */
export const centerOn = ({ x, z }: Spot): ChartView => ({ x: inside(x), z: inside(z), zoom: 2 });

/** Vista sem ninguém na mesa: segue o navio de quadrante em quadrante, para o desenho mudar pouco. */
export const restView = ({ x, z }: Spot): ChartView => centerOn({ x: Math.round(x / QUADRANT) * QUADRANT, z: Math.round(z / QUADRANT) * QUADRANT });

/** O navio no desenho, com o rumo real. Além da borda do mapa, ele fica preso a ela. */
export const shipOnChart = (view: ChartView, { x, z, heading }: ShipPlace): ChartPoint & { readonly heading: number } => ({ ...toChart(view, inside(x), inside(z)), heading });

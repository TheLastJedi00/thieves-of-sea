import { CHART, metersPerPixel, snapView, toChart, ZOOMS, type ChartView, type Zoom } from '../controls/chart';
import { invLerp } from '../core/math';
import { ISLANDS, type Island } from '../world/islands';
import { MAP_HALF, QUADRANT, quadrantAt, regionAt, type RegionId } from '../world/map';
import { heightAt } from '../world/terrain';
import { PALETTE } from './palette';
import { hex, mixRGB, organicField, Rng, shiftRGB, type RGB } from './pixel-art';
import { drawText, FONT_HEIGHT, textWidth } from './pixel-font';

/**
 * O mapa da mesa em pixel art, no espírito das cartas náuticas antigas. É uma imagem indexada: o
 * desenho escolhe uma tinta por pixel, e só no fim cada tinta vira cor, conforme a mancha do
 * pergaminho naquele ponto. Puro, sem WebGL.
 */

/** Abaixo do mapa, a faixa com as figuras que se movem sobre ele. */
const SPRITE_ROWS = 16;
/** Textura inteira. A primeira linha é o norte. */
export const CHART_TEXTURE = { width: CHART.width, height: CHART.height + SPRITE_ROWS } as const;
/** Sem mipmaps. */
export const CHART_TEXTURE_BYTES = CHART_TEXTURE.width * CHART_TEXTURE.height * 4;

const { width: W, height: H } = CHART;

// ---- Tintas ----

const INKS: RGB[] = [];
const ink = (color: RGB): number => INKS.push(color) - 1;

/** Furo: nas beiras gastas, aparece o tampo. É também o "nada aqui" dos carimbos. */
const NOTHING = ink([0, 0, 0]);
const PAPER = ink(PALETTE.paper.light);
const FRAME = ink(mixRGB(PALETTE.paper.base, PALETTE.paper.light, 0.35));
const INK = ink(hex('#3b2618'));
const FADED = ink(hex('#8a6a48'));
const RED = ink(hex('#9c2f22'));
const BLUE = ink(hex('#2b5277'));
const PALE = ink(hex('#dfe9e2'));
const WOOD = ink(hex('#8a5a32'));
const VOIDS = ['#0d0b10', '#18141a', '#2a2228'].map((color) => ink(hex(color)));

/** Cores de um mar: a água lavada sobre o pergaminho e a terra, da praia ao cume. */
interface SeaInks {
  readonly sea: string;
  readonly shoal: string;
  readonly land: readonly string[];
  /** Altura em que começa cada tom de terra depois do primeiro. */
  readonly steps: readonly number[];
}
const SEAS: Readonly<Record<RegionId, SeaInks>> = {
  middle: { sea: '#d9cfa4', shoal: '#a9c4ae', land: ['#d6b56a', '#b99a4e', '#94803c', '#756a34'], steps: [4, 14, 26] },
  palms: { sea: '#bccfb0', shoal: '#84bfb0', land: ['#e0c67e', '#a3a751', '#6f8a40', '#4c6a34'], steps: [4, 14, 30] },
  embers: { sea: '#dcbd9c', shoal: '#b9a690', land: ['#6b4a40', '#8a4a35', '#ad552f', '#d9803a'], steps: [12, 45, 110] },
  crags: { sea: '#bdc7c2', shoal: '#92aab0', land: ['#a89c86', '#8c867c', '#a7a59d', '#d3d1c6'], steps: [10, 40, 85] },
};

const SHADES = [-0.32, 0, 0.3, -0.55] as const;
/** Colunas de `SHADES`: encosta na sombra, plana, ao sol e curva de nível. */
const [SHADY, FLAT, SUNNY, CONTOUR] = [0, 1, 2, 3];

const SEA_INKS = Object.fromEntries(
  Object.entries(SEAS).map(([id, { sea, shoal, land, steps }]) => {
    const water = mixRGB(PALETTE.paper.base, hex(sea), 0.62);
    return [
      id,
      {
        sea: ink(water),
        grid: ink(mixRGB(water, hex('#6f5238'), 0.24)),
        wave: ink(mixRGB(water, hex('#4e5f62'), 0.42)),
        name: ink(mixRGB(water, hex('#5a2f1e'), 0.8)),
        shoal: ink(hex(shoal)),
        land: land.map((color) => SHADES.map((shade) => ink(shiftRGB(hex(color), shade, PALETTE.paper)))),
        steps,
      },
    ];
  }),
) as Readonly<Record<RegionId, { sea: number; grid: number; wave: number; name: number; shoal: number; land: number[][]; steps: readonly number[] }>>;

/** Manchas do pergaminho, da mais escura à mais clara. */
const STAINS = [-0.3, -0.16, -0.05, 0.04, 0.14];

/** Cor de cada tinta em cada mancha, em RGBA de 32 bits. */
const COLORS = new Uint32Array(INKS.length * STAINS.length);
INKS.forEach((color, i) =>
  STAINS.forEach((stain, k) => {
    // A mancha pega mais no papel do que na tinta escura.
    const weight = (color[0] + color[1] + color[2]) / 765;
    const [r, g, b] = shiftRGB(color, stain * weight, PALETTE.paper);
    COLORS[i * STAINS.length + k] = i === NOTHING ? 0 : (255 << 24) | (b << 16) | (g << 8) | r;
  }),
);

// ---- Pergaminho, moldura e rosa: iguais em toda vista ----

/** Moldura: a faixa das letras e dos números, e a beira dos outros dois lados. */
export const BAND = { top: 11, left: 14, other: 5 } as const;
export const ROSE = { x: W - 21, y: H - 21, radius: 14 } as const;

const STAIN = new Uint8Array(W * H);
const CHROME = new Uint8Array(W * H);
/** Beira rasgada: pixels do pergaminho que faltam. */
const TORN = new Uint8Array(W * H);
{
  const rng = new Rng(1702);
  const blots = organicField(rng, W, 46, 38);
  const grain = organicField(rng, W, 7, 5);
  const tear = organicField(rng, W, 6, 6);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
      if (edge < 1.2 * tear(x, y) + 0.4) TORN[i] = 1;
      // Dobras: um risco de sombra com luz ao lado.
      const fold = [x - 85, x - 171, y - 128].includes(0) ? -0.35 : [x - 86, x - 172, y - 129].includes(0) ? 0.3 : 0;
      const age = 0.62 * blots(x, y) + 0.4 * grain(x, y) + fold - 0.9 * (1 - invLerp(0, 7, edge));
      STAIN[i] = age < -0.75 ? 0 : age < -0.38 ? 1 : age < 0 ? 2 : age < 0.45 ? 3 : 4;
    }
  }
  drawFrame();
  drawRose();
}

function drawFrame(): void {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [left, top, right, bottom] = [x - BAND.left, y - BAND.top, W - 1 - BAND.other - x, H - 1 - BAND.other - y];
      const inner = Math.min(left, top, right, bottom);
      if (inner < 0) CHROME[y * W + x] = inner === -1 || inner === -3 ? INK : FRAME;
    }
  }
}

/** Rosa dos ventos num medalhão, com a ponta do norte em vermelho. */
function drawRose(): void {
  const spike = (along: number, across: number, length: number) => along > 0 && Math.abs(across) <= (length - along) * 0.3;
  for (let dy = -ROSE.radius; dy <= ROSE.radius; dy++) {
    for (let dx = -ROSE.radius; dx <= ROSE.radius; dx++) {
      const away = Math.hypot(dx, dy);
      if (away > ROSE.radius + 0.3) continue;
      let color = away > ROSE.radius - 0.8 ? INK : away > ROSE.radius - 2.8 && away < ROSE.radius - 1.6 ? FADED : PAPER;
      const [u, v] = [(dx + dy) * Math.SQRT1_2, (dx - dy) * Math.SQRT1_2];
      // Cada ponta tem um lado claro e um escuro.
      for (const [along, across] of [[u, v], [-u, -v], [v, -u], [-v, u]]) if (spike(along, across, 8)) color = across > 0 ? FADED : WOOD;
      for (const [along, across, north] of [[-dy, dx, true], [dy, -dx, false], [dx, dy, false], [-dx, -dy, false]] as const) {
        if (spike(along, across, 12)) color = across > 0 ? (north ? RED : INK) : north ? RED : across === 0 ? INK : PAPER;
      }
      CHROME[(ROSE.y + dy) * W + ROSE.x + dx] = color;
    }
  }
}

// ---- Ilhas ----

/** Ilha desenhada numa aproximação, com o canto na grade de pixels do mundo. Zero deixa ver o mar. */
interface Stamp {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly inks: Uint8Array;
}

/** Curvas de nível de cada aproximação, em metros. */
const CONTOURS: Readonly<Record<Zoom, readonly number[]>> = { 1: [], 2: [40, 110], 4: [15, 35, 70, 110, 160], 8: [8, 18, 32, 50, 75, 105, 140, 180] };
/** Diferença de altura por metro a partir da qual a encosta tem sol ou sombra. */
const SLOPE = 0.09;
const SHOAL_EDGE = -1.6;
const DEEP = -3;

const levelOf = (steps: readonly number[], height: number): number => {
  let level = 0;
  while (level < steps.length && height >= steps[level]) level++;
  return level;
};

function drawIsland(island: Island, zoom: Zoom): Stamp {
  const meters = metersPerPixel({ x: 0, z: 0, zoom });
  const reach = island.radius + island.shoal + 2 * meters;
  const [x0, y0] = [Math.floor((island.x - reach) / meters), Math.floor((island.z - reach) / meters)];
  const w = Math.ceil((island.x + reach) / meters) - x0;
  const h = Math.ceil((island.z + reach) / meters) - y0;
  const tiny = 2 * island.radius < 3 * meters;
  const heights = sampleHeights(x0, y0, w, h, meters, zoom === 8 ? 2 : 1);
  if (tiny) {
    // Pequena demais: um pixel de terra, que o contorno leva a três.
    for (let i = 0; i < heights.length; i++) heights[i] = Math.min(heights[i], -0.1);
    heights[(Math.floor(island.z / meters) - y0) * w + Math.floor(island.x / meters) - x0] = island.height;
  }

  const inks = new Uint8Array(w * h);
  const { shoal, land, steps } = SEA_INKS[island.region];
  const contours = CONTOURS[zoom];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const height = heights[i];
      const [west, east, north, south] = [heights[i - 1], heights[i + 1], heights[i - w], heights[i + w]];
      if (height < 0) {
        if (Math.max(west, east, north, south) >= 0) inks[i] = INK;
        // O fim do baixio se desfaz em pontos, como nas cartas gravadas.
        else if (height > SHOAL_EDGE || (height > DEEP && (x + y) % 2 === 0)) inks[i] = shoal;
        continue;
      }
      const level = levelOf(contours, height);
      // Luz de noroeste.
      const slope = (Math.max(east, 0) + Math.max(south, 0) - Math.max(west, 0) - Math.max(north, 0)) / (2 * meters);
      const shade = level > levelOf(contours, Math.min(east, south, west, north)) ? CONTOUR : slope > SLOPE ? SUNNY : slope < -SLOPE ? SHADY : FLAT;
      inks[i] = land[levelOf(steps, height)][tiny ? FLAT : shade];
    }
  }
  return { x: x0, y: y0, w, h, inks };
}

/** Altura do terreno no meio de cada pixel. Com `step` 2, só um ponto a cada quatro é medido. */
function sampleHeights(x0: number, y0: number, w: number, h: number, meters: number, step: 1 | 2): Float32Array {
  const heights = new Float32Array(w * h);
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) heights[y * w + x] = heightAt((x0 + x + 0.5) * meters, (y0 + y + 0.5) * meters);
  if (step === 1) return heights;
  for (let y = 0; y < h; y += 2) for (let x = 1; x < w; x += 2) heights[y * w + x] = (heights[y * w + x - 1] + heights[y * w + Math.min(x + 1, w - 1)]) / 2;
  for (let y = 1; y < h; y += 2) for (let x = 0; x < w; x++) heights[y * w + x] = (heights[(y - 1) * w + x] + heights[Math.min(y + 1, h - 1) * w + x]) / 2;
  return heights;
}

/** Carimbos já desenhados: a mesma ilha serve a toda vista, em todo navio. */
const STAMPS = new Map<Zoom, (Stamp | undefined)[]>(ZOOMS.map((zoom) => [zoom, []]));
const stampOf = (index: number, zoom: Zoom): Stamp => (STAMPS.get(zoom)![index] ??= drawIsland(ISLANDS[index], zoom));

const PENDING = ([2, 4, 1, 8] as const).flatMap((zoom) => ISLANDS.map((_, index) => ({ zoom, index })));
/** Adianta o desenho de uma ilha. Uma por quadro, elas ficam prontas antes de alguém chegar à mesa. */
export function prepareChart(): void {
  const next = PENDING.pop();
  if (next) stampOf(next.index, next.zoom);
}

// ---- Figuras ----

const FIGURE_INKS: Readonly<Record<string, number>> = { '.': NOTHING, k: INK, b: BLUE, p: PALE, r: RED, w: WOOD, l: PAPER };
type Figure = readonly string[];

/** Bandeira dos postos, com o pé do mastro no meio da ilha. */
const FLAG: Figure = [
  'kkkkkkkk.', //
  'kbbbbbbk.',
  'kbppbbk..',
  'kbbbbbbk.',
  'kkkkkkkk.',
  'k........',
  'k........',
  'k........',
];

const SHIP: Figure = [
  '......k......', //
  '.....kwk.....',
  '....kwwwk....',
  '....kwwwk....',
  '...kwwkwwk...',
  '.kkkkkkkkkkk.',
  '.klllrrrlllk.',
  '.kkkkkkkkkkk.',
  '...kwwkwwk...',
  'kkkkkkkkkkkkk',
  'klllrrrrrlllk',
  'kkkkkkkkkkkkk',
  '...kwwkwwk...',
  '...kwwwwwk...',
  '...krrrrrk...',
  '....kkkkk....',
];

const CROSS: Figure = [
  '.ll.....ll.', //
  'lrrl...lrrl',
  'lrrrl.lrrrl',
  '.lrrrlrrrl.',
  '..lrrrrrl..',
  '...lrrrl...',
  '..lrrrrrl..',
  '.lrrrlrrrl.',
  'lrrrl.lrrrl',
  'lrrl...lrrl',
  '.ll.....ll.',
];

export interface Sprite {
  /** Canto na textura e tamanho, em pixels. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const spriteOf = (figure: Figure, x: number): Sprite => ({ x, y: H, w: figure[0].length, h: figure.length });
/** O navio aponta para o norte. */
export const SPRITES = { ship: spriteOf(SHIP, 0), marker: spriteOf(CROSS, 16) } as const;

// ---- Vista ----

/** Nome de cada mar, em linhas, onde nenhuma ilha o cobre em nenhuma aproximação. */
export const SEA_NAMES: readonly { readonly region: RegionId; readonly x: number; readonly z: number; readonly lines: readonly string[] }[] = [
  { region: 'crags', x: 1875, z: -2865, lines: ['Mar dos', 'Rochedos'] },
  { region: 'palms', x: -2520, z: 1172, lines: ['Mar', 'das', 'Palmeiras'] },
  { region: 'embers', x: 2368, z: 1692, lines: ['Mar das', 'Brasas'] },
  { region: 'middle', x: 0, z: -400, lines: ['Mar do Meio'] },
];
/** Entre o meio do nome e a primeira linha, entre linhas e entre letras, em pixels. */
export const SEA_NAME_LAYOUT = { top: -7, line: 9, gap: 2 } as const;

/** Manchas presas ao mundo, que se repetem a cada 128 pixels: a beira das aguadas e do preto, e o óleo nele. */
const GRAIN = 128;
const grainOf = (seed: number, cellX: number, cellY: number): Float32Array => {
  const field = organicField(new Rng(seed), GRAIN, cellX, cellY);
  return Float32Array.from({ length: GRAIN * GRAIN }, (_, i) => field(i % GRAIN, Math.floor(i / GRAIN)));
};
const RAGGED = grainOf(77, 9, 9);
const OILY = grainOf(78, 14, 6);
const grainAt = (grain: Float32Array, x: number, y: number): number => grain[(y & (GRAIN - 1)) * GRAIN + (x & (GRAIN - 1))];

const WAVE = [[0, 1], [1, 0], [2, 0], [3, 1], [4, 1], [5, 0], [6, 0], [7, 1]] as const;
const SEA_BY_INK = new Map(Object.values(SEA_INKS).flatMap((inks) => [[inks.sea, inks], [inks.grid, inks]] as const));

/** Tinta de cada pixel do mapa, reaproveitada entre desenhos. */
const page = new Uint8Array(W * H);

const plot = (x: number, y: number, color: number): void => {
  if (x >= 0 && x < W && y >= 0 && y < H) page[y * W + x] = color;
};

/** Tira a grade de um pixel. */
const clear = (x: number, y: number): void => {
  const inks = x >= 0 && x < W && y >= 0 && y < H && SEA_BY_INK.get(page[y * W + x]);
  if (inks) page[y * W + x] = inks.sea;
};

/** Escreve com o texto centrado em `x` e sem a grade em volta das letras. Fora do desenho, nada faz. */
function write(text: string, x: number, y: number, color: number, gap = 1): void {
  const width = textWidth(text, gap);
  const left = x - Math.round(width / 2);
  if (left > W || left + width < 0 || y > H + 3 || y < -FONT_HEIGHT - 2) return;
  drawText(text, left, y, (px, py) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) clear(px + dx, py + dy);
  }, gap);
  drawText(text, left, y, (px, py) => plot(px, py, color), gap);
}

/** Desenha a vista nas primeiras linhas de `out`, em RGBA. */
export function drawChart(view: ChartView, out: Uint32Array): void {
  const { x, z, zoom } = snapView(view);
  const meters = metersPerPixel(view);
  // Pixel do mundo no canto do desenho.
  const west = Math.round(x / meters) - W / 2;
  const north = Math.round(z / meters) - H / 2;
  const at = (wx: number, wz: number) => {
    const p = toChart({ x, z, zoom }, wx, wz);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  };

  drawSea(west, north, meters);
  // Antes das ilhas: nenhuma some atrás de uma letra.
  for (const { region, x: wx, z: wz, lines } of SEA_NAMES) {
    const p = at(wx, wz);
    const { top, line: step, gap } = SEA_NAME_LAYOUT;
    lines.forEach((line, i) => write(line, p.x, p.y + top + i * step, SEA_INKS[region].name, gap));
  }
  ISLANDS.forEach((island, index) => {
    const reach = (island.radius + island.shoal) / meters + 3;
    if (Math.abs(island.x / meters - west - W / 2) > W / 2 + reach || Math.abs(island.z / meters - north - H / 2) > H / 2 + reach) return;
    const stamp = stampOf(index, zoom);
    for (let sy = Math.max(0, north - stamp.y); sy < Math.min(stamp.h, north + H - stamp.y); sy++) {
      const row = (stamp.y + sy - north) * W + stamp.x - west;
      for (let sx = Math.max(0, west - stamp.x); sx < Math.min(stamp.w, west + W - stamp.x); sx++) {
        const color = stamp.inks[sy * stamp.w + sx];
        if (color !== NOTHING) page[row + sx] = color;
      }
    }
  });
  drawBlackWaters(west, north, meters);

  for (const island of ISLANDS) {
    const p = at(island.x, island.z);
    if (island.kind === 'outpost') FLAG.forEach((row, fy) => [...row].forEach((c, fx) => c !== '.' && plot(p.x + fx, p.y + fy - FLAG.length + 1, FIGURE_INKS[c])));
    if (zoom === 8 || (zoom === 4 && island.kind !== 'small')) write(island.name, p.x, p.y + Math.round(island.radius / meters) + 5, INK);
  }

  for (let i = 0; i < page.length; i++) if (CHROME[i] !== NOTHING) page[i] = CHROME[i];
  drawRulers(at);
  for (let i = 0; i < page.length; i++) out[i] = COLORS[(TORN[i] ? NOTHING : page[i]) * STAINS.length + STAIN[i]];
}

/** Mares e grade. Perto do limite entre dois mares, as aguadas se misturam numa beira irregular. */
function drawSea(west: number, north: number, meters: number): void {
  const RUN = 8;
  const BLEED = 9;
  const isLine = (v: number): boolean => Math.floor((v * meters + MAP_HALF) / QUADRANT) !== Math.floor(((v - 1) * meters + MAP_HALF) / QUADRANT);
  const columns = Uint8Array.from({ length: W }, (_, x) => (isLine(west + x) ? 1 : 0));
  for (let y = 0; y < H; y++) {
    const z = (north + y + 0.5) * meters;
    const line = isLine(north + y);
    const inksAt = (x: number) => SEA_INKS[regionAt((west + x + 0.5) * meters, z)];
    for (let x0 = 0; x0 < W; x0 += RUN) {
      const near = inksAt(x0 - BLEED);
      const even = near === inksAt(x0 + RUN + BLEED);
      for (let x = x0; x < x0 + RUN; x++) {
        const { sea, grid } = even ? near : inksAt(x + BLEED * grainAt(RAGGED, west + x, north + y));
        page[y * W + x] = line || columns[x] ? grid : sea;
      }
    }
  }
  drawWaves(west, north);
}

/** Ondinhas a bico de pena, cada uma no seu canto do mundo. */
function drawWaves(west: number, north: number): void {
  const CELL = 38;
  for (let row = Math.floor(north / CELL); row * CELL < north + H; row++) {
    for (let column = Math.floor(west / CELL); column * CELL < west + W; column++) {
      const rng = new Rng(row * 7919 + column * 104729);
      const [x, y] = [column * CELL + rng.int(CELL - 9) - west, row * CELL + rng.int(CELL - 3) - north];
      if (rng.chance(0.4)) continue;
      for (const [dx, dy] of WAVE) {
        const under = x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H ? page[(y + dy) * W + x + dx] : NOTHING;
        const sea = SEA_BY_INK.get(under);
        if (sea) plot(x + dx, y + dy, sea.wave);
      }
    }
  }
}

/** Além da borda, o pergaminho está manchado de preto, com a beira irregular. */
function drawBlackWaters(west: number, north: number, meters: number): void {
  const half = MAP_HALF / meters;
  const EDGE = 3;
  for (let y = 0; y < H; y++) {
    const outY = Math.abs(north + y + 0.5) - half;
    for (let x = 0; x < W; x++) {
      const out = Math.max(outY, Math.abs(west + x + 0.5) - half);
      if (out < -EDGE) continue;
      const depth = out + EDGE * grainAt(RAGGED, west + x, north + y);
      if (depth > 0) page[y * W + x] = VOIDS[depth > 2 && grainAt(OILY, west + x, north + y) > 0.35 ? 1 : depth < 1 ? 2 : 0];
    }
  }
}

/** Letras em cima e números à esquerda, no meio de cada quadrante à vista. */
function drawRulers(at: (x: number, z: number) => { x: number; y: number }): void {
  for (let v = -MAP_HALF + QUADRANT / 2; v < MAP_HALF; v += QUADRANT) {
    const { x, y } = at(v, v);
    const [letter, number] = [quadrantAt(v, 0)[0], quadrantAt(0, v).slice(1)];
    if (x > BAND.left + 2 && x < W - BAND.other - 2) drawText(letter, x - Math.floor(textWidth(letter) / 2), 2, (px, py) => plot(px, py, INK));
    if (y > BAND.top + 2 && y < H - BAND.other - 2) drawText(number, BAND.left - 4 - textWidth(number), y - Math.floor(FONT_HEIGHT / 2), (px, py) => plot(px, py, INK));
  }
}

/** Pixels da textura, com as figuras já na faixa delas e o mapa por desenhar. */
export function createChartPixels(): Uint32Array {
  const pixels = new Uint32Array(CHART_TEXTURE.width * CHART_TEXTURE.height);
  for (const [figure, { x, y }] of [[SHIP, SPRITES.ship], [CROSS, SPRITES.marker]] as const) {
    figure.forEach((row, fy) => [...row].forEach((c, fx) => (pixels[(y + fy) * W + x + fx] = COLORS[FIGURE_INKS[c] * STAINS.length + 3])));
  }
  return pixels;
}

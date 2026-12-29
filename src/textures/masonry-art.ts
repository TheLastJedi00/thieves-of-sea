import { PALETTE } from './palette';
import { organicField, shiftRGB, type Field, type PixelArt, type Rect, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/**
 * Alvenaria clara e neutra das ruínas: a tinta dá a pedra de cada região. Cada recorte tem 1 m de
 * lado, o passo do kit de ruínas, e as faces que se encostam casam na emenda.
 */

const { masonry } = PALETTE;

/** Pedra picada: grão miúdo e poros. Periódica em 64 px, para as faces vizinhas casarem. */
const pitted = (rng: Rng): Field => {
  const [grain, stain] = [organicField(rng, 64, 3, 3), organicField(rng, 64, 11, 9)];
  return (x, y) => grain(x, y) * 0.6 + stain(x, y) * 0.5;
};

/** Pinta um pixel do recorte dando a volta nele, e não na camada. */
const put = (art: PixelArt, cut: Rect, x: number, y: number, level: number, height: number): void =>
  art.pixel(cut.x + (((x % cut.w) + cut.w) % cut.w), cut.y + (((y % cut.h) + cut.h) % cut.h), { color: shiftRGB(masonry.base, quantize(level), masonry), height });

/** Muro de blocos em fiadas desencontradas. Repete em u e em v. */
export function drawBlocks(art: PixelArt, rng: Rng, cut: Rect): void {
  const stone = pitted(rng);
  const wear = organicField(rng, 64, 5, 5);
  const course = 16;
  const rows = [[0, 26, 45], [12, 36], [4, 22, 50], [15, 41]];
  rows.forEach((joints, row) => {
    joints.forEach((x0, k) => {
      const w = (k + 1 < joints.length ? joints[k + 1] : joints[0] + cut.w) - x0;
      const tone = rng.range(-0.16, 0.14);
      for (let j = 0; j < course; j++) {
        for (let i = 0; i < w; i++) {
          const [x, y] = [x0 + i, row * course + j];
          // Quina gasta: a junta come o canto do bloco.
          const edge = Math.min(i, w - 1 - i, j, course - 1 - j) - (wear(x, y) > 0.45 ? 1 : 0);
          const corner = Math.min(i, w - 1 - i) + Math.min(j, course - 1 - j) < 2;
          if (edge < 1 || corner) put(art, cut, x, y, -0.78 + stone(x, y) * 0.15, 0.05);
          else if (edge < 2) put(art, cut, x, y, tone + (j > course / 2 ? 0.45 : i === 1 ? 0.2 : -0.35), 0.6);
          else put(art, cut, x, y, tone + stone(x, y) * 0.34, 0.92 + stone(x, y) * 0.1);
        }
      }
    });
  });
  // Rachaduras curtas, que descem de uma junta.
  for (const [x0, y0, length] of [[33, 14, 11], [9, 46, 12], [56, 31, 10]]) {
    let x = x0;
    for (let k = 0; k < length; k++) {
      put(art, cut, x, y0 - k, -0.6, 0.45);
      if (rng.chance(0.55)) x += rng.chance(0.5) ? 1 : -1;
    }
  }
}

/** Laje de piso, degrau e altar: uma pedra só, de beira gasta. */
export function drawSlab(art: PixelArt, rng: Rng, cut: Rect): void {
  const stone = pitted(rng);
  const wear = organicField(rng, 64, 7, 7);
  for (let y = 0; y < cut.h; y++) {
    for (let x = 0; x < cut.w; x++) {
      const [near, up] = [Math.min(x, cut.w - 1 - x), Math.min(y, cut.h - 1 - y)];
      const edge = Math.min(near, up) - Math.max(0, wear(x, y)) * 3 - (near + up < 5 ? 2 : 0);
      if (edge < 0.6) put(art, cut, x, y, -0.7 + stone(x, y) * 0.15, 0.1);
      else if (edge < 1.8) put(art, cut, x, y, y > cut.h / 2 ? 0.4 : -0.25, 0.65);
      // O meio, mais pisado, fica liso e um pouco mais fundo.
      else put(art, cut, x, y, stone(x, y) * 0.36 + (edge > 14 ? 0.08 : 0), 0.95 - Math.min(edge, 20) * 0.006 + stone(x, y) * 0.12);
    }
  }
  let [x, y] = [cut.w - 2, 40];
  while (x > 24) {
    put(art, cut, x, y, -0.62, 0.45);
    put(art, cut, x, y - 1, 0.3, 0.85);
    x--;
    if (rng.chance(0.45)) y += rng.chance(0.7) ? -1 : 1;
  }
}

/** Fuste em forma de tronco de palmeira: anéis talhados e caneluras. Repete em u e em v. */
export function drawColumn(art: PixelArt, rng: Rng, cut: Rect): void {
  const stone = pitted(rng);
  const ring = 16;
  for (let y = 0; y < cut.h; y++) {
    for (let x = 0; x < cut.w; x++) {
      // Pontas das folhas caídas: cada anel termina em dentes, desencontrados do anel vizinho.
      const row = Math.floor(y / ring);
      const tooth = Math.abs((((x + (row % 2) * 8) % 16) + 16) % 16 - 7.5) / 7.5;
      const k = y % ring;
      const lip = ring - 1 - Math.round(tooth * 5);
      const flute = Math.cos((x / 16) * Math.PI * 2 + (row % 2) * Math.PI);
      let [level, height] = [stone(x, y) * 0.3 - flute * 0.08 + (k / ring) * 0.16 - 0.08, 0.5 + (k / ring) * 0.4 + stone(x, y) * 0.08];
      if (k > lip) [level, height] = [-0.6 + stone(x, y) * 0.15, 0.15];
      else if (k === lip) [level, height] = [0.5, 1];
      else if (k < 2) level -= 0.25;
      put(art, cut, x, y, level, height);
    }
  }
}

/** Voltas do símbolo e o comprimento de cada uma, em pixels. */
const TURNS = 3;
const TURN = 16;

/**
 * Símbolo dos Trançadores de Maré: uma onda trançada nela mesma em três voltas, em relevo num
 * painel rebaixado, entre duas linhas de marola.
 */
export function drawTideSymbol(art: PixelArt, rng: Rng, cut: Rect): void {
  const stone = pitted(rng);
  const wear = organicField(rng, 64, 6, 6);
  const middle = cut.h / 2;
  const start = (cut.w - TURN * TURNS) / 2;
  /** Os dois ramos se cruzam no começo e no fim de cada volta, e o que passa por cima alterna. */
  const branches = [1, -1].map((side) =>
    Array.from({ length: TURN * TURNS * 2 + 1 }, (_, k) => {
      const turn = k / (TURN * 2);
      const over = side * (Math.round(turn) % 2 ? -1 : 1);
      return { x: start + turn * TURN, y: middle + side * 9.5 * Math.sin(turn * Math.PI), over };
    }),
  );
  for (let y = 0; y < cut.h; y++) {
    for (let x = 0; x < cut.w; x++) {
      const edge = Math.min(x, cut.w - 1 - x, y, cut.h - 1 - y);
      const chip = wear(x, y) > 0.55 ? 1 : 0;
      if (edge - chip < 1) {
        put(art, cut, x, y, -0.7, 0.05);
        continue;
      }
      if (edge < 5) {
        const bevel = edge - chip < 2 ? (y > middle ? 0.4 : -0.25) : edge === 4 ? (y > middle ? -0.35 : 0.35) : 0;
        put(art, cut, x, y, bevel + stone(x, y) * 0.3, edge === 4 ? 0.7 : 0.95);
        continue;
      }
      let [level, height] = [-0.4 + stone(x, y) * 0.2 - (y > cut.h - 8 ? 0.2 : 0), 0.3];
      const ripple = middle + (y > middle ? 1 : -1) * 18 + 1.8 * Math.sin(((x - start) / TURN) * Math.PI * 4);
      if (Math.abs(y + 0.5 - ripple) < 1.2) [level, height] = [0.15 + stone(x, y) * 0.15, 0.7];
      let top = -Infinity;
      for (const branch of branches) {
        let [reach, near] = [Infinity, branch[0]];
        for (const point of branch) {
          if (Math.abs(x - point.x) > 5) continue;
          const distance = Math.hypot(x + 0.5 - point.x, y + 0.5 - point.y);
          if (distance < reach) [reach, near] = [distance, point];
        }
        if (reach > 4.6 || near.over <= top) continue;
        // Sulco em volta do ramo que passa por cima; do que passa por baixo, só no painel.
        if (reach > 3.1) {
          if (near.over > 0 || top === -Infinity) [level, height] = [-0.78, 0.2];
        } else {
          [level, height] = [0.3 + (y + 0.5 - near.y) * 0.13 + stone(x, y) * 0.14, 1 - reach * 0.1];
        }
        top = near.over;
      }
      put(art, cut, x, y, level, height);
    }
  }
}

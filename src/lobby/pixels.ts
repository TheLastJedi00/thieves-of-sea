import type { ShipId } from '../net/schema';

/** Desenhos em pixel art da entrada, feitos por código como as texturas do jogo: letreiros, bandeiras de sinais e navios. */

const COLORS = { w: '#efe2c4', b: '#234a86', r: '#a62a22', y: '#dba63a', k: '#2a1d14', o: '#6d4a2b', s: '#d6c29a' } as const;
type Ink = keyof typeof COLORS;

/** Pinta um desenho num canvas, um pixel por célula. O tamanho na tela vem do estilo. */
function draw(width: number, height: number, inkAt: (x: number, y: number) => Ink | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  canvas.className = 'pixels';
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d')!;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ink = inkAt(x, y);
      if (!ink) continue;
      g.fillStyle = COLORS[ink];
      g.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

/** Lado de uma bandeira, em pixels. */
export const FLAG = 12;
const bands = (at: number, colors: string): Ink => colors[Math.min(Math.floor((at * colors.length) / FLAG), colors.length - 1)] as Ink;
const quarters = (x: number, y: number, colors: string): Ink => colors[(y < 6 ? 0 : 2) + (x < 6 ? 0 : 1)] as Ink;
const cross = (x: number, y: number): boolean => x === 5 || x === 6 || y === 5 || y === 6;
const saltire = (x: number, y: number): boolean => Math.abs(x - y) < 2 || Math.abs(11 - x - y) < 2;
const inner = (x: number, y: number, edge: number): boolean => x >= edge && y >= edge && x < FLAG - edge && y < FLAG - edge;
/** Rabo de andorinha. */
const cut = (x: number, y: number): boolean => x > 11 - (y < 6 ? y : 11 - y) + 2;

/** O código internacional de sinais. As letras são quadradas, e os números, flâmulas que afinam. */
const FLAGS: Readonly<Record<string, (x: number, y: number) => Ink | null>> = {
  A: (x, y) => (cut(x, y) ? null : x < 5 ? 'w' : 'b'),
  B: (x, y) => (cut(x, y) ? null : 'r'),
  C: (_, y) => bands(y, 'bwrwb'),
  D: (_, y) => bands(y, 'ybby'),
  E: (_, y) => bands(y, 'br'),
  F: (x, y) => (Math.abs(x - 5.5) + Math.abs(y - 5.5) <= 5 ? 'r' : 'w'),
  G: (x) => bands(x, 'ybybyb'),
  H: (x) => bands(x, 'wr'),
  J: (_, y) => bands(y, 'bwb'),
  K: (x) => bands(x, 'yb'),
  L: (x, y) => quarters(x, y, 'ykky'),
  M: (x, y) => (saltire(x, y) ? 'w' : 'b'),
  N: (x, y) => ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? 'w' : 'b'),
  P: (x, y) => (inner(x, y, 4) ? 'w' : 'b'),
  Q: () => 'y',
  R: (x, y) => (cross(x, y) ? 'y' : 'r'),
  S: (x, y) => (inner(x, y, 4) ? 'b' : 'w'),
  T: (x) => bands(x, 'rwb'),
  U: (x, y) => quarters(x, y, 'rwwr'),
  V: (x, y) => (saltire(x, y) ? 'r' : 'w'),
  W: (x, y) => (inner(x, y, 4) ? 'r' : inner(x, y, 2) ? 'w' : 'b'),
  X: (x, y) => (cross(x, y) ? 'b' : 'w'),
  Y: (x, y) => ((x + y) % 6 < 3 ? 'y' : 'r'),
  Z: (x, y) => (x > y ? (x + y < 11 ? 'y' : 'b') : x + y < 11 ? 'k' : 'r'),
  2: (x, y) => ((x - 4) ** 2 + (y - 5.5) ** 2 < 7 ? 'w' : 'b'),
  3: (x) => bands(x, 'rwb'),
  4: (x, y) => (x === 4 || x === 5 || y === 5 || y === 6 ? 'w' : 'r'),
  5: (x) => bands(x, 'yb'),
  6: (_, y) => bands(y, 'kw'),
  7: (_, y) => bands(y, 'yr'),
  8: (x, y) => (x === 4 || x === 5 || y === 5 || y === 6 ? 'r' : 'w'),
  9: (x, y) => quarters(x, y, 'wkry'),
};
/** Cada caractere dos códigos tem a sua. */
export const flagAt = (sign: string, x: number, y: number): Ink | null => (/\d/.test(sign) && Math.abs(y - 5.5) > 5.5 - x * 0.28 ? null : (FLAGS[sign]?.(x, y) ?? null));

/** A bandeira de um caractere, com um contorno que a separa do fundo. */
export const flag = (sign: string): HTMLCanvasElement =>
  draw(FLAG + 2, FLAG + 2, (x, y) => {
    const ink = (i: number, k: number): Ink | null => (i < 0 || k < 0 || i >= FLAG || k >= FLAG ? null : flagAt(sign, i, k));
    const [i, k] = [x - 1, y - 1];
    return ink(i, k) ?? (ink(i - 1, k) || ink(i + 1, k) || ink(i, k - 1) || ink(i, k + 1) ? 'k' : null);
  });

/** Mastros de cada navio: onde, do alto da vela à verga de baixo, e a meia largura do pano. */
const RIGS: Readonly<Record<ShipId, { readonly hull: readonly [number, number]; readonly masts: readonly (readonly [number, number, number])[] }>> = {
  sloop: { hull: [11, 25], masts: [[18, 5, 5]] },
  brigantine: { hull: [7, 29], masts: [[13, 4, 4], [22, 3, 5]] },
  galleon: { hull: [3, 33], masts: [[9, 5, 3], [18, 1, 5], [27, 3, 4]] },
};
/** A silhueta de um navio, de lado, com a proa à direita. */
export function ship(id: ShipId): HTMLCanvasElement {
  const { hull: [stern, bow], masts } = RIGS[id];
  return draw(38, 26, (x, y) => {
    if (y >= 18 && y < 24 && x >= stern + (y - 18) / 2 && x <= bow - (y - 18)) return y === 19 ? 'y' : y < 21 ? 'o' : 'k';
    if (y >= 15 && y < 18 && x >= stern && x < stern + 5) return 'o';
    if (x > bow - 2 && x < bow + 5 && y === 18 - Math.floor((x - bow + 2) / 2)) return 'k';
    for (const [mast, top, half] of masts) {
      const width = half - (y < top + (16 - top) / 2 ? 1 : 0);
      const seam = Math.abs(y - (top + (16 - top) / 2)) < 0.6;
      if (y > top && y < 15 && !seam && Math.abs(x - mast) <= width) return x - mast > width - 2 ? 's' : 'w';
      if (x === mast && y >= top - 1 && y < 18) return 'k';
    }
    return null;
  });
}

const LETTER = 15;
const LINE = 17;
/** Um letreiro: o texto numa grade grossa, com letras cheias e sombra dura, em quantas linhas couberem em `most`. */
export function lettering(text: string, most = 150): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const font = `bold ${LETTER}px Georgia, 'Times New Roman', serif`;
  g.font = font;
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
    if (lines.length > 0 && g.measureText(longer).width <= most) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  canvas.width = Math.ceil(Math.max(...lines.map((line) => g.measureText(line).width))) + 3;
  canvas.height = LINE * lines.length + 3;
  g.font = font;
  lines.forEach((line, i) => g.fillText(line, 1, LINE * i + LETTER - 2));
  const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
  const inked = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 105;
  const drawn = draw(width, height, (x, y) => (inked(x, y) ? 'k' : inked(x - 1, y - 1) ? 's' : null));
  drawn.style.setProperty('--w', String(width));
  return drawn;
}

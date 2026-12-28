/** Cor sRGB em bytes (0–255). */
export type RGB = readonly [number, number, number];

export const hex = (value: string): RGB => {
  const n = Number.parseInt(value.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Multiplica o brilho de uma cor, limitando a 0–255. */
export const shadeRGB = (color: RGB, factor: number): RGB => [
  Math.min(255, Math.max(0, Math.round(color[0] * factor))),
  Math.min(255, Math.max(0, Math.round(color[1] * factor))),
  Math.min(255, Math.max(0, Math.round(color[2] * factor))),
];

/** Extremos da rampa de um material: a sombra profunda (fresta, AO) e o realce (chanfro ao sol). */
export interface Ramp {
  readonly shadow: RGB;
  readonly light: RGB;
}

/** Material de pixel art: cor base e rampa com deslocamento de matiz. */
export interface Material extends Ramp {
  readonly base: RGB;
}

/** Interpola duas cores (`t` = 0 → `a`, `t` = 1 → `b`). */
export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

/**
 * Clareia (`delta` > 0) ou escurece (`delta` < 0) uma cor rumo aos extremos da rampa do
 * material, com peso |delta| ∈ [0, 1]. Ao contrário de `shadeRGB`, o matiz e a saturação
 * mudam junto com o brilho, então cada material tem a sua própria luz e a sua própria sombra.
 */
export const shiftRGB = (color: RGB, delta: number, ramp: Ramp): RGB =>
  mixRGB(color, delta < 0 ? ramp.shadow : ramp.light, Math.min(1, Math.abs(delta)));

/** Gerador pseudoaleatório com semente (mulberry32): a mesma semente gera a mesma textura. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Número em [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Inteiro em [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** Número em [a, b). */
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}

/** Retângulo em pixels, com origem no canto inferior esquerdo. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Valor suave em [-1, 1] por pixel, periódico no tamanho da camada. */
export type Field = (x: number, y: number) => number;

const wrap = (value: number, size: number) => ((value % size) + size) % size;
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Manchas contínuas (ruído de valor periódico) com células de ~`cellX` × `cellY` pixels.
 * Células compridas dão o veio da madeira; células quadradas, marteladas e manchas de tempo.
 */
export function organicField(rng: Rng, size: number, cellX: number, cellY: number): Field {
  const cols = Math.max(1, Math.round(size / cellX));
  const rows = Math.max(1, Math.round(size / cellY));
  const values = Float32Array.from({ length: cols * rows }, () => rng.range(-1, 1));
  return (x, y) => {
    const fx = (wrap(x, size) / size) * cols;
    const fy = (wrap(y, size) / size) * rows;
    const x0 = Math.floor(fx) % cols;
    const y0 = Math.floor(fy) % rows;
    const x1 = (x0 + 1) % cols;
    const y1 = (y0 + 1) % rows;
    const tx = smooth(fx - Math.floor(fx));
    const ty = smooth(fy - Math.floor(fy));
    const low = values[y0 * cols + x0] * (1 - tx) + values[y0 * cols + x1] * tx;
    const high = values[y1 * cols + x0] * (1 - tx) + values[y1 * cols + x1] * tx;
    return low * (1 - ty) + high * ty;
  };
}

export interface Vein {
  /** Começo do traço, em pixels. */
  x: number;
  y: number;
  length: number;
  /** Ao longo de v (vertical) em vez de u. */
  vertical: boolean;
  /** Desvio máximo para os lados, em pixels. */
  sway: number;
}

export interface PixelPaint {
  color?: RGB;
  /** Altura do relevo, em [0, 1]; vira normal map. */
  height?: number;
}

const inside = (x: number, y: number, r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * Imagem quadrada de pixel art em buffers: cor RGBA (bytes) e altura (float) por pixel.
 * As coordenadas dão a volta nas bordas, então tudo o que é desenhado repete sem emenda.
 * O eixo y cresce para cima no mundo (v da UV), x acompanha u.
 */
export class PixelArt {
  readonly color: Uint8Array;
  readonly height: Float32Array;

  constructor(readonly size: number) {
    this.color = new Uint8Array(size * size * 4);
    this.height = new Float32Array(size * size);
    for (let i = 3; i < this.color.length; i += 4) this.color[i] = 255;
  }

  index(x: number, y: number): number {
    const s = this.size;
    return (((y % s) + s) % s) * s + (((x % s) + s) % s);
  }

  getColor(x: number, y: number): RGB {
    const i = this.index(x, y) * 4;
    return [this.color[i], this.color[i + 1], this.color[i + 2]];
  }

  getHeight(x: number, y: number): number {
    return this.height[this.index(x, y)];
  }

  pixel(x: number, y: number, paint: PixelPaint): void {
    const i = this.index(x, y);
    if (paint.color) {
      this.color[i * 4] = paint.color[0];
      this.color[i * 4 + 1] = paint.color[1];
      this.color[i * 4 + 2] = paint.color[2];
    }
    if (paint.height !== undefined) this.height[i] = paint.height;
  }

  rect(x: number, y: number, w: number, h: number, paint: PixelPaint): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.pixel(x + i, y + j, paint);
  }

  /** Contorno de `thickness` pixels por dentro do retângulo. */
  frame(x: number, y: number, w: number, h: number, thickness: number, paint: PixelPaint): void {
    this.rect(x, y, w, thickness, paint);
    this.rect(x, y + h - thickness, w, thickness, paint);
    this.rect(x, y, thickness, h, paint);
    this.rect(x + w - thickness, y, thickness, h, paint);
  }

  fill(paint: PixelPaint): void {
    this.rect(0, 0, this.size, this.size, paint);
  }

  /** Multiplica o brilho dos pixels do retângulo. */
  shade(x: number, y: number, w: number, h: number, factor: number): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) this.pixel(x + i, y + j, { color: shadeRGB(this.getColor(x + i, y + j), factor) });
    }
  }

  /** Variação aleatória de brilho por pixel (±`amount`) no retângulo. */
  noise(rng: Rng, amount: number, x = 0, y = 0, w = this.size, h = this.size): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const factor = 1 + (rng.next() * 2 - 1) * amount;
        this.pixel(x + i, y + j, { color: shadeRGB(this.getColor(x + i, y + j), factor) });
      }
    }
  }

  /** Clareia ou escurece os pixels do retângulo rumo aos extremos da rampa (veja `shiftRGB`). */
  shift(x: number, y: number, w: number, h: number, delta: number, ramp: Ramp): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) this.pixel(x + i, y + j, { color: shiftRGB(this.getColor(x + i, y + j), delta, ramp) });
    }
  }

  /**
   * Veio de 1 px que ondula devagar (senoide de fase sorteada), limitado a `clip`. As pontas
   * são mais fracas, como uma pincelada. `delta` segue a rampa do material.
   */
  vein(rng: Rng, vein: Vein, delta: number, ramp: Ramp, clip?: Rect): void {
    const phase = rng.range(0, Math.PI * 2);
    const period = rng.range(28, 56);
    for (let k = 0; k < vein.length; k++) {
      const offset = Math.round(vein.sway * Math.sin(phase + (k / period) * Math.PI * 2));
      const x = vein.vertical ? vein.x + offset : vein.x + k;
      const y = vein.vertical ? vein.y + k : vein.y + offset;
      if (clip && !inside(x, y, clip)) continue;
      const tip = Math.min(k, vein.length - 1 - k) < 2 ? 0.5 : 1;
      this.shift(x, y, 1, 1, delta * tip, ramp);
    }
  }

  /** Mancha orgânica: elipse de borda irregular com o miolo mais forte, limitada a `clip`. */
  cluster(rng: Rng, cx: number, cy: number, rx: number, ry: number, delta: number, ramp: Ramp, clip?: Rect): void {
    const p1 = rng.range(0, Math.PI * 2);
    const p2 = rng.range(0, Math.PI * 2);
    for (let y = Math.floor(cy - ry * 1.4); y <= cy + ry * 1.4; y++) {
      for (let x = Math.floor(cx - rx * 1.4); x <= cx + rx * 1.4; x++) {
        if (clip && !inside(x, y, clip)) continue;
        const angle = Math.atan2(y - cy, x - cx);
        const edge = 1 + 0.22 * Math.sin(angle * 3 + p1) + 0.14 * Math.sin(angle * 5 + p2);
        const distance = Math.hypot((x - cx) / rx, (y - cy) / ry) / edge;
        if (distance <= 1) this.shift(x, y, 1, 1, distance < 0.6 ? delta : delta * 0.55, ramp);
      }
    }
  }

  /**
   * Chanfro: cada anel de 1 px, de fora para dentro, recebe uma altura de `heights`; o miolo
   * fica com a última. Com `ramp`, o anel de fora ganha luz pintada em cima e à esquerda e
   * sombra embaixo e à direita.
   */
  bevel(x: number, y: number, w: number, h: number, heights: readonly number[], ramp?: Ramp, contrast = 0.35): void {
    heights.forEach((height, k) => {
      if (w > 2 * k && h > 2 * k) this.rect(x + k, y + k, w - 2 * k, h - 2 * k, { height });
    });
    if (!ramp) return;
    this.shift(x, y + h - 1, w, 1, contrast, ramp);
    this.shift(x, y + 1, 1, h - 2, contrast * 0.6, ramp);
    this.shift(x + w - 1, y + 1, 1, h - 2, -contrast * 0.6, ramp);
    this.shift(x, y, w, 1, -contrast, ramp);
  }

  /**
   * Oclusão pintada em anéis de 1 px em volta (`outside`) ou por dentro (`inside`) do
   * retângulo: `deltas[0]` é o anel encostado na borda.
   */
  ao(x: number, y: number, w: number, h: number, deltas: readonly number[], ramp: Ramp, where: 'inside' | 'outside' = 'outside'): void {
    deltas.forEach((delta, k) => {
      const d = where === 'outside' ? k + 1 : -k;
      const rw = w + 2 * d;
      const rh = h + 2 * d;
      if (rw < 2 || rh < 2) return;
      this.shift(x - d, y - d, rw, 1, delta, ramp);
      this.shift(x - d, y - d + rh - 1, rw, 1, delta, ramp);
      this.shift(x - d, y - d + 1, 1, rh - 2, delta, ramp);
      this.shift(x - d + rw - 1, y - d + 1, 1, rh - 2, delta, ramp);
    });
  }

  /** Soma `delta` à altura dos pixels do retângulo. */
  raise(x: number, y: number, w: number, h: number, delta: number): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = this.index(x + i, y + j);
        this.height[k] += delta;
      }
    }
  }
}

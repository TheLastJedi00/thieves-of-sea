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

export interface PixelPaint {
  color?: RGB;
  /** Altura do relevo, em [0, 1]; vira normal map. */
  height?: number;
}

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

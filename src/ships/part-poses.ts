import { DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat } from 'three';

/** Atributo com a linha da peça na textura de poses (float). */
export const PART_ATTRIBUTE = 'partIndex';
/** Peça parada, no lugar em que foi construída. É sempre a primeira linha. */
export const FIXED_PART = 'ship';
/** Texels por peça: três linhas da matriz, um de ajustes e um do vento no pano. */
const COLUMNS = 5;

/** Vento no pano de uma vela ou bandeira (`sail-shape.ts`). */
export interface Billow {
  /** Bojo: 1 cheio, 0 plano, negativo para o outro lado. */
  readonly fill: number;
  /** Força da tremulação, de 0 a 1. */
  readonly flutter: number;
  /** Fase do relógio, em radianos. */
  readonly phase: number;
}
const FULL: Billow = { fill: 1, flutter: 0, phase: 0 };

/** Ajustes de uma peça além da transformação. */
export interface PartState {
  /** Quanto da oclusão de ambiente gravada some, de 0 a 1 (folha de porta aberta). */
  shade: number;
  /** Abertura da vela: 0 recolhida, 1 aberta. */
  open: number;
  /** Quanto a textura correu ao longo da peça, em metros (cordas). */
  slide: number;
  /** Destaque de quem está na mira, de 0 a 1. */
  glow: number;
  /** 1 na peça que não está mais ali: some inteiro o cabo com uma ponta nela. */
  gone: number;
}
/** O último é o componente livre do texel do vento. */
const CHANNEL: Record<keyof PartState, number> = { shade: 0, open: 1, slide: 2, glow: 3, gone: 7 };

/**
 * Movimento de cada peça móvel de um navio, em relação ao lugar em que foi construída. Fica numa
 * textura pequena, lida no vertex shader: um draw call por malha, com quantas peças houver.
 */
export class PartPoses {
  readonly texture: DataTexture;
  private readonly data: Float32Array;
  private readonly rows: ReadonlyMap<string, number>;

  constructor(readonly names: readonly string[]) {
    this.rows = new Map(names.map((name, i) => [name, i]));
    this.data = new Float32Array(names.length * COLUMNS * 4);
    this.texture = new DataTexture(this.data, COLUMNS, names.length, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    const still = new Matrix4();
    for (const name of names) {
      this.move(name, still);
      this.set(name, 'open', 1);
      this.blow(name, FULL);
    }
  }

  has(name: string): boolean {
    return this.rows.has(name);
  }

  row(name: string): number {
    const row = this.rows.get(name);
    if (row === undefined) throw new Error(`Peça móvel desconhecida: ${name}`);
    return row;
  }

  /** Transformação aplicada à peça construída, no espaço do navio. */
  move(name: string, { elements: e }: Matrix4): void {
    this.write(this.row(name) * COLUMNS * 4, [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]);
  }

  set(name: string, key: keyof PartState, value: number): void {
    this.write(this.row(name) * COLUMNS * 4 + 12 + CHANNEL[key], [value]);
  }

  /** Como o vento enche o pano da peça. */
  blow(name: string, { fill, flutter, phase }: Billow): void {
    this.write(this.row(name) * COLUMNS * 4 + 16, [fill, flutter, phase]);
  }

  /** Só nas malhas de gente (`createCrowdMaterial`), que não têm pano: a luz que chega à peça, de que lado do mundo e com que força, e quanto dela aparece. */
  shine(name: string, { x, y, z }: { readonly x: number; readonly y: number; readonly z: number }, sight: number): void {
    this.write(this.row(name) * COLUMNS * 4 + 16, [x, y, z, sight]);
  }

  billow(name: string): Billow {
    const [fill, flutter, phase] = this.data.subarray(this.row(name) * COLUMNS * 4 + 16);
    return { fill, flutter, phase };
  }

  get(name: string, key: keyof PartState): number {
    return this.data[this.row(name) * COLUMNS * 4 + 12 + CHANNEL[key]];
  }

  matrix(name: string): Matrix4 {
    const d = this.data.subarray(this.row(name) * COLUMNS * 4);
    return new Matrix4().set(d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8], d[9], d[10], d[11], 0, 0, 0, 1);
  }

  /** Só marca a textura para envio quando algo muda. */
  private write(at: number, values: readonly number[]): void {
    values.forEach((value, i) => {
      const next = Math.fround(value);
      if (this.data[at + i] === next) return;
      this.data[at + i] = next;
      this.texture.needsUpdate = true;
    });
  }
}

/** Giro de `angle` radianos em torno de um eixo unitário que passa por `pivot`. */
export function turnAbout(pivot: { x: number; y: number; z: number }, axis: 'x' | 'y' | 'z', angle: number): Matrix4 {
  const turn = new Matrix4();
  if (axis === 'x') turn.makeRotationX(angle);
  else if (axis === 'y') turn.makeRotationY(angle);
  else turn.makeRotationZ(angle);
  return new Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(turn).multiply(new Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

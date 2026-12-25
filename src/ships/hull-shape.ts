import { clamp, lerp, smoothstep } from '../core/math';
import type { CastleConfig, ShipConfig } from './types';

export interface SectionPoint {
  x: number;
  y: number;
}

/** Comprimento, em metros, da rampa do costado na borda de um castelo. */
const CASTLE_STEP = 0.5;
/** Até onde (s) o casco mantém a boca máxima antes de afinar para a proa. */
const BOW_START = 0.55;
/** De onde (s) o casco começa a abrir a partir do espelho de popa. */
const STERN_END = 0.3;

/**
 * Forma do casco derivada da configuração: larguras, alturas de convés e seções transversais.
 * Todas as peças do navio consultam esta classe para se encaixar no casco.
 */
export class HullShape {
  readonly length: number;
  readonly beam: number;
  private readonly step: number;

  constructor(private readonly config: ShipConfig) {
    this.length = config.hull.length;
    this.beam = config.hull.beam;
    this.step = CASTLE_STEP / this.length;
  }

  get castles(): readonly CastleConfig[] {
    return this.config.castles;
  }

  /** Coordenada Z local de uma posição `s` (popa em +Z, proa em -Z). */
  z(s: number): number {
    return this.length / 2 - s * this.length;
  }

  /** Meia-boca na linha d'água. */
  halfBeam(s: number): number {
    const { transom } = this.config.hull;
    let f = 1;
    if (s >= 1) f = 0;
    else if (s > BOW_START) f = Math.pow(Math.cos(((s - BOW_START) / (1 - BOW_START)) * (Math.PI / 2)), 0.75);
    else if (s < STERN_END) f = lerp(transom, 1, Math.sin((s / STERN_END) * (Math.PI / 2)));
    return (this.beam / 2) * f;
  }

  keelDepth(s: number): number {
    return this.config.hull.draft * (1 - 0.7 * smoothstep(0.8, 1, s));
  }

  /** Altura do convés principal, com tosado na proa e na popa. */
  mainDeckY(s: number): number {
    const { freeboard, sheerBow, sheerStern } = this.config.hull;
    const t = (s - 0.5) * 2;
    return freeboard + (t > 0 ? sheerBow : sheerStern) * t * t;
  }

  /** Altura do castelo mais alto em `s`, com uma rampa curta fora de suas bordas. */
  castleHeight(s: number): number {
    let height = 0;
    for (const castle of this.config.castles) {
      let factor = 0;
      if (s >= castle.from && s <= castle.to) factor = 1;
      else if (castle.from > 0 && s < castle.from) factor = 1 - (castle.from - s) / this.step;
      else if (castle.to < 1 && s > castle.to) factor = 1 - (s - castle.to) / this.step;
      height = Math.max(height, castle.height * clamp(factor, 0, 1));
    }
    return height;
  }

  /** Altura do convés mais alto em `s` (principal ou de castelo). */
  deckY(s: number): number {
    return this.mainDeckY(s) + this.castleHeight(s);
  }

  gunwaleY(s: number): number {
    return this.deckY(s) + this.config.hull.bulwark;
  }

  /** Altura do cintado: acima dele o costado é pintado. */
  waleY(s: number): number {
    return this.mainDeckY(s) - 0.25;
  }

  /** Seção transversal (lado de estibordo, x ≥ 0), da quilha ao alcatrate. */
  section(s: number): SectionPoint[] {
    const w = this.halfBeam(s);
    const d = this.keelDepth(s);
    const g = this.gunwaleY(s);
    const wale = Math.min(this.waleY(s), g - 0.1);
    const { tumblehome } = this.config.hull;
    return [
      { x: 0, y: -d },
      { x: 0.72 * w, y: -0.55 * d },
      { x: w, y: 0 },
      { x: w * lerp(1, tumblehome, wale / g), y: wale },
      { x: w * tumblehome, y: g },
    ];
  }

  /** Meia-largura do costado na altura `y` da seção `s`. */
  halfWidthAt(s: number, y: number): number {
    const points = this.section(s);
    if (y <= points[0].y) return points[0].x;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (y <= b.y) return lerp(a.x, b.x, (y - a.y) / (b.y - a.y));
    }
    return points[points.length - 1].x;
  }

  /** Posições das cavernas: distribuição uniforme mais as bordas dos castelos e suas rampas. */
  stations(): number[] {
    const n = this.config.hull.stations;
    const list = Array.from({ length: n + 1 }, (_, i) => i / n);
    for (const castle of this.config.castles) {
      if (castle.from > 0) list.push(castle.from, castle.from - this.step);
      if (castle.to < 1) list.push(castle.to, castle.to + this.step);
    }
    const sorted = list.map((s) => clamp(s, 0, 1)).sort((a, b) => a - b);
    return sorted.filter((s, i) => i === 0 || s - sorted[i - 1] > 1e-4);
  }

  /** Se `s` está sob algum castelo (inclusive nas bordas). */
  underCastle(s: number): boolean {
    return this.config.castles.some((c) => s >= c.from && s <= c.to);
  }
}

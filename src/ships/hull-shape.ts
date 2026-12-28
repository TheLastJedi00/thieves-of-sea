import { MathUtils, Vector3 } from 'three';
import { clamp, invLerp, lerp, smoothstep } from '../core/math';
import type { CastleConfig, ShipConfig } from './types';

/** Ponto de uma seção transversal do costado (lado de estibordo, x ≥ 0). */
export interface SectionPoint {
  x: number;
  y: number;
  z: number;
  /** Coordenada `v` da UV: comprimento de arco a partir do cintado (positivo para cima), em metros. */
  v: number;
  /** Se o ponto foi preso à quilha ou ao alcatrate (não cai numa fresta). */
  clamped: boolean;
  /** Se o ponto foi deformado pela popa (recuo e afinamento abaixo do painel). */
  deformed: boolean;
}

/** Largura de uma tábua do costado (16 px a 64 px/m): as linhas do casco caem em múltiplos dela. */
export const PLANK = 0.25;
/** Comprimento, em metros, da rampa do costado na borda de um castelo. */
const CASTLE_STEP = 0.5;
/** Até onde (s) o casco mantém a boca máxima antes de afinar para a proa. */
export const BOW_START = 0.6;
/** Onde (s) o casco começa a se inclinar para a roda de proa (recuo do pé e avanço do topo). */
const BOW_RAKE_START = 0.72;
/** Recuo do pé da roda de proa, na quilha (fração do comprimento). */
const FOREFOOT = 0.06;
/** Quanto a quilha sobe até a roda de proa (fração do calado) e a curva dessa subida. */
const KEEL_RISE = 0.5;
const KEEL_RISE_CURVE = 1.5;
/** Curva do avanço da roda acima d'água: > 1 parte quase vertical da linha d'água e se inclina ao subir. */
const BOW_RAKE_CURVE = 1.35;
/** Transição (em s) do recolhimento do costado para a abertura (flare) da proa. */
const FLARE_START = 0.68;
const FLARE_END = 0.96;
/** Cavernas extras na ponta da proa, onde a curva em planta fecha. */
const BOW_TIP_STATIONS = [0.975, 0.993];
/** Distância mínima (em s) de uma caverna extra da ponta às demais: mais perto que isso, é dispensada. */
const MIN_TIP_GAP = 0.0065;
/** Até onde (s) o casco abre a partir do espelho de popa. */
const STERN_END = 0.3;
/** Controle do bojo (Bézier da quilha à linha d'água): 1 = bojo quadrado, 0 = casco em V. */
const BILGE = 0.7;
/** Pontos da curva densa de cada seção, usada para medir o arco. */
const DENSE_BELOW = 24;
const DENSE_ABOVE = 16;
/** Caimento do espelho de popa (topo mais para ré que a base). */
const TRANSOM_RAKE = Math.tan((10 * Math.PI) / 180);
/** Concentração de cavernas nas pontas (0 = uniforme). */
const STATION_BUNCHING = 0.45;
/** Quanto a quilha recua da popa (fração do comprimento): o painel fica em balanço sobre o codaste. */
const OVERHANG = 0.05;
/** Comprimento (fração do comprimento) em que as obras vivas afinam até o codaste. */
const RUN = 0.22;
/** Meia-largura do codaste. */
const POST_HALF = 0.08;
/** Amostras da linha d'água ao longo do casco (para recortar a água dentro dele). */
export const WATERLINE_SAMPLES = 24;
/** Distância do forro interno ao costado. */
export const LINING_INSET = 0.06;
/** Passo (em s) para medir a direção do costado em planta. */
const NORMAL_STEP = 0.002;

interface DensePoint {
  x: number;
  y: number;
  arc: number;
}

interface Profile {
  points: DensePoint[];
  /** Arco do ponto do cintado. */
  wale: number;
}

/**
 * Forma do casco derivada da configuração: larguras, alturas de convés e seções transversais.
 * Todas as peças do navio consultam esta classe para se encaixar no casco.
 *
 * A seção é uma curva suave (Bézier no bojo, recolhimento acima d'água) amostrada em
 * **níveis** fixos de arco a partir do cintado, em múltiplos de uma tábua. Os níveis são os
 * mesmos em todas as cavernas, então as linhas de polígono do costado acompanham o tosado e
 * caem nas frestas da textura. Na popa, abaixo do painel, o casco recua e afina até o codaste.
 * Na proa, as seções se inclinam (`bowOffset`): o pé da roda recua e o topo avança.
 */
export class HullShape {
  readonly length: number;
  readonly beam: number;
  /** Níveis de arco a partir do cintado (inclui -∞ = quilha e +∞ = alcatrate). */
  readonly levels: number[];
  /** Índice do nível do painel de popa (base do espelho). */
  readonly counterLevel: number;
  /** Altura do painel de popa, na popa. */
  readonly counterY: number;
  /** Raio das alhetas (curva entre costado e espelho), em metros. */
  readonly quarterRadius: number;
  /** Quanto o centro do espelho avança para ré em relação às bordas (curva em planta). */
  readonly transomBulge: number;
  /** Quanto o centro do coroamento sobe acima do alcatrate. */
  readonly archHeight: number;
  /** Onde (s) começa o avanço da proa acima d'água: a antepara do castelo de proa, se houver. */
  readonly bowRakeStart: number;
  /** Altura do alcatrate na roda de proa, onde o caimento é medido. */
  private readonly stemHeight: number;
  /** Avanço da roda no alcatrate, em metros. */
  private readonly bowAdvance: number;
  private readonly step: number;
  private readonly profiles = new Map<number, Profile>();
  private readonly sections = new Map<number, SectionPoint[]>();

  constructor(private readonly config: ShipConfig) {
    this.length = config.hull.length;
    this.beam = config.hull.beam;
    this.step = CASTLE_STEP / this.length;
    this.quarterRadius = 0.1 * this.beam;
    this.transomBulge = 0.06 * this.beam;
    this.archHeight = 0.12 + 0.03 * this.beam;
    this.bowRakeStart = config.castles.find((c) => c.to >= 1)?.from ?? BOW_RAKE_START;
    this.stemHeight = this.gunwaleY(1);
    this.bowAdvance = Math.tan(MathUtils.degToRad(config.hull.bow.rake)) * this.stemHeight;
    const counter = this.findCounterLevel(0.45 * config.hull.freeboard);
    this.levels = this.computeLevels(counter);
    this.counterLevel = this.levels.indexOf(counter);
    this.counterY = this.pointAtArc(this.profile(0), counter).y;
  }

  get castles(): readonly CastleConfig[] {
    return this.config.castles;
  }

  /** Coordenada Z local de uma posição `s` (popa em +Z, proa em -Z). */
  z(s: number): number {
    return this.length / 2 - s * this.length;
  }

  /** Recuo do caimento do espelho acima do painel, nas cavernas da alheta. */
  rakeOffset(s: number, y: number): number {
    if (y <= this.counterY) return 0;
    const decay = clamp(1 - (s * this.length) / this.quarterRadius, 0, 1);
    return (y - this.counterY) * TRANSOM_RAKE * decay;
  }

  /**
   * Deslocamento da proa em Z: abaixo d'água, o casco recua para ré até o pé da roda (total na
   * quilha de cada seção); acima, avança para vante até o alcatrate. É zero na linha d'água, e
   * na antepara do castelo de proa o avanço ainda é zero, então ela continua um plano reto.
   */
  bowOffset(s: number, y: number): number {
    if (y < 0) {
      const q = clamp(-y / this.keelDepth(s), 0, 1);
      return FOREFOOT * this.length * q * q * smoothstep(BOW_RAKE_START, 1, s);
    }
    return -this.bowAdvance * Math.pow(y / this.stemHeight, BOW_RAKE_CURVE) * smoothstep(this.bowRakeStart, 1, s);
  }

  /** Z do costado em `s` e altura `y`, contando a inclinação da proa e o caimento da popa (acima do painel). */
  zAt(s: number, y: number): number {
    return this.z(s) + this.rakeOffset(s, y) + this.bowOffset(s, y);
  }

  /**
   * Posição `s` do costado que passa por `z` na altura `y` (inversa de `zAt`, presa a [0, 1]).
   * Na linha d'água equivale à conversão linear; na proa e na popa, a altura importa.
   */
  sAtZ(z: number, y = 0): number {
    let aft = 0;
    let fore = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (aft + fore) / 2;
      if (this.zAt(mid, y) > z) aft = mid;
      else fore = mid;
    }
    return (aft + fore) / 2;
  }

  /** Meia-largura do espelho na altura `y` (borda onde ele encontra o costado). */
  transomHalfWidth(y: number): number {
    return this.halfWidthAt(0, y);
  }

  /** Ponto do espelho curvo: `c` ∈ [-1, 1] através da popa, na altura `y` (acima do painel). */
  transomZ(c: number, y: number): number {
    return this.zAt(0, y) + this.transomBulge * (1 - c * c);
  }

  /** Normal (para fora) do espelho curvo e inclinado em `c` ∈ [-1, 1] e altura `y`. */
  transomNormal(c: number, y: number): Vector3 {
    const half = Math.max(this.transomHalfWidth(y), 1e-3);
    const slope = (-2 * this.transomBulge * c) / half;
    return new Vector3(-slope, -TRANSOM_RAKE, 1).normalize();
  }

  /** Meia-boca na linha d'água, com alhetas arredondadas na popa e bochechas cheias na proa. */
  halfBeam(s: number): number {
    const half = this.beam / 2;
    const corner = this.config.hull.transom * half;
    const r = this.quarterRadius;
    const sr = r / this.length;
    if (s >= 1) return 0;
    if (s > BOW_START) return half * Math.pow(Math.cos(((s - BOW_START) / (1 - BOW_START)) * (Math.PI / 2)), this.config.hull.bow.fullness);
    if (s < sr) {
      const d = r - s * this.length;
      return corner - r + Math.sqrt(Math.max(r * r - d * d, 0));
    }
    if (s < STERN_END) return lerp(corner, half, (1 - Math.cos(((s - sr) / (STERN_END - sr)) * Math.PI)) / 2);
    return half;
  }

  /**
   * Profundidade da quilha. Na proa ela sobe cada vez mais inclinada, emendando na curva da roda.
   * A subida é suave o bastante para o recuo de `bowOffset` não dobrar o casco sobre si mesmo.
   */
  keelDepth(s: number): number {
    return this.config.hull.draft * (1 - KEEL_RISE * Math.pow(invLerp(BOW_RAKE_START, 1, s), KEEL_RISE_CURVE));
  }

  /**
   * Fração da meia-boca no topo da amurada: recolhida a meia-nau e na popa, abrindo para fora
   * nas obras mortas da proa. Como multiplica a meia-boca, a abertura some na roda.
   */
  private topsideFactor(s: number): number {
    const { tumblehome, bow } = this.config.hull;
    return lerp(tumblehome, 1 + bow.flare, smoothstep(FLARE_START, FLARE_END, s));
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

  /** Altura do cintado: acima dele o costado é pintado. Acompanha o tosado do convés principal. */
  waleY(s: number): number {
    return this.mainDeckY(s) - PLANK;
  }

  /**
   * Seção transversal (lado de estibordo), da quilha ao alcatrate, com um ponto por nível.
   * Níveis fora do arco da seção são presos à quilha ou ao alcatrate (pontos repetidos).
   */
  section(s: number): SectionPoint[] {
    const cached = this.sections.get(s);
    if (cached) return cached;
    const points = this.levels.map((level) => this.levelPoint(s, level));
    // Abaixo do painel, perto da popa, o casco é deformado: o v passa a ser o arco real.
    const wale = this.levels.indexOf(0);
    for (let j = wale - 1; j >= 0; j--) {
      const p = points[j];
      const q = points[j + 1];
      // Na proa, o deslocamento em Z já está no u da UV: o v mede só o arco da seção.
      if (p.clamped || p.deformed) p.v = q.v - Math.hypot(q.x - p.x, q.y - p.y, p.deformed ? q.z - p.z : 0);
    }
    for (let j = wale + 1; j < points.length; j++) {
      const p = points[j];
      const q = points[j - 1];
      if (p.clamped) p.v = q.v + Math.hypot(q.x - p.x, q.y - p.y);
    }
    this.sections.set(s, points);
    return points;
  }

  /** Ponto do costado facetado (reto entre os níveis) na altura `y` da seção `s`, preso às pontas. */
  sectionPointAt(s: number, y: number): { x: number; z: number } {
    const points = this.section(s);
    if (y <= points[0].y) return points[0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (y > b.y) continue;
      if (b.y - a.y < 1e-9) return b;
      const t = (y - a.y) / (b.y - a.y);
      return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) };
    }
    return points[points.length - 1];
  }

  /** Meia-largura do costado na altura `y` da seção `s`. */
  halfWidthAt(s: number, y: number): number {
    return this.sectionPointAt(s, y).x;
  }

  /**
   * Posições das cavernas: distribuição concentrada nas pontas, as cavernas da alheta e da
   * ponta da proa e as bordas dos castelos com suas rampas.
   */
  stations(): number[] {
    const n = this.config.hull.stations;
    const list = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      return u - (STATION_BUNCHING * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);
    });
    for (const angle of [30, 60, 90]) {
      list.push((this.quarterRadius * (1 - Math.cos((angle * Math.PI) / 180))) / this.length);
    }
    list.push(...BOW_TIP_STATIONS.filter((tip) => list.every((s) => Math.abs(s - tip) > MIN_TIP_GAP)));
    for (const castle of this.config.castles) {
      if (castle.from > 0) list.push(castle.from, castle.from - this.step);
      if (castle.to < 1) list.push(castle.to, castle.to + this.step);
    }
    const sorted = list.map((s) => clamp(s, 0, 1)).sort((a, b) => a - b);
    return sorted.filter((s, i) => i === 0 || s - sorted[i - 1] > 1e-3);
  }

  /**
   * Meia-largura na linha d'água em `count + 1` pontos igualmente espaçados de popa a proa,
   * usada para tirar a água de dentro do casco. Segue o costado facetado, com o Z real de cada
   * caverna, para o recorte nunca passar dele. Só vale onde há interior abaixo da linha d'água: fora dali
   * é zero, porque na ponta da proa o pé da roda recua e o recorte abriria um buraco na água.
   */
  waterline(count = WATERLINE_SAMPLES): number[] {
    const { cabin, hold } = this.config.interior;
    // A primeira amostra além de cada ponta fica, para a interpolação cobrir o interior inteiro.
    const from = (cabin.floor < 0 ? 0 : hold.from) - 1 / count;
    const to = hold.to + 1 / count;
    const outline = this.stations().map((s) => this.sectionPointAt(s, 0));
    return Array.from({ length: count + 1 }, (_, i) => {
      const s = i / count;
      const z = this.z(s);
      const next = outline.findIndex((p) => p.z <= z);
      // `next = 0`: à ré do codaste, o casco já não toca a linha d'água.
      if (s <= from || s >= to || next < 1) return 0;
      const [a, b] = [outline[next - 1], outline[next]];
      return lerp(a.x, b.x, (a.z - z) / (a.z - b.z));
    });
  }

  /** Meia-largura útil por dentro do forro interno (interiores), na altura `y` da seção `s`. */
  innerHalfWidth(s: number, y: number): number {
    return Math.max(this.halfWidthAt(s, y) - LINING_INSET, 0);
  }

  /**
   * Ponto do forro interno (estibordo) na altura `y` da seção `s`: o costado recuado
   * `LINING_INSET` pela normal em planta. Nas alhetas o costado vira para o espelho, e um recuo só
   * em x deixaria o forro rente ao casco.
   */
  liningPoint(s: number, y: number): { x: number; z: number } {
    const p = this.sectionPointAt(s, y);
    const n = this.sideNormal(s, y);
    return { x: Math.max(p.x - n.x * LINING_INSET, 0), z: p.z - n.z * LINING_INSET };
  }

  /** Normal do costado de estibordo em planta (horizontal, para fora) na altura `y` da seção `s`. */
  sideNormal(s: number, y: number): { x: number; z: number } {
    // Na popa, o costado já virou para o espelho.
    if (s <= 0) return { x: 0, z: 1 };
    const a = this.sectionPointAt(Math.max(s - NORMAL_STEP, 0), y);
    const b = this.sectionPointAt(Math.min(s + NORMAL_STEP, 1), y);
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (a.z - b.z) / run, z: (b.x - a.x) / run };
  }

  /** Se `s` está sob algum castelo (inclusive nas bordas). */
  underCastle(s: number): boolean {
    return this.config.castles.some((c) => s >= c.from && s <= c.to);
  }

  // -------------------------------------------------------------------------
  // Curva da seção
  // -------------------------------------------------------------------------

  /** Curva densa da seção em `s`, sem as deformações da popa. */
  private profile(s: number): Profile {
    const cached = this.profiles.get(s);
    if (cached) return cached;
    const w = this.halfBeam(s);
    const d = this.keelDepth(s);
    const g = this.gunwaleY(s);
    const top = this.topsideFactor(s);
    const reference = this.mainDeckY(s) + this.config.hull.bulwark;
    const raw: { x: number; y: number }[] = [];
    // Bojo: Bézier quadrática da quilha (0, -d) à linha d'água (w, 0), tangente vertical em cima.
    for (let k = 0; k <= DENSE_BELOW; k++) {
      const t = k / DENSE_BELOW;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      raw.push({ x: b * w + t * t * w, y: a * -d + b * -d * BILGE });
    }
    // Obras mortas: recolhimento (ou abertura, na proa) suave até o alcatrate, quadrático até a
    // amurada do convés principal.
    for (let k = 1; k <= DENSE_ABOVE; k++) {
      const y = (k / DENSE_ABOVE) * g;
      const r = y / reference;
      const f = r <= 1 ? r * r : 2 * r - 1;
      raw.push({ x: Math.max(w * (1 - (1 - top) * f), 0.5 * w), y });
    }
    let arc = 0;
    const points = raw.map((p, i) => {
      if (i > 0) arc += Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y);
      return { ...p, arc };
    });
    const profile = { points, wale: this.arcAtY(points, this.waleY(s)) };
    this.profiles.set(s, profile);
    return profile;
  }

  private arcAtY(points: DensePoint[], y: number): number {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (y <= b.y) return lerp(a.arc, b.arc, clamp((y - a.y) / (b.y - a.y || 1), 0, 1));
    }
    return points[points.length - 1].arc;
  }

  /** Ponto da curva a `level` metros de arco do cintado (preso às pontas). */
  private pointAtArc(profile: Profile, level: number): { x: number; y: number; clamped: boolean } {
    const { points } = profile;
    const total = points[points.length - 1].arc;
    const target = profile.wale + level;
    if (target <= 0) return { x: points[0].x, y: points[0].y, clamped: true };
    if (target >= total) return { x: points[points.length - 1].x, y: points[points.length - 1].y, clamped: true };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (target <= b.arc) {
        const t = (target - a.arc) / (b.arc - a.arc || 1);
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), clamped: false };
      }
    }
    return { x: points[points.length - 1].x, y: points[points.length - 1].y, clamped: true };
  }

  /**
   * Ponto de um nível na caverna `s`, com as deformações da popa: abaixo do painel, o casco
   * recua (balanço sobre o codaste) e afina até o codaste; acima, o espelho tem caimento.
   */
  private levelPoint(s: number, level: number): SectionPoint {
    const base = this.pointAtArc(this.profile(s), level);
    const { draft } = this.config.hull;
    const q = clamp((this.counterY - base.y) / (this.counterY + draft), 0, 1);
    let sAt = s;
    let x = base.x;
    let y = base.y;
    let clamped = base.clamped;
    let deformed = false;
    if (q > 0 && s < OVERHANG + RUN) {
      // Remapeia as cavernas para começar em `sEnd`, sem mexer na caverna de `OVERHANG + RUN`.
      const sEnd = OVERHANG * Math.pow(q, 0.7);
      sAt = s + sEnd * (1 - s / (OVERHANG + RUN));
      const p = this.pointAtArc(this.profile(sAt), level);
      const end = this.pointAtArc(this.profile(sEnd), level).x;
      const run = RUN * Math.sqrt(q);
      const t = clamp((sAt - sEnd) / run, 0, 1);
      const endWidth = lerp(end, Math.min(POST_HALF, end), Math.sqrt(q));
      x = lerp(endWidth, p.x, Math.sin((t * Math.PI) / 2));
      y = p.y;
      clamped = p.clamped;
      deformed = true;
    }
    return { x, y, z: this.zAt(sAt, y), v: level, clamped, deformed };
  }

  /** Nível (múltiplo de uma tábua) cuja altura na popa fica mais perto de `target`. */
  private findCounterLevel(target: number): number {
    const profile = this.profile(0);
    let best = 0;
    let bestError = Infinity;
    for (let level = 0; profile.wale + level > 0; level -= PLANK) {
      const error = Math.abs(this.pointAtArc(profile, level).y - target);
      if (error < bestError) {
        bestError = error;
        best = level;
      }
    }
    return best;
  }

  /**
   * Níveis da seção, em múltiplos de uma tábua: abaixo do cintado, os pontos da seção a
   * meia-nau simplificados pela curvatura (Douglas-Peucker), com espaçamento máximo de 0,75 m
   * acima d'água e 1,25 m abaixo; o cintado e o friso; o convés de cada castelo; e as pontas.
   */
  private computeLevels(counter: number): number[] {
    const profile = this.profile(0.5);
    const candidates: { level: number; x: number; y: number }[] = [];
    for (let level = 0; profile.wale + level > 0; level -= PLANK) candidates.push({ level, ...this.pointAtArc(profile, level) });
    candidates.push({ level: -profile.wale, x: profile.points[0].x, y: profile.points[0].y });
    candidates.reverse();

    const tolerance = 0.02 * this.beam;
    const keep = new Set<number>([0, candidates.length - 1]);
    const simplify = (i0: number, i1: number) => {
      const a = candidates[i0];
      const b = candidates[i1];
      let worst = -1;
      let worstDistance = tolerance;
      for (let i = i0 + 1; i < i1; i++) {
        const p = candidates[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / Math.hypot(dx, dy);
        if (distance > worstDistance) {
          worst = i;
          worstDistance = distance;
        }
      }
      if (worst < 0) return;
      keep.add(worst);
      simplify(i0, worst);
      simplify(worst, i1);
    };
    simplify(0, candidates.length - 1);
    const kept = [...keep].sort((a, b) => a - b);
    for (let k = 1; k < kept.length; k++) {
      const target = kept[k];
      const maxGap = candidates[target].y > -0.3 ? 0.75 : 1.25;
      let current = kept[k - 1];
      while (candidates[target].level - candidates[current].level > maxGap + 1e-9) {
        let next = current + 1;
        while (next + 1 < target && candidates[next + 1].level - candidates[current].level <= maxGap + 1e-9) next++;
        keep.add(next);
        current = next;
      }
    }

    // A quilha (candidato 0) entra como -∞, para valer em todas as cavernas.
    const keel = candidates[0].level;
    // Sem níveis colados à quilha nem ao painel (o painel tem prioridade, por ser a base do espelho).
    const below = [...keep]
      .filter((i) => i > 0 && candidates[i].level - keel > 0.4 && Math.abs(candidates[i].level - counter) >= 0.4)
      .map((i) => candidates[i].level);
    const above = [PLANK];
    const castleLevels = this.config.castles.map((c) => Math.round((c.height + PLANK) / PLANK) * PLANK).sort((a, b) => a - b);
    for (const level of castleLevels) if (level - above[above.length - 1] >= 0.5) above.push(level);
    // Espaçamento mínimo entre níveis abaixo do cintado, maior em cascos largos (o painel e o
    // cintado têm prioridade).
    const minGap = Math.max(0.5, Math.round((0.08 * this.beam) / PLANK) * PLANK);
    const spaced: number[] = [];
    for (const level of [...below].sort((x, y) => x - y)) {
      const previous = spaced[spaced.length - 1];
      if (previous === undefined || level - previous >= minGap - 1e-9) spaced.push(level);
    }
    const free = (l: number) => Math.abs(l) >= minGap - 1e-9 && Math.abs(l - counter) >= minGap - 1e-9;
    const levels = new Set<number>([...spaced.filter(free), counter, 0, ...above]);
    return [-Infinity, ...[...levels].sort((a, b) => a - b), Infinity];
  }
}

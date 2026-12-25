import { Vector3 } from 'three';
import { lerp } from '../core/math';
import type { HullShape } from './hull-shape';
import type { ShipConfig } from './types';

/** Altura máxima do espelho de um degrau. */
export const MAX_RISE = 0.25;
/** Profundidade do piso de um degrau (escadas dos castelos e do poço). */
export const TREAD = 0.25;
/** Piso mais curto da escada íngreme do porão. */
const HOLD_TREAD = 0.2;
/** Meia-largura do poço da porta (e da porta) da sala do capitão. */
const DOOR_HALF = 0.5;
/** Patamar no fundo do poço, diante da porta. */
const WELL_LANDING = 0.5;
/** Folga entre a escada e o costado. */
const SIDE_MARGIN = 0.2;
/** Folga mínima entre peças que não podem se sobrepor. */
const CLEARANCE = 0.05;

/** Níveis do navio: índice do castelo (≥ 0), convés principal ou porão. */
export const MAIN = -1;
export const HOLD = -2;

export interface Box2 {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export type FootprintKind = 'cannon' | 'mast' | 'helm' | 'hatch' | 'stairs' | 'well' | 'companionway';

/** Área ocupada por uma peça no piso de um nível (caixa alinhada aos eixos, em x e z). */
export interface Footprint extends Box2 {
  kind: FootprintKind;
  level: number;
  name: string;
}

/**
 * Lance de escada: começa no pé (centro da base do primeiro espelho) e sobe na direção
 * horizontal `dir`. Cada degrau tem espelho e piso; o último espelho chega ao nível de cima.
 */
export interface Flight {
  foot: Vector3;
  dir: Vector3;
  width: number;
  steps: number;
  rise: number;
  tread: number;
  /** Zancas laterais (fechadas até o chão). O poço usa as próprias paredes. */
  stringers: boolean;
  /** O último espelho não é desenhado quando encosta numa antepara (ela faz o papel dele). */
  lastRiser: boolean;
}

/** Abertura retangular no convés principal, em `s` (ao longo do casco) e x. */
export interface Opening {
  s0: number;
  s1: number;
  x0: number;
  x1: number;
}

/** Vão no parapeito da antepara de um castelo, onde uma escada chega ao convés de cima. */
export interface ParapetGap {
  castle: number;
  s: number;
  x0: number;
  x1: number;
}

export interface CannonSpot {
  index: number;
  s: number;
  z: number;
  /** Altura do eixo do canhão. */
  y: number;
  /** Meia-largura do costado na altura do canhão. */
  hullX: number;
  /** Escala do canhão (canhões menores em navios menores). */
  scale: number;
}

/** Poço diante da porta da sala do capitão, quando o piso dela é rebaixado. */
export interface Well {
  opening: Opening;
  flight: Flight;
  floorY: number;
  /** Borda do castelo (antepara da porta). */
  s: number;
}

export interface Companionway {
  opening: Opening;
  flight: Flight;
}

const flightRun = (f: Flight) => (f.steps - 1) * f.tread;

/** Caixa ocupada por um lance de escada no nível de baixo. */
export function flightBox(f: Flight): Box2 {
  const right = new Vector3(-f.dir.z, 0, f.dir.x);
  const end = f.foot.clone().addScaledVector(f.dir, flightRun(f) + f.tread);
  const corners = [f.foot, end].flatMap((p) => [p.clone().addScaledVector(right, f.width / 2), p.clone().addScaledVector(right, -f.width / 2)]);
  return {
    x0: Math.min(...corners.map((c) => c.x)),
    x1: Math.max(...corners.map((c) => c.x)),
    z0: Math.min(...corners.map((c) => c.z)),
    z1: Math.max(...corners.map((c) => c.z)),
  };
}

export const boxesOverlap = (a: Box2, b: Box2, clearance = CLEARANCE): boolean =>
  a.x0 < b.x1 - clearance && b.x0 < a.x1 - clearance && a.z0 < b.z1 - clearance && b.z0 < a.z1 - clearance;

/**
 * Disposição das peças que dividem o espaço dos conveses: canhões, escotilha, escadas dos
 * castelos, poço da porta da sala do capitão e escada do porão. Calculada antes da geometria,
 * para que o convés seja montado em volta das aberturas e as peças não se sobreponham.
 */
export class ShipLayout {
  readonly cannons: CannonSpot[] = [];
  readonly hatch: { s: number; size: number };
  readonly flights: Flight[] = [];
  readonly gaps: ParapetGap[] = [];
  readonly well: Well | null;
  readonly companionway: Companionway;
  readonly footprints: Footprint[] = [];

  constructor(
    private readonly config: ShipConfig,
    private readonly shape: HullShape,
  ) {
    this.placeCannons();
    this.placeMastsAndHelm();
    this.hatch = this.placeHatch();
    this.well = this.placeWell();
    this.placeCastleStairs();
    this.companionway = this.placeCompanionway();
  }

  /** Aberturas no convés principal (poço da porta e escada do porão). */
  get openings(): Opening[] {
    return [...(this.well ? [this.well.opening] : []), this.companionway.opening];
  }

  /** Nível do piso mais alto em `s` abaixo de `height` (castelo ou convés principal). */
  levelBelow(s: number, height: number): { level: number; height: number } {
    let best = { level: MAIN, height: 0 };
    this.config.castles.forEach((c, i) => {
      if (c.height < height - 1e-6 && c.height > best.height && s >= c.from - 1e-6 && s <= c.to + 1e-6) best = { level: i, height: c.height };
    });
    return best;
  }

  /** Nível do convés mais alto em `s`. */
  topLevel(s: number): number {
    let best = { level: MAIN, height: 0 };
    this.config.castles.forEach((c, i) => {
      if (c.height > best.height && s >= c.from && s <= c.to) best = { level: i, height: c.height };
    });
    return best.level;
  }

  /** Altura do piso do porão em `s`. */
  holdFloorY(s: number): number {
    return this.shape.mainDeckY(s) - this.config.interior.hold.depth;
  }

  /** Altura do piso da sala do capitão em `s`. */
  cabinFloorY(s: number): number {
    return this.shape.mainDeckY(s) + this.config.interior.cabin.floor;
  }

  /** Se a caixa colide com alguma peça já posicionada no nível. */
  collides(box: Box2, level: number): boolean {
    return this.footprints.some((f) => f.level === level && boxesOverlap(f, box));
  }

  private sAtZ(z: number): number {
    return (this.shape.length / 2 - z) / this.shape.length;
  }

  private add(kind: FootprintKind, name: string, level: number, box: Box2): void {
    this.footprints.push({ kind, name, level, ...box });
  }

  private placeCannons(): void {
    const { shape, config } = this;
    const { perSide, from, to, style } = config.cannons;
    const scale = 0.75 + 0.25 * Math.min(Math.max(config.hull.length / 22, 0.6), 1.5);
    for (let i = 0; i < perSide; i++) {
      const s = perSide === 1 ? (from + to) / 2 : lerp(from, to, i / (perSide - 1));
      const z = shape.z(s);
      // No convés, o eixo fica 0,45 m acima; na bateria, a 0,65 m do piso do porão.
      const y = style === 'deck' ? shape.mainDeckY(s) + 0.45 : this.holdFloorY(s) + 0.65;
      const hullX = shape.halfWidthAt(s, y);
      this.cannons.push({ index: i, s, z, y, hullX, scale });
      const level = style === 'deck' ? MAIN : HOLD;
      const reach = style === 'deck' ? 1.3 * scale : 1.5 * scale;
      for (const side of [1, -1]) {
        const xs = [side * (hullX - reach), side * hullX];
        this.add('cannon', `cannon_${side > 0 ? 'starboard' : 'port'}_${i}`, level, {
          x0: Math.min(...xs),
          x1: Math.max(...xs),
          z0: z - 0.4 * scale,
          z1: z + 0.4 * scale,
        });
      }
    }
  }

  private placeMastsAndHelm(): void {
    const { shape, config } = this;
    config.masts.forEach((mast, i) => {
      const r = mast.radius + 0.2;
      const box = { x0: -r, x1: r, z0: shape.z(mast.s) - r, z1: shape.z(mast.s) + r };
      const levels = [MAIN, HOLD, ...config.castles.flatMap((c, k) => (mast.s >= c.from && mast.s <= c.to ? [k] : []))];
      for (const level of levels) this.add('mast', `mast_${i}`, level, box);
    });
    const z = shape.z(config.helm.s);
    this.add('helm', 'helm', this.topLevel(config.helm.s), { x0: -0.8, x1: 0.8, z0: z - 0.5, z1: z + 0.9 });
  }

  /** Escotilha no convés principal, num trecho livre de mastros e de castelos. */
  private placeHatch(): { s: number; size: number } {
    const { shape, config } = this;
    const candidates = [0.45, 0.55, 0.36, 0.62, 0.3];
    const s = candidates.find((c) => config.masts.every((m) => Math.abs(m.s - c) > 0.07) && !shape.underCastle(c)) ?? 0.45;
    const size = shape.beam * 0.28;
    const z = shape.z(s);
    this.add('hatch', 'hatch', MAIN, { x0: -size / 2, x1: size / 2, z0: z - size / 2, z1: z + size / 2 });
    return { s, size };
  }

  /** Poço com degraus diante da porta da sala, quando o piso dela é rebaixado. */
  private placeWell(): Well | null {
    const { shape, config } = this;
    const { cabin } = config.interior;
    if (cabin.floor >= -1e-6) return null;
    const s = config.castles[cabin.castle].to;
    const zEdge = shape.z(s);
    const floorY = this.cabinFloorY(s);
    const drop = shape.mainDeckY(s) - floorY;
    const steps = Math.ceil(drop / MAX_RISE - 1e-6);
    const flight: Flight = {
      foot: new Vector3(0, floorY, zEdge - WELL_LANDING),
      dir: new Vector3(0, 0, -1),
      width: DOOR_HALF * 2,
      steps,
      rise: drop / steps,
      tread: TREAD,
      stringers: false,
      lastRiser: true,
    };
    const length = WELL_LANDING + flightRun(flight);
    const opening = { s0: s, s1: this.sAtZ(zEdge - length), x0: -DOOR_HALF, x1: DOOR_HALF };
    this.add('well', 'well', MAIN, { x0: -DOOR_HALF, x1: DOOR_HALF, z0: zEdge - length, z1: zEdge });
    return { opening, flight, floorY, s };
  }

  /**
   * Escadas em toda borda de castelo voltada para um nível mais baixo. Em cada bordo, tenta
   * primeiro um lance ao longo do navio, junto ao costado; se colidir ou não couber, um lance
   * de través, junto à antepara, subindo para o costado. Se nenhum couber, o bordo fica sem
   * escada; se nenhum bordo tiver, a configuração do navio precisa ser ajustada.
   */
  private placeCastleStairs(): void {
    const { config } = this;
    config.castles.forEach((castle, index) => {
      const edges: { s: number; towardLower: number }[] = [];
      if (castle.to < 1) edges.push({ s: castle.to, towardLower: -1 });
      if (castle.from > 0) edges.push({ s: castle.from, towardLower: 1 });
      for (const edge of edges) {
        const beyond = edge.s - edge.towardLower * 0.01;
        const covered = config.castles.some((c, k) => k !== index && c.height >= castle.height && beyond >= c.from && beyond <= c.to);
        if (covered) continue;
        const lower = this.levelBelow(beyond, castle.height);
        const placed = [1, -1].filter((side) => this.placeFlight(index, edge.s, edge.towardLower, lower, side));
        if (placed.length === 0) throw new Error(`${config.name}: sem espaço para a escada do castelo ${index} em s = ${edge.s}`);
      }
    });
  }

  private placeFlight(castle: number, s: number, towardLower: number, lower: { level: number; height: number }, side: number): boolean {
    const { shape, config } = this;
    const zEdge = shape.z(s);
    const topY = shape.mainDeckY(s) + config.castles[castle].height;
    const width = config.hull.length < 15 ? 0.6 : 0.8;
    // Sentido de subida em z: para o castelo, ou seja, o oposto de `towardLower`.
    const climbZ = -towardLower;

    const tryFlight = (flight: Flight, gap: [number, number]): boolean => {
      const box = flightBox(flight);
      if (this.collides(box, lower.level)) return false;
      this.flights.push(flight);
      this.add('stairs', `stairs_${castle}_${side > 0 ? 'starboard' : 'port'}`, lower.level, box);
      this.gaps.push({ castle, s, x0: Math.min(...gap), x1: Math.max(...gap) });
      return true;
    };
    const makeFlight = (foot: Vector3, dir: Vector3, footY: number, lastRiser: boolean): Flight => {
      const rise = topY - footY;
      const steps = Math.ceil(rise / MAX_RISE - 1e-6);
      return { foot: foot.setY(footY), dir, width, steps, rise: rise / steps, tread: TREAD, stringers: true, lastRiser };
    };

    // Ao longo do navio, junto ao costado: o último espelho encosta na antepara.
    {
      const approx = Math.ceil((topY - shape.mainDeckY(s) - lower.height) / MAX_RISE);
      const run = (approx - 1) * TREAD;
      const zFoot = zEdge - climbZ * (run + 0.02);
      const sFoot = this.sAtZ(zFoot);
      const footY = shape.mainDeckY(sFoot) + lower.height;
      const half = Math.min(shape.halfWidthAt(s, footY + 0.5), shape.halfWidthAt(sFoot, footY + 0.5));
      const x = half - SIDE_MARGIN - width / 2;
      if (x - width / 2 > DOOR_HALF + 0.1) {
        const flight = makeFlight(new Vector3(side * x, 0, zFoot), new Vector3(0, 0, climbZ), footY, false);
        if (tryFlight(flight, [side * (x - width / 2), side * (x + width / 2)])) return true;
      }
    }
    // De través, junto à antepara, subindo para o costado.
    {
      const inner = DOOR_HALF + 0.25;
      const footY = shape.mainDeckY(s) + lower.height;
      const steps = Math.ceil((topY - footY) / MAX_RISE - 1e-6);
      const run = (steps - 1) * TREAD;
      const half = shape.halfWidthAt(s, footY + 1);
      if (inner + run + TREAD > half - 0.15) return false;
      const zBand = zEdge - climbZ * (width / 2 + 0.02);
      const flight = makeFlight(new Vector3(side * inner, 0, zBand), new Vector3(side, 0, 0), footY, true);
      const outer = inner + run + TREAD;
      return tryFlight(flight, [side * Math.max(outer - 0.7, inner), side * outer]);
    }
  }

  /**
   * Escada íngreme do porão, numa abertura do convés principal livre das outras peças e
   * dentro do porão. Tenta primeiro no eixo do navio e depois deslocada para um bordo (ao lado
   * de um mastro), sempre com folga para o costado na altura do piso do porão.
   */
  private placeCompanionway(): Companionway {
    const { shape, config } = this;
    const { hold } = config.interior;
    const width = config.hull.length < 15 ? 0.7 : 0.8;
    // Folga de 10 cm para o tosado: o pé e o topo da escada ficam em cavernas diferentes.
    const steps = Math.ceil((hold.depth + 0.1) / MAX_RISE);
    const run = (steps - 1) * HOLD_TREAD;
    const length = run + HOLD_TREAD + 0.3;
    const lengthS = length / shape.length;
    const shift = Math.max(...config.masts.map((m) => m.radius), 0) + 0.3 + width / 2;
    for (let s = hold.from + lengthS; s <= hold.to + 1e-9; s += 0.005) {
      for (const x of [0, shift, -shift]) {
        // A escada sobe para a proa: o topo fica na borda de vante da abertura.
        const zTop = shape.z(s);
        const box = { x0: x - width / 2 - 0.05, x1: x + width / 2 + 0.05, z0: zTop, z1: zTop + length };
        const zFoot = zTop + run + 0.02;
        const sFoot = this.sAtZ(zFoot);
        const footY = this.holdFloorY(sFoot);
        const room = Math.min(shape.halfWidthAt(s, footY + 0.3), shape.halfWidthAt(sFoot, footY + 0.3)) - 0.1;
        if (Math.max(Math.abs(box.x0), Math.abs(box.x1)) > room) continue;
        const flight: Flight = {
          foot: new Vector3(x, footY, zFoot),
          dir: new Vector3(0, 0, -1),
          width,
          steps,
          rise: (shape.mainDeckY(s) - footY) / steps,
          tread: HOLD_TREAD,
          stringers: true,
          lastRiser: true,
        };
        if (this.collides(box, MAIN) || this.collides(flightBox(flight), HOLD)) continue;
        this.add('companionway', 'companionway', MAIN, box);
        this.add('companionway', 'companionway', HOLD, flightBox(flight));
        return { opening: { s0: this.sAtZ(zTop + length), s1: s, x0: box.x0, x1: box.x1 }, flight };
      }
    }
    throw new Error(`${config.name}: sem espaço para a escada do porão`);
  }
}

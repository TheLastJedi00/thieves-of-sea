import { Vector3 } from 'three';
import { lerp } from '../core/math';
import { LINING_INSET, type HullShape } from './hull-shape';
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
/** Distância das zancas ao eixo do lance, em meias-larguras do lance. */
export const STRINGER_OFFSET = 1.02;
/** Folga entre a escada e o costado. */
const SIDE_MARGIN = 0.2;
/** Folga menor, para os lances que não correm junto ao costado (de través, do porão e do poço). */
const TIGHT_MARGIN = 0.15;
/** Pontos ao longo da rampa de um lance onde a folga para o costado é medida. */
const RAMP_SAMPLES = [0, 0.25, 0.5, 0.75, 1];
/** Folga mínima entre peças que não podem se sobrepor. */
const CLEARANCE = 0.05;

/** Escala de detalhes (peças que crescem com o navio), em relação a um navio de 22 m. */
export const detailScale = (config: ShipConfig): number => Math.min(Math.max(config.hull.length / 22, 0.6), 1.5);

/** Navios menores que isto não têm espaço para o cabrestante com as barras armadas. */
const CAPSTAN_BARS_MIN_LENGTH = 15;
/** Passagem livre em volta do cabrestante: até as outras peças e até o costado. */
const CAPSTAN_CLEARANCE = 0.3;
const CAPSTAN_PASSAGE = 0.6;
/** Onde (s) fica o cepo do gurupés, no convés principal da proa. */
export const BOWSPRIT_HEEL_S = 0.92;

/** Níveis do navio: índice do castelo (≥ 0), convés principal ou porão. */
export const MAIN = -1;
export const HOLD = -2;
/** Piso rebaixado da sala do capitão (abaixo do convés principal). */
export const CABIN = -3;

export interface Box2 {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export type FootprintKind = 'cannon' | 'mast' | 'helm' | 'hatch' | 'capstan' | 'stairs' | 'well' | 'companionway' | 'prop';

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
  /**
   * Lado sem parede, que recebe corrimão: 1 ou -1 no sentido de `dir` × vertical, ou 0 se nenhum
   * (porão e poço).
   */
  openSide: 1 | -1 | 0;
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

/** Cabrestante no eixo do convés principal. */
export interface Capstan {
  /** Centro da base, no convés. */
  position: Vector3;
  /** Raio do tambor. */
  radius: number;
  /** Raio ocupado, com as barras. */
  reach: number;
  bars: boolean;
}

/** Objetos dos interiores. */
export type PropKind = 'stove' | 'barrel' | 'crate' | 'ammo' | 'chest' | 'planks' | 'mapTable' | 'captainChest' | 'shelf';

/** Tamanho de cada objeto: largura (x, através do navio, junto à parede), altura e profundidade (z). */
export const PROP_SIZE: Record<PropKind, { x: number; y: number; z: number }> = {
  stove: { x: 0.7, y: 0.94, z: 0.94 },
  barrel: { x: 0.5, y: 0.75, z: 0.5 },
  crate: { x: 0.75, y: 0.75, z: 0.75 },
  ammo: { x: 0.75, y: 0.406, z: 0.75 },
  chest: { x: 0.5, y: 0.5, z: 0.75 },
  planks: { x: 0.406, y: 0.25, z: 1.0 },
  mapTable: { x: 1.0, y: 0.8, z: 0.75 },
  captainChest: { x: 0.5, y: 0.5, z: 0.75 },
  shelf: { x: 0.35, y: 1.25, z: 0.75 },
};

/** Objeto posicionado num interior: centro da base, no piso. */
export interface PropSpot {
  kind: PropKind;
  position: Vector3;
  /** Bordo da parede onde o objeto encosta (±1), ou 0 no meio do cômodo. */
  side: number;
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
 * Disposição das peças que dividem o espaço dos conveses: canhões, escotilha, cabrestante,
 * escadas dos castelos, poço da porta da sala do capitão e escada do porão. Calculada antes da geometria,
 * para que o convés seja montado em volta das aberturas e as peças não se sobreponham.
 */
export class ShipLayout {
  readonly cannons: CannonSpot[] = [];
  readonly hatch: { s: number; size: number };
  readonly flights: Flight[] = [];
  readonly gaps: ParapetGap[] = [];
  readonly well: Well | null;
  readonly companionway: Companionway;
  readonly capstan: Capstan;
  readonly footprints: Footprint[] = [];
  /** Objetos do porão (cozinha, comida, munição, suprimentos). */
  readonly holdProps: PropSpot[] = [];
  /** Objetos da sala do capitão. */
  readonly cabinProps: PropSpot[] = [];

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
    this.capstan = this.placeCapstan();
    this.placeHoldProps();
    this.placeCabinProps();
  }

  /** Faixa da sala do capitão ao longo do casco (do espelho à antepara da porta). */
  get cabinRange(): { from: number; to: number } {
    return { from: 0, to: this.config.castles[this.config.interior.cabin.castle].to };
  }

  /** Nível da sala do capitão: o convés principal, ou um nível próprio se o piso é rebaixado. */
  get cabinLevel(): number {
    return this.config.interior.cabin.floor < 0 ? CABIN : MAIN;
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

  /** Pé-direito da sala do capitão (do piso ao convés do castelo; o piso acompanha o tosado). */
  cabinHeadroom(): number {
    return this.config.castles[this.config.interior.cabin.castle].height - this.config.interior.cabin.floor;
  }

  /** Pé-direito do porão em `s` (do piso ao convés principal). */
  holdHeadroom(s: number): number {
    return this.shape.mainDeckY(s) - this.holdFloorY(s);
  }

  /** Se a caixa colide com alguma peça já posicionada no nível. */
  collides(box: Box2, level: number): boolean {
    return this.footprints.some((f) => f.level === level && boxesOverlap(f, box));
  }

  /** Posição `s` do casco em `z`, na altura `y` (que só importa perto das pontas). */
  private sAtZ(z: number, y = 0): number {
    return this.shape.sAtZ(z, y);
  }

  /**
   * Menor folga entre o lance (com as zancas) e o costado, medida ao longo de toda a rampa, no
   * chão e na linha dos bicos dos degraus: o casco estreita para cima (recolhimento do costado),
   * para baixo (bojo) e para as pontas. Negativa se o lance vaza do casco.
   */
  private hullClearance(flight: Flight): number {
    const { foot, dir, width, steps, rise } = flight;
    const right = new Vector3(-dir.z, 0, dir.x);
    let clearance = Infinity;
    for (const t of RAMP_SAMPLES) {
      for (const side of [1, -1]) {
        const p = foot.clone().addScaledVector(dir, t * flightRun(flight)).addScaledVector(right, (side * STRINGER_OFFSET * width) / 2);
        for (const y of [foot.y, foot.y + lerp(rise, steps * rise, t)]) {
          clearance = Math.min(clearance, this.shape.halfWidthAt(this.sAtZ(p.z, y), y) - Math.abs(p.x));
        }
      }
    }
    return clearance;
  }

  private add(kind: FootprintKind, name: string, level: number, box: Box2): void {
    this.footprints.push({ kind, name, level, ...box });
  }

  private placeCannons(): void {
    const { shape, config } = this;
    const { perSide, from, to, style } = config.cannons;
    const scale = 0.75 + 0.25 * detailScale(config);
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
      if (this.cabinLevel === CABIN && mast.s <= this.cabinRange.to) levels.push(CABIN);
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
      openSide: 0,
      lastRiser: true,
    };
    if (this.hullClearance(flight) < TIGHT_MARGIN) throw new Error(`${config.name}: o poço da porta da sala não cabe no casco`);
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
      // Junto ao costado, o lado aberto é o do meio do navio; de través, o oposto à antepara. Nos
      // dois casos, o sinal em relação à direita do lance é o mesmo.
      const openSide = side * climbZ * (dir.x === 0 ? 1 : -1) > 0 ? 1 : -1;
      return { foot: foot.setY(footY), dir, width, steps, rise: rise / steps, tread: TREAD, stringers: true, openSide, lastRiser };
    };

    // Ao longo do navio, junto ao costado: o último espelho encosta na antepara.
    {
      const approx = Math.ceil((topY - shape.mainDeckY(s) - lower.height) / MAX_RISE);
      const run = (approx - 1) * TREAD;
      const zFoot = zEdge - climbZ * (run + 0.02);
      const sFoot = this.sAtZ(zFoot);
      const footY = shape.mainDeckY(sFoot) + lower.height;
      const flight = makeFlight(new Vector3(0, 0, zFoot), new Vector3(0, 0, climbZ), footY, false);
      // A folga do lance no eixo do navio é o quanto ele pode ir para o bordo.
      const x = this.hullClearance(flight) - SIDE_MARGIN;
      if (x - width / 2 > DOOR_HALF + 0.1) {
        flight.foot.setX(side * x);
        if (tryFlight(flight, [side * (x - width / 2), side * (x + width / 2)])) return true;
      }
    }
    // De través, junto à antepara, subindo para o costado.
    {
      const inner = DOOR_HALF + 0.25;
      const footY = shape.mainDeckY(s) + lower.height;
      const steps = Math.ceil((topY - footY) / MAX_RISE - 1e-6);
      const run = (steps - 1) * TREAD;
      const zBand = zEdge - climbZ * (width / 2 + 0.02);
      const flight = makeFlight(new Vector3(side * inner, 0, zBand), new Vector3(side, 0, 0), footY, true);
      // Além da rampa, sobra lugar para chegar ao convés de cima.
      if (this.hullClearance(flight) < TREAD + TIGHT_MARGIN) return false;
      const outer = inner + run + TREAD;
      return tryFlight(flight, [side * Math.max(outer - 0.7, inner), side * outer]);
    }
  }

  /**
   * Cabrestante no eixo do convés principal, de meia-nau para a proa e, sem lugar ali, para a
   * popa: longe das outras peças e com passagem dos dois lados. Vem depois das escadas, que têm
   * prioridade, e antes do fogão, cuja chaminé se desvia dele.
   */
  private placeCapstan(): Capstan {
    const { shape, config } = this;
    const bars = config.hull.length >= CAPSTAN_BARS_MIN_LENGTH;
    const radius = 0.14 + 0.06 * detailScale(config);
    const reach = bars ? radius + 0.6 : radius * 1.35;
    const around = (reach + CAPSTAN_CLEARANCE) / shape.length;
    const free = (s: number) => {
      const z = shape.z(s);
      const half = reach + CAPSTAN_CLEARANCE;
      if (shape.underCastle(s - around) || shape.underCastle(s + around) || s + around > BOWSPRIT_HEEL_S) return false;
      if (shape.halfWidthAt(s, shape.mainDeckY(s)) < reach + CAPSTAN_PASSAGE) return false;
      return !this.collides({ x0: -half, x1: half, z0: z - half, z1: z + half }, MAIN);
    };
    const steps = Array.from({ length: 36 }, (_, k) => k * 0.01);
    const s = [...steps.map((d) => 0.55 + d), ...steps.map((d) => 0.54 - d)].find(free);
    if (s === undefined) throw new Error(`${config.name}: sem espaço para o cabrestante`);
    const z = shape.z(s);
    this.add('capstan', 'capstan', MAIN, { x0: -reach, x1: reach, z0: z - reach, z1: z + reach });
    return { position: new Vector3(0, shape.mainDeckY(s), z), radius, reach, bars };
  }

  /**
   * Objetos do porão encostados nas paredes, procurados da popa para a proa sem colidir com
   * mastros, canhões, escada e entre si. A quantidade cresce com o porte do navio.
   */
  private placeHoldProps(): void {
    const { hold } = this.config.interior;
    const L = this.config.hull.length;
    const counts: [PropKind, number][] =
      L < 15
        ? [['stove', 1], ['ammo', 1], ['chest', 1], ['barrel', 1], ['crate', 1], ['planks', 1]]
        : L < 30
          ? [['stove', 1], ['ammo', 2], ['chest', 1], ['barrel', 3], ['crate', 2], ['planks', 1]]
          : [['stove', 1], ['ammo', 3], ['chest', 2], ['barrel', 5], ['crate', 3], ['planks', 1]];
    for (const [kind, count] of counts) {
      for (let n = 0; n < count; n++) {
        // A chaminé do fogão atravessa o convés principal: não pode sair dentro de outra peça.
        const chimneyFree = (box: Box2) => {
          const side = Math.sign(box.x0 + box.x1);
          const x = (box.x0 + box.x1) / 2 + side * ((PROP_SIZE.stove.x - 0.6) / 2);
          const z = (box.z0 + box.z1) / 2;
          return !this.collides({ x0: x - 0.2, x1: x + 0.2, z0: z - 0.2, z1: z + 0.2 }, MAIN);
        };
        const spot = this.findWallSpot(kind, hold.from, hold.to, HOLD, (s) => this.holdFloorY(s), [1, -1], kind === 'stove' ? chimneyFree : undefined);
        if (spot) this.holdProps.push(spot);
      }
    }
  }

  /** Mesa de mapas no meio da sala, baú encostado a estibordo e, no Galeão, estante a bombordo. */
  private placeCabinProps(): void {
    const { config, shape } = this;
    const { from, to } = this.cabinRange;
    const level = this.cabinLevel;
    const floor = (s: number) => this.cabinFloorY(s);
    // Mesa: no eixo, perto do meio da sala, livre de mastros.
    const size = PROP_SIZE.mapTable;
    for (let s = (from + to) / 2; s > from + 0.03; s -= 0.005) {
      const z = shape.z(s);
      const box = { x0: -size.x / 2, x1: size.x / 2, z0: z - size.z / 2, z1: z + size.z / 2 };
      if (this.collides(box, level)) continue;
      this.add('prop', 'mapTable', level, box);
      this.cabinProps.push({ kind: 'mapTable', position: new Vector3(0, floor(s), z), side: 0 });
      break;
    }
    const chest = this.findWallSpot('captainChest', from, to, level, floor, [1]);
    if (chest) this.cabinProps.push(chest);
    if (config.hull.length >= 30) {
      const shelf = this.findWallSpot('shelf', from, to, level, floor, [-1]);
      if (shelf) this.cabinProps.push(shelf);
    }
  }

  /** Primeiro lugar livre junto a uma parede, entre `from` e `to`, no piso dado por `floor`. */
  private findWallSpot(
    kind: PropKind,
    from: number,
    to: number,
    level: number,
    floor: (s: number) => number,
    sides = [1, -1],
    accept: (box: Box2) => boolean = () => true,
  ): PropSpot | null {
    const { shape } = this;
    const size = PROP_SIZE[kind];
    const half = size.z / 2 / shape.length;
    for (let s = from + half + 0.01; s <= to - half - 0.01; s += 0.005) {
      for (const side of sides) {
        const z = shape.z(s);
        const y = floor(s);
        // A parede se fecha para o alto (tumblehome) ou para o fundo (bojo): vale a menor largura.
        // O recuo do forro também conta em z, porque nas alhetas a parede vira de través.
        const reach = half + LINING_INSET / shape.length;
        const widths = [s - reach, s + reach].flatMap((end) => [y + 0.02, y + size.y].map((h) => shape.innerHalfWidth(end, h)));
        const room = Math.min(...widths) - 0.03;
        const x = side * (room - size.x / 2);
        if (Math.abs(x) < size.x / 2 + 0.3) continue;
        const box = { x0: x - size.x / 2, x1: x + size.x / 2, z0: z - size.z / 2, z1: z + size.z / 2 };
        if (this.collides(box, level) || !accept(box)) continue;
        this.add('prop', kind, level, box);
        return { kind, position: new Vector3(x, y, z), side };
      }
    }
    return null;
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
        const flight: Flight = {
          foot: new Vector3(x, footY, zFoot),
          dir: new Vector3(0, 0, -1),
          width,
          steps,
          rise: (shape.mainDeckY(s) - footY) / steps,
          tread: HOLD_TREAD,
          stringers: true,
          openSide: 0,
          lastRiser: true,
        };
        if (this.hullClearance(flight) < TIGHT_MARGIN) continue;
        if (this.collides(box, MAIN) || this.collides(flightBox(flight), HOLD)) continue;
        this.add('companionway', 'companionway', MAIN, box);
        this.add('companionway', 'companionway', HOLD, flightBox(flight));
        return { opening: { s0: this.sAtZ(zTop + length), s1: s, x0: box.x0, x1: box.x1 }, flight };
      }
    }
    throw new Error(`${config.name}: sem espaço para a escada do porão`);
  }
}

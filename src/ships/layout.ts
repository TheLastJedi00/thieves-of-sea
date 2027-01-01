import { Vector3 } from 'three';
import { lerp } from '../core/math';
import type { Vec3 } from '../player/nav';
import { CARRIAGE, carriageHalf, carriageSweep, PORT_CLEARANCE, portReach, type CannonPlace } from './cannon-geometry';
import { holeCounts, placeHoles, type HoleSlot } from './hole-slots';
import { LINING_INSET, type HullShape } from './hull-shape';
import { placeLadders, type ShipLadder } from './ladder';
import { bulkheadOpening, DOOR, DOOR_LANDING, FRAME_WIDTH, sideOpening, transomOpening, type WallOpening } from './openings';
import type { RoomWindows, ShipConfig } from './types';

/** Altura máxima do espelho de um degrau. */
export const MAX_RISE = 0.25;
/** Profundidade do piso de um degrau (escadas dos castelos e do poço). */
export const TREAD = 0.25;
/** Piso mais curto da escada íngreme do porão. */
const HOLD_TREAD = 0.2;
/** Meia-largura do poço da porta (e da porta) da sala do capitão. */
const DOOR_HALF = 0.5;
/** Espaço livre no pé e no topo das escadas, para entrar nelas. */
const STAIR_ACCESS = 0.6;
/** Afastamento mínimo entre um canhão e uma antepara. */
export const CANNON_BULKHEAD_GAP = 0.3;
/** Onde (s) uma parede fecha o alojamento da proa, antes de os bordos se encontrarem. */
const FORECASTLE_END = 0.96;
/** Passagem da sala ao porão: bordo de dentro, largura e patamar sob a antepara. */
const PASSAGE = { x0: 0.6, width: 0.8, landing: 0.4 } as const;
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

/** Do topo dos degraus do poço à escotilha: quem sobe reto precisa já estar no convés ao pisar nela. */
const HATCH_WELL_GAP = 0.25;

/** Escala de detalhes (peças que crescem com o navio), em relação a um navio de 22 m. */
export const detailScale = (config: ShipConfig): number => Math.min(Math.max(config.hull.length / 22, 0.6), 1.5);

/** Navios menores que isto não têm espaço para o cabrestante com as barras armadas. */
const CAPSTAN_BARS_MIN_LENGTH = 15;
/** Meio do lampião: abaixo do teto nos cômodos e acima do convés, no mastro e no poste. */
const LAMP_DROP = 0.32;
const MAST_LAMP = 1.95;
const POST_LAMP = 1.45;
/** Do piso do coroamento ao meio das vidraças da lanterna de popa, na escala 1. */
export const STERN_LAMP = 0.34;
/** Altura da mão nas cordas e afastamento delas do mastro. */
const HAND_HEIGHT = 1.25;
const ROPE_GAP = 0.12;
/** Espaço diante de uma corda, para quem a puxa. */
const STANDING = 0.6;
/** Entre a mesa do capitão e o forro da popa: o corpo dá a volta nela e chega ao baú. */
const TABLE_AISLE = 0.75;
/** Da porta ao meio da mesa, no máximo: a luminária sobre ela também ilumina a entrada. */
const TABLE_DOOR_MAX = 6;
/** Altura da ponta do pau de amarração acima do piso, e quanto a corda fica para dentro dele. */
const BRACE_HEAD = 2.3;
const BRACE_INSET = 0.09;
/** Entre cordas do mesmo bordo e delas às beiradas dos castelos, para a mira não se confundir. */
const BRACE_SPACING = 1;
const BRACE_EDGE = 0.45;
/** Passagem livre em volta do cabrestante: até as outras peças e até o costado. */
const CAPSTAN_CLEARANCE = 0.3;
const CAPSTAN_PASSAGE = 0.6;
/** Onde (s) fica o cepo do gurupés, no convés principal da proa. */
export const BOWSPRIT_HEEL_S = 0.92;

/** Ganchos dos baldes: do pé da escada ao primeiro, de um a outro, e da borda da zanca à boca do balde. */
const HOOK_START = 0.4;
const HOOK_SPACING = 0.3;
const HOOK_DROP = 0.1;

/** Largura do alcatrate. */
export const RAIL_WIDTH = 0.16;

/** Altura do eixo dos canhões do convés: a boca erguida passa sobre a amurada, e a culatra não toca a carreta. */
const DECK_GUN_AXIS = 0.5;
/** Da culatra a quem opera o canhão: além do recuo e do corpo. */
const GUNNER_GAP = 0.75;
/** Quanto as bordas da canhoneira passam do alcatrate. */
const EMBRASURE_LIP = 0.015;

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

export type FootprintKind = 'cannon' | 'mast' | 'helm' | 'hatch' | 'capstan' | 'stairs' | 'well' | 'companionway' | 'prop' | 'landing' | 'passage';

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

/** Um canhão, com o seu bordo e a ordem em que o jogo o conhece. */
export interface Gun extends CannonPlace {
  /** `starboard_0`, `port_0`... */
  name: string;
  /** Lugar de quem o opera, atrás da culatra, no piso. */
  post: Vector3;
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

/**
 * Descida da sala rebaixada ao porão (Chalupa e Bergantim): degraus dentro da sala, ao lado do
 * poço, e um corredor sob o convés principal até a porta na antepara de ré do porão.
 */
export interface Passage {
  flight: Flight;
  /** Abertura no piso da sala, em metros. */
  hole: Box2;
  /** Parede de dentro do corredor, junto ao poço. */
  innerX: number;
  /** Faixa do corredor, da antepara da sala à do porão. */
  corridor: { from: number; to: number };
}

/** Escada do porão à sala por uma abertura no piso dela (Galeão). */
export interface CabinStair {
  flight: Flight;
  hole: Box2;
}

export type RoomId = 'cabin' | 'hold' | 'forecastle' | 'upper_cabin';

/** Cômodo coberto, da popa para a proa. */
export interface Room {
  id: RoomId;
  from: number;
  to: number;
  level: number;
  floor(s: number): number;
  ceiling(s: number): number;
}

/** Parede da porta de um cômodo de castelo: a de vante na popa, a de ré na proa. `facing` é o sentido para fora. */
export const roomFront = ({ from, to }: Room): { s: number; facing: 1 | -1 } => (from === 0 ? { s: to, facing: -1 } : { s: from, facing: 1 });

/** Varanda de alheta em cada bordo da sala do Galeão. */
export interface Gallery {
  zAft: number;
  zFore: number;
  y0: number;
  y1: number;
  /** Distância da parede de fora ao eixo do navio. */
  outer: number;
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

/** Luminária: um lampião que se acende e apaga com a mão. */
export interface LampSpot {
  /** Cômodo que ela ilumina, ou `null` a céu aberto. */
  room: RoomId | null;
  /** Meio das vidraças. */
  position: Vector3;
  mount: 'stern' | 'mast' | 'post' | 'hanging';
  /** Onde o suporte se prende: teto, mastro ou piso. */
  from: Vector3;
  large: boolean;
}

/** Corda que abre e recolhe as velas de um mastro, presa a ele na altura da mão. */
export interface Halyard {
  mast: number;
  /** Onde a mão pega. */
  position: Vector3;
  /** Do mastro para quem puxa. */
  dir: Vector3;
}

/**
 * Corda que gira as velas de um mastro para um bordo: braço das redondas ou escota das outras. Desce
 * por um pau de amarração sobre o alcatrate, que a mantém acima de quem passa.
 */
export interface Brace {
  mast: number;
  side: 1 | -1;
  /** Onde a mão pega, por dentro da amurada. */
  position: Vector3;
  /** Pé e alto do pau de amarração. */
  foot: Vector3;
  head: Vector3;
}

/** Objetos dos interiores. */
export type PropKind = 'stove' | 'barrel' | 'crate' | 'ammo' | 'chest' | 'planks' | 'mapTable' | 'captainChest' | 'shelf' | 'bunk' | 'bed' | 'desk';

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
  /** Beliche de duas camas. */
  bunk: { x: 0.75, y: 1.35, z: 1.875 },
  bed: { x: 0.75, y: 0.5, z: 1.875 },
  desk: { x: 0.625, y: 0.8, z: 1.0 },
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
  /** Os dois bordos de cada canhão, da popa à proa. */
  readonly guns: Gun[] = [];
  readonly hatch: { s: number; size: number };
  readonly flights: Flight[] = [];
  readonly gaps: ParapetGap[] = [];
  readonly well: Well | null;
  readonly companionway: Companionway;
  readonly capstan: Capstan;
  readonly halyards: Halyard[] = [];
  /** Um por bordo de cada mastro: o de estibordo do mastro `m` é o `2m`, e o de bombordo, o `2m + 1`. */
  readonly braces: Brace[] = [];
  /** Da popa à proa, primeiro as de fora. */
  readonly lamps: LampSpot[] = [];
  readonly footprints: Footprint[] = [];
  /** Escadas no costado: a de estibordo e a de bombordo. */
  readonly ladders: readonly ShipLadder[];
  /** Onde um furo pode abrir: o índice aqui é a vaga, igual em todo cliente. */
  readonly holeSlots: readonly HoleSlot[];
  /** Onde a carga se guarda: o centro da base. O índice é o lugar, igual em todo cliente. */
  readonly cargoSpots: readonly { readonly position: Readonly<Vec3>; readonly room: RoomId | null }[];
  /** Ganchos dos baldes, na zanca da escada do porão: o meio da boca de cada balde, encostado nela. */
  readonly bucketHooks: readonly Readonly<Vec3>[];
  /** Suporte das pás: o piso ao pé da antepara do convés em que ele fica, e para que lado de Z ela olha. */
  readonly shovelRack: { readonly position: Readonly<Vec3>; readonly facing: 1 | -1 };
  /** Objetos do porão (cozinha, comida, munição, suprimentos). */
  readonly holdProps: PropSpot[] = [];
  /** Objetos da sala do capitão. */
  readonly cabinProps: PropSpot[] = [];
  /** Móveis do alojamento e do camarote. */
  readonly castleProps: PropSpot[] = [];
  readonly rooms: Room[];
  /** Vãos nas paredes: portas, janelas e portinholas. */
  readonly wallOpenings: WallOpening[] = [];
  readonly passage: Passage | null;
  readonly cabinStair: CabinStair | null;
  readonly gallery: Gallery | null;

  constructor(
    private readonly config: ShipConfig,
    private readonly shape: HullShape,
  ) {
    this.rooms = this.listRooms();
    this.gallery = this.placeGallery();
    this.placeCannons();
    this.placeMastsAndHelm();
    this.placeDoors();
    this.hatch = this.placeHatch();
    this.well = this.placeWell();
    this.passage = this.placePassage();
    this.placeCastleStairs();
    this.cabinStair = this.placeCabinStair();
    this.companionway = this.placeCompanionway();
    this.bucketHooks = this.placeHooks();
    this.capstan = this.placeCapstan();
    this.placeHalyards();
    this.placeBraces();
    this.placeHoldProps();
    this.placeCabinProps();
    this.placeCastleProps();
    this.placeLamps();
    this.placeWindows();
    this.ladders = placeLadders(config, shape);
    this.holeSlots = placeHoles(shape, this, holeCounts(config.hull.length));
    this.shovelRack = this.placeRack();
    this.cargoSpots = config.cargo.map(({ on, s, x }) => ({
      position: { x, y: on === 'deck' ? this.deckAt(s) : this.room(on)!.floor(s), z: shape.z(s) },
      room: on === 'deck' ? null : on,
    }));
  }

  /** Os baldes acompanham a subida dos degraus, do lado da escada que dá para o meio do porão. */
  private placeHooks(): Vec3[] {
    const { foot, width, rise, tread } = this.companionway.flight;
    return Array.from({ length: this.config.stores.bucket }, (_, i) => {
      const along = HOOK_START + HOOK_SPACING * i;
      return { x: foot.x - (STRINGER_OFFSET * width) / 2 - 0.01, y: foot.y + rise * (1 + along / tread) - HOOK_DROP, z: foot.z - along };
    });
  }

  /** Entre a porta e a escada do castelo que dá para o meio do convés: o de proa, se houver, ou o de popa. */
  private placeRack(): ShipLayout['shovelRack'] {
    const { castles } = this.config;
    const fore = castles.find(({ from }) => from > 0);
    const s = fore ? fore.from : castles[0].to;
    const stair = Math.min(...this.footprints.filter(({ kind, x0, z0, z1 }) => kind === 'stairs' && x0 > 0 && z0 < this.shape.z(s) && this.shape.z(s) < z1 + 0.5).map(({ x0 }) => x0));
    return { position: { x: (DOOR.width / 2 + FRAME_WIDTH + stair) / 2, y: this.shape.mainDeckY(s), z: this.shape.z(s) }, facing: fore ? 1 : -1 };
  }

  room(id: RoomId): Room | undefined {
    return this.rooms.find((r) => r.id === id);
  }

  private listRooms(): Room[] {
    const { config, shape } = this;
    const { hold, forecastle, upperCabin } = config.interior;
    const main = (s: number) => shape.mainDeckY(s);
    const cabin = config.castles[config.interior.cabin.castle];
    const rooms: Room[] = [
      { id: 'cabin', ...this.cabinRange, level: this.cabinLevel, floor: (s) => this.cabinFloorY(s), ceiling: (s) => main(s) + cabin.height },
      { id: 'hold', from: hold.from, to: hold.to, level: HOLD, floor: (s) => this.holdFloorY(s), ceiling: main },
    ];
    for (const [id, room] of [['forecastle', forecastle], ['upper_cabin', upperCabin]] as const) {
      if (!room) continue;
      const { from, height } = config.castles[room.castle];
      const to = Math.min(config.castles[room.castle].to, FORECASTLE_END);
      const lower = this.levelBelow((from + to) / 2, height);
      rooms.push({ id, from, to, level: lower.level, floor: (s) => main(s) + lower.height, ceiling: (s) => main(s) + height });
    }
    return rooms;
  }

  private placeGallery(): Gallery | null {
    const { config, shape } = this;
    if (!config.quarterGalleries) return null;
    const sAft = shape.quarterRadius / shape.length;
    const zAft = shape.z(sAft);
    const zFore = zAft - 2.4;
    const y0 = shape.mainDeckY(0) + 0.3;
    const outer = Math.max(shape.halfWidthAt(sAft, y0), shape.halfWidthAt(shape.sAtZ(zFore), y0)) + 0.5;
    return { zAft, zFore, y0, y1: y0 + 2, outer };
  }

  /**
   * Porta de cada cômodo e o patamar dos dois lados dela. O patamar entra nas pegadas antes das
   * outras peças, para que nada seja posto diante de uma porta. No poço, ele é o fundo do poço.
   */
  private placeDoors(): void {
    const { shape } = this;
    const door = (name: string, x: number, s: number, floor: (s: number) => number, facing: 1 | -1, inside: number, outside: number | null) => {
      const z = shape.z(s);
      const floorY = floor(s);
      const floorRise = Math.max(0, floor(this.sAtZ(z - facing * DOOR_LANDING)) - floorY);
      this.wallOpenings.push({ kind: 'door', name, ...bulkheadOpening(x, floorY, z, facing, DOOR), floorRise });
      const half = DOOR.width / 2 + FRAME_WIDTH;
      const band = (dir: number) => ({ x0: x - half, x1: x + half, z0: Math.min(z, z + dir * DOOR_LANDING), z1: Math.max(z, z + dir * DOOR_LANDING) });
      this.add('landing', `${name}_inside`, inside, band(-facing));
      if (outside !== null) this.add('landing', `${name}_outside`, outside, band(facing));
    };
    for (const room of this.rooms) {
      if (room.id === 'hold') {
        // O porão só tem porta na passagem que vem de uma sala rebaixada.
        if (this.cabinLevel !== CABIN) continue;
        door('hold', PASSAGE.x0 + PASSAGE.width / 2, room.from, room.floor, 1, HOLD, HOLD);
        continue;
      }
      const { s, facing } = roomFront(room);
      door(room.id, 0, s, room.floor, facing, room.level, room.level === CABIN ? null : room.level);
    }
  }

  /** Janelas do espelho, do costado, da antepara da frente e das varandas, conforme cada cômodo. */
  private placeWindows(): void {
    const { shape, config, gallery } = this;
    const { cabin, forecastle, upperCabin } = config.interior;
    const add = (name: string, opening: Omit<WallOpening, 'kind' | 'name'>, kind: WallOpening['kind'] = 'window') =>
      this.wallOpenings.push({ kind, name, ...opening });
    const place = (id: RoomId, windows: RoomWindows | undefined) => {
      const room = this.room(id);
      if (!room || !windows) return;
      const small = { width: 0.75, height: 0.75 };
      if (windows.stern) {
        const { count, ...size } = windows.stern;
        const spacing = size.width + 2 * FRAME_WIDTH;
        for (let i = 0; i < count; i++) add(`${id}_stern_${i}`, transomOpening(shape, (i - (count - 1) / 2) * spacing, room.floor(0) + 1.3, size));
      }
      for (const s of windows.sides ?? []) {
        const y = room.floor(s) + 1.35;
        for (const side of [1, -1]) add(`${id}_side_${side > 0 ? 'starboard' : 'port'}`, sideOpening(shape, side, shape.zAt(s, y), y, shape.sideNormal(s, y), small));
      }
      if (windows.front) {
        const { s, facing } = roomFront(room);
        for (const side of [1, -1]) add(`${id}_front_${side > 0 ? 'starboard' : 'port'}`, bulkheadOpening(side * 1.3, room.floor(s) + 1, shape.z(s), facing, small));
      }
    };
    place('cabin', cabin.windows);
    place('forecastle', forecastle?.windows);
    place('upper_cabin', upperCabin?.windows);
    if (!gallery) return;
    const { zAft, zFore, y0, y1, outer } = gallery;
    const y = (y0 + y1) / 2;
    const zMid = (zAft + zFore) / 2;
    for (const side of [1, -1]) {
      const name = side > 0 ? 'starboard' : 'port';
      add(`gallery_${name}`, sideOpening(shape, side, zMid, y, shape.sideNormal(shape.sAtZ(zMid, y), y), { width: 1.6, height: 1.5 }), 'alcove');
      [0.27, 0.73].forEach((t, i) =>
        add(`gallery_${name}_${i}`, {
          wall: 'gallery',
          center: new Vector3(side * outer, y - 0.12, lerp(zAft, zFore, t)),
          normal: new Vector3(side, 0, 0),
          width: 0.75,
          height: 1,
          depth: [-0.06, 0.05],
        }),
      );
    }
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

  /** Altura do convés mais alto em `s`. */
  deckAt(s: number): number {
    return this.shape.deckY(s);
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
    const { perSide, from, to, style, traverse } = config.cannons;
    const scale = 0.75 + 0.25 * detailScale(config);
    const sweep = carriageSweep(scale, traverse);
    const port = portReach(scale, traverse);
    for (let i = 0; i < perSide; i++) {
      const s = perSide === 1 ? (from + to) / 2 : lerp(from, to, i / (perSide - 1));
      const z = shape.z(s);
      // No convés, o eixo fica 0,5 m acima; na bateria, a 0,65 m do piso do porão.
      const y = style === 'deck' ? shape.mainDeckY(s) + DECK_GUN_AXIS : this.holdFloorY(s) + 0.65;
      const hullX = shape.halfWidthAt(s, y);
      const floorY = style === 'deck' ? shape.mainDeckY(s) : this.holdFloorY(s);
      this.cannons.push({ index: i, s, z, y, hullX, scale });
      const level = style === 'deck' ? MAIN : HOLD;
      const walls = style === 'deck' ? config.castles.flatMap((c) => [c.from, c.to]) : [config.interior.hold.from, config.interior.hold.to];
      const gap = Math.min(...walls.map((w) => Math.abs(shape.z(w) - z))) - sweep.half;
      if (gap < CANNON_BULKHEAD_GAP) throw new Error(`${config.name}: o canhão ${i} fica a ${gap.toFixed(2)} m de uma antepara`);
      for (const side of [1, -1]) {
        const xs = [side * (hullX - sweep.depth), side * hullX];
        this.add('cannon', `cannon_${side > 0 ? 'starboard' : 'port'}_${i}`, level, {
          x0: Math.min(...xs),
          x1: Math.max(...xs),
          z0: z - sweep.half,
          z1: z + sweep.half,
        });
        const name = `${side > 0 ? 'starboard' : 'port'}_${i}`;
        const post = new Vector3(side * Math.max(hullX + CARRIAGE.back * scale - GUNNER_GAP, 0.05), floorY, z);
        this.guns.push({ name, side, hullX, y, z, scale, post });
        // No convés, o vão sobe até o alcatrate: é uma canhoneira, sem nada acima do tubo.
        const bottom = y - port.below - PORT_CLEARANCE;
        const top = style === 'deck' ? shape.gunwaleY(s) + EMBRASURE_LIP : y + port.above + PORT_CLEARANCE;
        const size = { width: 2 * (port.side + PORT_CLEARANCE), height: top - bottom };
        this.wallOpenings.push({
          kind: 'gunport',
          name: `gunport_${name}`,
          ...sideOpening(shape, side, z, (bottom + top) / 2, { x: 1, z: 0 }, size),
          ...(style === 'deck' ? { openTop: true } : {}),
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
    const size = shape.beam * 0.28;
    const box = (s: number) => ({ x0: -size / 2, x1: size / 2, z0: shape.z(s) - size / 2, z1: shape.z(s) + size / 2 });
    const well = this.wellLength();
    const free = (s: number) =>
      config.masts.every((m) => Math.abs(m.s - s) > 0.07) &&
      !shape.underCastle(s) &&
      box(s).z1 < shape.z(this.cabinRange.to) - well - HATCH_WELL_GAP &&
      !this.collides(box(s), MAIN);
    // Perto de cada lugar preferido, o primeiro livre do poço, das portas e dos canhões.
    const nearby = [0, 0.01, 0.02, 0.03, 0.04];
    const s = [0.45, 0.55, 0.36, 0.62].flatMap((c) => nearby.map((d) => c + d)).find(free);
    if (s === undefined) throw new Error(`${config.name}: sem espaço para a escotilha`);
    this.add('hatch', 'hatch', MAIN, box(s));
    return { s, size };
  }

  /** Degraus do poço, ou 0 se o piso da sala não é rebaixado. */
  private wellSteps(): number {
    return Math.ceil(Math.max(-this.config.interior.cabin.floor, 0) / MAX_RISE - 1e-6);
  }

  /** Comprimento do poço no convés: o patamar diante da porta e os degraus. */
  private wellLength(): number {
    const steps = this.wellSteps();
    return steps === 0 ? 0 : DOOR_LANDING + (steps - 1) * TREAD;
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
    const steps = this.wellSteps();
    const flight: Flight = {
      foot: new Vector3(0, floorY, zEdge - DOOR_LANDING),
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
    const length = this.wellLength();
    const opening = { s0: s, s1: this.sAtZ(zEdge - length), x0: -DOOR_HALF, x1: DOOR_HALF };
    this.add('well', 'well', MAIN, { x0: -DOOR_HALF, x1: DOOR_HALF, z0: zEdge - length, z1: zEdge });
    return { opening, flight, floorY, s };
  }

  /**
   * Passagem da sala rebaixada ao porão, a estibordo do poço. A descida fica toda dentro da sala,
   * porque à frente da antepara o convés principal está a menos de um corpo do piso dela.
   */
  private placePassage(): Passage | null {
    const { shape, config } = this;
    if (this.cabinLevel !== CABIN) return null;
    const { hold } = config.interior;
    const s = this.cabinRange.to;
    const zWall = shape.z(s);
    const zFoot = zWall + PASSAGE.landing;
    const x = PASSAGE.x0 + PASSAGE.width / 2;
    const steps = Math.ceil((hold.depth + config.interior.cabin.floor) / MAX_RISE - 1e-6);
    const zTop = zFoot + (steps - 1) * TREAD;
    const footY = this.holdFloorY(s);
    const flight: Flight = {
      foot: new Vector3(x, footY, zFoot),
      dir: new Vector3(0, 0, 1),
      width: PASSAGE.width,
      steps,
      rise: (this.cabinFloorY(this.sAtZ(zTop)) - footY) / steps,
      tread: TREAD,
      stringers: false,
      openSide: 0,
      lastRiser: true,
    };
    if (this.hullClearance(flight) < TIGHT_MARGIN) throw new Error(`${config.name}: a passagem para o porão não cabe no casco`);
    const [x0, x1] = [PASSAGE.x0, PASSAGE.x0 + PASSAGE.width];
    const hole = { x0, x1, z0: zWall, z1: zTop };
    this.add('passage', 'passage', CABIN, hole);
    this.add('landing', 'passage_top', CABIN, { x0, x1, z0: zTop, z1: zTop + STAIR_ACCESS });
    // A moldura encosta no convés: cada centímetro conta para a cabeça de quem desce.
    const height = hold.depth - FRAME_WIDTH;
    this.wallOpenings.push({ kind: 'passage', name: 'passage', ...bulkheadOpening(x, footY, zWall, -1, { width: PASSAGE.width, height }) });
    return { flight, hole, innerX: DOOR_HALF + 0.04, corridor: { from: s, to: hold.from } };
  }

  /** Escada do porão à sala, onde ele passa por baixo dela: sobe para a proa, perto da antepara da frente. */
  private placeCabinStair(): CabinStair | null {
    const { shape, config } = this;
    const { hold } = config.interior;
    const cabinTo = this.cabinRange.to;
    if (this.cabinLevel === CABIN || hold.from >= cabinTo) return null;
    const width = 0.8;
    const steps = Math.ceil(hold.depth / MAX_RISE - 1e-6) + 1;
    const run = (steps - 1) * HOLD_TREAD;
    for (let zTop = shape.z(cabinTo) + STAIR_ACCESS; zTop + run + STAIR_ACCESS < shape.z(hold.from); zTop += 0.05) {
      for (const x of [-1.6, 1.6, -2, 2, -1.2, 1.2]) {
        const zFoot = zTop + run + 0.02;
        const footY = this.holdFloorY(this.sAtZ(zFoot));
        const flight: Flight = {
          foot: new Vector3(x, footY, zFoot),
          dir: new Vector3(0, 0, -1),
          width,
          steps,
          rise: (this.cabinFloorY(this.sAtZ(zTop)) - footY) / steps,
          tread: HOLD_TREAD,
          stringers: true,
          openSide: 0,
          lastRiser: true,
        };
        const hole = { x0: x - width / 2 - 0.05, x1: x + width / 2 + 0.05, z0: zTop, z1: zFoot + 0.45 };
        const top = { x0: hole.x0, x1: hole.x1, z0: zTop - STAIR_ACCESS, z1: zTop };
        const foot = { x0: hole.x0, x1: hole.x1, z0: zFoot, z1: zFoot + STAIR_ACCESS };
        const box = flightBox(flight);
        if (this.collides(hole, MAIN) || this.collides(top, MAIN) || this.collides(box, HOLD) || this.collides(foot, HOLD)) continue;
        this.add('companionway', 'cabin_stair', MAIN, hole);
        this.add('companionway', 'cabin_stair', HOLD, box);
        this.add('landing', 'cabin_stair_top', MAIN, top);
        this.add('landing', 'cabin_stair_foot', HOLD, foot);
        return { flight, hole };
      }
    }
    throw new Error(`${config.name}: sem espaço para a escada entre o porão e a sala`);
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
      const access = flight.foot.clone().addScaledVector(flight.dir, -STAIR_ACCESS / 2);
      const [hx, hz] = flight.dir.x === 0 ? [width / 2, STAIR_ACCESS / 2] : [STAIR_ACCESS / 2, width / 2];
      const foot = { x0: access.x - hx, x1: access.x + hx, z0: access.z - hz, z1: access.z + hz };
      if (this.collides(box, lower.level) || this.collides(foot, lower.level)) return false;
      this.flights.push(flight);
      this.add('landing', `stairs_${castle}_foot_${side > 0 ? 'starboard' : 'port'}`, lower.level, foot);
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
      // O tosado muda a altura do pé conforme o comprimento do lance, e com ela o número de degraus.
      let footY = shape.mainDeckY(s) + lower.height;
      let zFoot = zEdge;
      for (let i = 0; i < 3; i++) {
        zFoot = zEdge - climbZ * ((Math.ceil((topY - footY) / MAX_RISE - 1e-6) - 1) * TREAD + 0.02);
        footY = shape.mainDeckY(this.sAtZ(zFoot)) + lower.height;
      }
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

  /** Primeiro ponto da amurada em `z`, ou para ré dele, fora das canhoneiras. */
  railSpot(side: number, z: number): number {
    for (const { center, width } of this.wallOpenings.filter((o) => o.openTop && Math.sign(o.center.x) === side).sort((a, b) => a.center.z - b.center.z)) {
      const half = width / 2 + FRAME_WIDTH;
      if (Math.abs(z - center.z) < half) z = center.z + half;
    }
    return z;
  }

  /** Adriças ao pé dos mastros, no convés aberto, do primeiro lado com lugar para quem puxa. */
  private placeHalyards(): void {
    const { shape, config } = this;
    config.masts.forEach((mast, i) => {
      const level = this.topLevel(mast.s);
      const z = shape.z(mast.s);
      const out = mast.radius + ROPE_GAP;
      // A retranca varre a ré do mastro: ali a corda fica à vante, se couber.
      const sides = mast.sails[0].type === 'gaff' ? [[0, -1], [1, 0], [-1, 0]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const dir = sides.map(([x, dz]) => new Vector3(x, 0, dz)).find((d) => {
        const [cx, cz] = [d.x * (mast.radius + 0.2 + STANDING / 2), z + d.z * (mast.radius + 0.2 + STANDING / 2)];
        return !this.collides({ x0: cx - STANDING / 2, x1: cx + STANDING / 2, z0: cz - STANDING / 2, z1: cz + STANDING / 2 }, level);
      });
      if (!dir) throw new Error(`${config.name}: sem espaço para a adriça do mastro ${i}`);
      this.halyards.push({ mast: i, dir, position: new Vector3(dir.x * out, this.deckAt(mast.s) + HAND_HEIGHT, z + dir.z * out) });
    });
  }

  /** Braços e escotas na amurada, à ré de cada mastro, longe de canhões, castelos e escadas. */
  private placeBraces(): void {
    const { shape, config } = this;
    const edges = config.castles.flatMap(({ from, to }) => [shape.z(from), shape.z(to)]);
    config.masts.forEach((mast, i) => {
      const z0 = shape.z(mast.s);
      const [sail] = mast.sails;
      // O braço fica logo atrás do mastro; a escota da retranca, sob ela; a da latina, onde o castelo permitir.
      const goal = z0 + (sail.type === 'gaff' ? sail.length * 0.5 : 1.5);
      const foremost = z0 + (sail.type === 'lateen' ? -2 : 0.5);
      for (const side of [1, -1] as const) {
        const free = (z: number) => {
          const s = shape.sAtZ(z);
          if (s < 0.02 || s > 0.98 || edges.some((edge) => Math.abs(edge - z) < BRACE_EDGE)) return false;
          if (this.braces.some((other) => other.side === side && Math.abs(other.position.z - z) < BRACE_SPACING)) return false;
          if (config.cannons.style === 'deck' && this.guns.some((gun) => gun.side === side && Math.abs(gun.z - z) < carriageHalf(gun.scale) + STANDING / 2)) return false;
          // O pano passa por cima do pau de amarração.
          if (sail.type !== 'square' && this.deckAt(s) + BRACE_HEAD > shape.mainDeckY(mast.s) + sail.bottom - 0.1) return false;
          const inner = shape.halfWidthAt(s, shape.gunwaleY(s)) - 0.15;
          const [a, b] = [side * inner, side * (inner - STANDING)];
          return !this.collides({ x0: Math.min(a, b), x1: Math.max(a, b), z0: z - STANDING / 2, z1: z + STANDING / 2 }, this.topLevel(s));
        };
        const steps = Array.from({ length: 80 }, (_, k) => k * 0.1);
        const z = steps.flatMap((d) => [goal + d, goal - d]).find((z) => z > foremost && free(z));
        if (z === undefined) throw new Error(`${config.name}: sem espaço para o braço do mastro ${i}`);
        const s = shape.sAtZ(z);
        const rail = shape.gunwaleY(s);
        const foot = new Vector3(side * (shape.halfWidthAt(s, rail) - 0.04), rail, z);
        const head = foot.clone().setY(Math.max(this.deckAt(s) + BRACE_HEAD, rail + 1));
        this.braces.push({ mast: i, side, foot, head, position: foot.clone().add(new Vector3(-side * BRACE_INSET, 0.25, 0)) });
      }
    });
  }

  /**
   * Luminárias. As de fora ficam no coroamento da popa, em cada mastro (do lado oposto ao da adriça)
   * e num poste na proa. As de dentro pendem do teto, sobre móveis, para ninguém bater a cabeça.
   */
  private placeLamps(): void {
    const { shape, config } = this;
    const scale = detailScale(config);
    const railY = shape.gunwaleY(0) + shape.archHeight;
    const stern = new Vector3(0, railY, shape.transomZ(0, railY) - RAIL_WIDTH / 2);
    this.lamps.push({ room: null, mount: 'stern', large: true, from: stern, position: stern.clone().setY(railY + STERN_LAMP * scale) });
    [...this.halyards].sort((a, b) => config.masts[a.mast].s - config.masts[b.mast].s).forEach(({ mast, dir }) => {
      const { s, radius } = config.masts[mast];
      const y = this.deckAt(s) + MAST_LAMP;
      const at = (out: number) => new Vector3(-dir.x * out, y, shape.z(s) - dir.z * out);
      this.lamps.push({ room: null, mount: 'mast', large: true, from: at(radius * 0.8), position: at(radius + 0.28) });
    });
    const covered = shape.underCastle(BOWSPRIT_HEEL_S);
    const foot = new Vector3(covered ? 0.5 : 0.28, this.deckAt(BOWSPRIT_HEEL_S), shape.z(BOWSPRIT_HEEL_S) + 0.1);
    this.lamps.push({ room: null, mount: 'post', large: true, from: foot, position: foot.clone().setY(foot.y + POST_LAMP) });

    const hang = (room: Room, x: number, z: number) => {
      const ceiling = room.ceiling(0.5 - z / shape.length);
      const y = ceiling - LAMP_DROP;
      // O costado se fecha para cima: o lampião não encosta no forro.
      const side = shape.innerHalfWidth(this.sAtZ(z, y), y) - 0.2;
      const px = Math.sign(x) * Math.min(Math.abs(x), side);
      this.lamps.push({ room: room.id, mount: 'hanging', large: false, from: new Vector3(px, ceiling, z), position: new Vector3(px, y, z) });
    };
    for (const room of this.rooms) {
      const middle = shape.z((room.from + room.to) / 2);
      if (room.id === 'cabin') hang(room, 0.45, this.cabinProps.find((p) => p.kind === 'mapTable')!.position.z);
      else if (room.id === 'hold') {
        const low = this.holdProps.filter((p) => p.kind !== 'stove');
        const targets = config.hull.length < 15 ? [0.5] : [0.25, 0.75];
        for (const t of targets) {
          const z = shape.z(lerp(room.from, room.to, t));
          const free = low.filter((p) => !this.lamps.some((l) => l.room === 'hold' && l.position.z === p.position.z));
          const near = free.reduce((a, b) => (Math.abs(b.position.z - z) < Math.abs(a.position.z - z) ? b : a));
          hang(room, near.position.x, near.position.z);
        }
      } else hang(room, 0.5, middle);
    }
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
          // Sob um castelo, ela sairia dentro da sala.
          if (this.shape.underCastle(this.sAtZ(box.z1 + 0.2)) || this.shape.underCastle(this.sAtZ(box.z0 - 0.2))) return false;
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

  /** Mesa de mapas no eixo, diante das janelas de popa ou, em sala comprida, até onde a luminária alcança a porta; baú encostado a estibordo e, no Galeão, estante a bombordo. */
  private placeCabinProps(): void {
    const { config, shape } = this;
    const { from, to } = this.cabinRange;
    const level = this.cabinLevel;
    const floor = (s: number) => this.cabinFloorY(s);
    const size = PROP_SIZE.mapTable;
    // O espelho se inclina para fora: o lugar mais estreito é ao pé dele.
    const aft = shape.transomZ(0, floor(0)) - LINING_INSET - TABLE_AISLE - size.z / 2;
    const z = Math.min(aft, shape.z(to) + TABLE_DOOR_MAX);
    const box = { x0: -size.x / 2, x1: size.x / 2, z0: z - size.z / 2, z1: z + size.z / 2 };
    if (this.collides(box, level)) throw new Error(`${config.name}: sem espaço para a mesa do capitão`);
    this.add('prop', 'mapTable', level, box);
    this.cabinProps.push({ kind: 'mapTable', position: new Vector3(0, floor(0.5 - z / shape.length), z), side: 0 });
    const chest = this.findWallSpot('captainChest', from, to, level, floor, [1]);
    if (chest) this.cabinProps.push(chest);
    if (config.hull.length >= 30) {
      const shelf = this.findWallSpot('shelf', from, to, level, floor, [-1]);
      if (shelf) this.cabinProps.push(shelf);
    }
  }

  /** Beliches e baús no alojamento; cama, escrivaninha e baú no camarote. */
  private placeCastleProps(): void {
    const furnish = (id: RoomId, list: readonly [PropKind, number][]) => {
      const room = this.room(id);
      if (!room) return;
      for (const [kind, side] of list) {
        const spot = this.findWallSpot(kind, room.from, room.to, room.level, room.floor, [side]);
        if (!spot) throw new Error(`${this.config.name}: sem espaço para ${kind} em ${id}`);
        this.castleProps.push(spot);
      }
    };
    furnish('forecastle', [['bunk', 1], ['bunk', -1], ['chest', 1], ['chest', -1]]);
    furnish('upper_cabin', [['bed', -1], ['desk', 1], ['captainChest', 1]]);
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
    for (let s = Math.max(hold.from, this.cabinRange.to) + lengthS + 0.15 / shape.length; s <= hold.to + 1e-9; s += 0.005) {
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
        const foot = { x0: box.x0, x1: box.x1, z0: zFoot, z1: zFoot + STAIR_ACCESS };
        const top = { x0: box.x0, x1: box.x1, z0: zTop - STAIR_ACCESS, z1: zTop };
        if (this.collides(box, MAIN) || this.collides(top, MAIN) || this.collides(flightBox(flight), HOLD) || this.collides(foot, HOLD)) continue;
        this.add('landing', 'companionway_foot', HOLD, foot);
        this.add('landing', 'companionway_top', MAIN, top);
        this.add('companionway', 'companionway', MAIN, box);
        this.add('companionway', 'companionway', HOLD, flightBox(flight));
        return { opening: { s0: this.sAtZ(zTop + length), s1: s, x0: box.x0, x1: box.x1 }, flight };
      }
    }
    throw new Error(`${config.name}: sem espaço para a escada do porão`);
  }
}

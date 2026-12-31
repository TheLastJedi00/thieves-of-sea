import type { Vec3 } from '../player/nav';
import { velocityAt, type ShipCourse, type ShipPlace } from '../sea/ship-motion';
import type { HullProfile } from '../ships/hull-profile';
import { LAND } from '../world/land';
import { clearanceAt } from '../world/shore';
import { obstaclesNear, type Obstacle } from '../world/solids';

/**
 * Contato do casco com o fundo e com o que é sólido no mar. O casco está sempre a prumo e no nível médio da
 * água: ondas e balanço não entram na conta, e todo cliente encalha no mesmo instante.
 */

/** Um choque do casco. */
export interface Grounding {
  readonly t: number;
  /** `ship`: outro navio (`alongside.ts`). */
  readonly kind: 'bottom' | 'obstacle' | 'ship';
  /** O outro navio, só com `ship`. */
  readonly other?: string;
  /** No espaço do navio. */
  readonly point: Vec3;
  /** Do obstáculo para o casco, em planta, no espaço do navio. */
  readonly normal: Vec3;
  /** Metros por segundo contra o obstáculo, no ponto do choque. */
  readonly speed: number;
  /** De 0 a 1. */
  readonly strength: number;
  /** Só com `ship`: a parte de `speed` que este navio sente, pelas massas, e o lugar do outro no espaço dele. */
  readonly jolt?: number;
  readonly berth?: ShipPlace;
}

/** Folga entre o casco e o fundo em que já há contato, em metros. */
export const TOUCH_DEPTH = 0.3;
/** Velocidade em que o choque é máximo, e aquela abaixo da qual o navio só para, em m/s. */
const FULL_SHOCK = 7;
export const LEAST_SHOCK = 0.5;

/** O que o casco encontra num lugar, no mundo. */
export interface Contact {
  readonly kind: 'bottom' | 'obstacle';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Do obstáculo para o casco, unitária, ou zero num fundo plano. */
  readonly outX: number;
  readonly outZ: number;
}

/** De onde vêm o fundo e os obstáculos. */
export interface SeabedSource {
  /** Altura do terreno, reta entre nós de 2 ou de 4 m alinhados ao mundo. */
  terrainAt(x: number, z: number): number;
  obstaclesNear(x: number, z: number, radius: number): readonly Obstacle[];
  /** Metros até onde pode haver menos de 3 m de água ou algo sólido: um limite inferior. */
  clearanceAt(x: number, z: number): number;
}

export interface Seabed extends Pick<SeabedSource, 'terrainAt'> {
  /** Se o casco cabe no lugar com `room` metros livres em volta. */
  isFree(hull: HullProfile, place: ShipPlace, room?: number): boolean;
  /** O contato mais fundo do casco no lugar, ou `null`. */
  contactAt(hull: HullProfile, place: ShipPlace): Contact | null;
  /** Metros que o meio do navio pode andar para qualquer lado, girando à vontade, sem contato: um limite inferior e barato. */
  roomAround(hull: HullProfile, place: ShipPlace): number;
}

/** Lado das células em que se guarda o ponto mais alto do fundo, a distância entre os nós dele e quantas ficam guardadas. */
const CELL = 4;
const NODE = 2;
const MAX_CELLS = 60_000;
/** Até onde `roomAround` olha além do casco. */
const LOOK = 8;
/** Do fim do baixio, a 3 m de fundo, até a água do maior calado, com um passo da folha: o fundo desce 1 m a cada 5. */
const OFFING = 12;
/** De quantos em quantos metros se sonda o fundo em volta do casco, e em quantos rumos. */
const PROBE = 1;
const PROBES = Array.from({ length: 8 }, (_, k) => [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)] as const);
const HERE = [[0, 0]] as const;

const keyOf = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);

export function seabedOf({ terrainAt, obstaclesNear, clearanceAt }: SeabedSource): Seabed {
  const tops = new Map<number, number>();
  /** O ponto mais alto do fundo numa célula. */
  const topOf = (i: number, j: number): number => {
    const key = keyOf(i, j);
    let top = tops.get(key);
    if (top === undefined) {
      top = -Infinity;
      for (let x = 0; x <= CELL; x += NODE) for (let z = 0; z <= CELL; z += NODE) top = Math.max(top, terrainAt(i * CELL + x, j * CELL + z));
      if (tops.size >= MAX_CELLS) tops.clear();
      tops.set(key, top);
    }
    return top;
  };
  /** Quanto o fundo passa da altura `y`; negativo ou zero, não há contato. A célula responde quase sempre. */
  const above = (x: number, y: number, z: number): number => {
    const top = topOf(Math.floor(x / CELL), Math.floor(z / CELL)) - y;
    return top <= 0 ? top : terrainAt(x, z) - y;
  };

  /** O contato mais fundo com o casco `room` metros mais largo. Com `any`, serve o primeiro. */
  const find = (hull: HullProfile, { x, z, heading }: ShipPlace, room: number, any: boolean): Contact | null => {
    if (clearanceAt(x, z) > hull.radius + room + OFFING) return null;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    let deepest = 0;
    let found: Contact | null = null;

    for (let away = 0; away <= room; away += PROBE) {
      for (const [dx, dz] of away === 0 ? HERE : PROBES) {
        for (const p of hull.points) {
          const [px, pz] = [x + dx * away + p.x * cos - p.z * sin, z + dz * away + p.x * sin + p.z * cos];
          const depth = above(px, p.y - TOUCH_DEPTH, pz);
          if (depth <= deepest) continue;
          deepest = depth;
          found = { kind: 'bottom', x: px, y: p.y, z: pz, outX: 0, outZ: 0 };
          if (any) return found;
        }
      }
    }

    for (const o of obstaclesNear(x, z, hull.radius + room)) {
      if (o.y0 >= hull.top || o.y1 <= -hull.draft) continue;
      const [side, aft] = [(o.x - x) * cos + (o.z - z) * sin, (o.z - z) * cos - (o.x - x) * sin];
      const reach = o.radius + room;
      for (const { y0, y1, half } of hull.bands) {
        if (o.y0 >= y1 || o.y1 <= y0) continue;
        const first = Math.max(0, Math.floor((aft - reach - hull.bow) / hull.slice));
        const last = Math.min(half.length - 1, Math.floor((aft + reach - hull.bow) / hull.slice));
        for (let k = first; k <= last; k++) {
          if (half[k] < 0) continue;
          const start = hull.bow + k * hull.slice;
          const nearSide = Math.min(half[k], Math.max(-half[k], side));
          const nearAft = Math.min(start + hull.slice, Math.max(start, aft));
          const gap = Math.sqrt((side - nearSide) ** 2 + (aft - nearAft) ** 2);
          const depth = reach - gap;
          if (depth <= deepest) continue;
          deepest = depth;
          const [px, pz] = [x + nearSide * cos - nearAft * sin, z + nearSide * sin + nearAft * cos];
          const out = gap || Infinity;
          found = { kind: 'obstacle', x: px, y: (Math.max(y0, o.y0) + Math.min(y1, o.y1)) / 2, z: pz, outX: (px - o.x) / out, outZ: (pz - o.z) / out };
          if (any) return found;
        }
      }
    }
    return found;
  };

  return {
    terrainAt,
    isFree: (hull, place, room = 0) => find(hull, place, room, true) === null,
    contactAt(hull, place) {
      const contact = find(hull, place, 0, false);
      if (contact?.kind !== 'bottom') return contact;
      // Para onde o fundo desce.
      const { x, z } = contact;
      const [dx, dz] = [terrainAt(x - 1, z) - terrainAt(x + 1, z), terrainAt(x, z - 1) - terrainAt(x, z + 1)];
      const slope = Math.hypot(dx, dz);
      return slope < 1e-6 ? contact : { ...contact, outX: dx / slope, outZ: dz / slope };
    },
    roomAround({ radius, draft, top }, { x, z }) {
      const offing = clearanceAt(x, z) - radius - OFFING;
      if (offing >= LOOK) return offing;
      let nearest = radius + LOOK;
      const shallow = -draft - TOUCH_DEPTH;
      for (let i = Math.floor((x - nearest) / CELL); i <= Math.floor((x + radius + LOOK) / CELL); i++) {
        const dx = Math.max(0, i * CELL - x, x - (i + 1) * CELL);
        for (let j = Math.floor((z - radius - LOOK) / CELL); j <= Math.floor((z + radius + LOOK) / CELL); j++) {
          const dz = Math.max(0, j * CELL - z, z - (j + 1) * CELL);
          const away = Math.sqrt(dx * dx + dz * dz);
          if (away < nearest && topOf(i, j) > shallow) nearest = away;
        }
      }
      if (nearest <= radius) return 0;
      for (const o of obstaclesNear(x, z, nearest)) {
        if (o.y0 < top && o.y1 > -draft) nearest = Math.min(nearest, Math.sqrt((o.x - x) ** 2 + (o.z - z) ** 2) - o.radius);
      }
      return Math.max(0, nearest - radius);
    },
  };
}

/** O fundo e os obstáculos do mapa. */
export const SEABED = seabedOf({ terrainAt: LAND.terrainAt, obstaclesNear, clearanceAt });

/** Metros livres a partir do lugar, no rumo dado, sem girar o navio: até `most`. */
export function freeRun(seabed: Seabed, hull: HullProfile, { x, z, heading }: ShipPlace, toward: number, most: number): number {
  let free = 0;
  while (free < most && seabed.isFree(hull, { x: x + Math.sin(toward) * (free + 1), z: z - Math.cos(toward) * (free + 1), heading })) free++;
  return free;
}

/** Rumos em que se procura um lugar livre, e até que distância. */
const RAYS = 32;
const SEARCH = 1000;

/** O lugar mais próximo em que o casco cabe, no mesmo rumo, com `room` metros livres em volta. */
export function freePlaceNear(seabed: Seabed, hull: HullProfile, place: ShipPlace, room: number): ShipPlace {
  if (seabed.isFree(hull, place, room)) return place;
  for (let away = 1; away <= SEARCH; away++) {
    const rays = Math.min(RAYS, 6 * away);
    for (let k = 0; k < rays; k++) {
      const toward = (2 * Math.PI * k) / rays;
      const at = { ...place, x: place.x + Math.sin(toward) * away, z: place.z - Math.cos(toward) * away };
      if (seabed.isFree(hull, at, room)) return at;
    }
  }
  return place;
}

/** Leva uma direção do mundo ao espaço de um navio a prumo. */
const into = ({ heading }: ShipPlace): ((x: number, y: number, z: number) => Vec3) => {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return (x, y, z) => ({ x: x * cos + z * sin, y, z: z * cos - x * sin });
};

/** O choque com outro navio, de quem está em `place`: `point` e `out`, do outro para este, vêm em planta e no mundo. */
export function shockAt(place: ShipPlace, other: { readonly id: string; readonly place: ShipPlace }, point: { readonly x: number; readonly z: number }, out: { readonly x: number; readonly z: number }, speed: number, jolt: number, t: number): Grounding {
  const inShip = into(place);
  const { x, z } = inShip(other.place.x - place.x, 0, other.place.z - place.z);
  return {
    t,
    kind: 'ship',
    other: other.id,
    point: inShip(point.x - place.x, 0, point.z - place.z),
    normal: inShip(out.x, 0, out.z),
    speed,
    strength: Math.min(1, jolt / FULL_SHOCK),
    jolt,
    berth: { x, z, heading: other.place.heading - place.heading },
  };
}

/** O choque de quem ia na rota `course` e encontrou `contact` em `t`, ou `null` se foi só um encosto. */
export function shockOf(course: ShipCourse, place: ShipPlace, { kind, x, y, z, outX, outZ }: Contact, t: number): Grounding | null {
  const [dx, dz] = [x - place.x, z - place.z];
  const v = velocityAt(course, t, dx, dz);
  const pace = Math.hypot(v.x, v.z);
  if (pace === 0) return null;
  // Em fundo plano, o navio só pode ter vindo contra o próprio movimento.
  const [nx, nz] = outX === 0 && outZ === 0 ? [-v.x / pace, -v.z / pace] : [outX, outZ];
  const speed = -(v.x * nx + v.z * nz);
  if (speed < LEAST_SHOCK) return null;
  const inShip = into(place);
  return { t, kind, point: inShip(dx, y, dz), normal: inShip(nx, 0, nz), speed, strength: Math.min(1, speed / FULL_SHOCK) };
}

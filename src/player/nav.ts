import type { Soil } from '../world/soil';

/**
 * Piso, teto e colisão do corpo do jogador, e o andar e o cair sobre eles. `NavSpace` é o que um lugar
 * responde; `ShipNav`, o mapa de navegação de um navio, em metros e no espaço dele (proa em -Z, Y para
 * cima), então o balanço não entra na conta. Puro: sem Three.js, DOM nem hora do sistema.
 */

/** Retângulo no plano do convés. */
export interface NavRect {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** Piso: sustenta em `|x - center(z)| <= halfWidth(z)`, com `z0 <= z <= z1`, fora dos `holes`. */
export interface NavFloor {
  /** Ex.: `main`, `hold`, `cabin`, `castle_0`. */
  readonly id: string;
  readonly z0: number;
  readonly z1: number;
  /** Altura do piso, que acompanha o tosado. */
  height(z: number): number;
  halfWidth(z: number): number;
  /** Meio do piso; sem ele, o eixo da peça. Dá curvas a uma gruta. */
  center?(z: number): number;
  /** Aberturas de escada e escotilha. */
  readonly holes: readonly NavRect[];
}

/** Escada como rampa: a altura vai de `from` (coordenada mínima do eixo) a `to` (máxima). */
export interface NavRamp extends NavRect {
  readonly id: string;
  readonly axis: 'x' | 'z';
  readonly from: number;
  readonly to: number;
}

/** Parede vertical sem espessura, que bloqueia dos dois lados. Um vão é a ausência de parede. */
export interface NavWall {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly y0: number;
  readonly y1: number;
}

/** Caixa sólida (móvel, canhão, mastro). Dá para ficar sobre o topo, menos com `perch: false`. */
export interface NavBlock extends NavRect {
  readonly y0: number;
  readonly y1: number;
  readonly perch?: boolean;
}

/** Imutável depois de criado: as consultas guardam um índice espacial por mapa. */
export interface ShipNav {
  readonly floors: readonly NavFloor[];
  readonly ramps: readonly NavRamp[];
  readonly walls: readonly NavWall[];
  readonly blocks: readonly NavBlock[];
  /** Borda de um navio, vista de cima: dentro dela se está a bordo, e por cima dela se sai saltando. */
  readonly rail?: NavRail;
}

export interface NavRail {
  /** Se o corpo está a bordo. Abaixo do convés, sempre: o casco se abre para baixo, e um cômodo passa da linha da borda. */
  holds(x: number, y: number, z: number): boolean;
  /** Altura da borda no ponto. */
  brim(x: number, z: number): number;
}

/** Corpo do jogador: cilindro com os pés em `y`. */
export const PLAYER_RADIUS = 0.25;
export const PLAYER_HEIGHT = 1.8;
/** Degrau vencido sem pulo, também a altura do que não bloqueia o corpo. */
export const STEP_HEIGHT = 0.3;
/**
 * Maior deslocamento de um `move`: bem menor que o raio, para o corpo não pular paredes nem
 * passar por vãos mais estreitos que ele.
 */
export const MAX_MOVE = 0.05;
/** Encosta mais íngreme em que se sobe, em radianos: 40°. */
export const MAX_SLOPE = (40 * Math.PI) / 180;

/** Folga das comparações de altura e de contato. */
const EPSILON = 1e-4;
/** Rodadas de empurrão até desistir de achar um lugar livre. */
const MAX_PUSHES = 16;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Superfície que sustenta o corpo. */
export interface Support {
  readonly kind: 'floor' | 'ramp' | 'block' | 'terrain';
  /** Identidade do piso ou da rampa; vazia nos outros. */
  readonly id: string;
  readonly y: number;
  /** Inclinação do terreno, em radianos. O resto não tem: rampa e escada se sobem sempre. */
  readonly slope?: number;
  /** Solo do que está debaixo do pé, em terra. */
  readonly soil?: Soil;
}

/** Se dá para ficar em pé e saltar dali. Encosta íngreme demais apoia o corpo, mas não é chão. */
export const isFooting = ({ slope = 0 }: Support): boolean => slope <= MAX_SLOPE;

/** Lugar livre mais próximo. `clear` é falso quando o corpo não cabe ali. */
export interface Resolved {
  readonly x: number;
  readonly z: number;
  readonly clear: boolean;
}

/** O que `move` e `fall` precisam saber de um lugar. */
export interface NavSpace {
  /** Superfície mais alta até `feetY + step` sob o centro do corpo, ou `null` se não houver nada embaixo. */
  supportAt(x: number, z: number, feetY: number, step: number): Support | null;
  /** Superfície mais baixa acima de `feetY + step`; `Infinity` a céu aberto. */
  ceilingAt(x: number, z: number, feetY: number, step: number): number;
  /** Empurra o corpo para fora do que o bloqueia. Onde ele já cabe, devolve o mesmo ponto. */
  resolve(x: number, z: number, feetY: number): Resolved;
  /** Se o centro do corpo, indo de `from` a `to`, atravessa algo sem espessura que o bloqueia. */
  crosses(from: Vec3, to: Vec3): boolean;
}

/** Um lugar por onde se anda: o mapa de um navio ou qualquer outro espaço. */
export type Place = ShipNav | NavSpace;

/** Lado das células do índice e alcance garantido das consultas em volta de um ponto. */
const CELL = 1;
const REACH = 0.75;

interface Nearby {
  readonly walls: readonly NavWall[];
  readonly blocks: readonly NavBlock[];
}

interface Point {
  x: number;
  z: number;
}

function closestOnWall(w: NavWall, x: number, z: number): Point {
  const dx = w.bx - w.ax;
  const dz = w.bz - w.az;
  const length2 = dx * dx + dz * dz;
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - w.ax) * dx + (z - w.az) * dz) / length2));
  return { x: w.ax + dx * t, z: w.az + dz * t };
}

const closestOnRect = (r: NavRect, x: number, z: number): Point => ({
  x: Math.min(r.x1, Math.max(r.x0, x)),
  z: Math.min(r.z1, Math.max(r.z0, z)),
});

const inRect = (r: NavRect, x: number, z: number): boolean => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** A borda da abertura ainda é piso. */
const inHole = (r: NavRect, x: number, z: number): boolean => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

const onFloor = (f: NavFloor, x: number, z: number): boolean =>
  z >= f.z0 && z <= f.z1 && !f.holes.some((hole) => inHole(hole, x, z)) && Math.abs(x - (f.center?.(z) ?? 0)) <= f.halfWidth(z);

function rampHeight(r: NavRamp, x: number, z: number): number {
  const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
  return r.from + (r.to - r.from) * t;
}

/** Se algo entre `y0` e `y1` pega o corpo entre o degrau e a cabeça. */
export const blocksBody = (o: { readonly y0: number; readonly y1: number }, feetY: number): boolean =>
  o.y1 > feetY + STEP_HEIGHT + EPSILON && o.y0 < feetY + PLAYER_HEIGHT - EPSILON;

/** De que lado da reta de `a` a `b` está o ponto. */
const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);

const spaces = new WeakMap<ShipNav, NavSpace>();

/** O espaço de um navio ou de qualquer mapa no formato dele. É sempre o mesmo para o mesmo mapa. */
export function shipSpace(nav: ShipNav): NavSpace {
  let space = spaces.get(nav);
  if (!space) spaces.set(nav, (space = createShipSpace(nav)));
  return space;
}

export const spaceOf = (place: Place): NavSpace => ('floors' in place ? shipSpace(place) : place);

function createShipSpace(nav: ShipNav): NavSpace {
  const index = new Map<string, Nearby>();

  /** Paredes e blocos a até `REACH` do ponto, com as células montadas sob demanda. */
  function nearby(x: number, z: number): Nearby {
    const ix = Math.floor(x / CELL);
    const iz = Math.floor(z / CELL);
    const key = `${ix},${iz}`;
    let cell = index.get(key);
    if (!cell) {
      const cx = (ix + 0.5) * CELL;
      const cz = (iz + 0.5) * CELL;
      const reach = REACH + CELL * Math.SQRT1_2;
      const near = (p: Point) => Math.hypot(cx - p.x, cz - p.z) <= reach;
      cell = {
        walls: nav.walls.filter((w) => near(closestOnWall(w, cx, cz))),
        blocks: nav.blocks.filter((b) => near(closestOnRect(b, cx, cz))),
      };
      index.set(key, cell);
    }
    return cell;
  }

  return {
    supportAt(x, z, feetY, step) {
      const limit = feetY + step + EPSILON;
      let best: Support | null = null;
      const offer = (kind: Support['kind'], id: string, y: number) => {
        if (y <= limit && (!best || y > best.y)) best = { kind, id, y };
      };
      for (const f of nav.floors) if (onFloor(f, x, z)) offer('floor', f.id, f.height(z));
      for (const r of nav.ramps) if (inRect(r, x, z)) offer('ramp', r.id, rampHeight(r, x, z));
      for (const b of nearby(x, z).blocks) if (b.perch !== false && inRect(b, x, z)) offer('block', '', b.y1);
      return best;
    },

    ceilingAt(x, z, feetY, step) {
      const limit = feetY + step + EPSILON;
      let lowest = Infinity;
      const offer = (y: number) => {
        if (y > limit && y < lowest) lowest = y;
      };
      for (const f of nav.floors) if (onFloor(f, x, z)) offer(f.height(z));
      for (const r of nav.ramps) if (inRect(r, x, z)) offer(rampHeight(r, x, z));
      for (const b of nearby(x, z).blocks) if (inRect(b, x, z)) offer(b.y0);
      return lowest;
    },

    /** Pelo menor caminho, em rodadas, para resolver cantos. */
    resolve(x, z, feetY) {
      // Bem em cima de uma parede não há para onde empurrar.
      let stuck = false;
      let pushed = true;
      const pushFrom = (p: Point): void => {
        const dx = x - p.x;
        const dz = z - p.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= PLAYER_RADIUS - EPSILON) return;
        if (distance === 0) {
          stuck = true;
          return;
        }
        x = p.x + (dx / distance) * PLAYER_RADIUS;
        z = p.z + (dz / distance) * PLAYER_RADIUS;
        pushed = true;
      };
      /** Centro dentro do bloco: sai pelo lado mais próximo. */
      const leaveRect = (b: NavBlock): void => {
        const sides = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const nearest = sides.indexOf(Math.min(...sides));
        if (nearest === 0) x = b.x0 - PLAYER_RADIUS;
        else if (nearest === 1) x = b.x1 + PLAYER_RADIUS;
        else if (nearest === 2) z = b.z0 - PLAYER_RADIUS;
        else z = b.z1 + PLAYER_RADIUS;
        pushed = true;
      };
      for (let i = 0; i < MAX_PUSHES && pushed; i++) {
        const { walls, blocks } = nearby(x, z);
        stuck = pushed = false;
        for (const b of blocks) {
          if (!blocksBody(b, feetY)) continue;
          if (inRect(b, x, z)) leaveRect(b);
          else pushFrom(closestOnRect(b, x, z));
        }
        for (const w of walls) if (blocksBody(w, feetY)) pushFrom(closestOnWall(w, x, z));
      }
      // Sem empurrão na última rodada, só resta o caso de cima; com ele, é preciso conferir.
      return { x, z, clear: pushed ? !touches(x, z, feetY) : !stuck };
    },

    crosses: (from, to) =>
      nearby(from.x, from.z).walls.some(
        (w) =>
          (blocksBody(w, from.y) || blocksBody(w, to.y)) &&
          side(w.ax, w.az, w.bx, w.bz, from.x, from.z) * side(w.ax, w.az, w.bx, w.bz, to.x, to.z) < 0 &&
          side(from.x, from.z, to.x, to.z, w.ax, w.az) * side(from.x, from.z, to.x, to.z, w.bx, w.bz) <= 0,
      ),
  };

  function touches(x: number, z: number, feetY: number): boolean {
    const { walls, blocks } = nearby(x, z);
    const near = (p: Point) => Math.hypot(x - p.x, z - p.z) < PLAYER_RADIUS - EPSILON;
    return walls.some((w) => blocksBody(w, feetY) && near(closestOnWall(w, x, z))) || blocks.some((b) => blocksBody(b, feetY) && near(closestOnRect(b, x, z)));
  }
}

/** As consultas de `NavSpace`, também direto no mapa de um navio. */
export const supportAt = (place: Place, x: number, z: number, feetY: number, step: number): Support | null => spaceOf(place).supportAt(x, z, feetY, step);
export const ceilingAt = (place: Place, x: number, z: number, feetY: number, step: number): number => spaceOf(place).ceilingAt(x, z, feetY, step);
export const resolve = (place: Place, x: number, z: number, feetY: number): Resolved => spaceOf(place).resolve(x, z, feetY);

/** Se o corpo, com os pés em `feetY`, se sobrepõe a algo que o bloqueia. */
export function overlaps(place: Place, x: number, z: number, feetY: number): boolean {
  const p = resolve(place, x, z, feetY);
  return !p.clear || p.x !== x || p.z !== z;
}

/** Posição alcançada por um `move`. `ground` é `null` no ar. */
export interface Moved extends Vec3 {
  readonly ground: Support | null;
}

/** Põe o corpo em (x, z) e na altura do que o sustenta, ou `null` se ele não couber ali. */
function settle(space: NavSpace, from: Vec3, x: number, z: number, snapDown: number): Moved | null {
  let y = from.y;
  let ground: Support | null = null;
  let settled = false;
  // O empurrão muda o que está embaixo, e a altura muda o que empurra: repete até assentar.
  for (let i = 0; i < 4 && !settled; i++) {
    const p = space.resolve(x, z, y);
    if (!p.clear) return null;
    ({ x, z } = p);
    const support = space.supportAt(x, z, from.y, STEP_HEIGHT);
    ground = support && support.y >= from.y - snapDown - EPSILON ? support : null;
    const nextY = ground ? ground.y : from.y;
    settled = nextY === y && i > 0;
    y = nextY;
  }
  // Por uma encosta íngreme demais só se desce.
  if (ground && y > from.y + EPSILON && !isFooting(ground)) return null;
  if (!settled && overlaps(space, x, z, y)) return null;
  if (space.ceilingAt(x, z, y, STEP_HEIGHT) < y + PLAYER_HEIGHT - EPSILON) return null;
  const to = { x, y, z, ground };
  return space.crosses(from, to) ? null : to;
}

/**
 * Anda até (x, z), a no máximo `MAX_MOVE` de `from`: desliza nas paredes, sobe degraus e
 * rampas e, com `grounded`, desce colado ao chão. Onde o corpo não cabe, tenta um eixo de cada
 * vez. Devolve `null` quando não há como se mover.
 */
export function move(space: NavSpace, from: Vec3, x: number, z: number, grounded: boolean): Moved | null {
  const snapDown = grounded ? STEP_HEIGHT : 0;
  const direct = settle(space, from, x, z, snapDown);
  if (direct || (x === from.x && z === from.z)) return direct;
  const [first, second] = Math.abs(x - from.x) >= Math.abs(z - from.z) ? [[x, from.z], [from.x, z]] : [[from.x, z], [x, from.z]];
  return settle(space, from, first[0], first[1], snapDown) ?? settle(space, from, second[0], second[1], snapDown);
}

/** Sobe `distance` metros num salto, ou menos, se a cabeça tocar o teto. `null` quando não há para onde subir. */
export function rise(space: NavSpace, from: Vec3, distance: number): Moved | null {
  const y = Math.min(from.y + distance, space.ceilingAt(from.x, from.z, from.y, STEP_HEIGHT) - PLAYER_HEIGHT);
  return y > from.y + EPSILON ? settle(space, { x: from.x, y, z: from.z }, from.x, from.z, 0) : null;
}

/**
 * Cai `distance` metros. Pousa na primeira superfície do trajeto, sem atravessá-la. Entre
 * obstáculos apertados demais para o corpo, devolve `null`: ele fica apoiado nas quinas.
 */
export function fall(space: NavSpace, from: Vec3, distance: number): Moved | null {
  const support = space.supportAt(from.x, from.z, from.y, 0);
  if (support && support.y >= from.y - distance) {
    const landed = { x: from.x, y: support.y, z: from.z, ground: support };
    // Um pouco mais baixo, o que não barrava pode barrar: a beira de uma pedra empurra o corpo para o lado.
    return (overlaps(space, from.x, from.z, support.y) && settle(space, landed, from.x, from.z, 0)) || landed;
  }
  return settle(space, { x: from.x, y: from.y - distance, z: from.z }, from.x, from.z, 0);
}

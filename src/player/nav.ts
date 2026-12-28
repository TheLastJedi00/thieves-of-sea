/**
 * Mapa de navegação de um navio e as consultas de piso, teto e colisão do corpo do jogador.
 * Tudo em metros e no espaço do navio (proa em -Z, Y para cima), então o balanço não entra na
 * conta. Puro: sem Three.js, DOM nem hora do sistema.
 */

/** Retângulo no plano do convés. */
export interface NavRect {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** Piso: sustenta em `|x| <= halfWidth(z)`, com `z0 <= z <= z1`, fora dos `holes`. */
export interface NavFloor {
  /** Ex.: `main`, `hold`, `cabin`, `castle_0`. */
  readonly id: string;
  readonly z0: number;
  readonly z1: number;
  /** Altura do piso, que acompanha o tosado. */
  height(z: number): number;
  halfWidth(z: number): number;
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

/** Caixa sólida (móvel, canhão, mastro). Dá para ficar sobre o topo. */
export interface NavBlock extends NavRect {
  readonly y0: number;
  readonly y1: number;
}

/** Imutável depois de criado: as consultas guardam um índice espacial por mapa. */
export interface ShipNav {
  readonly floors: readonly NavFloor[];
  readonly ramps: readonly NavRamp[];
  readonly walls: readonly NavWall[];
  readonly blocks: readonly NavBlock[];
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
  readonly kind: 'floor' | 'ramp' | 'block';
  /** Identidade do piso ou da rampa; vazia nos blocos. */
  readonly id: string;
  readonly y: number;
}

/** Lado das células do índice e alcance garantido das consultas em volta de um ponto. */
const CELL = 1;
const REACH = 0.75;

interface Nearby {
  readonly walls: readonly NavWall[];
  readonly blocks: readonly NavBlock[];
}

const indexes = new WeakMap<ShipNav, Map<string, Nearby>>();

/** Paredes e blocos a até `REACH` do ponto, com as células montadas sob demanda. */
function nearby(nav: ShipNav, x: number, z: number): Nearby {
  let index = indexes.get(nav);
  if (!index) indexes.set(nav, (index = new Map()));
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
  z >= f.z0 && z <= f.z1 && !f.holes.some((hole) => inHole(hole, x, z)) && Math.abs(x) <= f.halfWidth(z);

function rampHeight(r: NavRamp, x: number, z: number): number {
  const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
  return r.from + (r.to - r.from) * t;
}

/**
 * Superfície mais alta até `feetY + step` sob o centro do corpo, entre pisos, rampas e topos de
 * blocos, ou `null` se não houver nada embaixo.
 */
export function supportAt(nav: ShipNav, x: number, z: number, feetY: number, step: number): Support | null {
  const limit = feetY + step + EPSILON;
  let best: Support | null = null;
  const offer = (kind: Support['kind'], id: string, y: number) => {
    if (y <= limit && (!best || y > best.y)) best = { kind, id, y };
  };
  for (const f of nav.floors) if (onFloor(f, x, z)) offer('floor', f.id, f.height(z));
  for (const r of nav.ramps) if (inRect(r, x, z)) offer('ramp', r.id, rampHeight(r, x, z));
  for (const b of nearby(nav, x, z).blocks) if (inRect(b, x, z)) offer('block', '', b.y1);
  return best;
}

/** Piso, rampa ou base de bloco mais baixa acima de `feetY + step`; `Infinity` a céu aberto. */
export function ceilingAt(nav: ShipNav, x: number, z: number, feetY: number, step: number): number {
  const limit = feetY + step + EPSILON;
  let lowest = Infinity;
  const offer = (y: number) => {
    if (y > limit && y < lowest) lowest = y;
  };
  for (const f of nav.floors) if (onFloor(f, x, z)) offer(f.height(z));
  for (const r of nav.ramps) if (inRect(r, x, z)) offer(rampHeight(r, x, z));
  for (const b of nearby(nav, x, z).blocks) if (inRect(b, x, z)) offer(b.y0);
  return lowest;
}

/** Se algo entre `y0` e `y1` pega o corpo entre o degrau e a cabeça. */
const blocksBody = (o: { readonly y0: number; readonly y1: number }, feetY: number): boolean =>
  o.y1 > feetY + STEP_HEIGHT + EPSILON && o.y0 < feetY + PLAYER_HEIGHT - EPSILON;

/** Se o corpo, com os pés em `feetY`, se sobrepõe a alguma parede ou lado de bloco. */
export function overlaps(nav: ShipNav, x: number, z: number, feetY: number): boolean {
  const { walls, blocks } = nearby(nav, x, z);
  const touches = (p: Point) => Math.hypot(x - p.x, z - p.z) < PLAYER_RADIUS - EPSILON;
  return (
    walls.some((w) => blocksBody(w, feetY) && touches(closestOnWall(w, x, z))) ||
    blocks.some((b) => blocksBody(b, feetY) && touches(closestOnRect(b, x, z)))
  );
}

/**
 * Empurra o corpo para fora das paredes e dos blocos pelo menor caminho, em rodadas, para
 * resolver cantos. `clear` é falso quando ele não cabe ali.
 */
export function resolve(nav: ShipNav, x: number, z: number, feetY: number): Point & { clear: boolean } {
  const pushFrom = (p: Point): boolean => {
    const dx = x - p.x;
    const dz = z - p.z;
    const distance = Math.hypot(dx, dz);
    if (distance >= PLAYER_RADIUS - EPSILON || distance === 0) return false;
    x = p.x + (dx / distance) * PLAYER_RADIUS;
    z = p.z + (dz / distance) * PLAYER_RADIUS;
    return true;
  };
  for (let i = 0; i < MAX_PUSHES; i++) {
    const { walls, blocks } = nearby(nav, x, z);
    let pushed = false;
    for (const b of blocks) {
      if (!blocksBody(b, feetY)) continue;
      if (inRect(b, x, z)) {
        leaveRect(b);
        pushed = true;
      } else pushed = pushFrom(closestOnRect(b, x, z)) || pushed;
    }
    for (const w of walls) if (blocksBody(w, feetY)) pushed = pushFrom(closestOnWall(w, x, z)) || pushed;
    if (!pushed) break;
  }
  return { x, z, clear: !overlaps(nav, x, z, feetY) };

  /** Centro dentro do bloco: sai pelo lado mais próximo. */
  function leaveRect(b: NavBlock): void {
    const sides = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
    const side = sides.indexOf(Math.min(...sides));
    if (side === 0) x = b.x0 - PLAYER_RADIUS;
    else if (side === 1) x = b.x1 + PLAYER_RADIUS;
    else if (side === 2) z = b.z0 - PLAYER_RADIUS;
    else z = b.z1 + PLAYER_RADIUS;
  }
}

/** Se o centro do corpo, indo de `from` a `to`, atravessa uma parede que o bloqueia. */
function crossesWall(nav: ShipNav, from: Vec3, to: Vec3): boolean {
  const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  return nearby(nav, from.x, from.z).walls.some(
    (w) =>
      (blocksBody(w, from.y) || blocksBody(w, to.y)) &&
      side(w.ax, w.az, w.bx, w.bz, from.x, from.z) * side(w.ax, w.az, w.bx, w.bz, to.x, to.z) < 0 &&
      side(from.x, from.z, to.x, to.z, w.ax, w.az) * side(from.x, from.z, to.x, to.z, w.bx, w.bz) <= 0,
  );
}

/** Posição alcançada por um `move`. `ground` é `null` no ar. */
export interface Moved extends Vec3 {
  readonly ground: Support | null;
}

/** Põe o corpo em (x, z) e na altura do que o sustenta, ou `null` se ele não couber ali. */
function settle(nav: ShipNav, from: Vec3, x: number, z: number, snapDown: number): Moved | null {
  let y = from.y;
  let ground: Support | null = null;
  // O empurrão muda o que está embaixo, e a altura muda o que empurra: repete até assentar.
  for (let i = 0; i < 4; i++) {
    const p = resolve(nav, x, z, y);
    if (!p.clear) return null;
    ({ x, z } = p);
    const support = supportAt(nav, x, z, from.y, STEP_HEIGHT);
    ground = support && support.y >= from.y - snapDown - EPSILON ? support : null;
    const nextY = ground ? ground.y : from.y;
    if (nextY === y && i > 0) break;
    y = nextY;
  }
  if (overlaps(nav, x, z, y)) return null;
  if (ceilingAt(nav, x, z, y, STEP_HEIGHT) < y + PLAYER_HEIGHT - EPSILON) return null;
  const to = { x, y, z, ground };
  return crossesWall(nav, from, to) ? null : to;
}

/**
 * Anda até (x, z), a no máximo `MAX_MOVE` de `from`: desliza nas paredes, sobe degraus e
 * rampas e, com `grounded`, desce colado ao chão. Onde o corpo não cabe, tenta um eixo de cada
 * vez. Devolve `null` quando não há como se mover.
 */
export function move(nav: ShipNav, from: Vec3, x: number, z: number, grounded: boolean): Moved | null {
  const snapDown = grounded ? STEP_HEIGHT : 0;
  const direct = settle(nav, from, x, z, snapDown);
  if (direct || (x === from.x && z === from.z)) return direct;
  const [first, second] = Math.abs(x - from.x) >= Math.abs(z - from.z) ? [[x, from.z], [from.x, z]] : [[from.x, z], [x, from.z]];
  return settle(nav, from, first[0], first[1], snapDown) ?? settle(nav, from, second[0], second[1], snapDown);
}

/**
 * Cai `distance` metros. Pousa na primeira superfície do trajeto, sem atravessá-la. Entre
 * obstáculos apertados demais para o corpo, devolve `null`: ele fica apoiado nas quinas.
 */
export function fall(nav: ShipNav, from: Vec3, distance: number): Moved | null {
  const support = supportAt(nav, from.x, from.z, from.y, 0);
  if (support && support.y >= from.y - distance) return { x: from.x, y: support.y, z: from.z, ground: support };
  return settle(nav, { x: from.x, y: from.y - distance, z: from.z }, from.x, from.z, 0);
}

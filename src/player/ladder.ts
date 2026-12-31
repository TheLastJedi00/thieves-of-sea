import { clamp, lerp } from '../core/math';
import type { Host } from './body';
import { changeFrame, type Body, type Frame } from './frames';
import { PLAYER_RADIUS, type Vec3 } from './nav';
import { EYE_HEIGHT, STEP_TIME } from './player';
import { AIM_ANGLE, lookDirection } from './targeting';
import type { Burden } from './water';

/**
 * Escada de mão, sem saber de quem é: costado de navio (`userData.ladders`), cais, torre. Vale no espaço de quem a
 * traz, e é nele que o corpo fica.
 */
export interface Ladder {
  readonly id: string;
  /** Pontas da linha das mãos. */
  readonly foot: Readonly<Vec3>;
  readonly top: Readonly<Vec3>;
  /** Direção para fora, no plano. */
  readonly out: Readonly<Vec3>;
  /** Onde se pisa ao chegar ao alto. */
  readonly landing: Readonly<Vec3>;
  /** Travessas, de baixo para cima, onde a escada não é reta: as mãos seguem a curva delas. */
  readonly rungs?: readonly Readonly<Vec3>[];
}

/** Alcance das mãos, em metros, e quanto abaixo do pé ainda se agarra. */
export const GRAB_REACH = 1.2;
const BELOW_FOOT = 0.5;
/** Subida e descida, em m/s, e a de quem leva uma carga. */
export const CLIMB_SPEED = 1.2;
export const CARGO_CLIMB_SPEED = 0.6;
/** Mãos abaixo dos olhos, e corpo afastado da linha delas, em metros. */
const HANDS = 0.5;
export const STANDOFF = PLAYER_RADIUS + 0.1;
/** Com que rapidez o corpo chega ao lugar dele na escada, em m/s. */
const PULL_SPEED = 4;
/** Impulso de quem solta com um salto, para fora e para cima, em m/s. */
const LEAP_OUT = 2.5;
const LEAP_UP = 1.5;

const along = ({ foot, top }: Ladder, share: number): Vec3 => ({ x: foot.x + (top.x - foot.x) * share, y: foot.y + (top.y - foot.y) * share, z: foot.z + (top.z - foot.z) * share });
const height = ({ foot, top }: Ladder): number => top.y - foot.y;

/** Lugar das mãos a `rung` metros do pé da escada. */
function handsAt(ladder: Ladder, rung: number): Vec3 {
  const y = ladder.foot.y + rung;
  const { rungs = [], top } = ladder;
  const next = rungs.findIndex((r) => r.y >= y);
  if (rungs.length === 0) return along(ladder, rung / height(ladder));
  if (next === 0) return { ...pointOf(rungs[0]), y };
  // Da última travessa à borda, elas vão até a ponta da escada.
  const [a, b] = next < 0 ? [rungs[rungs.length - 1], top] : [rungs[next - 1], rungs[next]];
  const share = b.y === a.y ? 1 : (y - a.y) / (b.y - a.y);
  return { x: lerp(a.x, b.x, share), y, z: lerp(a.z, b.z, share) };
}
const pointOf = ({ x, y, z }: Readonly<Vec3>): Vec3 => ({ x, y, z });

/** Pés de quem tem as mãos a `rung` metros do pé da escada. */
function placeOn(ladder: Ladder, rung: number): Vec3 {
  const hands = handsAt(ladder, rung);
  return { x: hands.x + ladder.out.x * STANDOFF, y: hands.y + HANDS - EYE_HEIGHT, z: hands.z + ladder.out.z * STANDOFF };
}

/** Onde as mãos agarram, em metros do pé, ou `null` se a escada não está ao alcance. O corpo já está no espaço dela. */
function gripOf(ladder: Ladder, body: Body): number | null {
  const eye = { x: body.x, y: body.y + EYE_HEIGHT, z: body.z };
  if (body.grounded && Math.abs(body.y - ladder.landing.y) < 0.5) {
    // De cima, só com o olhar no topo: do convés, ela está atrás da borda.
    const { x, y, z } = ladder.top;
    const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z];
    const distance = Math.hypot(dx, dy, dz);
    const look = lookDirection(body.yaw, body.pitch);
    return distance <= GRAB_REACH + HANDS && dx * look.x + dy * look.y + dz * look.z >= Math.cos(AIM_ANGLE) * distance ? height(ladder) : null;
  }
  const rung = eye.y - ladder.foot.y;
  if (rung < -BELOW_FOOT || rung > height(ladder)) return null;
  const at = handsAt(ladder, clamp(rung, 0, height(ladder)));
  // Do lado de dentro da borda, ela não está ao alcance.
  const [dx, dz] = [eye.x - at.x, eye.z - at.z];
  return Math.hypot(dx, dz) <= GRAB_REACH && dx * ladder.out.x + dz * ladder.out.z > -PLAYER_RADIUS ? clamp(rung - HANDS, 0, height(ladder)) : null;
}

export interface Grip {
  readonly ladder: Ladder;
  readonly frame: Frame;
  readonly rung: number;
}

/** Escada ao alcance das mãos no instante `t`, com `from` o espaço do corpo: as dos lugares por perto e as do mundo. */
export function ladderInReach(body: Body, from: Frame, hosts: readonly Pick<Host, 'frame' | 'ladders'>[], world: readonly Ladder[], t: number): Grip | null {
  if (body.mode === 'ladder') return null;
  const search = (ladders: readonly Ladder[], frame: Frame): Grip | null => {
    if (ladders.length === 0) return null;
    const there = frame.id === body.frame ? body : changeFrame(body, from, frame, t);
    for (const ladder of ladders) {
      const rung = gripOf(ladder, there);
      if (rung !== null) return { ladder, frame, rung };
    }
    return null;
  };
  // Num navio, só as dele: a do vizinho está do outro lado da borda.
  if (from.id === 'world') {
    const found = search(world, from);
    if (found) return found;
  }
  for (const { ladders = [], frame } of hosts) {
    if (from.id !== 'world' && frame.id !== from.id) continue;
    const found = search(ladders, frame);
    if (found) return found;
  }
  return null;
}

/** Agarra a escada: o corpo passa ao espaço dela, e as mãos o puxam até o lugar. */
export const grab = (body: Body, from: Frame, { ladder, frame, rung }: Grip, t: number): Body => ({
  ...(frame.id === body.frame ? body : changeFrame(body, from, frame, t)),
  mode: 'ladder',
  ladder: ladder.id,
  rung,
  vx: 0,
  vy: 0,
  vz: 0,
  grounded: false,
});

/** Solta a escada, com um impulso para fora se for num salto. */
export const letGoLadder = (body: Body, { out }: Ladder, leap: boolean): Body => ({
  ...body,
  mode: 'air',
  ladder: null,
  vx: leap ? out.x * LEAP_OUT : 0,
  vy: leap ? LEAP_UP : 0,
  vz: leap ? out.z * LEAP_OUT : 0,
});

/** Sobe ou desce um passo. `arrived`: as mãos chegaram ao topo, e o corpo passa a borda. */
export function climb(body: Body, ladder: Ladder, moveY: number, burden: Burden = 'free'): { body: Body; arrived: boolean } {
  const speed = burden === 'cargo' ? CARGO_CLIMB_SPEED : CLIMB_SPEED;
  const rung = clamp(body.rung + moveY * speed * STEP_TIME, 0, height(ladder));
  const goal = placeOn(ladder, rung);
  const [dx, dy, dz] = [goal.x - body.x, goal.y - body.y, goal.z - body.z];
  const distance = Math.hypot(dx, dy, dz);
  const share = Math.min(1, (PULL_SPEED * STEP_TIME) / (distance || 1));
  const at = { x: body.x + dx * share, y: body.y + dy * share, z: body.z + dz * share };
  return { body: { ...body, ...at, rung }, arrived: moveY > 0 && share === 1 && rung === height(ladder) };
}

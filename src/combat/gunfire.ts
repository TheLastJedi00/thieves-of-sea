import { bodyDistance, LATE_HARM, type Blow, type Victim } from '../player/damage';
import { PLAYER_HEIGHT, PLAYER_RADIUS, type Vec3 } from '../player/nav';
import type { GroundHit, GroundHitFinder } from '../world/ground-hit';
import type { SoilKind } from '../world/soil';
import { BULLET_SPEED, GUNS, SWORD, type GunKind } from './arms';
import type { Source } from './projectiles';

/** As balas e os golpes das armas de mão, puro: por onde passam, onde param e a quem ferem. */

/** Quão perto do corpo uma bala ainda acerta, em metros. */
const GRAZE = 0.1;
/** Trechos em que se procura onde a bala para, em metros: num trecho curto, pisos e rampas são quase planos. */
const STRIDE = 0.75;

/** O que se encontra pelo caminho. */
export interface Scene {
  waterAt(x: number, z: number, t: number): number;
  /** O primeiro toque num navio, seja de quem for, num trecho andado de `since` a `t`. */
  shipAt(from: Vec3, to: Vec3, since: number, t: number): { readonly ship: string; readonly along: number } | null;
  readonly groundAt: GroundHitFinder;
}

export interface Bullet extends Source {
  readonly id: string;
  readonly gun: GunKind;
  readonly t: number;
  /** Os olhos de quem atirou, no mundo, e para onde: um vetor de 1 m. */
  readonly position: Vec3;
  readonly direction: Vec3;
}
/** O fim de uma bala. `air`: acabou o alcance. */
export interface Stop {
  readonly bullet: Bullet;
  readonly kind: 'water' | 'hull' | 'ground' | 'air';
  readonly distance: number;
  readonly position: Vec3;
  readonly t: number;
  readonly soil: SoilKind | null;
}

/** Um golpe. `position` e `direction` são as do navio em que se está, para andarem com ele. */
export interface Swing extends Source {
  readonly id: string;
  readonly t: number;
  /** O instante em que se sabe onde a lâmina está, e ela conta. */
  bladeAt(t: number): { readonly eye: Vec3; readonly look: Vec3 };
}
export interface Cut {
  readonly swing: Swing;
  readonly eye: Vec3;
  readonly look: Vec3;
}

export const pointOf = ({ position: p, direction: d }: Pick<Bullet, 'position' | 'direction'>, distance: number): Vec3 => ({ x: p.x + d.x * distance, y: p.y + d.y * distance, z: p.z + d.z * distance });

/** Onde a bala para entre `from` e `to` metros do disparo, ou `null`. */
export function stopBetween(bullet: Bullet, from: number, to: number, { waterAt, shipAt, groundAt }: Scene): Stop | null {
  const { reach } = GUNS[bullet.gun];
  const end = Math.min(to, reach);
  // Trechos contados do disparo: param no mesmo lugar em qualquer taxa de quadros.
  for (let k = Math.floor(from / STRIDE + 1e-9); k * STRIDE < end; k++) {
    const [near, far] = [Math.max(k * STRIDE, from), Math.min((k + 1) * STRIDE, end)];
    if (far <= near) continue;
    const [a, b] = [pointOf(bullet, near), pointOf(bullet, far)];
    const [since, t] = [bullet.t + near / BULLET_SPEED, bullet.t + far / BULLET_SPEED];
    const hits: { readonly kind: Stop['kind']; readonly along: number; readonly soil: SoilKind | null }[] = [];
    const ship = shipAt(a, b, since, t);
    if (ship) hits.push({ kind: 'hull', along: ship.along, soil: null });
    const ground: GroundHit | null = groundAt(a, b);
    if (ground) hits.push({ kind: 'ground', along: ground.along, soil: ground.soil });
    const [over, under] = [a.y - waterAt(a.x, a.z, since), b.y - waterAt(b.x, b.z, t)];
    if (under <= 0) hits.push({ kind: 'water', along: over <= 0 ? 0 : over / (over - under), soil: null });
    if (hits.length === 0) continue;
    const { kind, along, soil } = hits.reduce((first, hit) => (hit.along < first.along ? hit : first));
    const distance = near + (far - near) * along;
    return { bullet, kind, distance, position: pointOf(bullet, distance), t: bullet.t + distance / BULLET_SPEED, soil };
  }
  return to >= reach ? { bullet, kind: 'air', distance: reach, position: pointOf(bullet, reach), t: bullet.t + reach / BULLET_SPEED, soil: null } : null;
}

/** A que distância do disparo a bala entra num corpo em pé, entre `from` e `to`, ou `null`. Pelo trecho inteiro: nesta velocidade, pontos dele saltariam o corpo. */
export function entersBody(bullet: Pick<Bullet, 'position' | 'direction'>, from: number, to: number, feet: Readonly<Vec3>): number | null {
  const { position: p, direction: d } = bullet;
  const span = (at: number, pace: number, low: number, high: number): readonly [number, number] => {
    if (Math.abs(pace) < 1e-9) return at >= low && at <= high ? [-Infinity, Infinity] : [Infinity, -Infinity];
    const [a, b] = [(low - at) / pace, (high - at) / pace];
    return a < b ? [a, b] : [b, a];
  };
  const tall = span(p.y, d.y, feet.y - GRAZE, feet.y + PLAYER_HEIGHT + GRAZE);
  const [x, z] = [p.x - feet.x, p.z - feet.z];
  const [square, half, rest] = [d.x * d.x + d.z * d.z, x * d.x + z * d.z, x * x + z * z - (PLAYER_RADIUS + GRAZE) ** 2];
  let wide: readonly [number, number];
  if (square < 1e-9) wide = rest <= 0 ? [-Infinity, Infinity] : [Infinity, -Infinity];
  else {
    const root = half * half - square * rest;
    if (root < 0) return null;
    wide = [(-half - Math.sqrt(root)) / square, (-half + Math.sqrt(root)) / square];
  }
  const enter = Math.max(from, tall[0], wide[0]);
  return enter <= Math.min(to, tall[1], wide[1]) ? enter : null;
}

/** Se a lâmina chega a um corpo: pela distância e pelo arco, visto de cima. */
export function bladeReaches(eye: Vec3, look: Vec3, feet: Readonly<Vec3>): boolean {
  if (bodyDistance(eye, feet) > SWORD.reach) return false;
  const [x, z] = [feet.x - eye.x, feet.z - eye.z];
  const [away, flat] = [Math.hypot(x, z), Math.hypot(look.x, look.z)];
  // Corpo a corpo, ou olhando a prumo, não há lado.
  if (away <= PLAYER_RADIUS || flat < 1e-6) return true;
  // O corpo tem largura: basta a beira dele no arco.
  const off = Math.acos(Math.min(1, Math.max(-1, (x * look.x + z * look.z) / (away * flat))));
  return off <= SWORD.arc / 2 + Math.asin(PLAYER_RADIUS / away);
}

/** Se há parede, convés ou terreno entre a lâmina e o corpo. */
function isShielded(eye: Vec3, feet: Readonly<Vec3>, t: number, { shipAt, groundAt }: Scene): boolean {
  const to = { x: feet.x, y: Math.min(Math.max(eye.y, feet.y + 0.4), feet.y + PLAYER_HEIGHT - 0.2), z: feet.z };
  const parts = 4;
  const at = (k: number): Vec3 => ({ x: eye.x + ((to.x - eye.x) * k) / parts, y: eye.y + ((to.y - eye.y) * k) / parts, z: eye.z + ((to.z - eye.z) * k) / parts });
  for (let k = 0; k < parts; k++) if (shipAt(at(k), at(k + 1), t, t) || groundAt(at(k), at(k + 1))) return true;
  return false;
}
export const cutsInto = ({ eye, look }: Pick<Cut, 'eye' | 'look'>, feet: Readonly<Vec3>, t: number, scene: Scene): boolean => bladeReaches(eye, look, feet) && !isShielded(eye, feet, t, scene);

/** O que houve desde a última vez. */
export interface Exchange {
  readonly stops: readonly Stop[];
  readonly cuts: readonly Cut[];
  /** O que feriu a vítima. */
  readonly harms: readonly Blow[];
}

/** Tudo o que está no ar. */
export class Gunfire {
  private flying: readonly { readonly bullet: Bullet; readonly done: number; readonly hurt: boolean }[] = [];
  private swings: readonly Swing[] = [];

  fire(bullet: Bullet): void {
    this.flying = [...this.flying, { bullet, done: 0, hurt: false }];
  }

  swing(swing: Swing): void {
    this.swings = [...this.swings, swing];
  }

  /** Onde cada bala está em `t`. */
  at(t: number): { readonly bullet: Bullet; readonly position: Vec3 }[] {
    return this.flying.map(({ bullet }) => ({ bullet, position: pointOf(bullet, Math.max(t - bullet.t, 0) * BULLET_SPEED) }));
  }

  reset(): void {
    this.flying = [];
    this.swings = [];
  }

  /** Leva tudo a `t`. `victim`: quem pode se ferir nesta tela, e só ela conta. */
  advance(t: number, scene: Scene, victim: Victim | null): Exchange {
    const stops: Stop[] = [];
    const cuts: Cut[] = [];
    const harms: Blow[] = [];
    const foe = ({ crew }: Source): boolean => victim !== null && crew !== victim.crew;
    this.flying = this.flying.flatMap(({ bullet, done, hurt }) => {
      const to = Math.max((t - bullet.t) * BULLET_SPEED, done);
      const stop = stopBetween(bullet, done, to, scene);
      // Uma vez por pessoa: o corpo pode ficar entre dois quadros.
      if (!hurt && foe(bullet)) {
        const distance = entersBody(bullet, done, stop?.distance ?? to, victim!.feet);
        const at = bullet.t + (distance ?? 0) / BULLET_SPEED;
        hurt = distance !== null;
        if (distance !== null && at >= t - LATE_HARM) harms.push({ kind: 'bullet', gun: bullet.gun, distance, t: at, shot: bullet.id, by: bullet.by });
      }
      if (stop) stops.push(stop);
      return stop ? [] : [{ bullet, done: to, hurt }];
    });
    this.swings = this.swings.filter((swing) => {
      if (t < swing.t + SWORD.lag) return true;
      const cut = { swing, ...swing.bladeAt(t) };
      cuts.push(cut);
      // A lâmina e o corpo, os dois como estão agora: o navio sob eles não parou.
      if (foe(swing) && t <= swing.t + LATE_HARM && cutsInto(cut, victim!.feet, t, scene)) harms.push({ kind: 'blade', t, shot: swing.id, by: swing.by });
      return false;
    });
    return { stops, cuts, harms };
  }
}


import { bulletDamage, SWORD, type GunKind } from '../combat/arms';
import { flightAt, FLIGHT_STEP, type Shot } from '../combat/flight';
import type { Landing } from '../combat/projectiles';
import type { GroundHitFinder } from '../world/ground-hit';
import { PLAYER_HEIGHT, PLAYER_RADIUS, type Vec3 } from './nav';
import { EYE_HEIGHT, GRAVITY } from './player';

/** De que se fere, e por isso se morre. */
export type DamageCause = 'fall' | 'drown' | 'lava' | 'ball' | 'splinters' | 'bomb' | 'bullet' | 'blade';

/** Dano por segundo do que fere enquanto dura, e o do primeiro contato com a lava viva. */
export const DROWNING = 10;
export const LAVA_BURN = 25;
export const LAVA_TOUCH = 20;

/** Altura sem dano, em metros, e dano por metro além dela, no chão firme e na água funda. */
const FALL = { firm: { safe: 3.5, perMeter: 15 }, water: { safe: 10, perMeter: 10 } } as const;
/** Água que amortece a queda, em metros. */
const DEEP = 1.5;
const BALL = { damage: 70, reach: 0.6 } as const;
const SPLINTERS = { damage: 25, reach: 1.5 } as const;
/** Inteiro até `full` metros, e daí em linha reta a zero em `reach`. */
const BOMB = { damage: 80, full: 1, reach: 4 } as const;

/** O que atinge um corpo de uma vez. Distâncias em metros, até o corpo. */
export type Harm =
  /** `speed`: descida em relação ao que se tocou, em m/s. `depth`: água até o fundo. São os de `Contact`. */
  | { readonly kind: 'fall'; readonly surface: 'land' | 'splash'; readonly speed: number; readonly depth: number }
  | { readonly kind: 'ball'; readonly distance: number }
  | { readonly kind: 'splinters' | 'bomb'; readonly distance: number; readonly sheltered: boolean }
  /** `distance`: quanto a bala andou. */
  | { readonly kind: 'bullet'; readonly gun: GunKind; readonly distance: number }
  | { readonly kind: 'blade' };

/** Dano de um tiro num instante. `shot` impede que ele conte duas vezes. */
export type ShotHarm = Exclude<Harm, { kind: 'fall' }> & { readonly t: number; readonly shot: string };
/** O que atinge alguém, e quem o causou. */
export type Blow = ShotHarm & { readonly by: number | null };

/** Um tiro que a rede trouxe tarde ainda fere por onde já passou, mas não além disto, em segundos. */
export const LATE_HARM = 2;

/** Altura de que se cai para chegar a `speed`, em metros. */
export const fallHeight = (speed: number): number => speed ** 2 / (2 * GRAVITY);

/** O dano de um evento: a única fonte da tabela. */
export function damageFrom(harm: Harm): number {
  switch (harm.kind) {
    case 'fall': {
      // Com água por cima do chão, a batida foi na água.
      if (harm.surface === 'land' && harm.depth > 0) return 0;
      const { safe, perMeter } = harm.surface === 'splash' && harm.depth >= DEEP ? FALL.water : FALL.firm;
      return Math.max(0, fallHeight(harm.speed) - safe) * perMeter;
    }
    case 'ball':
      return harm.distance <= BALL.reach ? BALL.damage : 0;
    case 'splinters':
      return !harm.sheltered && harm.distance <= SPLINTERS.reach ? SPLINTERS.damage : 0;
    case 'bullet':
      return bulletDamage(harm.gun, harm.distance);
    case 'blade':
      return SWORD.damage;
    case 'bomb':
      return harm.sheltered ? 0 : BOMB.damage * Math.min(1, Math.max(0, (BOMB.reach - harm.distance) / (BOMB.reach - BOMB.full)));
  }
}

/** Cômodo de um navio, ou o céu aberto. */
export interface Shelter {
  readonly ship: string | null;
  readonly room: string | null;
}

/** Quem pode se ferir. */
export interface Victim {
  /** Navio da tripulação dele: os tiros dela não o ferem. */
  readonly crew: string;
  /** Pés, no mundo. */
  readonly feet: Readonly<Vec3>;
  /** Onde ele está. */
  readonly place: Shelter;
}

/** Distância de um ponto ao corpo em pé, em metros; zero dentro dele. */
export function bodyDistance(p: Readonly<Vec3>, feet: Readonly<Vec3>): number {
  const up = Math.max(0, feet.y - p.y, p.y - feet.y - PLAYER_HEIGHT);
  return Math.hypot(Math.max(0, Math.hypot(p.x - feet.x, p.z - feet.z) - PLAYER_RADIUS), up);
}

/**
 * Se a bala de outra tripulação passou pelo corpo entre `from` e `to`. Só vale o voo que já houve: quem chama passa,
 * em `to`, no máximo o instante do impacto.
 */
export function ballHarm(shot: Shot, crew: string | null, from: number, to: number, { crew: own, feet }: Victim): ShotHarm | null {
  if (shot.ammo !== 'ball' || crew === own) return null;
  // Em passos contados do disparo e partidos em quartos: a bala anda 1,2 m por passo.
  const step = FLIGHT_STEP / 4;
  const first = Math.max(0, Math.ceil((from - shot.t) / step - 1e-3));
  for (let k = first; shot.t + k * step <= to + 1e-6; k++) {
    const t = shot.t + k * step;
    const distance = bodyDistance(flightAt(shot, t), feet);
    if (distance <= BALL.reach) return { kind: 'ball', distance, t, shot: shot.id };
  }
  return null;
}

/** Trechos em que se procura o terreno entre a bomba e os olhos, e quanto ela fica acima do chão, em metros. */
const SIGHT_STEP = 0.25;
const SIGHT_LIFT = 0.3;

function behindGround(from: Readonly<Vec3>, { feet }: Victim, groundAt: GroundHitFinder): boolean {
  const start = { x: from.x, y: from.y + SIGHT_LIFT, z: from.z };
  const [dx, dy, dz] = [feet.x - start.x, feet.y + EYE_HEIGHT - start.y, feet.z - start.z];
  const parts = Math.ceil(Math.hypot(dx, dy, dz) / SIGHT_STEP);
  const at = (k: number): Vec3 => ({ x: start.x + (dx * k) / parts, y: start.y + (dy * k) / parts, z: start.z + (dz * k) / parts });
  for (let k = 0; k < parts; k++) if (groundAt(at(k), at(k + 1))) return true;
  return false;
}

/** Convés, parede e terreno protegem: só se atinge quem está no mesmo cômodo, ou a céu aberto como a explosão. */
function isSheltered(at: Readonly<Vec3>, place: Shelter, victim: Victim, groundAt: GroundHitFinder): boolean {
  const { ship, room } = victim.place;
  if (room !== place.room || (room !== null && ship !== place.ship)) return true;
  return room === null && behindGround(at, victim, groundAt);
}

/** Uma bomba que explode em `at`: num impacto, na mão ou dentro de um canhão. */
export function blastHarm(shot: string, t: number, at: Readonly<Vec3>, place: Shelter, victim: Victim, groundAt: GroundHitFinder): ShotHarm {
  const distance = bodyDistance(at, victim.feet);
  return { kind: 'bomb', distance, sheltered: distance < BOMB.reach && isSheltered(at, place, victim, groundAt), t, shot: `${shot}.bomb` };
}

/** O que o fim de um voo faz a quem está perto. `room`: cômodo do navio atingido em que ele acabou. */
export function landingHarms({ shot, impact, crew, thrown }: Omit<Landing, 'item' | 'from' | 'by'>, victim: Victim, room: string | null, groundAt: GroundHitFinder): ShotHarm[] {
  if (crew === victim.crew) return [];
  const { kind, position, t, explodes, ship } = impact;
  const place = { ship, room };
  const harms: ShotHarm[] = [];
  if (kind === 'hull' && !thrown) {
    const distance = bodyDistance(position, victim.feet);
    harms.push({ kind: 'splinters', distance, sheltered: distance <= SPLINTERS.reach && isSheltered(position, place, victim, groundAt), t, shot: `${shot.id}.splinters` });
  }
  if (explodes) harms.push(blastHarm(shot.id, t, position, place, victim, groundAt));
  return harms;
}

import type { Shot } from '../combat/flight';
import type { Landing } from '../combat/projectiles';
import type { Grounding } from '../controls/grounding';
import { VOYAGE_TICK } from '../controls/voyage';
import type { Vec3 } from '../player/nav';
import type { Slam, SlamShip } from '../sea/slam';
import type { HullPlan } from '../ships/hull-plan';
import { rigAround, yardsAt, type RigPart, type RigState, type RigTargets } from '../ships/rig-targets';
import { BLACK, BOMB_REACH, GROUND, RAM, STORM } from './balance';
import type { Blow, BlowSource, ShipDamage } from './damage';
import { reaches } from './ramming';
import { canPierce, freeSlots, sideOf, slotsAlong, slotsAround, isSolidAt, slotsHit, type DamagedHull } from './hull';

/**
 * De cada coisa que atinge um navio, o golpe que ela dá, ou `null`. Quem chama é o responsável por ele, com o dano de
 * agora: as vagas saem dele. A identidade é a mesma em qualquer cliente, e nenhum golpe conta duas vezes.
 */

/** O mastreamento do navio no instante do golpe. */
export interface Rigged {
  readonly targets: RigTargets;
  readonly state: RigState;
}

/** A identidade de um tiro: a sequência recomeça quando um lugar muda de dono, e o instante do disparo a distingue. */
export const shotKey = ({ id, t }: Pick<Shot, 'id' | 't'>): string => `${id}:${Math.round(t * 1000).toString(36)}`;

/** A identidade de um golpe do lugar ou do mar: a origem e o passo do relógio. `who` separa golpes do mesmo passo. */
export const blowKey = (source: BlowSource, tick: number, who = ''): string => `${source}:${who && `${who}:`}${tick.toString(36)}`;

/** O instante do último golpe de uma origem (e de `who`) que ainda se lembra, ou -Infinity. Só para as de `blowKey`. */
export function lastBlow({ recent }: Pick<ShipDamage, 'recent'>, source: BlowSource, who = ''): number {
  const start = `${source}:${who && `${who}:`}`;
  const ticks = recent.filter((id) => id.startsWith(start)).map((id) => parseInt(id.slice(id.lastIndexOf(':') + 1), 36));
  return Math.max(...ticks, -Infinity) * VOYAGE_TICK;
}

/**
 * Por quanto tempo a identidade de um golpe ainda serve, em segundos. A de um tiro, mais que os 12 s de espera de quem
 * assume o navio; a das outras origens, também mais que o descanso de cada uma.
 */
const REMEMBERED = { shot: 30, other: 60 } as const;
const isFresh = (id: string, t: number): boolean => {
  const stamp = parseInt(id.slice(id.lastIndexOf(':') + 1), 36);
  return /^(ground|ram|storm|black):/.test(id) ? stamp * VOYAGE_TICK >= t - REMEMBERED.other : stamp / 1000 >= t - REMEMBERED.shot;
};
/** As identidades que ainda podem voltar. Na rede, as outras só pesariam. */
export const forgetOld = (recent: readonly string[], t: number): readonly string[] => recent.filter((id) => isFresh(id, t));

const tickOf = (t: number): number => Math.round(t / VOYAGE_TICK);
const NOTHING = { holes: [], masts: [], yards: [], helm: false, side: 1 } as const;
const isBlow = ({ holes, masts, yards, helm }: Blow): boolean => helm || holes.length + masts.length + yards.length > 0;
const orNull = (blow: Blow): Blow | null => (isBlow(blow) ? blow : null);

/** O que as peças atingidas põem num golpe. */
const broken = (parts: readonly RigPart[]): Pick<Blow, 'masts' | 'yards' | 'helm'> => ({
  masts: parts.filter(({ part }) => part === 'mast').map(({ index }) => index),
  yards: parts.filter(({ part }) => part === 'yard').map(({ index }) => index),
  helm: parts.some(({ part }) => part === 'helm'),
});

/** Uma bomba que explode a bordo, em `point`: na mão, no canhão ou arremessada dentro do próprio navio. */
export function blastBlow(hull: DamagedHull, damage: ShipDamage, rig: Rigged, id: string, t: number, point: Readonly<Vec3>): Blow | null {
  const parts = rigAround(rig.targets, rig.state, point, BOMB_REACH);
  return orNull({ id, source: 'bomb', t, holes: slotsAround(hull, damage, point, BOMB_REACH).slice(0, 2), ...broken(parts), side: sideOf(-point.x) });
}

/** O fim de um voo num navio. O que se arremessa à mão só fura se explode. */
export function shotBlow(hull: DamagedHull, damage: ShipDamage, rig: Rigged, { shot, impact, thrown, from }: Pick<Landing, 'shot' | 'impact' | 'thrown' | 'from'>): Blow | null {
  const { strike, explodes, t } = impact;
  if (!strike || (thrown && !explodes)) return null;
  const { part, index, point, toward } = strike;
  const id = shotKey(shot);
  if (!explodes) return orNull({ ...NOTHING, id, source: 'ball', t, side: toward, ...(part === 'hull' ? { holes: slotsHit(hull, damage, point).slice(0, 1) } : broken([{ part, index }])) });
  if (strike.ship === from) return blastBlow(hull, damage, rig, id, t, point);
  const holes = part === 'hull' && canPierce(hull, point) ? slotsAround(hull, damage, point, Infinity, sideOf(point.x)).slice(0, 2) : [];
  return orNull({ id, source: 'bomb', t, holes, ...broken(rigAround(rig.targets, rig.state, point, BOMB_REACH)), side: toward });
}

/** Um choque com o fundo ou com um obstáculo. Aqui as pontas não são maciças: é quase sempre a proa que bate. */
export function groundBlow(hull: DamagedHull, damage: ShipDamage, { t, kind, point, normal, speed }: Grounding): Blow | null {
  if (kind === 'ship' || t - lastBlow(damage, 'ground') < GROUND.rest) return null;
  const count = GROUND[kind].filter((least) => speed >= least).length;
  // No eixo, o bordo de onde veio a pancada.
  const side = Math.abs(point.x) > 1e-6 ? sideOf(point.x) : sideOf(-normal.x);
  return orNull({ ...NOTHING, id: blowKey('ground', tickOf(t)), source: 'ground', t, holes: slotsAlong(hull, damage, side, true, point.z).slice(0, count) });
}

/** Um par de navios, na mesma ordem dos dois lados. */
export const pairOf = (a: string, b: string): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/**
 * A metade deste navio num choque com outro, o de planta `plan`. `me`: como este se chama. `truce`: o outro está em trégua, e
 * não causa dano; a deste, `strike` já conhece. Quem bate com uma ponta maciça leva um furo a menos.
 */
export function ramBlow(hull: DamagedHull, damage: ShipDamage, rig: Rigged, { t, kind, other, point, normal, jolt = 0, berth }: Grounding, me: string, plan: HullPlan, truce = false): Blow | null {
  if (kind !== 'ship' || !other || truce) return null;
  const pair = pairOf(me, other);
  // A folga desfaz o arredondamento do passo.
  if (t - lastBlow(damage, 'ram', pair) < RAM.rest - VOYAGE_TICK / 2) return null;
  const side = Math.abs(point.x) > 1e-3 ? sideOf(point.x) : sideOf(-normal.x);
  const count = Math.max(0, RAM.holes.filter((least) => jolt >= least).length - (isSolidAt(hull, point) ? 1 : 0));
  const breaks = jolt >= RAM.rig;
  const [mast] = rig.targets.masts
    .map(({ z }, index) => ({ index, away: Math.abs(z - point.z) }))
    .filter(({ away }) => breaks && away <= RAM.reach)
    .sort((a, b) => a.away - b.away);
  return orNull({
    ...NOTHING,
    id: blowKey('ram', tickOf(t), pair),
    source: 'ram',
    t,
    holes: slotsAlong(hull, damage, side, true, point.z).slice(0, count),
    masts: mast ? [mast.index] : [],
    yards: breaks && berth ? yardsAt(rig.targets, rig.state).filter(({ a, b }) => reaches({ plan, place: berth }, a, b)).map(({ index }) => index) : [],
    side: side > 0 ? -1 : 1,
  });
}

/** As batidas do casco num passo do relógio. `storm`: parte de Tempestade no clima do lugar (`weatherAt(...).mix.storm`). */
export function stormBlow(hull: DamagedHull, damage: ShipDamage, slams: readonly Slam[], points: SlamShip['points'], storm: number): Blow | null {
  if (storm < STORM.share || slams.length === 0) return null;
  const { strength, tick, point, seed } = slams.reduce((a, b) => (b.strength > a.strength ? b : a));
  const t = tick * VOYAGE_TICK;
  if (strength < STORM.strength || t - lastBlow(damage, 'storm') < STORM.rest || damage.holes.filter(({ source }) => source === 'storm').length >= STORM.holes) return null;
  const { x, z } = points[point];
  const side = Math.abs(x) > 1e-6 ? sideOf(x) : seed % 2 ? 1 : -1;
  return orNull({ ...NOTHING, id: blowKey('storm', tick), source: 'storm', t, holes: slotsAlong(hull, damage, side, false, z).slice(0, 1) });
}

const BLACK_TICKS = Math.round(BLACK.every / VOYAGE_TICK);

/**
 * O golpe das Águas Negras no passo `tick`, com o navio a `border` (`borderAt`) da linha, que ele cruzou no passo `crossed`.
 * O primeiro vem 5 s depois dela. Baixos primeiro, em bordos alternados.
 */
export function blackBlow(hull: DamagedHull, damage: ShipDamage, border: number, tick: number, crossed: number): Blow | null {
  if (border <= 0 || tick - Math.max(crossed, tickOf(lastBlow(damage, 'black'))) < BLACK_TICKS) return null;
  const turn = Math.floor(tick / BLACK_TICKS);
  const holes: number[] = [];
  for (let k = 0; k < (border >= BLACK.deep ? 2 : 1); k++) {
    const side = (turn + k) % 2 === 0 ? 1 : -1;
    const [next] = freeSlots(hull, damage)
      .filter(({ index }) => !holes.includes(index))
      .sort(({ slot: a }, { slot: b }) => Number(b.low) - Number(a.low) || Number(b.side === side) - Number(a.side === side) || Math.abs(a.position.z) - Math.abs(b.position.z));
    if (next) holes.push(next.index);
  }
  return orNull({ ...NOTHING, id: blowKey('black', tick), source: 'black', t: tick * VOYAGE_TICK, holes });
}

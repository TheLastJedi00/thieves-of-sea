import { sailAngle } from '../controls/sailing';
import type { Grounding } from '../controls/grounding';
import type { Wounds } from '../controls/ship-controls';
import { VOYAGE_TICK } from '../controls/voyage';
import { bail, intact, isSunk, strike, type Blow, type ShipDamage } from '../damage/damage';
import { pourBack } from '../damage/bucket';
import { endTruce, isArmed } from '../damage/homecoming';
import type { DamagedHull } from '../damage/hull';
import { isUnderway, jobOf, mendTogether, sameJob, type Mender } from '../damage/repair';
import { blackBlow, forgetOld, groundBlow, ramBlow, type Rigged } from '../damage/sources';
import { inTruce } from '../damage/truce';
import { woundsOf } from '../damage/wounds';
import type { Item } from '../items/items';
import type { ShipPlace } from '../sea/ship-motion';
import type { HullPlan } from '../ships/hull-plan';
import { borderAt } from '../world/border';
import { settled, type DamageReport, type Hands, type NodeRef, type Tally } from './schema';
import type { ShipLink } from './ship-link';
import { holdDamage } from './vacancy';

/** Um da tripulação: o que as mãos dele fazem, ou `null` se ele caiu da rede, e o que há nelas. */
export interface Crewman {
  readonly seat: number;
  readonly hands: Hands | null;
  readonly item: Item | null;
}

/** O golpe que algo dá no navio, com o dano e o mastreamento daquela hora, ou `null`. */
export type BlowOf = (hull: DamagedHull, damage: ShipDamage, rig: Rigged) => Blow | null;

/** Outro navio, para quem bate nele. */
export interface Rival {
  readonly plan: HullPlan;
  readonly damage: ShipDamage | null;
}

/** Por quanto tempo se guarda o que atingiu o navio, em segundos: o prazo da concessão. Quem o assume refaz o que o outro não gravou. */
const REPLAY_TIME = 12;
const NO_TALLY: Tally = { buckets: 0, planks: 0 };

/** Baldes em milésimos, como na rede. */
export const inBuckets = (count: number): number => Math.round(count * 1000) / 1000 + 0;

/**
 * O dano do navio da tripulação. Todos guardam o que viram atingi-lo; só o responsável o aplica, soma as mãos de todos e
 * grava. A identidade de cada golpe impede que o novo responsável conte de novo o que o antigo já contou.
 */
export class DamageKeeper {
  private hits: { readonly t: number; readonly blowOf: BlowOf; done: boolean }[] = [];
  /** Quem pregava até agora, na ordem em que vale. */
  private menders: readonly Mender[] = [];
  /** Quem já pregou a tábua que ainda tem na mão. */
  private readonly spent = new Set<number>();
  /** O passo em que o navio entrou nas Águas Negras. */
  private crossed: number | null = null;
  private fresh = false;
  private felt: { readonly damage: ShipDamage; readonly wounds: Wounds } | null = null;

  constructor(private readonly ship: ShipLink, private readonly node: NodeRef<DamageReport>, private readonly rival: (id: string) => Rival | null = () => null) {}

  /** Algo atingiu o navio em `t`. */
  hurt(t: number, blowOf: BlowOf): void {
    this.hits = [...this.hits.filter((hit) => hit.t >= t - REPLAY_TIME), { t, blowOf, done: false }];
  }

  /** O navio tocou o fundo, uma pedra ou outro navio. Este leva só a sua metade. */
  bump(shock: Grounding): void {
    const other = shock.other === undefined ? null : this.rival(shock.other);
    const truce = inTruce(other?.damage, shock.t);
    this.hurt(shock.t, (hull, damage, rig) => (shock.kind !== 'ship' ? groundBlow(hull, damage, shock) : other && ramBlow(hull, damage, rig, shock, String(this.ship.slot), other.plan, truce)));
  }

  /** O navio que tinha sumido em `vanishedAt` volta em `t`: o que bateu nele até sumir vale, e o resto do tempo, não. */
  wake(vanishedAt: number, t: number): DamageReport | null {
    const { ship, node } = this;
    const { hull } = ship.model;
    const report = ship.damage.value;
    const damage = this.suffer(report?.damage ?? intact(hull, vanishedAt));
    return report || damage.recent.length > 0 ? settled(node, { damage: holdDamage(damage, hull, vanishedAt, t), tally: report?.tally ?? {} }) : null;
  }

  /** O dano como a rota e as mãos o sentem. */
  get wounds(): Wounds | undefined {
    const damage = this.ship.hurt;
    if (!damage) return undefined;
    if (this.felt?.damage !== damage) this.felt = { damage, wounds: woundsOf(damage, this.ship.model.hull) };
    return this.felt!.wounds;
  }

  /** Este jogador assumiu o navio. */
  take(): void {
    this.fresh = true;
    this.crossed = null;
    this.menders = [];
    this.spent.clear();
    for (const hit of this.hits) hit.done = false;
  }

  tallyOf(seat: number): Tally {
    return this.ship.damage.value?.tally[seat] ?? NO_TALLY;
  }

  /** Leva o dano até `t`, com a rota já em `place`. O que gravar, ou `null` se nada mudou. */
  run(t: number, crew: readonly Crewman[], place: ShipPlace): DamageReport | null {
    const { ship } = this;
    const { hull } = ship.model;
    const before = ship.hurt;
    const tally: Record<string, Tally> = { ...ship.damage.value?.tally };
    const told = JSON.stringify(tally);
    let damage = before ?? intact(hull, t);
    if (isSunk(damage, hull, t)) return null;

    // Os consertos, até o instante em que cada tábua entrou.
    const menders = this.mendersOf(damage, crew);
    if (this.fresh) {
      // No tempo sem responsável, só andou o que ainda tem alguém a pregar. Quem começa agora não conta esse tempo.
      this.menders = menders.filter(({ job }) => isUnderway(damage, job));
      ({ damage } = mendTogether(damage, hull, [], this.menders, damage.water.since));
      this.fresh = false;
    }
    const mended = mendTogether(damage, hull, this.menders, menders, t);
    damage = mended.damage;
    for (const seat of mended.spent) {
      this.spent.add(seat);
      tally[seat] = { ...this.tallyOf(seat), planks: this.tallyOf(seat).planks + 1 };
    }
    this.menders = menders.filter(({ seat }) => !this.spent.has(seat));

    // O saldo de baldes de cada um, menos o que já se descontou.
    for (const { seat, hands } of crew) {
      const counted = tally[seat] ?? NO_TALLY;
      const taken = hands && hands.buckets !== null ? inBuckets(hands.buckets - counted.buckets) : 0;
      if (taken === 0) continue;
      damage = taken > 0 ? bail(damage, hull, taken, t) : pourBack(damage, hull, -taken, t);
      tally[seat] = { ...counted, buckets: inBuckets(hands!.buckets!) };
    }

    damage = this.suffer(damage);
    const black = this.roam(damage, hull, place, t);
    if (black) damage = strike(damage, black, hull);
    if (isArmed(ship.parts.gear.cannons, crew.map(({ item }) => item))) damage = endTruce(damage, hull, t);

    const same = before ? damage === before : damage.holes.length === 0 && damage.water.amount === 0 && damage.recent.length === 0;
    if (same && JSON.stringify(tally) === told) return null;
    return settled(this.node, { damage: { ...damage, recent: forgetOld(damage.recent, t) }, tally });
  }

  /** Os golpes que ainda não se aplicaram. */
  private suffer(damage: ShipDamage): ShipDamage {
    const { hull } = this.ship.model;
    for (const hit of this.hits) {
      if (hit.done) continue;
      hit.done = true;
      const blow = hit.blowOf(hull, damage, this.riggedAt(damage, hit.t));
      if (blow) damage = strike(damage, blow, hull);
    }
    return damage;
  }

  /** Quem prega de verdade: com uma tábua que ainda vale. Primeiro quem já pregava ali, depois pela ordem dos lugares. */
  private mendersOf(damage: ShipDamage, crew: readonly Crewman[]): Mender[] {
    const menders = crew.flatMap(({ seat, hands, item }): Mender[] => {
      if (item?.kind !== 'plank') {
        this.spent.delete(seat);
        return [];
      }
      const job = hands?.work && !this.spent.has(seat) ? jobOf(damage, hands.work) : null;
      return job ? [{ seat, job }] : [];
    });
    const first = ({ seat, job }: Mender): number => (this.menders.some((it) => it.seat === seat && sameJob(it.job, job)) ? 0 : 1);
    return menders.sort((a, b) => first(a) - first(b) || a.seat - b.seat);
  }

  private riggedAt(damage: ShipDamage, t: number): Rigged {
    const { parts: { controls }, model: { rig, masts } } = this.ship;
    return { targets: rig, state: { angle: (mast) => sailAngle(controls, masts, mast, t), isDown: (mast) => Boolean(damage.masts[mast].fell) } };
  }

  private roam(damage: ShipDamage, hull: DamagedHull, { x, z }: ShipPlace, t: number): Blow | null {
    const border = borderAt(x, z);
    const tick = Math.floor(t / VOYAGE_TICK);
    this.crossed = border > 0 ? (this.crossed ?? tick) : null;
    return this.crossed === null ? null : blackBlow(hull, damage, border, tick, this.crossed);
  }
}

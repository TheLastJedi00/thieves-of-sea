import type { Landing } from '../combat/projectiles';
import { sailAngle } from '../controls/sailing';
import { dip, pourBack } from '../damage/bucket';
import { bail, intact, isSunk, settle, strike, waterAt, type Blow, type ShipDamage } from '../damage/damage';
import { endTruce, renewed } from '../damage/homecoming';
import type { DamagedHull } from '../damage/hull';
import { mendTogether, type Job, type Mender } from '../damage/repair';
import { shotBlow } from '../damage/sources';
import type { ShipSlot } from '../net/position';
import { hullOf, type DamageSource } from './flooding';
import type { Vessel } from './vessel';

/** A quem os consertos deste jogador pedem. Sozinho, é `SoloDamage`; em rede, a sessão (spec 018, fase 8). */
export interface DamageDesk extends DamageSource {
  /** Diz a cada quadro o que ele prega no navio dele, ou `null`. Devolve se a tábua dele acaba de entrar. */
  work(job: Job | null, t: number): boolean;
  /** Enche um balde no porão dele: devolve quanto veio, de 0 a 1. */
  dip(t: number): number;
  /** A água de um balde, despejada a bordo, volta ao porão. */
  pourBack(water: number, t: number): void;
}

/** O lugar de quem está sozinho no trabalho dividido; os ajudantes do painel vêm depois. */
const SELF = 0;

/** O dano do navio de quem está sozinho e do de teste, só neste cliente: não vai ao banco. O painel de desenvolvimento o muda por aqui. */
export class SoloDamage implements DamageDesk {
  /** Pessoas de mentira que pregam o mesmo que o jogador, com tábuas próprias. */
  helpers = 0;
  private readonly damages = new Map<Vessel, ShipDamage>();
  private menders: readonly Mender[] = [];
  private blows = 0;

  /** `before` é chamado em `t`, antes de cada mudança no navio do jogador: o fogão grava o que já assou com a água de até ali. */
  constructor(
    private readonly own: Vessel,
    private readonly shipAt: (slot: ShipSlot) => Vessel | null,
    private readonly before: (t: number) => void = () => {},
  ) {}

  damageOf(slot: ShipSlot): ShipDamage | null {
    const ship = this.shipAt(slot);
    return (ship && this.damages.get(ship)) ?? null;
  }

  work(job: Job | null, t: number): boolean {
    const { own, helpers, menders } = this;
    const damage = this.damages.get(own);
    if (!damage || isSunk(damage, hullOf(own.config), t)) return false;
    this.menders = job ? Array.from({ length: 1 + helpers }, (_, seat) => ({ seat, job })) : [];
    const { damage: next, spent } = mendTogether(damage, hullOf(own.config), menders, this.menders, t);
    if (next !== damage) this.put(own, next, t);
    return spent.includes(SELF);
  }

  dip(t: number): number {
    const { own } = this;
    const damage = this.damages.get(own);
    if (!damage || isSunk(damage, hullOf(own.config), t)) return 0;
    const { damage: next, water } = dip(damage, hullOf(own.config), t);
    if (next !== damage) this.put(own, next, t);
    return water;
  }

  pourBack(water: number, t: number): void {
    this.change(this.own, t, (damage, hull) => pourBack(damage, hull, water, t));
  }

  /** Um golpe em `ship`, se ele quebra alguma coisa. A identidade é a dele, ou uma nova. */
  hurt(ship: Vessel, { id = `dev:${this.blows++}`, ...blow }: Partial<Blow>, t: number): void {
    this.change(ship, t, (damage, hull) => strike(damage, { source: 'ball', t, holes: [], masts: [], yards: [], helm: false, side: 1, ...blow, id }, hull));
  }

  /** O fim de um voo: a bala ou a bomba que acertou `ship`. */
  land(ship: Vessel, landing: Landing, t: number): void {
    const { data, controls, config } = ship;
    const state = { angle: (mast: number) => sailAngle(controls, data.masts, mast, landing.impact.t) };
    const hull = hullOf(config);
    const blow = shotBlow(hull, this.damages.get(ship) ?? intact(hull, t), { targets: data.rig, state }, landing);
    if (blow) this.hurt(ship, blow, t);
  }

  /** Conserta tudo sem tábuas: os furos, ou também o mastreamento e o timão. A água fica. */
  mendAll(ship: Vessel, what: 'holes' | 'rig' | 'all', t: number): void {
    this.change(ship, t, (damage, hull) => {
      const fresh = intact(hull, t);
      const holes = what === 'rig' ? {} : { holes: [], patched: [...new Set([...damage.patched, ...damage.holes.map(({ slot }) => slot)])] };
      const rig = what === 'holes' ? {} : { helm: fresh.helm, masts: damage.masts.map(({ fell }, i) => ({ ...fresh.masts[i], raisedAt: fell && t })) };
      return { ...settle(damage, hull, t), ...holes, ...rig };
    });
  }

  /** Deixa o porão com esta parte de água, de 0 a 1. */
  fill(ship: Vessel, level: number, t: number): void {
    this.change(ship, t, (damage, hull) => bail(damage, hull, waterAt(damage, hull, t) - level * hull.capacity, t));
  }

  /** O navio que naufragou volta inteiro e em trégua. */
  renew(ship: Vessel, t: number): void {
    const damage = this.damages.get(ship);
    if (damage) this.put(ship, renewed(damage, hullOf(ship.config), t), t);
  }

  /** A tripulação dele atirou: a trégua acaba. */
  endTruce(ship: Vessel, t: number): void {
    this.change(ship, t, (damage, hull) => endTruce(damage, hull, t));
  }

  private change(ship: Vessel, t: number, next: (damage: ShipDamage, hull: DamagedHull) => ShipDamage): void {
    const hull = hullOf(ship.config);
    const damage = this.damages.get(ship) ?? intact(hull, t);
    // O que afunda já não muda: o instante do naufrágio é um só.
    if (!isSunk(damage, hull, t)) this.put(ship, next(damage, hull), t);
  }

  private put(ship: Vessel, damage: ShipDamage, t: number): void {
    if (ship === this.own) this.before(t);
    this.damages.set(ship, damage);
  }
}

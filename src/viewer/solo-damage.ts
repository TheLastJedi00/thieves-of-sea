import type { Landing } from '../combat/projectiles';
import type { Grounding } from '../controls/grounding';
import { sailAngle } from '../controls/sailing';
import type { Wounds } from '../controls/ship-controls';
import { VOYAGE_TICK } from '../controls/voyage';
import { toShip } from '../combat/flight';
import { dip, pourBack } from '../damage/bucket';
import { bail, intact, isSunk, settle, strike, waterAt, type Blow, type ShipDamage } from '../damage/damage';
import { endTruce, renewed } from '../damage/homecoming';
import type { DamagedHull } from '../damage/hull';
import { mendTogether, type Job, type Mender } from '../damage/repair';
import { blackBlow, blastBlow, groundBlow, ramBlow, shotBlow, shotKey, stormBlow, type Rigged } from '../damage/sources';
import { inTruce } from '../damage/truce';
import { woundsOf } from '../damage/wounds';
import type { ShipSlot } from '../net/position';
import type { Slam, SlamShip } from '../sea/slam';
import type { ShipPlace } from '../sea/ship-motion';
import { borderAt } from '../world/border';
import type { Blast } from './battle';
import { hullOf } from '../ships/damage-model';
import type { DamageSource } from './flooding';
import type { Vessel } from './vessel';

/** A quem os consertos deste jogador pedem. Sozinho, é `SoloDamage`; em rede, `CrewDamage`. */
export interface DamageDesk extends DamageSource {
  /** Diz a cada quadro o que ele prega no navio dele, ou `null`. Devolve se a tábua que ele tem (`holding`) acaba de entrar. */
  work(job: Job | null, t: number, holding: boolean): boolean;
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
  /** O passo em que cada navio entrou nas Águas Negras. */
  private readonly crossed = new Map<Vessel, number>();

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
    this.suffer(ship, t, (hull, damage) => shotBlow(hull, damage, this.rigged(ship, landing.impact.t), landing));
  }

  /** Um choque de `ship` com o fundo, com uma pedra ou com o navio `other`. */
  bump(ship: Vessel, shock: Grounding, other: Vessel | null, t: number): void {
    this.suffer(ship, t, (hull, damage) =>
      shock.kind === 'ship'
        ? other && ramBlow(hull, damage, this.rigged(ship, shock.t), shock, String(ship.slot), other.data.profile.plan, inTruce(this.damageOf(other.slot), shock.t))
        : groundBlow(hull, damage, shock));
  }

  /** Uma bomba que explodiu na mão ou no canhão, em `ship`. */
  blast(ship: Vessel, { id, t: at, position }: Omit<Blast, 'ship'>, t: number): void {
    this.suffer(ship, t, (hull, damage) => blastBlow(hull, damage, this.rigged(ship, at), shotKey({ id, t: at }), at, toShip(ship.frame.poseAt(at), position)));
  }

  /** As batidas de `ship` nas ondas num passo do relógio. `storm`: a parte de Tempestade no lugar dele. */
  slam(ship: Vessel, slams: readonly Slam[], points: SlamShip['points'], storm: number, t: number): void {
    this.suffer(ship, t, (hull, damage) => stormBlow(hull, damage, slams, points, storm));
  }

  /** `ship` está em `place`: além da borda, as Águas Negras o furam. Chamar a cada quadro. */
  roam(ship: Vessel, { x, z }: Pick<ShipPlace, 'x' | 'z'>, t: number): void {
    const border = borderAt(x, z);
    if (border <= 0) return void this.crossed.delete(ship);
    const tick = Math.floor(t / VOYAGE_TICK);
    const crossed = this.crossed.get(ship) ?? tick;
    this.crossed.set(ship, crossed);
    this.suffer(ship, t, (hull, damage) => blackBlow(hull, damage, border, tick, crossed));
  }

  /** O dano de `ship`, como a rota e as mãos o sentem. */
  woundsOf(ship: Vessel): Wounds | undefined {
    const damage = this.damages.get(ship);
    return damage && woundsOf(damage, hullOf(ship.config));
  }

  /** O golpe que `blowOf` tira do dano de agora, se algum. */
  private suffer(ship: Vessel, t: number, blowOf: (hull: DamagedHull, damage: ShipDamage) => Blow | null): void {
    const hull = hullOf(ship.config);
    const blow = blowOf(hull, this.damages.get(ship) ?? intact(hull, t));
    if (blow) this.hurt(ship, blow, t);
  }

  private rigged({ data, controls, damage }: Vessel, t: number): Rigged {
    return { targets: data.rig, state: { angle: (mast) => sailAngle(controls, data.masts, mast, t), isDown: (mast) => Boolean(damage?.masts[mast].fell) } };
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

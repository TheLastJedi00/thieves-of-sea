import { Matrix4, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import type { CargoDesk } from '../cargo/desk';
import { dropPlace } from '../cargo/drop';
import { SalvageDesk } from '../cargo/salvage';
import { toShip } from '../combat/flight';
import type { Landing } from '../combat/projectiles';
import type { Job } from '../damage/repair';
import type { ShipDamage } from '../damage/damage';
import { blastBlow, shotBlow, shotKey, stormBlow } from '../damage/sources';
import type { Person } from '../crew/crew';
import type { ShipSlot } from '../net/position';
import type { Session, ShipState } from '../net/session';
import type { RippleUniforms } from '../ocean/bilge-water';
import type { Spray } from '../ocean/spray';
import { WORLD } from '../player/frames';
import { EYE_HEIGHT } from '../player/player';
import type { Slam, SlamShip } from '../sea/slam';
import type { Battle, Blast } from './battle';
import { bodyOf } from './berth';
import { BilgeGauge } from './bilge-gauge';
import type { Carrier } from './cargo-poses';
import type { Deckhand } from './deckhand';
import type { Fleet } from './fleet';
import { Flooding } from './flooding';
import { Freight } from './freight';
export { muster } from './muster';
import { Repairs, type RepairPort } from './repairs';
import type { Seafarer } from './seafarer';
import { Shipwreck, type WreckPort } from './shipwreck';
import type { DamageDesk } from './solo-damage';
import type { Vessel } from './vessel';

/** O que fere um navio. Sozinho, `SoloDamage` o aplica a todos; em rede, cada cliente só fala do navio dele. */
export interface Wounding extends DamageDesk {
  land(ship: Vessel, landing: Landing, t: number): void;
  blast(ship: Vessel, blast: Omit<Blast, 'ship'>, t: number): void;
  slam(ship: Vessel, slams: readonly Slam[], points: SlamShip['points'], storm: number, t: number): void;
}

/** O dano em rede: a sessão diz o de cada navio, e o que este cliente vê atingir o dele vai a ela. */
export class CrewDamage implements Wounding {
  private states: readonly ShipState[] = [];

  constructor(private readonly session: Session) {}

  /** Os navios, como a sessão os deu neste quadro. */
  update(states: readonly ShipState[]): void {
    this.states = states;
  }

  damageOf(slot: ShipSlot): ShipDamage | null {
    return this.states.find((ship) => ship.slot === slot)?.damage ?? null;
  }

  work(_job: Job | null, _t: number, holding: boolean): boolean {
    return this.session.damage.nailed(holding);
  }

  dip(t: number): number {
    return this.session.damage.dip(t);
  }

  pourBack(water: number): void {
    this.session.damage.pourBack(water);
  }

  land(ship: Vessel, landing: Landing): void {
    if (this.isOwn(ship)) this.session.damage.hurt(landing.impact.t, (hull, damage, rig) => shotBlow(hull, damage, rig, landing));
  }

  blast(ship: Vessel, { id, t, position }: Omit<Blast, 'ship'>): void {
    if (!this.isOwn(ship)) return;
    const point = toShip(ship.frame.poseAt(t), position);
    this.session.damage.hurt(t, (hull, damage, rig) => blastBlow(hull, damage, rig, shotKey({ id, t }), t, point));
  }

  slam(ship: Vessel, slams: readonly Slam[], points: SlamShip['points'], storm: number, t: number): void {
    if (this.isOwn(ship) && slams.length > 0) this.session.damage.hurt(t, (hull, damage) => stormBlow(hull, damage, slams, points, storm));
  }

  private isOwn({ slot }: Vessel): boolean {
    return slot === this.session.slot;
  }
}

/** O que esta parte do jogo precisa do resto. */
export interface AboardPort extends Pick<WreckPort, 'moved' | 'rank' | 'waterAt' | 'groundAt'> {
  readonly scene: Scene;
  readonly fleet: Fleet;
  readonly player: Seafarer;
  readonly deckhand: Deckhand;
  readonly battle: Battle;
  readonly spray: Spray;
  readonly ripples: RippleUniforms;
  /** Onde fica o indicador do porão. */
  readonly bars: HTMLElement;
  /** Os outros jogadores desenhados neste quadro. */
  people(): readonly Person[];
  announce(text: string, seconds?: number): void;
  now(): number;
}

/** O que só existe sozinho: o dano e o navio deste cliente, que ele mesmo muda. */
export interface AloneParts extends NonNullable<WreckPort['alone']> {
  rig: RepairPort['rig'];
}

/**
 * Dano, reparo, água, carga e naufrágio na tela e nas mãos deste jogador, sozinho ou em rede. Baixa-se depois de o navio
 * aparecer, ou na espera antes do mapa.
 */
export class Aboard {
  readonly freight: Freight;
  readonly flooding: Flooding;
  readonly repairs: Repairs;
  readonly shipwreck: Shipwreck;

  /** `voyage`: em rede, de onde saem os achados. Sozinho não há quem os compre. */
  constructor(private readonly port: AboardPort, readonly damage: Wounding, private readonly cargo: CargoDesk & Partial<Pick<Session['cargo'], 'tend'>>, private readonly alone: AloneParts | null, voyage: Pick<Session, 'map' | 'salvage'> | null = null) {
    const { scene, fleet, player, deckhand, battle, spray, ripples, bars, moved, rank, waterAt, groundAt, now } = port;
    const announce = (text: string, seconds?: number): void => port.announce(text, seconds);
    this.freight = new Freight(scene, voyage ? new SalvageDesk(cargo, voyage.salvage, voyage.map) : cargo, player, announce);
    this.freight.carrierOf = (seat) => this.carrierOf(Number(seat));
    this.flooding = new Flooding(damage, ripples);
    this.shipwreck = new Shipwreck({ player, deckhand, alone, freight: () => this.freight, moved, rank, waterAt, groundAt, announce });
    // Em rede, quem recolhe a vela sem mastro é o responsável.
    this.repairs = new Repairs(damage, deckhand, player, spray, { gauge: new BilgeGauge(bars), worldOf: fleet.worldOf, announce, rig: alone?.rig ?? (() => {}), jolt: (strength) => battle.jolt(strength, now()) });
  }

  prepare(renderer: WebGLRenderer, camera: PerspectiveCamera): Promise<unknown> {
    return this.freight.prepare(renderer, camera).catch(() => undefined);
  }

  /** O dano e a volta dos navios, antes de pôr cada um na água. `states`: os da sessão. */
  sync(states: readonly ShipState[], t: number): void {
    const { fleet } = this.port;
    if (this.damage instanceof CrewDamage) this.damage.update(states);
    if (this.alone) this.shipwreck.bringBack(fleet.own!, fleet.ships, t);
    this.flooding.sync(fleet.ships, t);
    this.cargo.tend?.((from, list) => {
      const ship = from.ship === null ? null : fleet.at(from.ship);
      if (from.ship !== null && !ship) return null;
      const body = bodyOf(from, ship?.frame.id ?? WORLD.id);
      return dropPlace(body, ship && body.mode === 'walk' ? ship.data.roomAt(body) : null, list, this.freight.around, t, true);
    });
  }

  /** O que atingiu cada navio neste quadro. */
  strike(ships: readonly Vessel[], blasts: readonly Blast[], t: number): void {
    const struck = (id: string | null) => ships.find(({ frame }) => frame.id === id);
    for (const landing of this.port.battle.landings) {
      const ship = struck(landing.impact.ship);
      if (ship) this.damage.land(ship, landing, t);
    }
    for (const blast of blasts) {
      const ship = struck(blast.ship);
      if (ship) this.damage.blast(ship, blast, t);
    }
  }

  dispose(): void {
    this.repairs.dispose();
    this.freight.dispose();
  }

  /** Um volume nos braços de outra pessoa. */
  private carrierOf(seat: number): Carrier | null {
    const person = this.port.people().find(({ mate }) => mate.seat === seat);
    const place = person?.mate.place;
    if (!person || !place) return null;
    const { fleet, player } = this.port;
    const ship = place.ship === null ? null : fleet.at(place.ship);
    const { posture } = place;
    const mode = posture === 'run' || posture === 'down' ? 'walk' : posture;
    const ladders = ship ? ship.data.ladders : player.fixtures.ladders;
    const away = ({ foot }: (typeof ladders)[number]): number => Math.hypot(foot.x - place.x, foot.z - place.z);
    const [ladder] = mode === 'ladder' ? [...ladders].sort((a, b) => away(a) - away(b)) : [];
    const { x, y, z } = person.feet;
    return { eye: { x, y: y + EYE_HEIGHT, z }, space: ship?.object.matrixWorld ?? new Matrix4(), ashore: ship === null, yaw: place.yaw, pitch: place.pitch, mode, out: ladder?.out ?? null };
  }
}

import type { Item } from '../items/items';
import type { Vec3 } from '../player/nav';
import { advanceFlight, flightAt, launch, type Flight, type Impact, type Shot, type World } from './flight';

/** Projéteis e itens arremessados no ar ao mesmo tempo. Passando disso, some o mais antigo. */
export const MAX_AIRBORNE = 16;

export interface Airborne {
  readonly flight: Flight;
  readonly item: Item;
  /** Navio de onde saiu. */
  readonly from: string;
  /** Arremessado à mão: para ao tocar o próprio navio. O tiro de canhão passa pela canhoneira dele. */
  readonly thrown: boolean;
}

export interface Landing extends Omit<Airborne, 'flight'> {
  readonly shot: Shot;
  readonly impact: Impact;
}

/** Tudo o que voa. */
export class Projectiles {
  private airborne: readonly Airborne[] = [];

  get count(): number {
    return this.airborne.length;
  }

  /** Os voos em curso. */
  get flights(): readonly Airborne[] {
    return this.airborne;
  }

  launch(shot: Shot, item: Item, from: string, thrown: boolean): void {
    this.airborne = [...this.airborne, { flight: launch(shot), item, from, thrown }].slice(-MAX_AIRBORNE);
  }

  reset(): void {
    this.airborne = [];
  }

  /** Leva os voos até `t` e devolve os que acabaram. */
  advance(t: number, world: (from: Pick<Airborne, 'from' | 'thrown'>) => World): Landing[] {
    if (this.airborne.length === 0) return [];
    const landed: Landing[] = [];
    this.airborne = this.airborne.flatMap((it) => {
      const { flight, impact } = advanceFlight(it.flight, t, world(it));
      if (!impact) return [{ ...it, flight }];
      landed.push({ shot: flight.shot, impact, item: it.item, from: it.from, thrown: it.thrown });
      return [];
    });
    return landed;
  }

  /** Onde cada um está em `t`. */
  at(t: number): { position: Vec3; age: number; item: Item; shot: Shot }[] {
    return this.airborne.map(({ flight: { shot }, item }) => ({ position: flightAt(shot, t), age: Math.max(t - shot.t, 0), item, shot }));
  }
}

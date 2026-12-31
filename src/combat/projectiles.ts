import type { Item } from '../items/items';
import type { Vec3 } from '../player/nav';
import { advanceFlight, flightAt, launch, type Flight, type Impact, type Shot, type World } from './flight';

/** O que cada um tem no ar ao mesmo tempo. Passando disso, some o mais antigo dele: o mesmo em todo cliente, veja ele os outros ou não. */
export const MAX_AIRBORNE = 16;

/** De quem é o que voa: a tripulação dele não se fere. `null` se não se sabe. */
export interface Source {
  /** O navio da tripulação, esteja ele onde estiver. */
  readonly crew: string | null;
  /** Lugar de quem atirou. */
  readonly by: number | null;
}

/** Quem o publicou: a identidade de um tiro é a dele e uma sequência. */
const publisher = ({ id }: Shot): string => id.slice(0, id.lastIndexOf('-'));

export interface Airborne extends Source {
  readonly flight: Flight;
  readonly item: Item;
  /** Navio ou mundo de onde saiu. */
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

  launch(shot: Shot, item: Item, { from, crew, by, thrown }: Omit<Airborne, 'flight' | 'item'>): void {
    const own = this.airborne.filter(({ flight }) => publisher(flight.shot) === publisher(shot));
    const kept = own.length < MAX_AIRBORNE ? this.airborne : this.airborne.filter((it) => it !== own[0]);
    this.airborne = [...kept, { flight: launch(shot), item, from, crew, by, thrown }];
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
      const { flight: _, ...rest } = it;
      landed.push({ ...rest, shot: flight.shot, impact });
      return [];
    });
    return landed;
  }

  /** Onde cada um está em `t`. */
  at(t: number): { position: Vec3; age: number; item: Item; shot: Shot }[] {
    return this.airborne.map(({ flight: { shot }, item }) => ({ position: flightAt(shot, t), age: Math.max(t - shot.t, 0), item, shot }));
  }
}

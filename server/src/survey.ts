import { mapNodes, ROOT, type Berth, type Crew, type CrewMember, type MapSlots, type Presences, type ShipInfo } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import type { Bank } from './bank';

/** Quem é capitão perde o posto depois de tanto tempo fora. */
const CAPTAIN_TIME = 30_000;

/** Um navio reservado ou no mar. */
export interface Mooring {
  readonly map: string;
  readonly slot: ShipSlot;
  readonly berth: Berth;
  /** Falso enquanto o navio não foi gravado no mapa. */
  readonly launched: boolean;
}

const entriesOf = (raw: unknown): [string, unknown][] => (typeof raw === 'object' && raw !== null ? Object.entries(raw) : []);
const readEach = <T>(raw: unknown, read: (value: unknown, key: string) => T | null): Map<string, T> =>
  new Map(entriesOf(raw).flatMap(([key, value]) => {
    const got = read(value, key);
    return got === null ? [] : [[key, got] as const];
  }));
/** Última saída de cada lugar de um cais ou de um mapa. */
type Exits = ReadonlyMap<string, number>;
const readExits = (raw: unknown): Exits => readEach(raw, (value) => ROOT.leftAt('x', 0).read(value));

const readPlaces = (raw: unknown): Map<string, Presences> => readEach(raw, (value, place) => mapNodes(place).presences.read(value));
/** Conexões em uso, pelas presenças: cada uma se registra ao entrar no cais ou no mapa. */
const countOf = (places: ReadonlyMap<string, Presences>): number =>
  [...places.values()].flatMap((seats) => [...seats.values()]).reduce((sum, connections) => sum + Object.keys(connections).length, 0);
export const connectionsIn = (on: unknown): number => countOf(readPlaces(on));

/** O banco como estava no começo de um pedido: tripulações, vagas e quem está presente. */
export class Survey {
  readonly moorings: readonly Mooring[];

  private constructor(
    /** Presenças de cada cais e de cada mapa. */
    readonly places: ReadonlyMap<string, Presences>,
    readonly docks: ReadonlyMap<string, Exits>,
    readonly crews: ReadonlyMap<string, Crew>,
    readonly slots: Readonly<Record<string, MapSlots>>,
    private readonly fleets: ReadonlyMap<string, { readonly ships: ReadonlyMap<string, ShipInfo>; readonly exits: Exits }>,
  ) {
    this.moorings = Object.entries(slots).flatMap(([map, { ships }]) =>
      Object.entries(ships).map(([slot, berth]) => ({ map, slot: Number(slot) as ShipSlot, berth, launched: fleets.get(map)?.ships.get(slot)?.crew === berth.crew })));
  }

  /**
   * A ordem importa. Quem chega aparece nas vagas, depois na tripulação e por fim nas presenças, e quem sai apaga a
   * presença e grava a hora: lendo as presenças antes de tudo, o que elas dizem já está no que se lê em seguida.
   */
  static async take(bank: Bank): Promise<Survey> {
    const on = await bank.get('on');
    const [off, all] = await Promise.all([bank.get('off'), bank.get('t')]);
    const crews = readEach(all, (raw, id) => ROOT.crew(id).read(raw));
    const slots = (await bank.read(ROOT.slots)) ?? {};
    const fleets = await Promise.all(Object.keys(slots).map(async (map) => {
      const { root, ship } = mapNodes(map);
      const [ships, exits] = await Promise.all([bank.get(`${root}/b`), bank.get(`${root}/off`)]);
      return [map, { ships: readEach(ships, (raw, slot) => ship(Number(slot) as ShipSlot).read(raw)), exits: readExits(exits) }] as const;
    }));
    return new Survey(readPlaces(on), readEach(off, readExits), crews, slots, new Map(fleets));
  }

  get connections(): number {
    return countOf(this.places);
  }

  /** Quantos jogadores estão num mapa. */
  peopleIn(map: string): number {
    return this.places.get(map)?.size ?? 0;
  }

  /** O navio de uma tripulação, se está mesmo no mar. */
  shipOf(crew: string): Mooring | null {
    return this.moorings.find(({ berth, launched }) => launched && berth.crew === crew) ?? null;
  }

  /** Desde quando ninguém está num navio, ou `null` se há alguém. */
  emptySince({ map, berth }: Mooring): number | null {
    if (berth.seats.some((seat) => this.places.get(map)?.has(seat))) return null;
    const joined = Object.values(this.crews.get(berth.crew)?.members ?? {}).map(({ joinedAt }) => joinedAt);
    return Math.max(berth.reservedAt, ...joined, ...berth.seats.map((seat) => this.fleets.get(map)?.exits.get(String(seat)) ?? 0));
  }

  /** Desde quando um tripulante está fora, no cais e no mar, ou `null` se está presente. */
  awaySince(crew: string, { place, joinedAt }: CrewMember): number | null {
    const ship = this.shipOf(crew);
    const seat = ship?.berth.seats[place];
    if (this.places.get(crew)?.has(place) || (ship && seat !== undefined && this.places.get(ship.map)?.has(seat))) return null;
    return Math.max(joinedAt, this.docks.get(crew)?.get(String(place)) ?? 0, ship ? (this.fleets.get(ship.map)?.exits.get(String(seat)) ?? 0) : 0);
  }

  /** Quem manda: o capitão, ou, se ele sumiu, o mais antigo dos presentes. Quem pede conta como presente. */
  captainOf(id: string, crew: Pick<Crew, 'captain' | 'members'>, caller: string, now: number): string {
    const captain = crew.members[crew.captain];
    const away = captain && this.awaySince(id, captain);
    if (captain && (crew.captain === caller || away === null || now < away + CAPTAIN_TIME)) return crew.captain;
    const seniors = Object.entries(crew.members).sort(([, a], [, b]) => a.joinedAt - b.joinedAt || a.place - b.place);
    const present = seniors.find(([uid, member]) => uid === caller || this.awaySince(id, member) === null);
    return (present ?? seniors[0])?.[0] ?? crew.captain;
  }
}

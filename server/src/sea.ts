import { randomInt } from 'node:crypto';
import { CREW_SIZE, mapNodes, MAX_MAPS, MAX_PLAYERS, MAX_SHIPS, ROOT, SHIP_SLOTS, type Berth, type Crew, type MapSlots, type ShipId } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import type { Changes } from '../../src/net/transport';
import type { Bank } from './bank';
import { BARE, type Purse } from './purse';
import { Refusal } from './errors';
import { randomId } from './random';
import { Survey, type Mooring } from './survey';

/** Prazos, em milissegundos: lugar guardado de quem saiu, e reserva cujo navio nunca chegou ao mapa. */
export const SEAT_TIME = 10 * 60_000;
const RESERVATION_TIME = 2 * 60_000;
/** Contagens de pedidos que já não servem, e quantas se apagam por vez. */
const QUOTA_AGE = 60 * 60_000;
const QUOTA_BATCH = 50;

const MAP_ID_LENGTH = 6;
const SEEDS = 2 ** 32;

/** Tudo o que um lugar de jogador deixa num mapa. */
export function seatNodes(map: string, seat: number): string[] {
  const m = mapNodes(map);
  return [m.position(seat, () => 0), m.whereabouts(seat), m.hands(seat), m.item(seat), m.vitals(seat), m.leftAt(seat)].map(({ path }) => path).concat(m.shots(seat), `${m.presences.path}/${seat}`);
}
/** Tudo o que um navio deixa num mapa, fora quem estava nele. */
export function shipNodes(map: string, slot: ShipSlot): string[] {
  const m = mapNodes(map);
  return [m.lease(slot).path, m.voyage(slot).path, `${m.root}/c/${slot}`, `${m.root}/e/${slot}`, m.damage(slot).path, m.quests(slot).path];
}
export const wiped = (paths: readonly string[]): Changes => Object.fromEntries(paths.map((path) => [path, null]));

/** O mapa e as vagas: o que a API põe e tira deles. */
export class Sea {
  constructor(private readonly bank: Bank, private readonly now: () => number, private readonly purse: Pick<Purse, 'looksOf'>) {}

  /** O banco agora, depois de apagar o que venceu. Não há tarefa agendada: cada pedido de tripulação limpa. */
  async survey(): Promise<Survey> {
    const survey = await Survey.take(this.bank);
    const [tidied] = await Promise.all([this.sweep(survey), this.forgetQuotas()]);
    return tidied ? Survey.take(this.bank) : survey;
  }

  /**
   * Reserva a lotação inteira num mapa, com ETag em `slots`: dois pedidos nunca levam o mesmo lugar. Entre os mapas da
   * versão com espaço, o de mais gente, e no empate o mais antigo; sem nenhum, um novo. Quem já tem a reserva a mantém.
   */
  async reserve(crew: string, ship: ShipId, version: number, survey: Survey): Promise<Pick<Mooring, 'map' | 'slot' | 'berth'>> {
    const { farthestHarbor, placesOf } = await import('./harbors');
    const size = CREW_SIZE[ship];
    let found: Pick<Mooring, 'map' | 'slot' | 'berth'> | null = null;
    await this.bank.transact(ROOT.slots, async (slots) => {
      found = null;
      const maps: Record<string, MapSlots> = { ...slots };
      for (const [map, it] of Object.entries(maps)) {
        for (const [slot, berth] of Object.entries(it.ships)) {
          if (berth.crew !== crew) continue;
          if (berth.ship === ship && it.version === version) {
            found = { map, slot: Number(slot) as ShipSlot, berth };
            return undefined;
          }
          // Zarpar falhou no meio, e o navio ou a versão mudaram.
          const { [slot]: _, ...ships } = it.ships;
          maps[map] = { ...it, ships };
        }
      }
      const now = this.now();
      const freeSeats = ({ ships }: MapSlots): number[] => {
        const taken = Object.values(ships).flatMap(({ seats }) => seats);
        return Array.from({ length: MAX_PLAYERS }, (_, seat) => seat).filter((seat) => !taken.includes(seat));
      };
      const open = Object.entries(maps)
        .filter(([, it]) => it.version === version && Object.keys(it.ships).length < MAX_SHIPS && freeSeats(it).length >= size)
        .sort(([a, one], [b, two]) => survey.peopleIn(b) - survey.peopleIn(a) || one.createdAt - two.createdAt);
      if (open.length === 0 && Object.keys(maps).length >= MAX_MAPS) throw new Refusal('sea-full');
      const [map, it]: [string, MapSlots] = open[0] ?? [randomId(MAP_ID_LENGTH), { version, createdAt: now, ships: {} }];
      const slot = SHIP_SLOTS.find((free) => !it.ships[free])!;
      const voyages = Object.keys(it.ships).length > 0 ? await this.bank.get(`${mapNodes(map).root}/r`) : null;
      const berth: Berth = { crew, ship, seats: freeSeats(it).slice(0, size), harbor: farthestHarbor(placesOf(map, it, voyages, now), randomInt(1000) / 1000), reservedAt: now };
      found = { map, slot, berth };
      return { ...maps, [map]: { ...it, ships: { ...it.ships, [slot]: berth } } };
    });
    return found!;
  }

  /** Grava no mapa o navio reservado, novo e parado no posto, com a tripulação nos lugares dele. Ele veste a aparência de quem zarpa. */
  async launch({ map, slot, berth }: Pick<Mooring, 'map' | 'slot' | 'berth'>, { members }: Crew, captain: string, version: number): Promise<void> {
    const { bank } = this;
    const { voyageFrom } = await import('./harbors');
    const m = mapNodes(map);
    const now = this.now();
    // Dois navios podem chegar juntos a um mapa novo: a semente é a do primeiro.
    await bank.transact(m.info, (info) => (info ? undefined : { version, seed: randomInt(SEEDS), createdAt: now }));
    const aboard = Object.keys(members);
    const [seated, looks] = await Promise.all([bank.read(m.players), this.purse.looksOf(aboard)]);
    const players = seated ?? {};
    const livery = looks[aboard.indexOf(captain)]?.livery;
    await bank.patch({
      // O que sobrou de quem usou esta vaga e estes lugares antes.
      ...wiped(Object.entries(players).filter(([, it]) => it.ship === slot || berth.seats.includes(it.seat)).map(([uid]) => m.player(uid).path)),
      ...wiped(shipNodes(map, slot)),
      ...wiped(berth.seats.flatMap((seat) => seatNodes(map, seat))),
      ...Object.fromEntries(Object.entries(members).map(([uid, { nickname, place, joinedAt }], i) => [m.player(uid).path, m.player(uid).write({ ship: slot, seat: berth.seats[place], nickname, joinedAt, outfit: looks[i].outfit || undefined })])),
      [m.voyage(slot).path]: voyageFrom(berth.harbor, now),
      [m.ship(slot).path]: m.ship(slot).write({ ship: berth.ship, crew: berth.crew, harbor: berth.harbor, livery: livery === BARE ? undefined : livery }),
    });
  }

  /**
   * Tira um navio do mapa e devolve a tripulação ao cais. Quem apaga o nó do navio é quem limpa o resto, e a vaga só
   * se libera no fim: dois pedidos ao mesmo tempo não apagam o navio que vier depois.
   */
  async recall({ map, slot, berth }: Pick<Mooring, 'map' | 'slot' | 'berth'>): Promise<void> {
    const { bank } = this;
    const m = mapNodes(map);
    const { changed } = await bank.transact(m.ship(slot), (ship) => (ship?.crew === berth.crew ? null : undefined));
    if (!changed) return;
    const [players, crew, cargo] = await Promise.all([bank.read(m.players), bank.read(ROOT.crew(berth.crew)), this.unload({ map, slot, berth })]);
    const now = this.now();
    await bank.patch({
      ...wiped(Object.entries(players ?? {}).filter(([, { ship }]) => ship === slot).map(([uid]) => m.player(uid).path)),
      ...wiped(shipNodes(map, slot)),
      ...wiped(berth.seats.flatMap((seat) => seatNodes(map, seat))),
      ...cargo,
      // No cais, o tempo sem ninguém conta de agora.
      ...Object.fromEntries(Object.values(crew?.members ?? {}).map(({ place }) => [ROOT.leftAt(berth.crew, place).path, now])),
    });
    await this.release(map, slot, berth.crew);
    await this.bringHome(berth.crew, { map, slot });
  }

  /** A carga de um navio que sai do mapa, e a das mãos de quem estava nele, fica a boiar onde ele estava. */
  private async unload({ map, slot, berth }: Pick<Mooring, 'map' | 'slot' | 'berth'>): Promise<Changes> {
    const { bank } = this;
    const m = mapNodes(map);
    const cargo = m.cargoes.read(await bank.get(m.cargoes.path));
    if (cargo.length === 0) return {};
    const [voyage, { spillFrom }] = await Promise.all([bank.read(m.voyage(slot)), import('./harbors')]);
    if (!voyage) return {};
    const after = spillFrom(cargo, slot, berth.seats, voyage, this.now());
    return Object.fromEntries(after.filter((it) => !cargo.includes(it)).map((it) => [m.cargo(it.id).path, m.cargo(it.id).write(it)]));
  }

  /** Libera uma vaga. O mapa que fica sem navios some. */
  async release(map: string, slot: ShipSlot, crew: string): Promise<void> {
    const { changed, value } = await this.bank.transact(ROOT.slots, (slots) => {
      const it = slots?.[map];
      if (!slots || it?.ships[slot]?.crew !== crew) return undefined;
      const { [String(slot)]: _, ...ships } = it.ships;
      const { [map]: __, ...others } = slots;
      return Object.keys(ships).length > 0 ? { ...slots, [map]: { ...it, ships } satisfies MapSlots } : others;
    });
    if (changed && !value?.[map]) await this.bank.patch({ [mapNodes(map).root]: null, [mapNodes(map).presences.path]: null });
  }

  /** Apaga uma tripulação e tudo o que é dela no cais. */
  async disband(id: string, code: string): Promise<void> {
    await this.bank.patch({ [ROOT.code(code).path]: null, [`on/${id}`]: null, [`off/${id}`]: null });
  }

  /** A tripulação já não navega em `from`. */
  private async bringHome(id: string, from: NonNullable<Crew['sailing']>): Promise<void> {
    await this.bank.transact(ROOT.crew(id), (crew) => (crew?.sailing?.map === from.map && crew.sailing.slot === from.slot ? { ...crew, sailing: null } : undefined));
  }

  /** Verdadeiro se algo mudou. */
  private async sweep(survey: Survey): Promise<boolean> {
    const now = this.now();
    const jobs: (() => Promise<void>)[] = [];
    for (const mooring of survey.moorings) {
      const { map, slot, berth, launched } = mooring;
      if (!launched) {
        if (now >= berth.reservedAt + RESERVATION_TIME) jobs.push(() => this.release(map, slot, berth.crew));
        continue;
      }
      const since = survey.emptySince(mooring);
      if (since !== null && now >= since + SEAT_TIME) jobs.push(() => this.recall(mooring));
    }
    for (const [id, crew] of survey.crews) {
      if (survey.shipOf(id)) continue;
      const { sailing } = crew;
      // Uma volta ao cais que parou no meio.
      if (sailing) {
        jobs.push(() => this.bringHome(id, sailing));
        continue;
      }
      const away = Object.values(crew.members).map((member) => survey.awaySince(id, member));
      if (away.includes(null) || now < Math.max(crew.createdAt, ...(away as number[])) + SEAT_TIME) continue;
      jobs.push(async () => {
        const members = JSON.stringify(crew.members);
        const { changed } = await this.bank.transact(ROOT.crew(id), (it) => (it && !it.sailing && JSON.stringify(it.members) === members ? null : undefined));
        if (changed) await this.disband(id, crew.code);
      });
    }
    const orphans = [...survey.places.keys()].filter((place) => !survey.crews.has(place) && !survey.slots[place]);
    if (orphans.length > 0) jobs.push(() => this.bank.patch(wiped(orphans.map((place) => `on/${place}`))));
    // Um depois do outro: quase todos mexem nas vagas.
    for (const job of jobs) await job();
    return jobs.length > 0;
  }

  private async forgetQuotas(): Promise<void> {
    const old = (await this.bank.get('limits', `orderBy="at"&endAt=${this.now() - QUOTA_AGE}&limitToFirst=${QUOTA_BATCH}`)) as object | null;
    await this.bank.patch(wiped(Object.keys(old ?? {}).map((uid) => ROOT.quota(uid).path)));
  }
}

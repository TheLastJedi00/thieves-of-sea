import { createHash } from 'node:crypto';
import type { CrewReply } from '../../src/net/api';
import { CODE_ALPHABET, CODE_PATTERN, CREW_SIZE, mapNodes, ROOT, type Crew, type CrewMember, type ShipId } from '../../src/net/schema';
import type { Changes } from '../../src/net/transport';
import type { Bank } from './bank';
import { Refusal } from './errors';
import { checkRoom, type Meter } from './limits';
import type { Profiles } from './profiles';
import type { Purse } from './purse';
import { LETTERS, randomId, randomText } from './random';
import { SEAT_TIME, seatNodes, wiped, type Sea } from './sea';
import type { Mooring, Survey } from './survey';

const CREW_ID_LENGTH = 12;
const CODE_LENGTH = 6;
/** Sai da conta: dois pedidos iguais de criar chegam à mesma tripulação. */
const ownCrewId = (uid: string): string => Array.from(createHash('sha256').update(uid).digest().subarray(0, CREW_ID_LENGTH), (byte) => LETTERS[byte % LETTERS.length]).join('');

export const isShipId = (value: unknown): value is ShipId => typeof value === 'string' && Object.hasOwn(CREW_SIZE, value);

/** Quem pede, a tripulação do código e o banco como estava. */
export interface Call {
  readonly uid: string;
  readonly id: string;
  readonly crew: Crew;
  readonly survey: Survey;
}

/** As tripulações: criar, entrar, trocar de navio, voltar ao cais e sair. */
export class Crews {
  constructor(
    private readonly bank: Bank,
    private readonly sea: Sea,
    private readonly profiles: Pick<Profiles, 'nicknameOf' | 'sailed'>,
    private readonly meter: Meter,
    private readonly now: () => number,
    private readonly purse: Pick<Purse, 'looksOf'>,
  ) {}

  async create(uid: string, ship: unknown): Promise<CrewReply> {
    if (!isShipId(ship)) throw new Refusal('invalid');
    const survey = await this.sea.survey();
    const nickname = await this.profiles.nicknameOf(uid);
    const own = [...survey.crews].find(([id, crew]) => crew.members[uid] && crew.captain === uid && !survey.shipOf(id));
    if (own) {
      const [id] = own;
      // Pediu de novo: é a mesma tripulação, com o navio de agora se ela couber nele.
      const crew = await this.change(id, (it) => (it.members[uid] ? (Object.keys(it.members).length <= CREW_SIZE[ship] ? this.fit(it, ship) : it) : null));
      if (crew) return this.reply(uid, id, await this.claimCode(id, crew));
    }
    checkRoom(survey.connections, 'create');
    await this.quit(uid, survey);
    const now = this.now();
    const fresh = (): Crew => ({ code: randomText(CODE_ALPHABET, CODE_LENGTH), ship, captain: uid, createdAt: now, members: { [uid]: { nickname, place: 0, joinedAt: now } }, sailing: null });
    for (const id of [ownCrewId(uid), randomId(CREW_ID_LENGTH)]) {
      const { value } = await this.bank.transact(ROOT.crew(id), (it) => (it ? undefined : fresh()));
      if (value?.members[uid]) return this.reply(uid, id, await this.claimCode(id, value));
    }
    throw new Refusal('busy', 1);
  }

  /** Entra, ou volta para o lugar guardado. */
  async join(uid: string, code: unknown, version: number): Promise<CrewReply> {
    const call = await this.find(uid, code);
    const { id, survey } = call;
    let found = call.crew;
    const ship = survey.shipOf(id);
    const older = ship ? survey.slots[ship.map].version : version;
    if (ship && older !== version) {
      // Um mapa não muda de versão. Quem já tem a nova leva o navio vazio ao cais, e dali se zarpa num mapa novo; com
      // alguém ainda a jogar nele, espera.
      if (older > version || survey.emptySince(ship) === null) throw new Refusal('outdated');
      await this.sea.recall(ship);
      found = (await this.bank.read(ROOT.crew(id))) ?? { ...found, sailing: null };
    }
    const now = this.now();
    let gone: readonly CrewMember[] = [];
    let left: readonly string[] = [];
    let crew = found;
    if (found.members[uid]) crew = (await this.change(id, (it) => ({ ...it, captain: survey.captainOf(id, it, uid, now) }))) ?? found;
    else {
      checkRoom(survey.connections, 'join');
      const nickname = await this.profiles.nicknameOf(uid);
      await this.quit(uid, survey);
      const joined = await this.change(id, (it) => {
        const size = CREW_SIZE[it.ship];
        let members = Object.entries(it.members);
        if (members.length >= size) {
          // Ninguém guarda lugar para sempre, se outro o quer.
          const stays = ([, member]: (typeof members)[number]): boolean => {
            const away = survey.awaySince(id, member);
            return away === null || now < away + SEAT_TIME;
          };
          const kept = members.filter(stays);
          gone = members.filter((entry) => !stays(entry)).map(([, member]) => member);
          left = members.filter((entry) => !stays(entry)).map(([who]) => who);
          members = kept;
        }
        if (members.length >= size) throw new Refusal('crew-full');
        const taken = members.map(([, { place }]) => place);
        const place = Array.from({ length: size }, (_, i) => i).find((i) => !taken.includes(i))!;
        const next = { ...it, members: { ...Object.fromEntries(members), [uid]: { nickname, place, joinedAt: now } } };
        return { ...next, captain: survey.captainOf(id, next, uid, now) };
      });
      if (!joined) throw new Refusal('wrong-code');
      crew = joined;
      await this.bank.patch(wiped([...new Set([...gone, crew.members[uid]].map(({ place }) => place))].flatMap((place) => [`on/${id}/${place}`, ROOT.leftAt(id, place).path])));
    }
    if (crew.sailing) await this.board(uid, id, crew, left);
    return this.reply(uid, id, crew);
  }

  async changeShip(uid: string, code: unknown, ship: unknown): Promise<CrewReply> {
    if (!isShipId(ship)) throw new Refusal('invalid');
    const { id, crew } = await this.command(uid, code);
    const next = await this.change(id, (it) => {
      if (it.sailing) throw new Refusal('already-sailing');
      if (Object.keys(it.members).length > CREW_SIZE[ship]) throw new Refusal('ship-too-small');
      return { ...this.fit(it, ship), captain: uid };
    });
    if (!next) throw new Refusal('wrong-code');
    // Quem mudou de lugar registra a presença de novo.
    const moved = Object.entries(crew.members).filter(([who, { place }]) => next.members[who] && next.members[who].place !== place);
    await this.bank.patch(wiped(moved.map(([, { place }]) => `on/${id}/${place}`)));
    return this.reply(uid, id, next);
  }

  /** Escolhe o mapa e põe o navio nele. Quem escuta a tripulação só a vê no mar com tudo já gravado. */
  async sail(uid: string, code: unknown, version: number): Promise<CrewReply> {
    const { id, crew, survey } = await this.command(uid, code);
    if (crew.sailing && survey.shipOf(id)) return this.reply(uid, id, crew);
    const mooring = await this.sea.reserve(id, crew.ship, version, survey);
    const { map, slot, berth } = mooring;
    // Quem entra no meio muda a tripulação, e o navio se grava de novo, já com ele.
    const { value } = await this.bank.transact(ROOT.crew(id), async (it) => {
      if (!it || it.sailing) return undefined;
      if (it.ship !== berth.ship) throw new Refusal('busy', 1);
      await this.sea.launch(mooring, it, uid, version);
      return { ...it, captain: uid, sailing: { map, slot } };
    });
    if (!value) {
      await this.sea.recall(mooring);
      throw new Refusal('wrong-code');
    }
    // Só uma lembrança para a próxima vez: não vale a viagem.
    await this.profiles.sailed(uid, value.ship).catch((error: unknown) => console.error(error));
    return this.reply(uid, id, value);
  }

  /** Encerra a viagem. No cais, não faz nada. */
  async dock(uid: string, code: unknown): Promise<CrewReply> {
    const { id, crew, survey } = await this.command(uid, code);
    const ship = survey.shipOf(id);
    if (ship) await this.sea.recall(ship);
    return this.reply(uid, id, (await this.bank.read(ROOT.crew(id))) ?? { ...crew, sailing: null });
  }

  async leave(uid: string, code: unknown): Promise<void> {
    const { id, survey } = await this.find(uid, code);
    await this.quitOne(uid, id, survey);
  }

  /** Sai de toda tripulação em que estiver: cada conta só está em uma. */
  async quit(uid: string, survey?: Survey): Promise<void> {
    const now = survey ?? (await this.sea.survey());
    for (const [id, crew] of now.crews) if (crew.members[uid]) await this.quitOne(uid, id, now);
  }

  /** A tripulação de um código. Código errado conta, e quem erra demais espera. */
  async find(uid: string, raw: unknown): Promise<Call> {
    await this.meter.guess(uid);
    const code = typeof raw === 'string' ? raw.toUpperCase() : '';
    const survey = await this.sea.survey();
    const id = CODE_PATTERN.test(code) ? await this.bank.read(ROOT.code(code)) : null;
    // Criada depois da leitura geral, ela ainda não aparece ali.
    const crew = id && (survey.crews.get(id) ?? (await this.bank.read(ROOT.crew(id))));
    if (!id || !crew) {
      await this.meter.wrongCode(uid);
      throw new Refusal('wrong-code');
    }
    return { uid, id, crew, survey };
  }

  /** O mesmo, para o que só o capitão faz. Quem não é da tripulação não fica sabendo que ela existe. */
  async command(uid: string, code: unknown): Promise<Call> {
    const call = await this.find(uid, code);
    if (!call.crew.members[uid]) {
      await this.meter.wrongCode(uid);
      throw new Refusal('wrong-code');
    }
    if (call.survey.captainOf(call.id, call.crew, uid, this.now()) !== uid) throw new Refusal('not-captain');
    return call;
  }

  reply(uid: string, id: string, { code, ship, captain, members, sailing }: Crew): CrewReply {
    return { crew: id, code, ship, captain, place: members[uid]?.place ?? 0, sailing };
  }

  /** Muda a tripulação. `null` se ela já não existe ou se `change` desiste. */
  private async change(id: string, change: (crew: Crew) => Crew | null): Promise<Crew | null> {
    let gone = false;
    const { value } = await this.bank.transact(ROOT.crew(id), (crew) => {
      const next = crew && change(crew);
      gone = !next;
      return next && JSON.stringify(next) !== JSON.stringify(crew) ? next : undefined;
    });
    return gone ? null : value;
  }

  /** O navio trocado, com os lugares do cais dentro da lotação dele. */
  private fit(crew: Crew, ship: ShipId): Crew {
    const taken = new Set(Object.values(crew.members).map(({ place }) => place));
    const free = Array.from({ length: CREW_SIZE[ship] }, (_, i) => i).filter((i) => !taken.has(i));
    return { ...crew, ship, members: Object.fromEntries(Object.entries(crew.members).map(([uid, it]) => [uid, it.place < CREW_SIZE[ship] ? it : { ...it, place: free.shift()! }])) };
  }

  /** Põe o código a apontar para a tripulação. Se ele já é de outra, sorteia um novo. */
  private async claimCode(id: string, crew: Crew): Promise<Crew> {
    let current = crew;
    for (let i = 0; i < 5; i++) {
      const { value } = await this.bank.transact(ROOT.code(current.code), (it) => (it ? undefined : id));
      if (value === id) return current;
      const taken = current.code;
      current = (await this.change(id, (it) => (it.code === taken ? { ...it, code: randomText(CODE_ALPHABET, CODE_LENGTH) } : it))) ?? current;
    }
    throw new Refusal('busy', 1);
  }

  /** Põe a bordo quem entra com o navio no mar, no lugar que é o dele. `left`: quem o perdeu. */
  private async board(uid: string, id: string, crew: Crew, left: readonly string[]): Promise<void> {
    const { bank } = this;
    const { map, slot } = crew.sailing!;
    const m = mapNodes(map);
    const [slots, player] = await Promise.all([bank.read(ROOT.slots), bank.read(m.player(uid))]);
    const berth = slots?.[map]?.ships[slot];
    if (berth?.crew !== id) return;
    const { nickname, place, joinedAt } = crew.members[uid];
    const seat = berth.seats[place];
    if (player?.seat === seat && player.ship === slot && left.length === 0) return;
    const [{ outfit }] = await this.purse.looksOf([uid]);
    await bank.patch({
      ...wiped(left.map((who) => m.player(who).path)),
      ...(await this.vacated({ map, slot }, seat)),
      [m.player(uid).path]: m.player(uid).write({ ship: slot, seat, nickname, joinedAt, outfit: outfit || undefined }),
    });
    // O navio voltou ao cais nesse meio-tempo.
    if ((await bank.read(m.ship(slot)))?.crew !== id) await bank.patch({ [m.player(uid).path]: null });
  }

  /** O que apagar para um lugar ficar como novo: também os postos e a concessão, que a queda da conexão já não apaga. */
  private async vacated({ map, slot }: Pick<Mooring, 'map' | 'slot'>, seat: number): Promise<Changes> {
    const m = mapNodes(map);
    const posts = `${m.root}/e/${slot}/p`;
    const [held, lease] = await Promise.all([this.bank.get(posts), this.bank.read(m.lease(slot))]);
    return wiped([
      ...seatNodes(map, seat),
      ...Object.entries(held ?? {}).filter(([, holder]) => holder === seat).map(([post]) => `${posts}/${post}`),
      ...(lease?.seat === seat ? [m.lease(slot).path] : []),
    ]);
  }

  private async quitOne(uid: string, id: string, survey: Survey): Promise<void> {
    let place: number | null = null;
    let code = '';
    const { value: crew } = await this.bank.transact(ROOT.crew(id), (it) => {
      const member = it?.members[uid];
      if (!it || !member) return undefined;
      place = member.place;
      code = it.code;
      const { [uid]: _, ...members } = it.members;
      if (Object.keys(members).length === 0) return null;
      const next = { ...it, members };
      // O mais antigo dos presentes; sem nenhum, o mais antigo.
      return { ...next, captain: it.captain === uid ? survey.captainOf(id, { ...next, captain: '' }, '', this.now()) : it.captain };
    });
    const ship = survey.shipOf(id);
    if (ship && place !== null && crew) await this.bank.patch({ ...(await this.vacated(ship, ship.berth.seats[place])), [mapNodes(ship.map).player(uid).path]: null });
    if (ship && !crew) await this.sea.recall(ship);
    if (!crew) return code ? this.sea.disband(id, code) : undefined;
    if (place !== null) await this.bank.patch(wiped([`on/${id}/${place}`, ROOT.leftAt(id, place).path]));
  }
}

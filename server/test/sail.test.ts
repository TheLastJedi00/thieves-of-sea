import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CrewReply } from '../../src/net/api';
import type { Cargo } from '../../src/cargo/cargo';
import type { Json } from '../../src/net/codec';
import { openSession } from '../../src/net/live-session';
import { CREW_SIZE, mapNodes, MAP_ID_PATTERN, MAX_MAPS, MAX_PLAYERS, MAX_SHIPS, ROOT, SCHEMA_VERSION, seaTime, type Berth, type Crew, type MapSlots, type ShipId } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import { modelOf } from '../../src/net/test-fleet';
import { startVoyage } from '../../src/controls/voyage';
import { courseAt } from '../../src/sea/ship-motion';
import type { RulesBench } from '../../firebase/bench';
import { TestClient } from '../../firebase/client';
import { farthestHarbor, HARBORS } from '../src/harbors';
import { ApiBench, player, type Account } from './bench';

const NAME = 'zarpar';
const MINUTE = 60_000;
const NEXT = SCHEMA_VERSION + 1;
let bench: ApiBench;
/** Outra instância da API, no mesmo banco. */
let twin: ApiBench;
/** Falha a próxima gravação que toca este caminho. */
let broken: string | null = null;

beforeAll(async () => {
  bench = await ApiBench.open(NAME, ({ bank }) => ({
    versions: [SCHEMA_VERSION, NEXT],
    bank: Object.assign(bank, {
      patch: ((patch) => async (changes: Parameters<typeof bank.patch>[0]) => {
        if (broken && Object.keys(changes).some((path) => path.startsWith(broken!))) {
          broken = null;
          throw new Error('Falha provocada');
        }
        await patch(changes);
      })(bank.patch.bind(bank)),
    }),
  }));
  twin = await ApiBench.open(NAME);
});
beforeEach(async () => {
  bench.ahead = 0;
  broken = null;
  await bench.clear();
});
afterAll(() => {
  bench.close();
  twin.close();
});

const now = (): number => Date.now() + bench.ahead;
const bank = () => bench.services.bank;
const slotsNow = async (): Promise<Readonly<Record<string, MapSlots>>> => (await bank().read(ROOT.slots)) ?? {};
const crewOf = (id: string): Promise<Crew | null> => bank().read(ROOT.crew(id));
let count = 0;
interface Party {
  readonly accounts: Account[];
  readonly reply: CrewReply;
}
const party = async (ship: ShipId, size = 1): Promise<Party> => {
  const accounts = await Promise.all(Array.from({ length: size }, () => player(bench, `Marujo ${++count}`)));
  let reply: CrewReply = (await bench.call('POST', 'crews', accounts[0], { ship })).body;
  for (const mate of accounts.slice(1)) reply = (await bench.call('POST', `crews/${reply.code}/join`, mate)).body;
  return { accounts, reply };
};
const sail = async ({ accounts: [captain], reply }: Party, headers = {}): Promise<CrewReply & { sailing: NonNullable<CrewReply['sailing']> }> => (await bench.call('POST', `crews/${reply.code}/sail`, captain, undefined, headers)).body;
const arrive = async (map: string, seats: readonly number[]): Promise<void> => bank().patch(Object.fromEntries(seats.map((seat) => [mapNodes(map).presence(seat, 'aba').path, now()])));
const berthAt = async ({ map, slot }: { map: string; slot: ShipSlot }): Promise<Berth> => (await slotsNow())[map].ships[slot];

describe('zarpar', () => {
  it('põe o navio num posto de um mapa novo, com semente, rota e a tripulação nos lugares', async () => {
    const it = await party('brigantine', 2);
    const { sailing, crew } = await sail(it);
    expect(sailing).toEqual({ map: expect.stringMatching(MAP_ID_PATTERN), slot: 0 });
    const m = mapNodes(sailing.map);
    const info = (await bank().read(m.info))!;
    expect(info).toMatchObject({ version: SCHEMA_VERSION, createdAt: expect.closeTo(now(), -4) });
    expect(Number.isInteger(info.seed)).toBe(true);
    const berth = await berthAt(sailing);
    expect(berth).toMatchObject({ crew, ship: 'brigantine', seats: [0, 1, 2] });
    expect(await bank().read(m.ship(0))).toEqual({ ship: 'brigantine', crew, harbor: berth.harbor });
    const { place } = HARBORS.find(({ id }) => id === berth.harbor)!;
    expect(courseAt((await bank().read(m.voyage(0)))!.course, seaTime(now()) + 100)).toMatchObject({ x: expect.closeTo(place.x, 2), z: expect.closeTo(place.z, 2) });
    const players = (await bank().read(m.players))!;
    expect(it.accounts.map(({ uid }) => players[uid].seat)).toEqual([0, 1]);
    expect(await crewOf(crew)).toMatchObject({ sailing });
    expect((await bench.call('GET', 'profile', it.accounts[0])).body.lastShip).toBe('brigantine');
  });

  it('só o capitão zarpa, e pedir de novo, também ao mesmo tempo, dá o mesmo lugar', async () => {
    const it = await party('sloop', 2);
    expect(await bench.refusal('POST', `crews/${it.reply.code}/sail`, it.accounts[1])).toBe('not-captain');
    const replies = await Promise.all([sail(it), sail(it), sail(it)]);
    const again = await sail(it);
    expect(new Set([...replies, again].map(({ sailing }) => JSON.stringify(sailing))).size).toBe(1);
    expect(Object.values(await slotsNow()).flatMap(({ ships }) => Object.keys(ships))).toHaveLength(1);
    expect(await bench.refusal('PUT', `crews/${it.reply.code}/ship`, it.accounts[0], { ship: 'galleon' })).toBe('already-sailing');
  });

  it('20 pedidos ao mesmo tempo, em duas instâncias: nunca mais de 4 navios nem de 12 lugares, e cada navio no seu posto', async () => {
    const kinds: ShipId[] = ['sloop', 'brigantine', 'galleon'];
    const parties: Party[] = [];
    for (let i = 0; i < 20; i++) parties.push(await party(kinds[i % 3]));
    const insist = async ({ accounts: [captain], reply }: Party, i: number): Promise<number> => {
      for (let tries = 1; ; tries++) {
        const { status, body } = await (i % 2 ? bench : twin).call('POST', `crews/${reply.code}/sail`, captain);
        if (status === 200) return tries;
        expect(body.error.code).toBe('busy');
      }
    };
    const tries = await Promise.all(parties.map(insist));
    console.log(`Tentativas até zarpar, com 20 ao mesmo tempo: ${tries.join(' ')}`);
    const slots = await slotsNow();
    expect(Object.values(slots).reduce((sum, { ships }) => sum + Object.keys(ships).length, 0)).toBe(20);
    for (const [map, { ships }] of Object.entries(slots)) {
      const berths = Object.values(ships);
      const seats = berths.flatMap((it) => it.seats);
      expect(berths.length).toBeLessThanOrEqual(MAX_SHIPS);
      expect(seats.length).toBeLessThanOrEqual(MAX_PLAYERS);
      expect(new Set(seats).size).toBe(seats.length);
      expect(new Set(berths.map(({ harbor }) => harbor)).size).toBe(berths.length);
      for (const it of berths) expect(it.seats).toHaveLength(CREW_SIZE[it.ship]);
      // O que está no mapa é o que está nas vagas.
      const m = mapNodes(map);
      for (const [slot, { crew }] of Object.entries(ships)) {
        expect((await bank().read(m.ship(Number(slot) as ShipSlot)))?.crew).toBe(crew);
        expect((await crewOf(crew))?.sailing).toEqual({ map, slot: Number(slot) });
      }
      const players = Object.values((await bank().read(m.players))!);
      expect(players).toHaveLength(berths.length);
      expect(new Set(players.map(({ seat }) => seat)).size).toBe(players.length);
    }
  });

  it('uma falha ao gravar o navio não gasta outra vaga, e pedir de novo termina', async () => {
    const it = await party('galleon');
    broken = 'm/';
    expect((await bench.call('POST', `crews/${it.reply.code}/sail`, it.accounts[0])).status).toBe(500);
    expect((await crewOf(it.reply.crew))?.sailing).toBeNull();
    const [reserved] = Object.keys(await slotsNow());
    // Trocou de navio antes de insistir: a reserva de antes não serve.
    await bench.call('PUT', `crews/${it.reply.code}/ship`, it.accounts[0], { ship: 'sloop' });
    const { sailing } = await sail(it);
    expect(sailing.map).toBe(reserved);
    expect(await slotsNow()).toMatchObject({ [reserved]: { ships: { 0: { ship: 'sloop', seats: [0, 1] } } } });
  });
});

describe('escolha do mapa', () => {
  const berth = (crew: number, ship: ShipId, seats: number[]): Berth => ({ crew: `crew0000000${crew}`, ship, seats, harbor: HARBORS[crew % HARBORS.length].id, reservedAt: now() });
  const fill = async (maps: Record<string, Omit<MapSlots, 'ships'> & { ships: Berth[] }>): Promise<void> =>
    bank().patch({ slots: ROOT.slots.write(Object.fromEntries(Object.entries(maps).map(([map, it]) => [map, { ...it, ships: Object.fromEntries(it.ships.map((ship, i) => [i, ship])) }]))) });

  it('o de mais gente presente; no empate, o mais antigo; e sempre com espaço para a lotação', async () => {
    const at = now();
    await fill({
      cheio1: { version: SCHEMA_VERSION, createdAt: at - 9000, ships: [berth(1, 'galleon', [0, 1, 2, 3]), berth(2, 'galleon', [4, 5, 6, 7]), berth(3, 'brigantine', [8, 9, 10])] },
      velho2: { version: SCHEMA_VERSION, createdAt: at - 5000, ships: [berth(4, 'sloop', [0, 1])] },
      gente3: { version: SCHEMA_VERSION, createdAt: at, ships: [berth(5, 'galleon', [2, 3, 4, 5])] },
      quatro: { version: SCHEMA_VERSION, createdAt: at - 9000, ships: [0, 1, 2, 3].map((i) => berth(6 + i, 'sloop', [2 * i, 2 * i + 1])) },
    });
    await arrive('cheio1', [0, 1, 2, 3, 4]);
    await arrive('quatro', [0, 1, 2, 3, 4]);
    expect((await sail(await party('sloop'))).sailing.map).toBe('velho2');
    await arrive('gente3', [2, 3]);
    const { sailing } = await sail(await party('sloop'));
    expect(sailing).toEqual({ map: 'gente3', slot: 1 });
    // Os lugares livres, com o buraco do começo.
    expect((await berthAt(sailing)).seats).toEqual([0, 1]);
  });

  it('mapas de versões diferentes nunca se misturam', async () => {
    const old = await party('sloop');
    const first = await sail(old);
    const second = await sail(await party('sloop'), { 'x-game-version': String(NEXT) });
    expect(second.sailing.map).not.toBe(first.sailing.map);
    expect((await sail(await party('sloop'))).sailing.map).toBe(first.sailing.map);
    expect(await bank().read(mapNodes(second.sailing.map).info)).toMatchObject({ version: NEXT });
    expect(await bench.refusal('POST', `crews/${old.reply.code}/sail`, old.accounts[0], undefined, { 'x-game-version': '77' })).toBe('outdated');
  });

  it('quem tem a versão nova não fica preso num mapa da antiga: com o navio vazio, volta ao cais e zarpa num novo', async () => {
    const old = await party('sloop', 2);
    const { sailing } = await sail(old);
    const [first, second] = old.accounts;
    const newer = { 'x-game-version': String(NEXT) };
    const join = (who: Account, headers = {}) => bench.call('POST', `crews/${old.reply.code}/join`, who, undefined, headers);
    // Alguém ainda joga nele: ninguém o tira de lá.
    await arrive(sailing.map, [1]);
    expect(await bench.refusal('POST', `crews/${old.reply.code}/join`, first, undefined, newer)).toBe('outdated');
    expect((await join(second)).body.sailing).toEqual(sailing);
    await bank().patch({ [mapNodes(sailing.map).presence(1, 'aba').path]: null });
    expect((await join(first, newer)).body.sailing).toBeNull();
    expect((await join(second, newer)).body.sailing).toBeNull();
    const next = await sail(old, newer);
    expect(next.sailing.map).not.toBe(sailing.map);
    // E quem ainda tem a antiga precisa da nova.
    expect(await bench.refusal('POST', `crews/${old.reply.code}/join`, second)).toBe('outdated');
  });

  it('a carga de um navio que sai do mapa fica a boiar onde ele estava', async () => {
    const [leaving, staying] = [await party('sloop'), await party('sloop')];
    const { sailing } = await sail(leaving);
    expect((await sail(staying)).sailing.map).toBe(sailing.map);
    const m = mapNodes(sailing.map);
    const { seats } = await berthAt(sailing);
    const list: Cargo[] = [{ id: 'a', kind: 'chest', at: { in: 'ship', ship: 'ship-0', spot: 0 } }, { id: 'b', kind: 'chest', at: { in: 'hands', player: String(seats[0]) } }, { id: 'c', kind: 'chest', at: { in: 'ship', ship: 'ship-1', spot: 0 } }];
    await bank().patch(Object.fromEntries(list.map((it) => [m.cargo(it.id).path, m.cargo(it.id).write(it)])));
    const place = courseAt((await bank().read(m.voyage(0)))!.course, seaTime(now()));
    await bench.call('POST', `crews/${leaving.reply.code}/dock`, leaving.accounts[0]);
    const after = await Promise.all(list.map(({ id }) => bank().read(m.cargo(id))));
    expect(after[2]).toEqual(list[2]);
    for (const it of after.slice(0, 2)) {
      expect(it?.at.in).toBe('water');
      if (it?.at.in === 'water') expect(Math.hypot(it.at.x - place.x, it.at.z - place.z)).toBeLessThan(30);
    }
  });

  it('reserva sem navio vale por 2 min, e depois a vaga se libera', async () => {
    await fill({ abcdef: { version: SCHEMA_VERSION, createdAt: now(), ships: [berth(1, 'galleon', [0, 1, 2, 3]), berth(2, 'galleon', [4, 5, 6, 7]), berth(3, 'galleon', [8, 9, 10, 11])] } });
    const first = await sail(await party('sloop'));
    expect(first.sailing.map).not.toBe('abcdef');
    bench.ahead += 2 * MINUTE + 1000;
    await sail(await party('sloop'));
    expect(Object.keys(await slotsNow())).toEqual([first.sailing.map]);
  });

  it('com 10 mapas sem espaço, o mar está cheio', async () => {
    const full = [0, 1, 2].map((i) => berth(i, 'galleon', [0, 1, 2, 3].map((seat) => 4 * i + seat)));
    await fill(Object.fromEntries(Array.from({ length: MAX_MAPS }, (_, i) => [`mapa0${i}`, { version: SCHEMA_VERSION, createdAt: now(), ships: full.map((it, k) => ({ ...it, crew: `crew000000${i}${k}` })) }])));
    const it = await party('sloop');
    expect(await bench.refusal('POST', `crews/${it.reply.code}/sail`, it.accounts[0])).toBe('sea-full');
    expect(Object.keys(await slotsNow())).toHaveLength(MAX_MAPS);
  });

  it('o posto é o mais longe do navio mais próximo, onde ele está agora', async () => {
    const [a, b] = [HARBORS[0].place, HARBORS[5].place];
    const room = (id: string, ships: { x: number; z: number }[]) => Math.min(...ships.map(({ x, z }) => Math.hypot(HARBORS.find((it) => it.id === id)!.place.x - x, HARBORS.find((it) => it.id === id)!.place.z - z)));
    const chosen = farthestHarbor([a, b], 0);
    for (const { id } of HARBORS) expect(room(chosen, [a, b])).toBeGreaterThanOrEqual(room(id, [a, b]));
    expect(HARBORS).toHaveLength(10);
    expect([farthestHarbor([], 0), farthestHarbor([], 0.999)]).toEqual([HARBORS[0].id, HARBORS[9].id]);
    // Um navio que navega há 10 min a 5 m/s já não está de onde saiu.
    const first = await sail(await party('sloop'));
    const start = { x: 0, z: 4000, heading: 0 };
    const voyage = startVoyage(start, seaTime(now()) - 600);
    const m = mapNodes(first.sailing.map);
    await bank().patch({ [m.voyage(0).path]: m.voyage(0).write({ ...voyage, course: { ...voyage.course, fromSpeed: 5, speed: 5 } }) });
    const second = await sail(await party('sloop'));
    expect((await berthAt(second.sailing)).harbor).toBe(farthestHarbor([{ x: 0, z: 1000, heading: 0 }], 0));
  });
});

describe('no mar', () => {
  it('quem entra depois vai direto a bordo, num lugar limpo, e quem volta não muda nada', async () => {
    const it = await party('brigantine');
    const { sailing, code } = await sail(it);
    const m = mapNodes(sailing.map);
    await bank().patch({ [m.leftAt(1).path]: now() - 5000, [m.item(1).path]: ['ball'] });
    const bia = await player(bench, 'Bia');
    expect((await bench.call('POST', `crews/${code}/join`, bia)).body).toMatchObject({ sailing, place: 1 });
    expect(await bank().read(m.player(bia.uid))).toMatchObject({ ship: 0, seat: 1, nickname: 'Bia' });
    expect([await bank().get(m.leftAt(1).path), await bank().get(m.item(1).path)]).toEqual([null, null]);
    await bank().patch({ [m.item(1).path]: ['bomb'] });
    await bench.call('POST', `crews/${code}/join`, bia);
    expect(await bank().get(m.item(1).path)).toEqual(['bomb']);
    // Uma falha entre a tripulação e o mapa se conserta ao voltar.
    await bank().patch({ [m.player(bia.uid).path]: null });
    await bench.call('POST', `crews/${code}/join`, bia);
    expect(await bank().read(m.player(bia.uid))).toMatchObject({ seat: 1 });
  });

  it('quem entra enquanto o navio zarpa também está a bordo', async () => {
    for (let i = 0; i < 4; i++) {
      const it = await party('galleon');
      const bia = await player(bench, 'Bia');
      const [{ sailing }, joined] = await Promise.all([sail(it), bench.call('POST', `crews/${it.reply.code}/join`, bia)]);
      expect(joined.status).toBe(200);
      expect(Object.keys((await bank().read(mapNodes(sailing.map).players))!)).toEqual(expect.arrayContaining([it.accounts[0].uid, bia.uid]));
    }
  });

  it('quem sai leva os postos, as mãos e a concessão', async () => {
    const it = await party('sloop', 2);
    const { sailing, code } = await sail(it);
    const m = mapNodes(sailing.map);
    await arrive(sailing.map, [0, 1]);
    await bank().patch({ [m.post(0, 'helm').path]: 1, [m.post(0, 'gun0').path]: 0, [m.lease(0).path]: { j: 1, t: now() }, [m.hands(1).path]: { a: true } });
    expect((await bench.call('POST', `crews/${code}/leave`, it.accounts[1])).status).toBe(204);
    const left: Json[] = [];
    for (const path of [m.post(0, 'helm').path, m.lease(0).path, m.hands(1).path, m.player(it.accounts[1].uid).path, `${m.presences.path}/1`]) left.push(await bank().get(path));
    expect(left).toEqual([null, null, null, null, null]);
    expect(await bank().get(m.post(0, 'gun0').path)).toBe(0);
  });

  it('voltar ao cais tira o navio do mapa e o mapa vazio some; o do outro fica', async () => {
    const [mine, other] = [await party('sloop', 2), await party('sloop')];
    const { sailing, code, crew } = await sail(mine);
    await sail(other);
    expect(await bench.refusal('POST', `crews/${code}/dock`, mine.accounts[1])).toBe('not-captain');
    for (let i = 0; i < 2; i++) expect((await bench.call('POST', `crews/${code}/dock`, mine.accounts[0])).body).toMatchObject({ crew, sailing: null });
    const m = mapNodes(sailing.map);
    expect(Object.keys((await slotsNow())[sailing.map].ships)).toEqual(['1']);
    expect([await bank().get(m.ship(0).path), await bank().get(m.voyage(0).path)]).toEqual([null, null]);
    expect(Object.keys((await bank().read(m.players))!)).toEqual([other.accounts[0].uid]);
    await bench.call('POST', `crews/${other.reply.code}/leave`, other.accounts[0]);
    expect([await bank().get('slots'), await bank().get('m')]).toEqual([null, null]);
    // E dá para zarpar de novo, com os dois.
    expect(Object.keys((await bank().read(mapNodes((await sail(mine)).sailing.map).players))!)).toHaveLength(2);
  });

  it('10 min sem ninguém: a vaga se libera, a tripulação volta ao cais e, sem ninguém por mais 10, some', async () => {
    const it = await party('sloop', 2);
    const { sailing, crew } = await sail(it);
    const m = mapNodes(sailing.map);
    await arrive(sailing.map, [0, 1]);
    bench.ahead += 30 * MINUTE;
    await party('sloop');
    expect((await crewOf(crew))?.sailing).toEqual(sailing);
    // Um saiu há muito, e o outro, agora.
    await bank().patch({ [`${m.presences.path}/0`]: null, [`${m.presences.path}/1`]: null, [m.leftAt(0).path]: now() - 20 * MINUTE, [m.leftAt(1).path]: now() });
    bench.ahead += 9.5 * MINUTE;
    await party('sloop');
    expect((await crewOf(crew))?.sailing).toEqual(sailing);
    bench.ahead += MINUTE;
    await party('sloop');
    expect((await crewOf(crew))?.sailing).toBeNull();
    expect(await bank().get('slots')).toBeNull();
    bench.ahead += 9 * MINUTE;
    await party('sloop');
    expect(await crewOf(crew)).not.toBeNull();
    bench.ahead += 1.5 * MINUTE;
    await party('sloop');
    expect(await crewOf(crew)).toBeNull();
  });

  it('uma volta ao cais que falhou no meio se completa no pedido seguinte', async () => {
    const it = await party('sloop');
    const { sailing, code } = await sail(it);
    broken = `m/${sailing.map}`;
    expect((await bench.call('POST', `crews/${code}/dock`, it.accounts[0])).status).toBe(500);
    const again = await sail(it);
    expect(again.sailing).not.toBeNull();
    expect(await bank().read(mapNodes(again.sailing.map).player(it.accounts[0].uid))).not.toBeNull();
    expect(Object.values(await slotsNow()).flatMap(({ ships }) => Object.keys(ships))).toHaveLength(1);
  });

  it('a sessão do jogo entra no mapa que a API criou, e as regras a aceitam', async () => {
    const it = await party('sloop', 2);
    const { sailing } = await sail(it);
    const [host, port] = process.env.FIREBASE_DATABASE_EMULATOR_HOST!.split(':');
    const clients = it.accounts.map(({ uid }) => new TestClient({ host, port: Number(port), name: NAME } as RulesBench, uid));
    const sessions = await Promise.all(clients.map((transport, i) => openSession({ transport, map: sailing.map, uid: it.accounts[i].uid, connection: `aba${i}`, deviceNow: () => Date.now(), modelOf })));
    expect(sessions.map(({ seat, slot }) => [seat, slot])).toEqual([[0, 0], [1, 0]]);
    expect(sessions[0].ships).toHaveLength(1);
    expect(clients.flatMap(({ refusals }) => refusals)).toEqual([]);
    await bench.call('POST', `crews/${it.reply.code}/dock`, it.accounts[0]);
    const ended = Date.now() + 3000;
    while (sessions.some(({ status }) => status !== 'ended') && Date.now() < ended) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sessions.map(({ status }) => status)).toEqual(['ended', 'ended']);
  });
});

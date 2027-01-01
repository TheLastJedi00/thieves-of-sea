import { afterAll, beforeAll, expect, it } from 'vitest';
import { FUSE_TIME, LOAD_TIME } from '../src/combat/cannon';
import { startVoyage } from '../src/controls/voyage';
import { freshItem } from '../src/items/items';
import { openSession } from '../src/net/live-session';
import type { ShipSlot } from '../src/net/position';
import { lootCycle } from '../src/economy/loot';
import { chestId, treasureAt } from '../src/economy/treasure';
import { chestSpot, findId, mapNodes, SCHEMA_VERSION, seaTime } from '../src/net/schema';
import type { Session, SessionEvent } from '../src/net/session';
import type { Changes } from '../src/net/transport';
import { deckOf, modelOf, OPEN } from '../src/net/test-fleet';
import { createBody, type Body } from '../src/player/frames';
import { createVitals, hurt } from '../src/player/vitals';
import type { Item } from '../src/items/items';
import { HARBORS } from '../src/world/harbors';
import { RulesBench } from './bench';
import { TestClient } from './client';

/** A sessão do jogo, em tempo real, contra o banco com as regras: tudo o que ela grava tem de ser aceito. */
const MAP = 'aB3dE9';
const m = mapNodes(MAP);
let bench: RulesBench;
const sailors: Sailor[] = [];

class Sailor {
  readonly client: TestClient;
  session!: Session;
  body: Body;
  item: Item | null = null;
  vitals = createVitals();
  readonly events: SessionEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(readonly uid: string, readonly seat: number, readonly slot: ShipSlot) {
    this.client = new TestClient(bench, uid);
    const { x, y, z } = deckOf('sloop').ladders[0].landing;
    this.body = createBody(`ship-${slot}`, x, y, z);
  }

  get t(): number {
    return seaTime(Date.now() + this.session.clockOffset);
  }

  async open(): Promise<void> {
    this.session = await openSession({ transport: this.client, map: MAP, uid: this.uid, connection: `aba${this.seat}`, deviceNow: () => Date.now(), modelOf });
    this.session.onEvent((event) => this.events.push(event));
    this.timer = setInterval(() => this.session.update(this.t, { body: this.body, ship: this.body.frame === 'world' ? null : this.slot, vitals: this.vitals, killedBy: null, item: this.item }), 50);
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.session?.close();
  }
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what: string, done: () => boolean | Promise<boolean>, most = 15_000): Promise<void> {
  for (const start = Date.now(); Date.now() < start + most; await wait(50)) if (await done()) return;
  throw new Error(`Não aconteceu: ${what}`);
}

beforeAll(async () => {
  bench = await RulesBench.open('sessao');
  await bench.clear();
  const at = Date.now();
  const seats: [string, number, ShipSlot][] = [['ana', 0, 0], ['bia', 1, 0], ['caio', 2, 1]];
  const changes: Record<string, Changes[string]> = { [m.info.path]: m.info.write({ version: SCHEMA_VERSION, seed: 7, createdAt: at }) };
  for (const slot of [0, 1] as const) {
    changes[m.ship(slot).path] = m.ship(slot).write({ ship: 'sloop', crew: `crew0000000${slot}`, harbor: 'porto-do-meio' });
    changes[m.voyage(slot).path] = m.voyage(slot).write(startVoyage({ ...OPEN, x: OPEN.x + 100 * slot }, seaTime(at)));
    changes[m.anchor(slot).path] = m.anchor(slot).write({ value: 0, rate: 0, since: 0 });
  }
  seats.forEach(([uid, seat, ship]) => (changes[m.player(uid).path] = m.player(uid).write({ ship, seat, nickname: `Marujo ${seat}`, joinedAt: at + seat })));
  await bench.put(changes);
  for (const seat of seats) sailors.push(new Sailor(...seat));
  // A Ana chega antes: se a Bia abrisse sem a ver a bordo, o navio seria dela, e com razão.
  const [ana, ...others] = sailors;
  await ana.open();
  await until('a primeira a bordo responsável', () => ana.session.responsible);
  await Promise.all(others.map((it) => it.open()));
});
afterAll(async () => {
  for (const it of sailors) it.close();
  await wait(200);
});

/**
 * O que se recusou, fora as disputas perdidas: quem pede o timão ou a concessão logo depois de outro tem recusado o
 * registro da queda, porque o lugar já é do outro. A gravação e a transação nunca entram aqui.
 */
const LOST_RACES = [m.post(0, 'helm').path, m.lease(0).path].map((path) => `ao cair, ${path}`);
const refusals = (): string[] => sailors.flatMap(({ uid, client }) => client.refusals.filter((it) => !LOST_RACES.includes(it)).map((it) => `${uid}: ${it}`));

it('viagem, controles, mãos, itens, canhões, mesa e farol: as regras aceitam tudo o que a sessão grava', async () => {
  const [ana, bia, caio] = sailors;
  await until('uma só responsável', () => ana.session.responsible && caio.session.responsible && !bia.session.responsible);
  const own = () => ana.session.ships.find(({ slot }) => slot === 0)!;

  // As duas na adriça, e o navio ganha marcha.
  ana.session.work({ post: 'sail', index: 0, dir: 1 });
  bia.session.work({ post: 'sail', index: 0, dir: 1 });
  await until('a vela aberta', () => own().voyage.course.speed > 1);
  ana.session.work(null);
  bia.session.work({ post: 'brace', index: 0, dir: 1 });
  await wait(700);
  bia.session.work({ post: 'helm', index: 0, dir: 1 });
  expect(await bia.session.takePost('helm')).toBe(true);
  expect(await ana.session.takePost('helm')).toBe(false);
  await until('o timão girado', () => own().voyage.course.turn !== 0 && own().voyage.course.turn !== undefined);
  bia.session.work(null);
  bia.session.leavePost('helm');

  // Andar, ferir-se e mudar de lugar.
  bia.body = { ...bia.body, vx: 2, running: true };
  bia.vitals = hurt(bia.vitals, 30, 'fall', bia.t);

  // Baú, forno, canhão, luminária.
  expect(await bia.session.order({ kind: 'take', item: 'pork' })).toMatchObject({ done: true });
  bia.item = freshItem('pork');
  await wait(100);
  const cooking = bia.session.order({ kind: 'cook', item: freshItem('pork') });
  bia.item = null;
  expect(await cooking).toMatchObject({ done: true });
  await wait(1200);
  const roast = await bia.session.order({ kind: 'takeRoast' });
  expect(roast).toMatchObject({ done: true });
  if (roast.done && roast.item) {
    expect(await bia.session.order({ kind: 'store', item: roast.item, chest: 'food' })).toMatchObject({ done: true });
    await until('a carne no baú', () => own().gear.stock.cooked.length === 1);
    expect(await ana.session.order({ kind: 'takeCooked', index: 0 })).toMatchObject({ done: true });
  }
  expect(await bia.session.order({ kind: 'take', item: 'ball' })).toMatchObject({ done: true });
  expect(await bia.session.takePost('gun0')).toBe(true);
  await until('o canhão assumido', () => bia.session.ships.find(({ slot }) => slot === 0)!.posts.gun0 === 1);
  expect(await bia.session.order({ kind: 'load', gun: 0, item: freshItem('ball') })).toMatchObject({ done: true });
  bia.session.aim(0, 1, 1);
  await wait(LOAD_TIME * 1000 + 200);
  bia.session.aim(0, 0, 0);
  expect(await bia.session.order({ kind: 'light', gun: 0 })).toMatchObject({ done: true });
  await wait(FUSE_TIME * 1000);
  await until('o tiro visto pelos três', () => sailors.every(({ events }) => events.some(({ kind }) => kind === 'shot')));
  expect(await ana.session.order({ kind: 'lamp', lamp: 0 })).toMatchObject({ done: true });
  bia.session.throwItem({ t: bia.t, position: { x: OPEN.x, y: 3, z: OPEN.z }, velocity: { x: 3, y: 2, z: 1 }, item: freshItem('bomb'), explodesAt: bia.t + 8, from: 0, thrown: true });

  // Mesa, farol e âncora.
  expect(await ana.session.takePost('table')).toBe(true);
  await until('a mesa assumida', () => own().posts.table === 0);
  ana.session.moveChart({ x: 100, z: -50, zoom: 2 });
  expect(await ana.session.toggleMarker({ x: 100, z: -50, zoom: 2 })).toBe('placed');
  await wait(300);
  ana.session.leavePost('table');
  expect(await caio.session.lightBeacon()).toBe(true);
  expect(await ana.session.lightBeacon()).toBe(false);
  bia.session.dropAnchor();
  await until('a âncora a descer', () => own().controls.anchor.rate > 0);
  await wait(300);
  expect(refusals()).toEqual([]);

  // Cada nó por que se passou de fato mudou.
  const written = new Set([ana, bia].flatMap(({ client }) => client.written.flatMap((it) => Object.keys(it))));
  for (const path of [m.voyage(0), m.sail(0, 0), m.yard(0, 0), m.helm(0), m.anchor(0), m.hands(1), m.item(1), m.vitals(1), m.whereabouts(1), m.position(1, () => 0), m.lease(0), m.stock(0, 'ball'), m.cooked(0), m.stove(0), m.charge(0, 0), m.aim(0, 0), m.lamp(0, 0), m.markers(0), m.view(0), m.post(0, 'helm'), m.shot(1, 0), m.clock(1, 'aba1-1'), m.presence(1, 'aba1-1')]) expect([...written]).toContain(path.path);
});

it('nada do que esta tripulação gravou seria aceito de outra', async () => {
  const [ana, bia] = sailors;
  const last = new Map<string, Changes[string]>();
  for (const { client } of [ana, bia]) for (const changes of client.written) for (const [path, value] of Object.entries(changes)) last.set(path, value);
  expect(last.size).toBeGreaterThan(25);
  for (const [path, value] of last) for (const uid of ['caio', 'eva']) expect(await bench.writes(uid, { [path]: value }), `${uid} grava ${path}`).toBe(false);
});

it('a queda apaga presença, mãos, posto e concessão, e a volta é aceita', async () => {
  const [ana, bia] = sailors;
  ana.session.work({ post: 'sail', index: 0, dir: -1 });
  expect(await ana.session.takePost('gun1')).toBe(true);
  await until('as mãos no banco', async () => (await bench.peek(m.hands(0).path)) !== null);
  ana.client.drop();
  await until('o rastro apagado', async () => (await bench.peek(`${m.presences.path}/0`)) === null);
  expect([await bench.peek(m.hands(0).path), await bench.peek(m.post(0, 'gun1').path)]).toEqual([null, null]);
  expect(m.leftAt(0).read(await bench.peek(m.leftAt(0).path))).toBeGreaterThan(Date.now() - 10_000);
  await until('outra responsável', () => bia.session.responsible);
  ana.client.restore();
  await until('a volta', async () => (await bench.peek(`${m.presences.path}/0`)) !== null);
  await until('a conexão', () => ana.session.status === 'online');
  await wait(500);
  // A concessão da outra não caiu com a queda desta.
  expect(m.lease(0).read(await bench.peek(m.lease(0).path))?.seat).toBe(1);
  expect(refusals()).toEqual([]);
});

it('furo, tábua, balde, carga e a volta do naufrágio: as regras aceitam tudo', async () => {
  const [ana, bia] = sailors;
  const own = () => bia.session.ships.find(({ slot }) => slot === 0)!;
  const { hull } = modelOf('sloop');
  await until('uma responsável', () => bia.session.responsible);
  for (const { session, t } of [ana, bia]) session.damage.hurt(t, () => ({ id: `2-7:${Math.round(t).toString(36)}`, source: 'ball', t, holes: [1], masts: [0], yards: [], helm: false, side: 1 }));
  await until('o furo visto pelas duas', () => [ana, bia].every(({ session }) => session.ships.find(({ slot }) => slot === 0)!.damage?.holes.length === 1));

  // Com água no porão, um balde.
  await wait(1500);
  expect(ana.session.damage.dip(ana.t)).toBeGreaterThan(0);
  await until('o balde contado', () => own().damage!.water.amount >= 0 && ana.client.written.some((it) => m.hands(0).path in it));

  // A tábua, da pilha ao furo.
  expect(await ana.session.order({ kind: 'take', item: 'plank' })).toMatchObject({ done: true });
  ana.item = { kind: 'plank' };
  ana.session.work({ post: 'hole', index: 1, dir: 1 });
  await until('o furo pregado', () => {
    if (ana.session.damage.nailed(ana.item?.kind === 'plank')) ana.item = null;
    return own().damage!.holes.length === 0 && ana.item === null;
  });
  ana.session.work(null);

  // Um volume, do navio às mãos e de volta.
  await bench.put({ [m.cargo('arca').path]: m.cargo('arca').write({ id: 'arca', kind: 'chest', at: { in: 'ship', ship: 'ship-0', spot: 0 } }) });
  await until('a arca vista', () => ana.session.cargo.all.length === 1);
  const player = ana.session.cargo.me;
  expect(await ana.session.cargo.ask({ kind: 'take', id: 'arca', player })).toBe(true);
  await until('a arca nas mãos dela', () => bia.session.cargo.all.some(({ at }) => at.in === 'hands' && at.player === player));
  expect(await ana.session.cargo.ask({ kind: 'put', player, at: { in: 'ship', ship: 'ship-0', spot: 0 } })).toBe(true);

  // O porão encheu há 31 s: ele volta num porto.
  const since = bia.t - 31;
  await bench.put({ [m.damage(0).path]: m.damage(0).write({ damage: { ...own().damage!, water: { amount: hull.capacity, since } }, tally: {} }) });
  await until('a vida nova', () => own().damage?.life === 1);
  const { x, z } = own().voyage.course;
  expect(Math.min(...HARBORS.map(({ place }) => Math.hypot(place.x - x, place.z - z)))).toBeLessThan(1);
  await until('o mesmo no banco', async () => m.damage(0).read(await bench.peek(m.damage(0).path))?.damage.life === 1);
  expect(refusals()).toEqual([]);
}, 60_000);

it('dois pegam o mesmo achado ao mesmo tempo: só um fica com ele, e ninguém o pega de novo no mesmo ciclo', async () => {
  const [ana, , caio] = sailors;
  for (const n of [1, 2, 3, 4, 5]) {
    const spot = `mar.${n}`;
    const cycle = lootCycle(spot, ana.t);
    const found = { spot, cycle, id: findId(MAP, spot, cycle), kind: 'silver' as const };
    const won = await Promise.all([ana, caio].map(({ session }) => session.salvage.claim(found)));
    expect(won.filter(Boolean)).toHaveLength(1);
    const winner = [ana, caio][won.indexOf(true)];
    await until('os dois veem com quem ficou', () => [ana, caio].every(({ session }) => session.salvage.takenIn(spot) === cycle && session.cargo.all.some(({ id, at }) => id === found.id && at.in === 'hands' && at.player === String(winner.seat))));
    expect(await [ana, caio][won.indexOf(false)].session.salvage.claim(found)).toBe(false);
    await bench.put({ [m.cargo(found.id).path]: null });
  }
  expect(refusals()).toEqual([]);
}, 60_000);

it('duas tripulações tiram o mesmo baú da terra juntas: nasce um só, nas mãos de quem ganhou, e o mapa acaba para todos', async () => {
  const [ana, , caio] = sailors;
  const id = 'abcDEF012345';
  const map = { id, from: 'porto-do-meio', ...treasureAt('porto-do-meio', id)! };
  await bench.put({ [m.treasure(0).path]: m.treasure(0).write(map) });
  await until('todos veem o mapa', () => [ana, caio].every(({ session }) => session.treasures[0]?.id === id));
  // As duas cavam em terra, e cada uma vê a outra.
  const bodies = [ana, caio].map(({ body }) => body);
  for (const it of [ana, caio]) {
    it.body = createBody('world', 1, 3, 1);
    it.item = { kind: 'shovel' };
    it.session.work({ post: 'dig', index: map.dig, dir: 1 });
  }
  await until('uma vê a outra cavar', () => [[ana, caio], [caio, ana]].every(([a, b]) => a.session.mates.some(({ seat, hands }) => seat === b.seat && hands?.post === 'dig' && hands.index === map.dig)));
  const won = await Promise.all([ana, caio].map(({ session }) => session.salvage.claim({ spot: chestSpot(id), cycle: 0, id: chestId(id), kind: map.chest })));
  expect(won.filter(Boolean)).toHaveLength(1);
  const winner = [ana, caio][won.indexOf(true)];
  const chests = ({ session }: Sailor) => session.cargo.all.filter((it) => it.id === chestId(id));
  await until('o baú nas mãos de quem ganhou, e o mapa no fim', () => [ana, caio].every((it) => chests(it).length === 1 && it.session.treasures[0] === null));
  expect(chests(caio)[0]).toMatchObject({ kind: map.chest, at: { in: 'hands', player: String(winner.seat) } });
  for (const [i, it] of [ana, caio].entries()) {
    it.session.work(null);
    it.item = null;
    it.body = bodies[i];
  }
  await bench.put({ [m.cargo(chestId(id)).path]: null, [m.treasure(0).path]: null });
  expect(refusals()).toEqual([]);
}, 60_000);

it('quem perde o lugar, ou o navio, fica sabendo, mesmo sem poder mais ler o mapa', async () => {
  const [, bia, caio] = sailors;
  const reasonOf = ({ events }: Sailor) => events.flatMap((it) => (it.kind === 'ended' ? [it.reason] : []));
  await bench.put({ [m.ship(1).path]: null, [m.player('caio').path]: null });
  await until('o fim da viagem', () => caio.session.status === 'ended');
  expect(['docked', 'expired']).toContain(reasonOf(caio)[0]);
  expect(bia.session.status).toBe('online');
});

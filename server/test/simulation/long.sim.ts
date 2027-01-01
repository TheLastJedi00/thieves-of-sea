import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { nextDawn } from '../../../src/atmosphere/day';
import { startVoyage } from '../../../src/controls/voyage';
import { fullStock, STOCK_KINDS, type Item, type Meat, type StockKind } from '../../../src/items/items';
import type { GearOrder } from '../../../src/items/orders';
import type { CrewReply } from '../../../src/net/api';
import { mapNodes, ROOT, seaTime, type MapNodes, type MapSlots, type Post } from '../../../src/net/schema';
import type { ShipSlot } from '../../../src/net/position';
import { modelOf, OPEN } from '../../../src/net/test-fleet';
import { ADRIFT_TIME } from '../../../src/net/vacancy';
import { HARBORS } from '../../../src/world/harbors';
import { courseAt } from '../../../src/sea/ship-motion';
import { ApiBench, player, type Account } from '../bench';
import { acceleratedRules, FastNet, STEP } from './fast-net';
import { Hold } from './ledger';
import { QUIET, Sailor, type Game } from './sailor';

/**
 * Trinta minutos de um mapa cheio, nos emuladores, com as regras e a API: quatro Bergantins, doze pessoas, combate,
 * quedas, abas escondidas e paradas, disputas, um navio que some e volta e outro que perde a vaga.
 * `npm --prefix server run simulate`. Minutos e semente por `SIM_MINUTES` e `SIM_SEED`.
 */
const MINUTES = Number(process.env.SIM_MINUTES ?? 30);
const SEED = Number(process.env.SIM_SEED ?? 17);
const NAME = 'simulacao';
const CREW = 3;
/** Em viagem estável, a rota e os controles já chegaram a todos há este tempo, em milissegundos. */
const STEADY = 3000;

let state = SEED;
const random = (): number => {
  state = (state + 0x6d2b79f5) | 0;
  let r = Math.imul(state ^ (state >>> 15), 1 | state);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return ((r ^ (r >>> 14)) >>> 0) / 2 ** 32;
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];

const FULL = fullStock(modelOf('brigantine').stores).fresh;

interface Party {
  readonly accounts: readonly Account[];
  readonly sailors: readonly Sailor[];
  reply: CrewReply;
  slot: ShipSlot;
  /** Ninguém a mexe: some de propósito. */
  away: boolean;
}

let bench: ApiBench;
let net: FastNet;
let m: MapNodes;
const parties: Party[] = [];
const everyone = (): Sailor[] => parties.flatMap(({ sailors }) => sailors);
const failures: string[] = [];
const complain = (what: string): void => void (failures.length < 50 && failures.push(`${((net.now - began) / 60_000).toFixed(2)} min: ${what}`));
let began = 0;
let over = false;

/** Um conjunto de medidas, resumido. */
class Spread {
  private readonly values: number[] = [];
  add(value: number): void {
    this.values.push(value);
  }
  at(share: number): number {
    const sorted = this.values.sort((a, b) => a - b);
    return sorted[Math.min(Math.floor(share * sorted.length), sorted.length - 1)] ?? 0;
  }
  toString(digits = 2): string {
    return `mediana ${this.at(0.5).toFixed(digits)}, 99% ${this.at(0.99).toFixed(digits)}, máximo ${this.at(1).toFixed(digits)} (${this.values.length})`;
  }
}
const spreads = { clock: new Spread(), route: new Spread(), moving: new Spread(), body: new Spread(), leap: new Spread(), bumped: new Spread(), handover: new Spread(), takeover: new Spread() };

const call = async (...request: Parameters<ApiBench['call']>): Promise<CrewReply> => {
  const { status, body } = await bench.call(...request);
  if (status >= 400) throw new Error(`${request[1]}: ${JSON.stringify(body)}`);
  return body as CrewReply;
};

/** Deixa o tempo andar até a promessa se cumprir. */
async function through<T>(work: Promise<T>, most = 60_000): Promise<T> {
  let done = false;
  void work.catch(() => undefined).finally(() => (done = true));
  for (let past = 0; !done && past < most; past += STEP) await tick();
  if (!done) throw new Error('A resposta não chegou');
  return work;
}

async function tick(): Promise<void> {
  await net.step();
  for (const sailor of everyone()) sailor.frame();
  watch();
}

/** Cria a tripulação, reúne as três pessoas e zarpa, tudo pela API. */
async function sail(party: Party): Promise<void> {
  const [captain, ...others] = party.accounts;
  const { code } = await call('POST', 'crews', captain, { ship: 'brigantine' });
  for (const mate of others) await call('POST', `crews/${code}/join`, mate);
  party.reply = await call('POST', `crews/${code}/sail`, captain);
  party.slot = party.reply.sailing!.slot;
  for (const sailor of everyone()) sailor.forget([0, 1, 2].map((i) => party.slot * CREW + i));
  const hold = new Hold(FULL);
  for (const sailor of party.sailors) [sailor.hold, sailor.item] = [hold, null];
}

/** Põe o navio perto dos outros, em mar aberto, antes de alguém entrar nele. */
async function gather({ slot }: Party): Promise<void> {
  for (const sailor of everyone()) moved.add(`${sailor.uid}/${slot}`);
  const place = { x: OPEN.x + 90 * (slot % 2), z: OPEN.z + 90 * Math.floor(slot / 2), heading: random() * 6 };
  await bench.services.bank.patch({ [m.voyage(slot).path]: m.voyage(slot).write(startVoyage(place, seaTime(net.now))), [m.anchor(slot).path]: m.anchor(slot).write({ value: 0, rate: 0, since: 0 }) });
}

beforeAll(async () => {
  const people = async (crew: number): Promise<Account[]> => Promise.all(Array.from({ length: CREW }, (_, i) => player(bench, `Marujo ${crew * CREW + i}`)));
  bench = await ApiBench.open(NAME);
  const accounts = await Promise.all([0, 1, 2, 3].map(people));
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST!;
  const owner = { Authorization: 'Bearer owner' };
  const rules = acceleratedRules(readFileSync(new URL('../../../firebase/database.rules.json', import.meta.url), 'utf8'));
  const loaded = await fetch(`http://${host}/.settings/rules.json?ns=${NAME}`, { method: 'PUT', headers: owner, body: rules });
  if (!loaded.ok) throw new Error(await loaded.text());
  net = new FastNet(Date.now(), { delay: 60, jitter: 60, loss: 0.005 }, random, `http://${host}/*.json?ns=${NAME}`);
  await net.begin();
  const [address, port] = host.split(':');
  const game: Game = { net, random, database: { host: address, port: Number(port), name: NAME } };
  accounts.forEach((own, crew) => {
    const sailors = own.map(({ uid }, i) => new Sailor(game, uid, `Marujo ${crew * CREW + i}`, Math.round((random() - 0.5) * 10_000)));
    parties.push({ accounts: own, sailors, reply: null!, slot: 0, away: false });
  });
  // As quatro disputam o mesmo mapa ao mesmo tempo.
  await Promise.all(parties.map(sail));
  expect(new Set(parties.map(({ reply }) => reply.sailing!.map)).size).toBe(1);
  expect(new Set(parties.map(({ slot }) => slot)).size).toBe(4);
  m = mapNodes(parties[0].reply.sailing!.map);
  await Promise.all(parties.map(gather));
  began = net.now;
  await through(Promise.all(everyone().map((sailor) => sailor.open(parties[0].reply.sailing!.map))));
}, 120_000);
afterAll(async () => {
  for (const sailor of everyone()) sailor.shut();
  bench?.close();
  net?.end();
});

// O que se confere a cada passo.

/** Onde cada um via cada navio no passo anterior. */
const seen = new Map<string, { readonly at: number; readonly x: number; readonly z: number }>();
/** Navios que o diretor levou a outro lugar: o próximo salto de cada um é dele. */
const moved = new Set<string>();
/** Desde quando cada navio não tem responsável. */
const headless = new Map<number, number>();
/** As quedas de cada navio: a hora, o que foi, e de que lugar. */
const blackouts = new Map<number, { readonly at: number; readonly what: string }[]>();
/** Quando cada um deixou de ver cada navio, e onde ele estava. */
const gone = new Map<string, { readonly at: number; readonly x: number; readonly z: number }>();

function watch(): void {
  if (!m) return;
  const truth = seaTime(net.now);
  /** Uma vez por segundo. */
  const sample = Math.round((net.now - began) / STEP) % 10 === 0;
  const sailors = everyone().filter(({ session, frozen }) => session && !frozen);
  for (const { slot, sailors: crew, away } of parties) {
    const holders = crew.filter(({ session, frozen }) => session?.responsible && !frozen);
    if (holders.length > 1) complain(`dois responsáveis no navio ${slot}`);
    if (holders.length > 0) {
      const since = headless.get(slot);
      if (since !== undefined) {
        spreads.handover.add((net.now - since) / 1000);
        // Quem ia assumir também pode cair: o prazo conta da última queda nesse navio.
        const during = (blackouts.get(slot) ?? []).filter(({ at }) => at >= since - 15_000);
        const waited = (net.now - Math.max(since, ...during.map(({ at }) => at))) / 1000;
        spreads.takeover.add(waited);
        if (net.now - since > 14_000) report.push(`navio ${slot} sem responsável por ${((net.now - since) / 1000).toFixed(1)} s, ${waited.toFixed(1)} desde a última queda: ${during.map(({ at, what }) => `${what} aos ${((at - since) / 1000).toFixed(1)}`).join(', ')}`);
      }
      headless.delete(slot);
    } else if (!away && crew.some(({ online, steadySince }) => online && net.now >= steadySince + STEADY) && !headless.has(slot)) headless.set(slot, net.now);
    const [captain] = holders;
    const official = captain?.own;
    for (const sailor of sailors) {
      const key = `${sailor.uid}/${slot}`;
      const ship = sailor.session!.ships.find((it) => it.slot === slot);
      const steady = sailor.online && net.now >= sailor.steadySince + STEADY;
      if (!ship) {
        const last = seen.get(key);
        if (last) gone.set(key, { ...last, at: net.now });
        seen.delete(key);
        continue;
      }
      gone.delete(key);
      const { x, z } = courseAt(ship.voyage.course, truth);
      const before = seen.get(key);
      seen.set(key, { at: steady ? net.now : -Infinity, x, z });
      // Além do que a marcha e a deriva mais rápidas permitem.
      if (steady && before?.at === net.now - STEP) {
        const leap = Math.hypot(x - before.x, z - before.z);
        // A volta de um naufrágio: o único salto que vale, e só para um porto.
        if (leap > 50 && HARBORS.some(({ place }) => Math.hypot(place.x - x, place.z - z) < 1)) continue;
        if (leap > 500 && moved.delete(key)) continue;
        // Quem bate para de repente, e os outros só o sabem um atraso depois.
        (ship.voyage.touches?.length ? spreads.bumped : spreads.leap).add(Math.max(0, leap - (9.5 * STEP) / 1000));
      }
      if (!sample || !steady || !official || sailor === captain || net.now < captain.steadySince + STEADY) continue;
      const right = courseAt(official.voyage.course, truth);
      const gap = Math.hypot(x - right.x, z - right.z);
      // A mudança mais recente da rota oficial diz se ela está estável.
      const { speedAt = 0, turnAt = 0, startedAt } = official.voyage.course;
      (truth - Math.max(speedAt, turnAt, startedAt) > STEADY / 1000 ? spreads.route : spreads.moving).add(gap);
    }
  }
  if (!sample) return;
  for (const sailor of sailors) {
    if (!sailor.online || net.now < sailor.steadySince + STEADY) continue;
    spreads.clock.add(Math.abs(sailor.t - truth) * 1000);
    for (const mate of sailor.session!.mates) {
      const other = everyone().find(({ session }) => session?.seat === mate.seat);
      if (!mate.place || !mate.present || !other?.online || net.now < other.steadySince + STEADY || other.vitals.death) continue;
      // Os outros aparecem 250 ms no passado, no relógio de cada um.
      const at = net.now - 250 + (sailor.t - truth) * 1000;
      const [a, b] = [other.tracks.filter((track) => track.at <= at).at(-1), other.tracks.find((track) => track.at > at)];
      if (!a || !b || a.ship !== b.ship || a.ship !== mate.place.ship) continue;
      const share = (at - a.at) / (b.at - a.at);
      spreads.body.add(Math.hypot(a.x + (b.x - a.x) * share - mate.place.x, a.z + (b.z - a.z) * share - mate.place.z));
    }
  }
}

// O diretor: quedas, disputas e reabastecimento.

const tally: Record<string, number> = {};
const count = (what: string): void => void (tally[what] = (tally[what] ?? 0) + 1);

async function fault(party: Party): Promise<void> {
  const fit = party.sailors.filter(({ online }) => online);
  if (fit.length === 0) return;
  // Metade das vezes, cai quem está no comando.
  const sailor = (random() < 0.5 && fit.find(({ session }) => session!.responsible)) || pick(fit);
  const map = party.reply.sailing!.map;
  const kind = pick(['queda', 'queda', 'queda notada tarde', 'aba escondida', 'página parada', 'recarga'] as const);
  count(`${kind}${sailor.session!.responsible ? ' (responsável)' : ''}`);
  blackouts.set(party.slot, [...(blackouts.get(party.slot) ?? []), { at: net.now, what: `${kind} do lugar ${sailor.session!.seat}${sailor.session!.responsible ? ' (responsável)' : ''}` }]);
  if (kind === 'queda' || kind === 'queda notada tarde') {
    sailor.drop(kind === 'queda' ? 0 : 5000 + random() * 55_000);
    await net.sleep(random() < 0.4 ? 500 + random() * 2000 : 3000 + random() * 40_000);
    sailor.restore();
  } else if (kind === 'aba escondida') {
    sailor.session!.hide(true);
    sailor.steadySince = Infinity;
    sailor.frozen = true;
    await net.sleep(5000 + random() * 60_000);
    sailor.frozen = false;
    sailor.session!.hide(false);
  } else if (kind === 'página parada') {
    sailor.steadySince = Infinity;
    sailor.frozen = true;
    await net.sleep(3000 + random() * 20_000);
    sailor.frozen = false;
  } else {
    sailor.shut();
    await net.sleep(1000 + random() * 8000);
    await sailor.open(map);
  }
}

async function faults(): Promise<void> {
  const falling: Promise<void>[] = [];
  while (!over) {
    await net.sleep(6000 + random() * 12_000);
    const party = pick(parties);
    if (!over && !party.away) falling.push(fault(party).catch((error: unknown) => complain(`na queda: ${String(error)}`)));
  }
  await Promise.all(falling);
}

/** Muda um estoque por fora, como a API da 019 fará, e põe a diferença na conta. */
async function supply({ slot, sailors }: Party, kind: StockKind, amount: number): Promise<void> {
  let before = 0;
  const full = fullStock(modelOf('brigantine').stores).fresh[kind];
  await bench.services.bank.transact(m.stock(slot, kind), (stock) => {
    before = stock ?? full;
    return amount;
  });
  sailors[0].hold!.entered[kind] += amount - before;
}

async function stores(): Promise<void> {
  while (!over) {
    await net.sleep(10_000);
    for (const party of parties) {
      if (party.away || party.sailors.some(({ drafted }) => drafted)) continue;
      const { slot } = party;
      const stock = await bench.services.bank.get(`${m.root}/e/${slot}/s`) as Record<string, number> | null;
      for (const kind of STOCK_KINDS) if ((stock?.[kind] ?? Infinity) <= 1 && !party.sailors.some(({ drafted }) => drafted)) await supply(party, kind, fullStock(modelOf('brigantine').stores).fresh[kind]);
    }
  }
}

/** O navio que volta do fundo traz o básico: a conta dos itens dele recomeça, com o que estava nas mãos. */
async function wrecks(): Promise<void> {
  while (!over) {
    await net.sleep(500);
    for (const party of parties) {
      const { slot, sailors } = party;
      const life = m.damage(slot).read(await bench.services.bank.get(m.damage(slot).path))?.damage.life ?? 0;
      const { hold } = sailors[0];
      if (life <= hold!.life) continue;
      count('naufrágios');
      const renewed = new Hold(FULL, life, sailors.flatMap(({ item }) => item?.kind ?? []));
      for (const sailor of sailors) sailor.hold = renewed;
    }
  }
}

/** Todos os da tripulação pedem o mesmo no mesmo instante: só um leva. */
async function dispute(party: Party): Promise<void> {
  const { sailors } = party;
  for (const sailor of sailors) sailor.drafted = true;
  const free = (): void => {
    for (const sailor of sailors) [sailor.drafted, sailor.ready] = [false, false];
  };
  for (let i = 0; i < 80 && sailors.filter(({ ready }) => ready).length < sailors.length; i++) await net.sleep(500);
  const able = sailors.filter(({ ready, canAct }) => ready && canAct);
  if (able.length < 2 || party.away) return free();
  const everyoneDoes = async (what: string, act: (sailor: Sailor) => Promise<boolean>, least = 1): Promise<void> => {
    const won = (await Promise.all(able.map(act))).filter(Boolean).length;
    count(`disputas: ${what}`);
    const whole = able.every(({ online, steadySince }) => online && net.now > steadySince + STEADY);
    if (won > 1 || (won < least && whole)) complain(`disputa de ${what}: ${won} vencedores entre ${able.length}`);
  };
  const orders = (order: (sailor: Sailor) => GearOrder) => async (sailor: Sailor) => (await sailor.order(order(sailor))).done;
  const kind = pick(['item', 'posto', 'assado', 'canhão'] as const);
  if (kind === 'item') {
    await supply(party, 'snake', 1);
    await everyoneDoes('último item', orders(() => ({ kind: 'take', item: 'snake' })));
  } else if (kind === 'posto') {
    const post = pick(['helm', 'table', 'gun1'] as const satisfies readonly Post[]);
    await everyoneDoes('posto', async ({ session }) => (await session?.takePost(post)) ?? false, 0);
    for (const { session } of able) session?.leavePost(post);
  } else if (kind === 'assado') {
    const [cook] = able;
    if ((await cook.order({ kind: 'take', item: 'pork' })).done && cook.item) await cook.order({ kind: 'cook', item: cook.item });
    // O forno estava ocupado: a carne crua sai da mão antes da disputa.
    await cook.emptyHands();
    await net.sleep(3000);
    if (cook.own?.gear.stove.meat) await everyoneDoes('assado', orders(() => ({ kind: 'takeRoast' })));
  } else {
    await Promise.all(able.map(orders(() => ({ kind: 'take', item: 'ball' }))));
    const armed = able.filter(({ item }) => item?.kind === 'ball');
    // Um canhão que outro deixou carregado não tem vencedor.
    if (armed.length === able.length) await everyoneDoes('canhão', orders(({ item }) => ({ kind: 'load', gun: 2, item: item! })), 0);
    await net.sleep(1500);
    await able[0].order({ kind: 'light', gun: 2 });
  }
  await net.sleep(1000);
  free();
}

async function disputes(): Promise<void> {
  while (!over) {
    await net.sleep(5000);
    const party = pick(parties);
    if (!party.away) await dispute(party);
  }
}

/** Todos tentam acender o farol: uma vez por noite. */
async function beacon(): Promise<void> {
  const nights = new Set<number>();
  while (!over) {
    await net.sleep(60_000);
    const lit = (await Promise.all(everyone().filter(({ online }) => online).map(({ session }) => session!.lightBeacon()))).filter(Boolean).length;
    const night = nextDawn(seaTime(net.now));
    if (lit > 1 || (lit === 1 && nights.has(night))) complain(`farol aceso ${lit} vezes na mesma noite`);
    if (lit) nights.add(night);
    tally['farol aceso'] = (tally['farol aceso'] ?? 0) + lit;
  }
}

/** A tripulação inteira cai: o navio some para todos no mesmo instante e volta no lugar. */
async function vanish(party: Party, away: number): Promise<{ readonly x: number; readonly z: number }> {
  party.away = true;
  await net.sleep(80_000);
  for (const sailor of party.sailors) if (!sailor.online) await net.sleep(3000);
  for (const sailor of party.sailors) {
    if (sailor.session && sailor.client?.status === 'online') sailor.drop(0);
    await net.sleep(300);
  }
  const left = net.now;
  await net.sleep(ADRIFT_TIME * 1000 + 5000);
  const others = everyone().filter((it) => it.online && !party.sailors.includes(it) && net.now > it.steadySince + 60_000);
  const lost = others.map((it) => gone.get(`${it.uid}/${party.slot}`)).filter((it) => it !== undefined);
  if (lost.length < others.length) complain(`navio ${party.slot} ainda à vista de ${others.length - lost.length} de ${others.length}`);
  const waits = lost.map(({ at }) => (at - left) / 1000);
  report.push(`navio vazio: some entre ${Math.min(...waits).toFixed(1)} e ${Math.max(...waits).toFixed(1)} s depois da última queda, para ${lost.length}`);
  if (Math.max(...waits) - Math.min(...waits) > 1) complain('o navio vazio não some junto para todos');
  await net.sleep(away * 1000 - ADRIFT_TIME * 1000 - 5000);
  return lost[0];
}

const report: string[] = [];

/** Some por 90 s e volta. */
async function shortAbsence(party: Party): Promise<void> {
  const { life } = party.sailors[0].hold!;
  const place = await vanish(party, 90);
  for (const sailor of party.sailors) sailor.restore();
  await net.sleep(6000);
  const own = party.sailors[0].own!;
  const back = courseAt(own.voyage.course, seaTime(net.now));
  const gap = Math.hypot(back.x - place.x, back.z - place.z);
  report.push(`navio de volta a ${gap.toFixed(2)} m de onde sumiu, velas em ${own.controls.sails.map(({ value }) => value.toFixed(2)).join(' e ')}`);
  if (gap > 3 && party.sailors[0].own!.damage?.life === life) complain(`o navio voltou a ${gap.toFixed(1)} m de onde sumiu`);
  party.away = false;
}

/** Fica fora mais de 10 min: a vaga se libera, e a mesma gente zarpa de novo. */
async function longAbsence(party: Party): Promise<void> {
  await vanish(party, 615);
  // Qualquer pedido de entrada limpa o que venceu.
  await bench.call('POST', 'crews/AAAAAA/join', parties.find((it) => it !== party)!.accounts[0]);
  const slots = Object.values((await bench.services.bank.read(ROOT.slots)) ?? {}) as MapSlots[];
  if (slots.length !== 1 || Object.keys(slots[0].ships).length !== 3) complain('a vaga de quem ficou 10 min fora não se liberou');
  for (const sailor of party.sailors) sailor.restore();
  await net.sleep(5000);
  report.push(`fora por mais de 10 min: ${party.sailors.map(({ endedBy, session }) => endedBy ?? session?.status).join(', ')}`);
  if (party.sailors.some(({ endedBy }) => endedBy !== 'expired')) complain('quem perdeu a vaga não soube');
  for (const sailor of party.sailors) sailor.shut();
  await sail(party);
  await gather(party);
  if (mapNodes(party.reply.sailing!.map).root !== m.root) complain('a vaga livre não foi usada');
  await Promise.all(party.sailors.map((sailor) => sailor.open(party.reply.sailing!.map)));
  party.away = false;
}

/** Confere cada item de cada navio, e se todos a bordo veem o que está no banco. */
async function audit(): Promise<void> {
  const totals = { extra: 0, missing: 0, doubts: 0, used: 0 };
  for (const { slot, sailors } of parties) {
    const read = async <T>(node: { path: string; read(raw: unknown): T | null }): Promise<T | null> => node.read(await bench.services.bank.get(node.path));
    const hold = sailors[0].hold!;
    const cooked: readonly Meat[] = (await read(m.cooked(slot))) ?? [];
    const stove = (await read(m.stove(slot)))?.meat ?? null;
    const hands = await Promise.all(sailors.map(({ session }) => read(m.item(session!.seat))));
    hands.forEach((item, i) => {
      if (JSON.stringify(item) !== JSON.stringify(sailors[i].item)) complain(`na mão de ${sailors[i].nickname}: ${JSON.stringify(sailors[i].item)}, e no banco: ${JSON.stringify(item)}`);
    });
    for (const kind of STOCK_KINDS) {
      const fresh = (await read(m.stock(slot, kind))) ?? fullStock(modelOf('brigantine').stores).fresh[kind];
      const present = fresh + [...cooked, stove, ...hands].filter((it: Item | null) => it?.kind === kind).length;
      const { extra, missing } = hold.verdict(kind, present);
      if (extra || missing) complain(`navio ${slot}, ${kind}: ${present} de ${hold.entered[kind]}, com ${hold.used[kind]} gastos e ${hold.doubts[kind]} em dúvida`);
      totals.extra += extra;
      totals.missing += missing;
      totals.doubts += hold.doubts[kind];
      totals.used += hold.used[kind];
    }
    const [first, ...rest] = sailors.map(({ own }) => own!);
    for (const other of rest) for (const part of ['gear', 'controls', 'posts', 'damage'] as const) {
      const [a, b] = [first, other].map((ship) => JSON.stringify(part === 'gear' ? { ...ship.gear } : ship[part]));
      if (a !== b) complain(`navio ${slot}: ${part} diferente entre dois tripulantes: ${a} e ${b}`);
    }
  }
  report.push(`itens: ${totals.used} gastos, ${totals.doubts} perdidos em quedas, ${totals.extra} a mais, ${totals.missing} a menos sem explicação`);
}

/** O mesmo tiro, nas telas de quem o viu. */
function compareShots(): void {
  const all = new Map<string, Sailor[]>();
  for (const sailor of everyone()) for (const id of sailor.impacts.keys()) all.set(id, [...(all.get(id) ?? []), sailor]);
  let [pairs, unequal, reports] = [0, 0, 0];
  const [apart, late] = [new Spread(), new Spread()];
  for (const [id, sailors] of all) {
    const [first, ...rest] = sailors;
    for (const other of rest) {
      pairs++;
      if (JSON.stringify(first.shots.get(id)) !== JSON.stringify(other.shots.get(id))) reports++;
      const [a, b] = [first.impacts.get(id)!, other.impacts.get(id)!];
      if (a.kind !== b.kind || a.ship !== b.ship) unequal++;
      else {
        apart.add(Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z));
        late.add(Math.abs(a.t - b.t) * 1000);
      }
    }
  }
  if (reports) complain(`${reports} tiros chegaram diferentes`);
  const hulls = [...all].filter(([id, [sailor]]) => sailor.impacts.get(id)!.kind === 'hull').length;
  report.push(`tiros: ${all.size}, ${hulls} em cascos; comparados ${pairs} pares: ${unequal} impactos de outro tipo (${((100 * unequal) / Math.max(pairs, 1)).toFixed(2)}%); distância ${apart}`);
  impacts = { pairs, unequal };
}
let impacts = { pairs: 0, unequal: 0 };

it(`${MINUTES} min de jogo com 4 tripulações e 12 pessoas`, async () => {
  const [first, second] = [parties[1], parties[2]];
  const bytes = new Map(everyone().map(({ uid }) => [uid, net.downloaded.get(uid) ?? 0]));
  const games = everyone().map((sailor) => sailor.play(() => over));
  const jobs = [faults(), disputes(), beacon(), stores(), wrecks()];
  const absences: Promise<void>[] = [];
  const real = performance.now();
  for (let past = 0; past < MINUTES * 60_000; past += STEP) {
    if (past === Math.round(MINUTES * 0.15) * 60_000 && MINUTES >= 5) absences.push(shortAbsence(first).catch((error: unknown) => complain(`ausência curta: ${String(error)}`)));
    if (past === Math.round(MINUTES * 0.4) * 60_000 && MINUTES >= 24) absences.push(longAbsence(second).catch((error: unknown) => complain(`ausência longa: ${String(error)}`)));
    await tick();
  }
  over = true;
  const hours = (net.now - began) / 3_600_000;
  const rates = everyone().map(({ uid }) => ((net.downloaded.get(uid) ?? 0) - bytes.get(uid)!) / 1e6 / hours);
  await through(Promise.all([...games, ...jobs, ...absences]), 200_000);
  for (const sailor of everyone()) if (sailor.client?.status !== 'online') sailor.restore();
  for (const sailor of everyone()) sailor.session?.work(null);
  for (let i = 0; i < (QUIET * 1000) / STEP; i++) await tick();
  for (const sailor of everyone()) if (!sailor.online) complain(`${sailor.nickname} não voltou: ${sailor.session?.status}, ${sailor.client?.status}, ${sailor.endedBy}`);
  await audit();
  compareShots();

  const slots = Object.values((await bench.services.bank.read(ROOT.slots)) ?? {}) as MapSlots[];
  const seats = slots.flatMap(({ ships }) => Object.values(ships).flatMap((it) => it.seats));
  expect(slots.map(({ ships }) => Object.keys(ships).length)).toEqual([4]);
  expect([...seats].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i));
  const players = await bench.services.bank.read(m.players);
  expect(Object.values(players ?? {}).map(({ seat }) => seat).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i));

  const deeds: Record<string, number> = {};
  for (const { tally: own } of everyone()) for (const [what, times] of Object.entries(own)) deeds[what] = (deeds[what] ?? 0) + times;
  const refusals: Record<string, number> = {};
  for (const what of everyone().flatMap(({ refusals }) => refusals)) {
    const kind = what.replaceAll(m.root, 'm').replace(/\/aba[\d-]+(_t)?/g, '').replace(/\d+/g, '#').slice(0, 90);
    refusals[kind] = (refusals[kind] ?? 0) + 1;
  }
  // Escrito direto: o Vitest esconde o console de quem passa.
  process.stdout.write([
    `${MINUTES} min de jogo em ${((performance.now() - real) / 1000).toFixed(0)} s, semente ${SEED}`,
    `feito: ${JSON.stringify(deeds)}`, `quedas e disputas: ${JSON.stringify(tally)}`,
    `tráfego, MB por hora e jogador: de ${Math.min(...rates).toFixed(1)} a ${Math.max(...rates).toFixed(1)}, média ${(rates.reduce((a, b) => a + b) / rates.length).toFixed(1)}`,
    `relógio, ms: ${spreads.clock.toString(0)}`, `navio com a rota estável, m: ${spreads.route}`, `navio com a rota a mudar, m: ${spreads.moving}`,
    `salto do navio num passo, m: ${spreads.leap}`, `salto de quem bate noutro, m: ${spreads.bumped}`, `corpo dos outros, m: ${spreads.body}`, `sem responsável, s: ${spreads.handover}`, `até alguém assumir, s: ${spreads.takeover}`,
    ...report, `recusas: ${JSON.stringify(refusals)}`, ...failures.map((it) => `FALHA ${it}`), '',
  ].join('\n'));

  expect(failures).toEqual([]);
  expect(Math.max(...rates)).toBeLessThan(35);
  expect(spreads.route.at(0.99)).toBeLessThan(0.5);
  expect(spreads.takeover.at(1)).toBeLessThanOrEqual(14);
  // Só salta quem, sem ninguém no comando, tocou o fundo.
  expect(spreads.leap.at(0.99998)).toBeLessThan(0.5);
  expect(spreads.bumped.at(0.999)).toBeLessThan(2);
  // Quem ainda não soube que um navio virou o vê noutro lugar. Só a vítima conta o dano, e na tela dela.
  expect(impacts.unequal / Math.max(impacts.pairs, 1)).toBeLessThan(0.02);
  expect(deeds['tiro repetido'] ?? 0).toBe(0);
  expect(deeds['ferida repetida'] ?? 0).toBe(0);
}, 3_600_000);

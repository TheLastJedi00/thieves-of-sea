import { createHash } from 'node:crypto';
import type { Cargo } from '../../src/cargo/cargo';
import { contractAt, cratePay, metersBetween } from '../../src/economy/contracts';
import { foundAt, isLootTime } from '../../src/economy/loot';
import { CONTRACT_CRATE, CONTRACT_CRATES, crateFrom, crateId, GOODS, STOCK_LIMIT, SUPPLIES, supplyOf } from '../../src/economy/prices';
import { fullStock, STOCK_KINDS, type StockKind } from '../../src/items/items';
import type { ContractReply, MissionReply, MissionRequest, PurchaseReply, PurchaseRequest, SaleReply, SaleRequest } from '../../src/net/api';
import { findFrom, mapNodes, MAX_COURSE_SPEED, MISSION_PATTERN, seaTime, shipFrameId, SHIP_SLOTS, type ActiveContract, type ShipId } from '../../src/net/schema';
import { buyerOf, type Buyer } from '../../src/outposts/outposts';
import { WORLD } from '../../src/player/frames';
import { brigantine } from '../../src/ships/configs/brigantine';
import { galleon } from '../../src/ships/configs/galleon';
import { sloop } from '../../src/ships/configs/sloop';
import type { ShipConfig } from '../../src/ships/types';
import { courseAt } from '../../src/sea/ship-motion';
import { HARBORS } from '../../src/world/harbors';
import { ISLANDS } from '../../src/world/islands';
import { aboard, checkNear, type Aboard } from './aboard';
import { Refusal, type Unchecked } from './errors';
import { earn, entry, isRecent, keyFrom, replyOf, walletFrom, walletPath, type Cause, type Order, type Purse } from './purse';
import { LETTERS } from './random';
import type { Services } from './services';
import { stocksOf } from './stocks';
import { Treasury } from './treasure';
import type { Doc, Edit } from './vault';

const HULLS: Readonly<Record<ShipId, ShipConfig>> = { sloop, brigantine, galleon };
/** Até onde se fala com a Feitoria, em metros: o alcance das mãos, com folga para o atraso da posição. */
const COUNTER_REACH = 15;
/** Até onde o navio fica do lugar de atracar, para o Armazém o abastecer, em metros. */
const SUPPLY_REACH = 150;
/** Um lugar de caixote está livre se não há volume a menos disto, em metros. */
const DROP_ROOM = 0.6;

const missionPath = (id: string): string => `missions/${id}`;
const salePath = (object: string): string => `sales/${object}`;
/** A identidade vira nome de documento, que não pode começar por dois sublinhados. */
const OBJECT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,79}$/;
/** Sai do pedido: repetido, dá a mesma missão. */
const missionId = (uid: string, key: string): string => Array.from(createHash('sha256').update(`${uid} ${key}`).digest().subarray(0, 12), (byte) => LETTERS[byte % LETTERS.length]).join('');

/** Uma missão como o Firestore a guarda. */
interface MissionDoc {
  readonly kind: 'contract';
  readonly crew: string;
  readonly map: string;
  readonly from: string;
  readonly to: string;
  readonly value: number;
  readonly dueAt: number;
  /** Quando foi aceita, em milissegundos. */
  readonly at: number;
  readonly state: 'active' | 'dropped';
}
const missionFrom = (doc: Doc | null): MissionDoc | null => (doc?.kind === 'contract' ? (doc as unknown as MissionDoc) : null);

/** O que uma Feitoria paga por um objeto, e quem recebe: quem entrou na tripulação até `since`, em milissegundos. */
interface Appraisal {
  readonly gold: number;
  readonly since: number;
}
/** Um objeto que se vende: o documento de que o valor sai, se ele depende de um, e a conta. */
export interface Lot {
  readonly path: string | null;
  /** Recusa o que esta Feitoria não compra, ou o que não teve tempo de chegar a ela. */
  appraise(doc: Doc | null, now: number): Appraisal;
}

function buyerAt(post: unknown): Buyer {
  const island = ISLANDS.find(({ id }) => id === post);
  const buyer = island && buyerOf(island);
  if (!buyer) throw new Refusal('invalid');
  return buyer;
}

/** O comércio dos postos. Traz o mapa do mundo e o vento: só as rotas dele carregam este arquivo. */
export class Market {
  private readonly treasury: Treasury;

  constructor(private readonly services: Pick<Services, 'bank' | 'vault' | 'now'>, private readonly purse: Purse) {
    this.treasury = new Treasury(services);
  }

  /** Aceita um contrato, ou dá um mapa do tesouro. Do contrato, o documento da missão se grava por último: com ele, está tudo feito. */
  async accept(uid: string, { key, map, post, kind, to }: Unchecked<MissionRequest>): Promise<MissionReply> {
    const { bank, vault, now } = this.services;
    const id = missionId(uid, keyFrom(key));
    if (kind !== 'contract' && kind !== 'map') throw new Refusal('invalid');
    const buyer = buyerAt(post);
    if (kind === 'map') return this.treasury.accept(await aboard(bank, uid, map), buyer, post as string, key as string, COUNTER_REACH);
    const done = missionFrom(await vault.read(missionPath(id)));
    if (done) return this.replyOf(id, done);

    const who = await aboard(bank, uid, map);
    const { m, slot, ship } = who;
    await checkNear(bank, who, buyer.counter, COUNTER_REACH, now());
    const at = now();
    const offer = typeof to === 'string' ? contractAt(post as string, to, HULLS[ship.ship], seaTime(at)) : null;
    if (!offer) throw new Refusal('offer-gone');

    // Uma por tripulação: quem grava primeiro no nó do navio a tem.
    const numbers = Array.from({ length: CONTRACT_CRATES }, (_, i) => i + 1);
    const { value: active } = await bank.transact(m.contract(slot), (it) => (it ? undefined : { ...offer, id, dueAt: Math.round(offer.dueAt), crates: numbers }));
    if (active?.id !== id) throw new Refusal('mission-active');
    await this.stack(who, buyer, active, seaTime(at));
    const mission: MissionDoc = { kind: 'contract', crew: ship.crew, map: who.map, from: active.from, to: active.to, value: active.value, dueAt: active.dueAt, at, state: 'active' };
    await vault.create(missionPath(id), { ...mission });
    return this.replyOf(id, mission);
  }

  /** Desiste do contrato, ou do mapa do tesouro. O caixote que outra tripulação já levou fica com ela. De novo, ou num que não é seu, não faz nada. */
  async drop(uid: string, map: unknown, id: string): Promise<void> {
    const { bank, vault } = this.services;
    if (!MISSION_PATTERN.test(id)) throw new Refusal('invalid');
    const who = await aboard(bank, uid, map);
    const { m, slot, players } = who;
    await this.treasury.drop(who, id);
    const { changed } = await bank.transact(m.contract(slot), (it) => (it?.id === id ? null : undefined));
    if (!changed) return;
    await vault.write([{ path: missionPath(id), fields: { state: 'dropped' } }]);
    const isOurs = ({ at }: Cargo): boolean =>
      at.in === 'hands' ? Object.values(players).some((it) => it.ship === slot && String(it.seat) === at.player) : at.in !== 'ship' || at.ship === shipFrameId(slot);
    await Promise.all(Array.from({ length: CONTRACT_CRATES }, (_, i) => bank.transact(m.cargo(crateId(id, i + 1)), (it) => (it && isOurs(it) ? null : undefined))));
  }

  /** Põe no chão, ao lado da Feitoria, os caixotes que ainda não estão no mapa. */
  private async stack({ m }: Aboard, { drops }: Buyer, { id, crates }: ActiveContract, t: number): Promise<void> {
    const { bank } = this.services;
    const cargo = m.cargoes.read(await bank.get(m.cargoes.path));
    const taken = (drop: { x: number; z: number }): boolean => cargo.some(({ id: other, at }) => crateFrom(other)?.mission !== id && at.in === 'ground' && at.frame === WORLD.id && Math.hypot(at.x - drop.x, at.z - drop.z) < DROP_ROOM);
    const free = drops.filter((drop) => !taken(drop));
    const places = free.length >= crates.length ? free : drops;
    await bank.patch(Object.fromEntries(crates.flatMap((n, i) => {
      const node = m.cargo(crateId(id, n));
      if (cargo.some((it) => it.id === crateId(id, n))) return [];
      return [[node.path, node.write({ id: crateId(id, n), kind: CONTRACT_CRATE, at: { in: 'ground', frame: WORLD.id, ...places[i], since: t } })]];
    })));
  }

  /**
   * Vende o que quem pede tem nas mãos. A venda, as carteiras e os lançamentos se gravam juntos; só depois o volume some
   * do mapa. Repetido com a mesma chave, termina o que faltou e devolve a mesma resposta.
   */
  async sell(uid: string, { key: rawKey, map, post, object }: Unchecked<SaleRequest>): Promise<SaleReply> {
    const { bank, vault, now } = this.services;
    const key = keyFrom(rawKey);
    if (typeof object !== 'string' || !OBJECT_PATTERN.test(object)) throw new Refusal('invalid');
    const buyer = buyerAt(post);
    /** A resposta de antes, se este pedido já valeu. */
    const before = (sale: Doc | null): SaleReply | null => (sale?.uid === uid && sale.key === key ? (JSON.parse(sale.reply as string) as SaleReply) : null);

    let who: Aboard;
    let lot: Lot;
    let mates: string[];
    try {
      who = await aboard(bank, uid, map);
      const { m, seat, slot, players } = who;
      const [cargo, present] = await Promise.all([bank.read(m.cargo(object)), bank.get(m.presences.path), checkNear(bank, who, buyer.counter, COUNTER_REACH, now())]);
      if (cargo?.at.in !== 'hands' || cargo.at.player !== String(seat)) throw new Refusal('not-holding');
      const found = (await this.lotOf(object, who, buyer, post as string)) ?? (await this.treasury.lotOf(object, who, buyer.counter));
      if (!found) throw new Refusal('worthless');
      lot = found;
      const online = m.presences.read(present);
      mates = [uid, ...Object.entries(players).filter(([other, it]) => other !== uid && it.ship === slot && online.has(it.seat)).map(([other]) => other)];
    } catch (error) {
      // Já vendido, o volume sumiu das mãos: só então vale a pena olhar se foi este pedido.
      const done = error instanceof Refusal ? before(await vault.read(salePath(object))) : null;
      if (!done) throw error;
      await this.clear(map as string, object);
      return done;
    }

    const at = now();
    const reply = await vault.transact<SaleReply | null>([salePath(object), ...mates.map(walletPath), ...(lot.path ? [lot.path] : [])], ([sale, ...docs]) => {
      if (sale) return { result: before(sale), edits: [] };
      const wallets = docs.slice(0, mates.length);
      const { gold, since } = lot.appraise(docs[mates.length] ?? null, at);
      const edits: Edit[] = [];
      let own: SaleReply = { object, gold: 0, wallet: replyOf(walletFrom(wallets[0])) };
      mates.forEach((mate, i) => {
        if (who.players[mate].joinedAt > since) return;
        const wallet = walletFrom(wallets[i]);
        const after = earn(wallet, gold, at);
        if (typeof after === 'number') {
          // Quem já ganhou o máximo só não recebe; se é quem vende, o objeto continua com ele.
          if (mate === uid) throw new Refusal('sale-limit', after);
          return;
        }
        edits.push(...entry(mate, object, wallet, after, { reason: 'sale', ref: object, map: who.map }, at));
        if (mate === uid) own = { object, gold, wallet: replyOf(after) };
      });
      if (edits.length === 0) throw new Refusal('no-share');
      edits.push({ path: salePath(object), fields: { uid, key, at, map: who.map, post: post as string, crew: who.ship.crew, gold, reply: JSON.stringify(own) } });
      return { result: own, edits };
    });
    await this.clear(who.map, object);
    if (!reply) throw new Refusal('sold');
    return reply;
  }

  /**
   * Compra suprimentos para o navio de quem pede. Cobra primeiro e entrega depois, com a marca do pedido no próprio
   * estoque: se a entrega falha, repetir a chave a completa, sem cobrar nem entregar de novo.
   */
  async supply(uid: string, { key: rawKey, map, post, item, count }: Unchecked<PurchaseRequest>): Promise<PurchaseReply> {
    const { bank, now } = this.services;
    const key = keyFrom(rawKey);
    const harbor = HARBORS.find(({ id }) => id === post);
    if (!harbor || !(STOCK_KINDS as readonly unknown[]).includes(item) || !Number.isInteger(count) || (count as number) < 1) throw new Refusal('invalid');
    const [kind, units] = [item as StockKind, count as number];
    const cause: Cause = { reason: 'purchase', ref: `${kind} x${units}`, map: map as string };

    const who = await aboard(bank, uid, map).catch((error: unknown) => error as Refusal);
    let order: Order | null;
    try {
      if (who instanceof Error) throw who;
      const { m, slot, ship } = who;
      const [voyage, stocks] = await Promise.all([bank.read(m.voyage(slot)), bank.read(stocksOf(who.map, slot))]);
      const place = voyage && courseAt(voyage.course, seaTime(now()));
      if (!place || Math.hypot(place.x - harbor.place.x, place.z - harbor.place.z) > SUPPLY_REACH) throw new Refusal('ship-far');
      const basic = fullStock(HULLS[ship.ship].stores).fresh[kind];
      if ((stocks?.fresh[kind] ?? basic) + units > STOCK_LIMIT * basic) throw new Refusal('stock-full');
      order = await this.purse.order(uid, key, cause, (wallet) => ({ ...wallet, gold: wallet.gold - units * SUPPLIES[supplyOf(kind)].gold }));
    } catch (error) {
      // Cheio, ou longe, talvez depois deste mesmo pedido, que se repete.
      order = error instanceof Refusal && error.code !== 'invalid' ? await this.purse.find(uid, key, cause) : null;
      if (!order) throw error;
    }
    if (!(who instanceof Error) && (order.fresh || isRecent(order, now()))) await this.deliver(who, key, kind, units);
    return { item: kind, count: units, wallet: order.reply };
  }

  /** Põe a compra nos baús, uma vez só. */
  private async deliver({ map, slot, ship }: Aboard, key: string, kind: StockKind, units: number): Promise<void> {
    const basic = fullStock(HULLS[ship.ship].stores).fresh[kind];
    await this.services.bank.transact(stocksOf(map, slot), (it) => {
      const { fresh, orders } = it ?? { fresh: {}, orders: [] };
      return orders.includes(key) ? undefined : { fresh: { ...fresh, [kind]: Math.min((fresh[kind] ?? basic) + units, STOCK_LIMIT * basic) }, orders: [...orders, key] };
    });
  }

  /** O que um volume é, pela identidade dele, ou `null` se não se vende. */
  private async lotOf(object: string, who: Aboard, buyer: Buyer, post: string): Promise<Lot | null> {
    const { map, ship } = who;
    const found = findFrom(object);
    if (found) return this.salvaged(found, who, buyer);
    const crate = crateFrom(object);
    if (!crate || crate.n > CONTRACT_CRATES) return null;
    return {
      path: missionPath(crate.mission),
      appraise(doc, now) {
        const mission = missionFrom(doc);
        const own = mission?.crew === ship.crew;
        if (!mission || mission.map !== map || (own && mission.state !== 'active')) throw new Refusal('worthless');
        const gold = cratePay(mission, { own, post, t: seaTime(now) });
        if (gold === null) throw new Refusal('worthless');
        const trip = (metersBetween(mission.from, post)! / MAX_COURSE_SPEED) * 1000;
        if (now < mission.at + trip) throw new Refusal('too-soon', Math.ceil((mission.at + trip - now) / 1000));
        // O caixote próprio se recolhe ao aceitar. Do alheio só se sabe até quando pôde ser pego, para chegar aqui agora.
        return { gold, since: own ? mission.at : now - trip };
      },
    };
  }

  /** Um achado: pela semente do mapa, o que havia naquele ponto naquele ciclo, e quem o registrou enquanto dava. */
  private async salvaged({ map, spot, cycle }: NonNullable<ReturnType<typeof findFrom>>, { map: here, m }: Aboard, { counter }: Buyer): Promise<Lot | null> {
    if (map !== here) return null;
    const { bank } = this.services;
    const [info, claim] = await Promise.all([bank.read(m.info), bank.read(m.claim(spot))]);
    if (!info || !claim || claim.cycle < cycle || (claim.cycle === cycle && !isLootTime(spot, cycle, seaTime(claim.at)))) return null;
    const goods = foundAt(info.seed, spot, cycle);
    if (!goods) return null;
    const trip = (Math.hypot(goods.x - counter.x, goods.z - counter.z) / MAX_COURSE_SPEED) * 1000;
    return {
      path: null,
      appraise(_, now) {
        if (now < claim.at + trip && claim.cycle === cycle) throw new Refusal('too-soon', Math.ceil((claim.at + trip - now) / 1000));
        // Pego de novo num ciclo mais novo, o ponto esqueceu a hora deste: só se sabe até quando pôde ser pego.
        return { gold: GOODS[goods.kind].gold, since: claim.cycle === cycle ? claim.at : Math.min(claim.at, now - trip) };
      },
    };
  }

  /** Tira do mapa um volume vendido, e da missão dele, o caixote. Sem caixotes, a missão acabou. */
  private async clear(map: string, object: string): Promise<void> {
    const { bank } = this.services;
    const m = mapNodes(map);
    const crate = crateFrom(object);
    const quests = crate && ((await bank.get(`${m.root}/k`)) as Record<string, unknown> | null);
    const slot = quests && SHIP_SLOTS.find((n) => m.quests(n).read(quests[n])?.contract?.id === crate.mission);
    await Promise.all([
      bank.patch({ [m.cargo(object).path]: null }),
      this.treasury.clear(m, object),
      typeof slot === 'number' && bank.transact(m.contract(slot), (it) => {
        if (it?.id !== crate!.mission || !it.crates.includes(crate!.n)) return undefined;
        const crates = it.crates.filter((n) => n !== crate!.n);
        return crates.length > 0 ? { ...it, crates } : null;
      }),
    ]);
  }

  private replyOf(id: string, { from, to, value, dueAt }: MissionDoc): ContractReply {
    return { mission: { id, kind: 'contract', from, to, value, dueAt, crates: Array.from({ length: CONTRACT_CRATES }, (_, i) => i + 1) } };
  }
}

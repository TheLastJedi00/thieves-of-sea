import { createHash } from 'node:crypto';
import type { Cargo } from '../../src/cargo/cargo';
import { contractAt } from '../../src/economy/contracts';
import { CONTRACT_CRATE, CONTRACT_CRATES, crateFrom, crateId } from '../../src/economy/prices';
import type { MissionReply, MissionRequest } from '../../src/net/api';
import { MISSION_PATTERN, seaTime, shipFrameId, type ActiveContract, type ShipId } from '../../src/net/schema';
import { buyerOf, type Buyer } from '../../src/outposts/outposts';
import { WORLD } from '../../src/player/frames';
import { brigantine } from '../../src/ships/configs/brigantine';
import { galleon } from '../../src/ships/configs/galleon';
import { sloop } from '../../src/ships/configs/sloop';
import type { ShipConfig } from '../../src/ships/types';
import { ISLANDS } from '../../src/world/islands';
import { aboard, checkNear, type Aboard } from './aboard';
import { Refusal, type Unchecked } from './errors';
import { keyFrom } from './purse';
import { LETTERS } from './random';
import type { Services } from './services';
import type { Doc } from './vault';

const HULLS: Readonly<Record<ShipId, ShipConfig>> = { sloop, brigantine, galleon };
/** Até onde se fala com a Feitoria, em metros: o alcance das mãos, com folga para o atraso da posição. */
const COUNTER_REACH = 15;
/** Um lugar de caixote está livre se não há volume a menos disto, em metros. */
const DROP_ROOM = 0.6;

const missionPath = (id: string): string => `missions/${id}`;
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

function buyerAt(post: unknown): Buyer {
  const island = ISLANDS.find(({ id }) => id === post);
  const buyer = island && buyerOf(island);
  if (!buyer) throw new Refusal('invalid');
  return buyer;
}

/** O comércio dos postos. Traz o mapa do mundo e o vento: só as rotas dele carregam este arquivo. */
export class Market {
  constructor(private readonly services: Pick<Services, 'bank' | 'vault' | 'now'>) {}

  /** Aceita um contrato. O documento da missão se grava por último: com ele, está tudo feito. */
  async accept(uid: string, { key, map, post, kind, to }: Unchecked<MissionRequest>): Promise<MissionReply> {
    const { bank, vault, now } = this.services;
    const id = missionId(uid, keyFrom(key));
    if (kind !== 'contract') throw new Refusal('invalid');
    const buyer = buyerAt(post);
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

  /** Desiste do contrato. O caixote que outra tripulação já levou fica com ela. De novo, ou num que não é seu, não faz nada. */
  async drop(uid: string, map: unknown, id: string): Promise<void> {
    const { bank, vault } = this.services;
    if (!MISSION_PATTERN.test(id)) throw new Refusal('invalid');
    const { m, slot, players } = await aboard(bank, uid, map);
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

  private replyOf(id: string, { from, to, value, dueAt }: MissionDoc): MissionReply {
    return { mission: { id, kind: 'contract', from, to, value, dueAt, crates: Array.from({ length: CONTRACT_CRATES }, (_, i) => i + 1) } };
  }
}

import { createHash } from 'node:crypto';
import { OFFER_TIME } from '../../src/economy/contracts';
import { GOODS } from '../../src/economy/prices';
import { chestFrom, treasureAt, type Chest } from '../../src/economy/treasure';
import type { TreasureReply } from '../../src/net/api';
import { chestSpot, MAX_COURSE_SPEED, seaTime, SHIP_SLOTS, type ActiveTreasure, type MapNodes } from '../../src/net/schema';
import type { Buyer } from '../../src/outposts/outposts';
import { ISLANDS } from '../../src/world/islands';
import { checkNear, type Aboard } from './aboard';
import { Refusal } from './errors';
import type { Lot } from './market';
import { LETTERS } from './random';
import type { Services } from './services';
import type { Doc } from './vault';

/** Um mapa do tesouro como o Firestore o guarda. */
interface TreasureDoc {
  readonly kind: 'map';
  readonly crew: string;
  readonly map: string;
  readonly from: string;
  readonly chest: Chest;
  readonly island: string;
  readonly dig: number;
  readonly at: number;
  /** Quem o pegou, e com que pedido. */
  readonly uid: string;
  readonly key: string;
  readonly state: 'active' | 'dropped';
  /** Quando se desistiu dele, em milissegundos. */
  readonly droppedAt?: number;
}
const treasureFrom = (doc: Doc | null): TreasureDoc | null => (doc?.kind === 'map' ? (doc as unknown as TreasureDoc) : null);
const missionPath = (id: string): string => `missions/${id}`;

/** Quantos tesouros uma tripulação desenterra, do mesmo posto, antes de a Feitoria trocar as ofertas. */
const MOST = 12;
/** Não sai da chave do pedido: se saísse, bastaria desistir e pedir de novo até vir um baú de coroa. */
const treasureId = (...of: readonly (string | number)[]): string => Array.from(createHash('sha256').update(of.join(' ')).digest().subarray(0, 12), (byte) => LETTERS[byte % LETTERS.length]).join('');

/** Os mapas do tesouro. O mapa acaba quando o baú dele é desenterrado (`x`), e o baú vale até ser vendido. */
export class Treasury {
  constructor(private readonly services: Pick<Services, 'bank' | 'vault' | 'now'>) {}

  /** Dá um mapa à tripulação, ou o que ela já tem deste posto. Repetir o pedido completa o que faltou. */
  async accept(who: Aboard, buyer: Buyer, post: string, key: string, reach: number): Promise<TreasureReply> {
    const { bank, vault, now } = this.services;
    const { m, slot, ship, uid } = who;
    const held = await bank.read(m.treasure(slot));
    const doc = held && treasureFrom(await vault.read(missionPath(held.id)));
    if (held && doc?.uid === uid && doc.key === key) return { mission: { ...held, kind: 'map' } };

    await checkNear(bank, who, buyer.counter, reach, now());
    const over = held !== null && (await this.isDug(m, held.id));
    const next = await this.next(who, post);
    const { value: active } = await bank.transact(m.treasure(slot), (it) => (it && it.id !== next.id && !(over && it.id === held.id) ? undefined : next));
    if (active?.id !== next.id) throw new Refusal('mission-active');
    const { id, ...treasure } = next;
    const fields: TreasureDoc = { kind: 'map', crew: ship.crew, map: who.map, ...treasure, at: now(), uid, key, state: 'active' };
    await vault.write([{ path: missionPath(id), fields: { ...fields } }]);
    return { mission: { ...next, kind: 'map' } };
  }

  /** Desiste do mapa. O baú que já se desenterrou segue valendo. */
  async drop({ m, slot }: Aboard, id: string): Promise<void> {
    const { bank, vault, now } = this.services;
    const { changed } = await bank.transact(m.treasure(slot), (it) => (it?.id === id ? null : undefined));
    if (changed && !(await this.isDug(m, id))) await vault.write([{ path: missionPath(id), fields: { state: 'dropped', droppedAt: now() } }]);
  }

  /** Um baú à venda no balcão `counter`, ou `null` se o volume é outra coisa. Recebe quem já estava a bordo quando ele saiu da terra. */
  async lotOf(object: string, { map, m }: Aboard, counter: { readonly x: number; readonly z: number }): Promise<Lot | null> {
    const id = chestFrom(object);
    const dug = id && (await this.services.bank.read(m.claim(chestSpot(id))));
    if (!dug) return null;
    return {
      path: missionPath(id),
      appraise(doc, now) {
        const mission = treasureFrom(doc);
        const island = ISLANDS.find((it) => it.id === mission?.island);
        const spot = mission && island?.digs?.[mission.dig];
        if (!spot || mission.map !== map || (mission.state === 'dropped' && dug.at > mission.droppedAt!)) throw new Refusal('worthless');
        const trip = (Math.hypot(island.x + spot[0] - counter.x, island.z + spot[1] - counter.z) / MAX_COURSE_SPEED) * 1000;
        if (now < dug.at + trip) throw new Refusal('too-soon', Math.ceil((dug.at + trip - now) / 1000));
        return { gold: GOODS[mission.chest].gold, since: dug.at };
      },
    };
  }

  /** Vendido o baú, o mapa some do navio que ainda o tem. */
  async clear(m: MapNodes, object: string): Promise<void> {
    const id = chestFrom(object);
    if (!id) return;
    const { bank } = this.services;
    const quests = (await bank.get(`${m.root}/k`)) as Record<string, unknown> | null;
    const slot = quests && SHIP_SLOTS.find((n) => m.quests(n).read(quests[n])?.map?.id === id);
    if (typeof slot === 'number') await bank.transact(m.treasure(slot), (it) => (it?.id === id ? null : undefined));
  }

  /** O primeiro tesouro deste posto que a tripulação ainda não desenterrou. Muda com as ofertas de contrato. */
  private async next({ map, m, ship }: Aboard, post: string): Promise<ActiveTreasure> {
    const turn = Math.floor(seaTime(this.services.now()) / OFFER_TIME);
    for (let n = 0; n < MOST; n++) {
      const id = treasureId(map, ship.crew, post, turn, n);
      const treasure = treasureAt(post, id);
      if (treasure && !(await this.isDug(m, id))) return { id, from: post, ...treasure };
    }
    throw new Refusal('offer-gone', undefined, 'A Feitoria não tem outro mapa agora. Volte mais tarde.');
  }

  private async isDug(m: MapNodes, id: string): Promise<boolean> {
    return (await this.services.bank.read(m.claim(chestSpot(id)))) !== null;
  }
}

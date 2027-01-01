import type { LiveryReply, LiveryRequest, PurchaseReply, PurchaseRequest } from '../../src/net/api';
import { LIVERY_PARTS, lookFor, readLivery, writeLivery } from '../../src/economy/livery';
import { lookOf, LOOKS, type LookId } from '../../src/economy/prices';
import { aboard, type Aboard } from './aboard';
import { Refusal, type Unchecked } from './errors';
import { BARE, isRecent, keyFrom, type Cause, type Purse } from './purse';
import type { Services } from './services';

/** O Ateliê: o que se compra fica na conta, e daí se veste o navio e a pessoa. */
export class Wardrobe {
  constructor(private readonly services: Pick<Services, 'bank' | 'now'>, private readonly purse: Purse) {}

  /** Compra uma aparência. Não a aplica, e não pede que se esteja no mar: nela só há ouro e conta. */
  async buy(uid: string, { key, item }: Unchecked<PurchaseRequest>): Promise<PurchaseReply> {
    const look = typeof item === 'string' ? lookOf(item) : null;
    if (!look) throw new Refusal('invalid');
    const id = item as LookId;
    const { reply } = await this.purse.order(uid, keyFrom(key), { reason: 'purchase', ref: id, map: null }, (wallet) => {
      if (wallet.owned.includes(id)) throw new Refusal('owned');
      return { ...wallet, gold: wallet.gold - look.gold, owned: [...wallet.owned, id] };
    });
    return { item: id, count: 1, wallet: reply };
  }

  /** Veste o que é da conta. No mar, muda também o navio, para todos, e quem pediu. */
  async wear(uid: string, { key: rawKey, map, livery: rawLivery, outfit }: Unchecked<LiveryRequest>): Promise<LiveryReply> {
    const { bank, now } = this.services;
    const key = keyFrom(rawKey);
    const livery = rawLivery === undefined ? null : readLivery(rawLivery);
    if (rawLivery !== undefined && !livery) throw new Refusal('invalid');
    if (outfit !== undefined && !(Number.isInteger(outfit) && (outfit as number) >= 0 && (outfit as number) <= LOOKS.outfit.options)) throw new Refusal('invalid');
    if ((!livery && outfit === undefined) || (map !== null && typeof map !== 'string')) throw new Refusal('invalid');
    const text = livery && writeLivery(livery);
    const suit = outfit as number | undefined;
    const cause: Cause = { reason: 'livery', ref: `${text ?? '-'} ${suit ?? '-'}`, map };

    let who: Aboard | null = null;
    try {
      if (map !== null) who = await aboard(bank, uid, map);
    } catch (error) {
      // O navio já saiu do mapa, e este pedido tinha valido.
      const done = error instanceof Refusal ? await this.purse.find(uid, key, cause) : null;
      if (!done) throw error;
      return { wallet: done.reply };
    }
    const order = await this.purse.order(uid, key, cause, (wallet) => {
      const needs = [...(livery ? LIVERY_PARTS.map((part) => lookFor(part, livery[part])) : []), ...(suit === undefined ? [] : [lookFor('outfit', suit)])];
      if (needs.some((look) => look !== null && !wallet.owned.includes(look))) throw new Refusal('not-owned');
      return { ...wallet, livery: text ?? wallet.livery, outfit: suit ?? wallet.outfit };
    });
    if (who && (order.fresh || isRecent(order, now()))) await this.show(who, order.fresh ? order.reply : await this.purse.read(uid), { ship: text !== null, body: suit !== undefined });
    return { wallet: order.reply };
  }

  /** Grava no mapa o que se veste agora, se o navio e a pessoa ainda são os mesmos. */
  private async show({ uid, m, slot, ship, seat }: Aboard, { livery, outfit }: { readonly livery: string; readonly outfit: number }, what: { readonly ship: boolean; readonly body: boolean }): Promise<void> {
    const { bank } = this.services;
    const painted = livery === BARE ? undefined : livery;
    await Promise.all([
      what.ship && bank.transact(m.ship(slot), (it) => (it && it.crew === ship.crew && it.livery !== painted ? { ...it, livery: painted } : undefined)),
      what.body && bank.transact(m.player(uid), (it) => (it && it.seat === seat && (it.outfit ?? 0) !== outfit ? { ...it, outfit: outfit || undefined } : undefined)),
    ]);
  }
}

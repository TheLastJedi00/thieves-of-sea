import { IDLE_CANNON, lightFuse, load } from '../combat/cannon';
import { toggleMarker, type MarkerOutcome } from '../controls/chart-markers';
import type { ChartView } from '../controls/chart';
import { cook, EMPTY_STOVE, rest, takeOut } from '../items/galley';
import { freshItem, fullStock, isAmmo, isMeat, isStorable, type Item, type Meat, type StockConfig, type StockKind } from '../items/items';
import { refusal, type GearOrder, type GearReply } from '../items/orders';
import type { ShipSlot } from './position';
import { LIMITS, settled, type MapNodes, type NodeRef, type Post } from './schema';
import { DeniedError, type Transport } from './transport';

/**
 * O que a tripulação muda por transação: estoque, fogão, carga dos canhões, luminárias, marcadores e postos. Cada
 * pedido mexe num nó só, o menor possível. Nó vazio vale o de um navio novo.
 */
export class GearDesk {
  private readonly full: Readonly<Record<StockKind, number>>;
  /** Postos que este jogador quer ter. */
  private readonly wanted = new Set<Post>();
  /** Os que uma queda levou, e que o servidor pode ainda dar por ocupados. */
  private lapsed: readonly Post[] = [];

  constructor(
    private readonly transport: Transport,
    private readonly nodes: MapNodes,
    private readonly slot: ShipSlot,
    private readonly seat: number,
    stores: StockConfig,
    /** Quando a água no porão apagou o fogão. */
    private readonly fireOutAt: () => number = () => Infinity,
  ) {
    this.full = fullStock(stores).fresh;
  }

  /** `cooked`: as carnes assadas como quem pede as vê. O item que se dá ao navio já saiu da mão, também no banco. */
  async order(order: GearOrder, cooked: readonly Meat[], t: number): Promise<GearReply> {
    try {
      if (order.kind === 'take') {
        const count = await this.draw(order.item, order.count ?? 1);
        return count > 0 ? { done: true, item: freshItem(order.item), ...(count > 1 && { count }) } : { done: false, reason: refusal(order) };
      }
      const item = await this.serve(order, cooked, t);
      if (item === undefined) return { done: false, reason: refusal(order) };
      return { done: true, item: item && settled(this.nodes.item(this.seat), item) };
    } catch (error) {
      // Recusado não mudou nada: é como chegar tarde. Interrompido, não se sabe.
      return { done: false, reason: error instanceof DeniedError ? refusal(order) : 'lost' };
    }
  }

  /** Tira até `most` itens novos do baú, e diz quantos vieram. */
  private async draw(item: StockKind, most: number): Promise<number> {
    let count = 0;
    const taken = await this.change(this.nodes.stock(this.slot, item), (stock) => {
      const left = stock ?? this.full[item];
      count = Math.min(most, left);
      return count > 0 ? left - count : undefined;
    });
    return taken ? count : 0;
  }

  /** O item que veio para a mão, `null` se nenhum, ou `undefined` se não deu. */
  private async serve(order: Exclude<GearOrder, { kind: 'take' }>, cooked: readonly Meat[], t: number): Promise<Item | null | undefined> {
    const { nodes, slot } = this;
    const given = (done: boolean): null | undefined => (done ? null : undefined);
    switch (order.kind) {
      case 'takeCooked': {
        const wanted = cooked[order.index];
        if (!wanted) return undefined;
        const same = (meat: Meat | undefined): boolean => meat?.kind === wanted.kind && meat.cooked === wanted.cooked;
        // Se a lista andou, a carne escolhida está noutra linha.
        const taken = await this.change(nodes.cooked(slot), (list) => {
          const at = same(list?.[order.index]) ? order.index : (list ?? []).findIndex(same);
          return at < 0 ? undefined : list!.filter((_, i) => i !== at);
        });
        return taken ? wanted : undefined;
      }
      case 'store': {
        const { item, rest = [] } = order;
        if (!isStorable(item)) return undefined;
        // Uma pilha é toda igual: toda crua, num nó, ou toda assada, no outro.
        const pile = [...rest, item].filter(isStorable);
        if (isMeat(item) && item.cooked > 0) return given(await this.change(nodes.cooked(slot), (list) => ((list?.length ?? 0) + pile.length <= LIMITS.maxCooked ? [...(list ?? []), ...pile.filter(isMeat)] : undefined)));
        return given(await this.change(nodes.stock(slot, item.kind), (count) => ((count ?? this.full[item.kind]) + pile.length <= LIMITS.maxStock ? (count ?? this.full[item.kind]) + pile.length : undefined)));
      }
      case 'cook': {
        const { item } = order;
        return isMeat(item) ? given(await this.change(nodes.stove(slot), (stove) => cook(stove ?? EMPTY_STOVE, item, t) ?? undefined)) : undefined;
      }
      case 'takeRoast': {
        let meat: Meat | undefined;
        const taken = await this.change(nodes.stove(slot), (stove) => {
          const out = takeOut(stove ?? EMPTY_STOVE, t, this.fireOutAt());
          meat = out?.meat;
          return out?.stove;
        });
        return taken ? meat : undefined;
      }
      case 'load': {
        const { item } = order;
        return isAmmo(item) ? given(await this.change(nodes.charge(slot, order.gun), (charge) => load({ ...IDLE_CANNON, ...charge }, item, t) ?? undefined)) : undefined;
      }
      case 'light':
        return given(await this.change(nodes.charge(slot, order.gun), (charge) => lightFuse({ ...IDLE_CANNON, ...charge }, t) ?? undefined));
      case 'lamp':
        return given(await this.change(nodes.lamp(slot, order.lamp), (lit) => !(lit ?? true)));
    }
  }

  /** A água a bordo vai mudar em `t`: grava o que já assou até ali, com o fogo apagado em `outAt`. */
  async tend(t: number, outAt: number): Promise<void> {
    await this.change(this.nodes.stove(this.slot), (stove) => {
      const rested = stove && rest(stove, t, outAt);
      return rested && rested !== stove ? rested : undefined;
    }).catch(() => undefined);
  }

  async toggleMarker(view: ChartView): Promise<MarkerOutcome | 'lost'> {
    let outcome: MarkerOutcome = 'full';
    try {
      await this.change(this.nodes.markers(this.slot), (markers) => {
        const toggled = toggleMarker(markers ?? [], view);
        ({ outcome } = toggled);
        return outcome === 'full' ? undefined : toggled.markers;
      });
      return outcome;
    } catch {
      return 'lost';
    }
  }

  /** Assume um posto vago: falso se já é de alguém, ou se quem pediu desistiu antes da resposta. */
  async takePost(post: Post): Promise<boolean> {
    const { path } = this.nodes.post(this.slot, post);
    this.wanted.add(post);
    try {
      // Antes de assumir: uma queda logo depois não deixa o posto preso. As regras só apagam o que é de quem caiu.
      void this.transport.onDisconnect({ [path]: null }).catch(() => undefined);
      const taken = await this.change(this.nodes.post(this.slot, post), (seat) => (seat === null || seat === this.seat ? this.seat : undefined));
      if (taken && !this.wanted.has(post)) {
        this.clear(post);
        return false;
      }
      if (!taken) this.wanted.delete(post);
      return taken;
    } catch {
      this.wanted.delete(post);
      return false;
    }
  }

  leavePost(post: Post): void {
    if (this.wanted.delete(post)) this.clear(post);
  }

  /** A conexão caiu, e os postos foram com ela. */
  dropPosts(): void {
    this.lapsed = [...this.lapsed, ...this.wanted];
    this.wanted.clear();
  }

  /** A conexão voltou: os postos de antes ficam vagos sem esperar que o servidor note a queda. */
  clearLapsed(): void {
    for (const post of this.lapsed) if (!this.wanted.has(post)) this.clear(post);
    this.lapsed = [];
  }

  private clear(post: Post): void {
    const { path } = this.nodes.post(this.slot, post);
    // A vista da mesa é de quem a assumiu.
    void this.transport.write({ [path]: null, ...(post === 'table' && { [this.nodes.view(this.slot).path]: null }) }).catch(() => undefined);
    void this.transport.cancelDisconnect([path]).catch(() => undefined);
  }

  private async change<T>(ref: NodeRef<T>, change: (value: T | null) => T | undefined): Promise<boolean> {
    const { committed } = await this.transport.transact(ref.path, (raw) => {
      const value = ref.read(raw);
      // Um dado estranho não vale como vazio.
      if (value === null && raw !== null) return undefined;
      const next = change(value);
      return next === undefined ? undefined : ref.write(next);
    });
    return committed;
  }
}

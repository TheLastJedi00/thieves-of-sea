import type { ContractReply, PurchaseReply, SaleReply, TreasureReply, WalletReply } from './api';
import type { ApiClient } from './api-client';
import { CallError } from './call-error';
import type { LookId } from '../economy/prices';
import type { StockKind } from '../items/items';
import { newKey } from './request-key';

/** A conta deste jogador na API, e se ela só existe neste navegador. */
export interface Bank extends Pick<ApiClient, 'profile' | 'accept' | 'abandon' | 'sell' | 'buy' | 'wear'> {
  readonly anonymous: boolean;
}

export const SILENT = 'A feitoria não responde. Tente de novo.';
/** Falhas que não dizem se o pedido valeu: insiste-se com a mesma chave. */
const UNSURE: readonly string[] = ['offline', 'internal', 'busy', 'signed-out'];

/** O que dizer de um pedido que falhou. */
export const refusalText = (error: unknown): string => (error instanceof CallError && !UNSURE.includes(error.code) ? error.message : SILENT);

/**
 * Leva à API o que se faz nos balcões, um pedido por vez, e guarda a carteira como ela a disse por último. Nada aqui
 * adianta um resultado: enquanto a resposta não vem, o ouro e o objeto são os de antes.
 */
export class Teller {
  /** `null` até a primeira resposta. */
  wallet: WalletReply | null = null;
  busy = false;
  /** A chave de cada pedido que pode ter valido sem que se soubesse. */
  private readonly keys = new Map<string, string>();
  /** Sobe a cada carteira que chega: uma leitura pedida antes já não vale. */
  private version = 0;
  private reading: Promise<number> | null = null;

  constructor(readonly bank: Bank, readonly map: string, private readonly makeKey: () => string = newKey) {}

  /** Relê a carteira, e diz quanto o ouro mudou. */
  refresh(): Promise<number> {
    return (this.reading ??= this.read().finally(() => (this.reading = null)));
  }

  sell(post: string, object: string): Promise<SaleReply> {
    return this.settle(`sell ${object}`, (key) => this.bank.sell({ key, map: this.map, post, object }));
  }

  supply(post: string, item: StockKind, count: number): Promise<PurchaseReply> {
    return this.settle(`supply ${item} ${count}`, (key) => this.bank.buy({ key, map: this.map, post, item, count }));
  }

  buyLook(item: LookId): Promise<PurchaseReply> {
    return this.settle(`look ${item}`, (key) => this.bank.buy({ key, item }));
  }

  wear(look: { readonly livery?: string; readonly outfit?: number }): Promise<{ readonly wallet: WalletReply }> {
    return this.settle(`wear ${JSON.stringify(look)}`, (key) => this.bank.wear({ key, map: this.map, ...look }));
  }

  accept(post: string, to: string): Promise<ContractReply> {
    return this.once(`accept ${post} ${to}`, (key) => this.bank.accept({ key, map: this.map, post, kind: 'contract', to }) as Promise<ContractReply>);
  }

  /** Um mapa do tesouro. */
  takeMap(post: string): Promise<TreasureReply> {
    return this.once(`map ${post}`, (key) => this.bank.accept({ key, map: this.map, post, kind: 'map' }) as Promise<TreasureReply>);
  }

  abandon(mission: string): Promise<void> {
    return this.once(`abandon ${mission}`, () => this.bank.abandon(this.map, mission));
  }

  private async read(): Promise<number> {
    const { version } = this;
    const { wallet } = await this.bank.profile();
    if (version !== this.version) return 0;
    const before = this.wallet?.gold ?? wallet.gold;
    this.keep(wallet);
    return wallet.gold - before;
  }

  private keep(wallet: WalletReply): void {
    this.version++;
    this.wallet = wallet;
  }

  private async settle<T extends { readonly wallet: WalletReply }>(what: string, ask: (key: string) => Promise<T>): Promise<T> {
    const reply = await this.once(what, ask);
    this.keep(reply.wallet);
    return reply;
  }

  private async once<T>(what: string, ask: (key: string) => Promise<T>): Promise<T> {
    if (this.busy) throw new CallError('busy', SILENT);
    this.busy = true;
    const key = this.keys.get(what) ?? this.makeKey();
    this.keys.set(what, key);
    try {
      const reply = await ask(key);
      this.keys.delete(what);
      return reply;
    } catch (error) {
      if (error instanceof CallError && !UNSURE.includes(error.code)) this.keys.delete(what);
      throw error;
    } finally {
      this.busy = false;
    }
  }
}

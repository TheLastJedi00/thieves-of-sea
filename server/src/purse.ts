import type { WalletReply } from '../../src/net/api';
import { PLAIN, writeLivery } from '../../src/economy/livery';
import { SALE_LIMITS, type LookId } from '../../src/economy/prices';
import { Refusal } from './errors';
import type { Doc, Edit, Vault } from './vault';

/** O ouro de uma conta. O saldo é sempre a soma dos lançamentos. */
export interface Wallet extends WalletReply {
  /** Quando começou a hora, e o dia, em que se conta o que ela ganha vendendo, e quanto já foi. */
  readonly hourAt: number;
  readonly hourGold: number;
  readonly dayAt: number;
  readonly dayGold: number;
}
/** O navio sem nada comprado: no mapa, nem se escreve. */
export const BARE = writeLivery(PLAIN);
export const EMPTY_WALLET: Wallet = { gold: 0, owned: [], livery: BARE, outfit: 0, hourAt: 0, hourGold: 0, dayAt: 0, dayGold: 0 };

/** Por que o ouro mudou: o que se vendeu, comprou ou vestiu. */
export interface Cause {
  readonly reason: 'sale' | 'purchase' | 'livery';
  /** O objeto, ou o que se pediu. */
  readonly ref: string;
  readonly map: string | null;
}

export interface Order {
  /** A carteira logo depois deste pedido: repetido, é a mesma. */
  readonly reply: WalletReply;
  /** Falso se a chave já tinha sido usada. */
  readonly fresh: boolean;
  /** Quando valeu, em milissegundos. */
  readonly at: number;
}

export const walletPath = (uid: string): string => `wallets/${uid}`;
export const ledgerPath = (uid: string): string => `${walletPath(uid)}/ledger`;

/** Por quanto tempo um pedido repetido ainda completa no mapa o que uma falha deixou pela metade, em milissegundos. */
const RECENT = 2 * 60_000;
export const isRecent = ({ at }: Pick<Order, 'at'>, now: number): boolean => now < at + RECENT;

/** As chaves são do cliente, e viram nomes de documento. */
const KEY_PATTERN = /^[A-Za-z0-9-]{8,40}$/;
export function keyFrom(raw: unknown): string {
  if (typeof raw !== 'string' || !KEY_PATTERN.test(raw)) throw new Refusal('invalid');
  return raw;
}

export function walletFrom(doc: Doc | null): Wallet {
  const { owned = '', ...rest } = { ...doc } as unknown as Omit<Wallet, 'owned'> & { owned?: string };
  return { ...EMPTY_WALLET, ...rest, owned: owned.split(' ').filter(Boolean) as LookId[] };
}
export const replyOf = ({ gold, owned, livery, outfit }: Wallet): WalletReply => ({ gold, owned, livery, outfit });

/** O pedido que um lançamento guarda. Recusa a chave que já foi de outro. */
function orderFrom(done: Doc, { reason, ref }: Cause): Order {
  if (done.reason !== reason || done.ref !== ref) throw new Refusal('invalid');
  return { reply: JSON.parse(done.reply as string) as WalletReply, fresh: false, at: done.at as number };
}

/** A carteira nova e o lançamento que a explica: gravam-se juntos. */
export function entry(uid: string, id: string, before: Wallet, after: Wallet, { reason, ref, map }: Cause, at: number): readonly [wallet: Edit, ledger: Edit] {
  if (after.gold < 0) throw new Refusal('no-gold');
  return [
    { path: walletPath(uid), fields: { ...after, owned: after.owned.join(' ') } },
    { path: `${ledgerPath(uid)}/${id}`, fields: { gold: after.gold - before.gold, reason, ref, map, balance: after.gold, at, reply: JSON.stringify(replyOf(after)) } },
  ];
}

/** As janelas em que se conta o que uma conta ganha vendendo, em milissegundos: cada uma começa na primeira venda. */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A carteira com o ouro de uma venda, ou quantos segundos faltam para ela caber nos limites. */
export function earn(wallet: Wallet, gold: number, now: number): Wallet | number {
  const inHour = now < wallet.hourAt + HOUR;
  const inDay = now < wallet.dayAt + DAY;
  const after: Wallet = {
    ...wallet, gold: wallet.gold + gold,
    hourAt: inHour ? wallet.hourAt : now, hourGold: (inHour ? wallet.hourGold : 0) + gold,
    dayAt: inDay ? wallet.dayAt : now, dayGold: (inDay ? wallet.dayGold : 0) + gold,
  };
  const freeAt = after.dayGold > SALE_LIMITS.day ? after.dayAt + DAY : after.hourGold > SALE_LIMITS.hour ? after.hourAt + HOUR : now;
  return freeAt > now ? Math.ceil((freeAt - now) / 1000) : after;
}

/** As carteiras, no Firestore. */
export class Purse {
  constructor(private readonly vault: Pick<Vault, 'read' | 'readAll' | 'transact'>, private readonly now: () => number) {}

  async read(uid: string): Promise<Wallet> {
    return walletFrom(await this.vault.read(walletPath(uid)));
  }

  async readAll(uids: readonly string[]): Promise<Wallet[]> {
    return uids.length === 0 ? [] : (await this.vault.readAll(uids.map(walletPath))).map(walletFrom);
  }

  /** O que vestem, para entrar no mar. Sem o Firestore, a aparência de graça: a loja fechada não segura o navio. */
  async looksOf(uids: readonly string[]): Promise<Wallet[]> {
    return this.readAll(uids).catch((error: unknown) => {
      console.error(error);
      return uids.map(() => EMPTY_WALLET);
    });
  }

  /** Um pedido que já valeu, ou `null`. */
  async find(uid: string, key: string, cause: Cause): Promise<Order | null> {
    const done = await this.vault.read(`${ledgerPath(uid)}/${key}`);
    return done && orderFrom(done, cause);
  }

  /** Muda a carteira uma vez por `key`, que é também o nome do lançamento. */
  order(uid: string, key: string, cause: Cause, change: (wallet: Wallet) => Wallet): Promise<Order> {
    return this.vault.transact<Order>([walletPath(uid), `${ledgerPath(uid)}/${key}`], ([doc, done]) => {
      if (done) return { result: orderFrom(done, cause), edits: [] };
      const at = this.now();
      const before = walletFrom(doc);
      const after = change(before);
      return { result: { reply: replyOf(after), fresh: true, at }, edits: entry(uid, key, before, after, cause, at) };
    });
  }
}

import type { ProfileReply } from '../../src/net/api';
import { CREW_SIZE, ROOT, type ShipId } from '../../src/net/schema';
import { Refusal } from './errors';
import { cleanNickname } from './nicknames';
import type { Services } from './services';
import type { Doc, Edit } from './vault';

const pathOf = (uid: string): string => `profiles/${uid}`;
/** Ouro e compras (019): somem com a conta. */
const walletOf = (uid: string): string => `wallets/${uid}`;
/** A escolha entre duas contas, com a que fica, enquanto a outra não some: não se desfaz no meio. */
const choiceOf = (a: string, b: string): string => `choices/${[a, b].sort().join('_')}`;

const isShip = (value: unknown): value is ShipId => typeof value === 'string' && Object.hasOwn(CREW_SIZE, value);
const replyOf = (doc: Doc | null): ProfileReply => ({
  nickname: (doc?.nickname as string | undefined) ?? null,
  lastShip: isShip(doc?.lastShip) ? doc.lastShip : null,
  createdAt: (doc?.createdAt as number | undefined) ?? null,
  updatedAt: (doc?.updatedAt as number | undefined) ?? null,
});

/** Perfis no Firestore, um documento por conta. */
export class Profiles {
  constructor(
    private readonly services: Pick<Services, 'vault' | 'accounts' | 'bank' | 'now'>,
    /** Tira a conta da tripulação em que estiver. */
    private readonly quit: (uid: string) => Promise<void>,
  ) {}

  async read(uid: string): Promise<ProfileReply> {
    return replyOf(await this.services.vault.read(pathOf(uid)));
  }

  /** O apelido, que é preciso ter para entrar numa tripulação. */
  async nicknameOf(uid: string): Promise<string> {
    const { nickname } = await this.read(uid);
    if (nickname === null) throw new Refusal('no-nickname');
    return nickname;
  }

  async rename(uid: string, raw: unknown): Promise<ProfileReply> {
    const nickname = cleanNickname(raw);
    if (nickname === null) throw new Refusal('bad-nickname');
    const { vault, now } = this.services;
    const before = await vault.read(pathOf(uid));
    const fields: Doc = { nickname, createdAt: before?.createdAt ?? now(), updatedAt: now() };
    await vault.write([{ path: pathOf(uid), fields }]);
    return replyOf({ ...before, ...fields });
  }

  async sailed(uid: string, lastShip: ShipId): Promise<void> {
    await this.services.vault.write([{ path: pathOf(uid), fields: { lastShip, updatedAt: this.services.now() } }]);
  }

  /** Apaga tudo o que é da conta, e ela por último: se algo falha no meio, o token ainda vale para pedir de novo. */
  async remove(uid: string): Promise<void> {
    const { vault, bank, accounts } = this.services;
    await this.quit(uid);
    await vault.write([pathOf(uid), walletOf(uid)].map((path): Edit => ({ path, fields: null })));
    await bank.patch({ [ROOT.quota(uid).path]: null });
    await accounts.remove(uid);
  }

  /**
   * Fica com o progresso de `uid` e apaga o da outra conta, da qual se prova a posse com o token. Uma das duas é a
   * anônima. Nada muda na que fica, e repetir termina o que uma falha deixou pela metade.
   */
  async keep(uid: string, drop: unknown): Promise<ProfileReply> {
    const { vault, accounts } = this.services;
    if (typeof drop !== 'string') throw new Refusal('invalid');
    const other = await accounts.verify(drop);
    if (other === uid) throw new Refusal('invalid');
    const choice = choiceOf(uid, other);
    // Antes de conferir as contas: de dois pedidos opostos ao mesmo tempo, só um passa.
    if (!(await vault.create(choice, { keep: uid })) && (await vault.read(choice))?.keep !== uid) throw new Refusal('conflict');
    const [kept, dropped] = await Promise.all([accounts.find(uid), accounts.find(other)]);
    const refusal = !kept ? new Refusal('signed-out') : dropped && kept.anonymous === dropped.anonymous ? new Refusal('invalid') : null;
    if (!refusal) await this.remove(other);
    await vault.write([{ path: choice, fields: null }]);
    if (refusal) throw refusal;
    return this.read(uid);
  }
}

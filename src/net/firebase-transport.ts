import { get, goOffline, goOnline, onDisconnect, onValue, ref, runTransaction, update, type Database } from 'firebase/database';
import type { Json } from './codec';
import { DeniedError, LostError, type Changes, type LinkStatus, type Transacted, type Transport, type Unsubscribe } from './transport';

/**
 * O transporte do jogo em rede. Só este arquivo e `firebase.ts` conhecem o SDK, e os dois só se baixam para jogar em
 * rede. Cada transporte tem o próprio banco, que `release` joga fora: o SDK guarda o que não conseguiu gravar, e uma
 * conexão nova não pode herdar as gravações da antiga.
 */
export class FirebaseTransport implements Transport {
  status: LinkStatus = 'connecting';
  serverOffset = 0;
  private readonly statusListeners = new Set<(status: LinkStatus) => void>();
  private readonly receiveListeners = new Set<(path: string, value: Json) => void>();
  private readonly stops: Unsubscribe[];
  /** O que falha se a conexão cair, e o que só falha se ela se encerrar. */
  private readonly lost = new Set<(error: Error) => void>();
  private readonly waiting = new Set<(error: Error) => void>();

  /** `page`: a janela. O navegador guarda congelada, com a conexão aberta, a página que se deixa por outra. */
  constructor(protected readonly db: Database, private readonly release: () => void = () => {}, page?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>) {
    const [leave, back] = [() => goOffline(db), () => goOnline(db)];
    page?.addEventListener('pagehide', leave);
    page?.addEventListener('pageshow', back);
    this.stops = [
      () => page?.removeEventListener('pagehide', leave),
      () => page?.removeEventListener('pageshow', back),
      onValue(ref(db, '.info/serverTimeOffset'), (it) => (this.serverOffset = it.val() as number)),
      onValue(ref(db, '.info/connected'), (it) => {
        if (it.val()) this.setStatus('online');
        else if (this.status === 'online') {
          this.setStatus('offline');
          this.fail(this.lost, 'A conexão caiu');
        }
      }),
    ];
  }

  onStatus(listener: (status: LinkStatus) => void): Unsubscribe {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onReceive(listener: (path: string, value: Json) => void): Unsubscribe {
    this.receiveListeners.add(listener);
    return () => this.receiveListeners.delete(listener);
  }

  watch(path: string, listener: (value: Json) => void): Unsubscribe {
    if (this.status === 'closed') return () => {};
    return onValue(ref(this.db, path), (it) => {
      const value = it.val() as Json;
      for (const receive of [...this.receiveListeners]) receive(path, value);
      listener(value);
    }, () => {
      this.refused(`ler ${path}`);
      listener(null);
    });
  }

  read(path: string): Promise<Json> {
    return this.ask(`ler ${path}`, async () => (await get(ref(this.db, path))).val() as Json);
  }

  write(changes: Changes): Promise<void> {
    if (this.status === 'closed') return Promise.reject(new LostError('Conexão encerrada'));
    // Nada a gravar: o SDK recusaria o pedido vazio.
    if (Object.keys(changes).length === 0) return Promise.resolve();
    return this.settle(`gravar ${Object.keys(changes).join(', ')}`, this.waiting, () => update(ref(this.db), changes));
  }

  transact(path: string, change: (value: Json) => Json | undefined): Promise<Transacted> {
    let over = false;
    return this.ask(`transação em ${path}`, async () => {
      const at = ref(this.db, path);
      let stop: Unsubscribe = () => {};
      // Sem escutar o nó, a transação começaria de um vazio que não é verdade.
      await new Promise<void>((resolve, reject) => (stop = onValue(at, () => resolve(), reject)));
      try {
        // Quem pediu já soube da queda: o SDK não pode tentar de novo ao voltar.
        const { committed, snapshot } = await runTransaction(at, (value: Json) => (over ? undefined : change(value)), { applyLocally: false });
        return { committed, value: snapshot.val() as Json };
      } finally {
        stop();
      }
    }).finally(() => (over = true));
  }

  onDisconnect(changes: Changes): Promise<void> {
    return this.ask(`ao cair, ${Object.keys(changes).join(', ')}`, async () => {
      await Promise.all(Object.entries(changes).map(([path, value]) => onDisconnect(ref(this.db, path)).set(value)));
    });
  }

  cancelDisconnect(paths: readonly string[]): Promise<void> {
    return this.ask('desistir da queda', async () => {
      await Promise.all(paths.map((path) => onDisconnect(ref(this.db, path)).cancel()));
    });
  }

  close(): void {
    if (this.status === 'closed') return;
    for (const stop of this.stops) stop();
    this.setStatus('closed');
    this.fail(this.lost, 'Conexão encerrada');
    this.fail(this.waiting, 'Conexão encerrada');
    goOffline(this.db);
    this.release();
  }

  /** As regras recusaram. */
  protected refused(_what: string): void {}

  private setStatus(status: LinkStatus): void {
    if (this.status === 'closed' || status === this.status) return;
    this.status = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }

  private fail(those: Set<(error: Error) => void>, why: string): void {
    const error = new LostError(why);
    for (const reject of [...those]) reject(error);
    those.clear();
  }

  /** Um pedido com resposta: espera por uma conexão e falha se ela cai antes de responder. */
  private async ask<T>(what: string, run: () => Promise<T>): Promise<T> {
    if (this.status === 'closed') throw new LostError('Conexão encerrada');
    if (this.status !== 'online') {
      await new Promise<void>((resolve, reject) => {
        const done = (): void => {
          stop();
          this.waiting.delete(reject);
          resolve();
        };
        const stop = this.onStatus((status) => status === 'online' && done());
        this.waiting.add(reject);
      });
    }
    return this.settle(what, this.lost, run);
  }

  private settle<T>(what: string, those: Set<(error: Error) => void>, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      those.add(reject);
      run().then(resolve, (error: unknown) => {
        if (!/permission.denied/i.test(String(error))) return reject(new LostError(String(error)));
        this.refused(what);
        reject(new DeniedError(what));
      }).finally(() => those.delete(reject));
    });
  }
}

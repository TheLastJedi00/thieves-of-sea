import { deleteApp, initializeApp } from 'firebase/app';
import { connectDatabaseEmulator, get, getDatabase, goOffline, goOnline, onDisconnect, onValue, ref, runTransaction, update } from 'firebase/database';
import type { Json } from '../src/net/codec';
import { DeniedError, LostError, type Changes, type LinkStatus, type Transacted, type Transport, type Unsubscribe } from '../src/net/transport';
import type { RulesBench } from './bench';

/** Um cliente de verdade, com o SDK, nos emuladores. Serve a estes testes: o do jogo chega na fase 5. */
export class TestClient implements Transport {
  status: LinkStatus = 'connecting';
  serverOffset = 0;
  /** O que as regras recusaram, e tudo o que se tentou gravar. */
  readonly refused: string[] = [];
  readonly written: Changes[] = [];
  private readonly app;
  private readonly db;
  private readonly statusListeners = new Set<(status: LinkStatus) => void>();
  private readonly receiveListeners = new Set<(path: string, value: Json) => void>();

  constructor(bench: RulesBench, readonly uid: string) {
    this.app = initializeApp({ projectId: 'demo-thieves', databaseURL: `http://${bench.host}:${bench.port}?ns=${bench.name}` }, `${uid}-${Math.random()}`);
    this.db = getDatabase(this.app);
    connectDatabaseEmulator(this.db, bench.host, bench.port, { mockUserToken: { sub: uid } });
    onValue(ref(this.db, '.info/serverTimeOffset'), (it) => (this.serverOffset = it.val() as number));
    onValue(ref(this.db, '.info/connected'), (it) => {
      if (it.val()) this.setStatus('online');
      else if (this.status === 'online') this.setStatus('offline');
    });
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
    return onValue(ref(this.db, path), (it) => {
      const value = it.val() as Json;
      for (const receive of this.receiveListeners) receive(path, value);
      listener(value);
    }, () => this.refused.push(`ler ${path}`));
  }

  async read(path: string): Promise<Json> {
    return this.guarded(`ler ${path}`, async () => (await get(ref(this.db, path))).val() as Json);
  }

  async write(changes: Changes): Promise<void> {
    this.written.push(changes);
    await this.guarded(`gravar ${JSON.stringify(changes)}`, () => update(ref(this.db), changes));
  }

  async transact(path: string, change: (value: Json) => Json | undefined): Promise<Transacted> {
    const at = ref(this.db, path);
    let stop: Unsubscribe = () => undefined;
    // Sem escutar o nó, a transação começaria de um vazio que não é verdade.
    await new Promise<void>((resolve, reject) => (stop = onValue(at, () => resolve(), reject)));
    try {
      return await this.guarded(`transação em ${path}`, async () => {
        const { committed, snapshot } = await runTransaction(at, change, { applyLocally: false });
        const value = snapshot.val() as Json;
        if (committed) this.written.push({ [path]: value });
        return { committed, value };
      });
    } finally {
      stop();
    }
  }

  async onDisconnect(changes: Changes): Promise<void> {
    await Promise.all(Object.entries(changes).map(([path, value]) => this.guarded(`ao cair, ${path}`, () => onDisconnect(ref(this.db, path)).set(value))));
  }

  async cancelDisconnect(paths: readonly string[]): Promise<void> {
    await Promise.all(paths.map((path) => onDisconnect(ref(this.db, path)).cancel()));
  }

  drop(): void {
    goOffline(this.db);
  }

  restore(): void {
    goOnline(this.db);
  }

  close(): void {
    if (this.status === 'closed') return;
    this.setStatus('closed');
    goOffline(this.db);
    void deleteApp(this.app);
  }

  private setStatus(status: LinkStatus): void {
    if (this.status === 'closed') return;
    this.status = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }

  private async guarded<T>(what: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (!/permission.denied/i.test(String(error))) throw new LostError(String(error));
      this.refused.push(what);
      throw new DeniedError(what);
    }
  }
}

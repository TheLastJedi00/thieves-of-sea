import { deleteApp, initializeApp } from 'firebase/app';
import { connectDatabaseEmulator, getDatabase, goOffline, goOnline } from 'firebase/database';
import type { Json } from '../src/net/codec';
import { FirebaseTransport } from '../src/net/firebase-transport';
import type { Changes, Transacted } from '../src/net/transport';
import type { RulesBench } from './bench';

/** O transporte do jogo nos emuladores, que anota o que grava e o que as regras recusam. */
export class TestClient extends FirebaseTransport {
  readonly refusals: string[] = [];
  readonly written: Changes[] = [];

  constructor(bench: Pick<RulesBench, 'host' | 'port' | 'name'>, readonly uid: string, page?: EventTarget) {
    const app = initializeApp({ projectId: 'demo-thieves', databaseURL: `http://${bench.host}:${bench.port}?ns=${bench.name}` }, `${uid}-${Math.random()}`);
    const db = getDatabase(app);
    connectDatabaseEmulator(db, bench.host, bench.port, { mockUserToken: { sub: uid } });
    super(db, () => void deleteApp(app), page);
  }

  override write(changes: Changes): Promise<void> {
    this.written.push(changes);
    return super.write(changes);
  }

  override async transact(path: string, change: (value: Json) => Json | undefined): Promise<Transacted> {
    const result = await super.transact(path, change);
    if (result.committed) this.written.push({ [path]: result.value });
    return result;
  }

  drop(): void {
    goOffline(this.db);
  }

  restore(): void {
    goOnline(this.db);
  }

  protected override refused(what: string): void {
    this.refusals.push(what);
  }
}

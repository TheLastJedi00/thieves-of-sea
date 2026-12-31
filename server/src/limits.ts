import type { HealthReply } from '../../src/net/api';
import { ROOT, type Quota } from '../../src/net/schema';
import type { Bank } from './bank';
import { Refusal } from './errors';

/** Por conta, em cada minuto. */
export const MAX_REQUESTS = 20;
export const MAX_WRONG_CODES = 10;
const WINDOW = 60_000;

/**
 * Das 100 conexões do plano, a partir de quantas não se criam tripulações, e a partir de quantas só volta quem já tem
 * lugar. A folga cobre as caídas que o servidor ainda não percebeu.
 */
const BUSY_FROM = 85;
const FULL_FROM = 95;
/** Quanto esperar antes de tentar de novo, em segundos. */
const FULL_WAIT = 10;

export const seaOf = (connections: number): HealthReply['sea'] => (connections >= FULL_FROM ? 'full' : connections >= BUSY_FROM ? 'busy' : 'open');
/** Recusa quem não tem lugar, conforme o que o mar ainda aceita. */
export function checkRoom(connections: number, wants: 'create' | 'join'): void {
  const sea = seaOf(connections);
  if (sea === 'full' || (sea === 'busy' && wants === 'create')) throw new Refusal('sea-full', FULL_WAIT);
}

/** O que uma conta já pediu neste minuto. */
export class Meter {
  constructor(private readonly bank: Bank, private readonly now: () => number) {}

  /** Conta um pedido. Recusa os que passam do limite. */
  async request(uid: string): Promise<void> {
    await this.count(uid, (quota) => (quota.requests < MAX_REQUESTS ? { ...quota, requests: quota.requests + 1 } : undefined));
  }

  /** Recusa quem já errou códigos demais, antes de dizer se este existe. */
  async guess(uid: string): Promise<void> {
    const quota = await this.bank.read(ROOT.quota(uid));
    if (quota && this.isCurrent(quota) && quota.wrongCodes >= MAX_WRONG_CODES) throw this.tooMany(quota);
  }

  async wrongCode(uid: string): Promise<void> {
    await this.count(uid, (quota) => ({ ...quota, wrongCodes: quota.wrongCodes + 1 }));
  }

  private isCurrent({ since }: Quota): boolean {
    return this.now() < since + WINDOW;
  }

  private tooMany({ since }: Quota): Refusal {
    return new Refusal('too-many', Math.max(Math.ceil((since + WINDOW - this.now()) / 1000), 1));
  }

  private async count(uid: string, add: (quota: Quota) => Quota | undefined): Promise<void> {
    let current: Quota = { since: this.now(), requests: 0, wrongCodes: 0 };
    const { changed } = await this.bank.transact(ROOT.quota(uid), (quota) => {
      current = quota && this.isCurrent(quota) ? quota : { since: this.now(), requests: 0, wrongCodes: 0 };
      return add(current);
    }).catch((error: unknown) => {
      // Tantos pedidos da mesma conta ao mesmo tempo que a contagem não se grava.
      throw error instanceof Refusal && error.code === 'busy' ? this.tooMany(current) : error;
    });
    if (!changed) throw this.tooMany(current);
  }
}

import { VERSION_HEADER, type ApiError, type CrewReply, type LiveryReply, type LiveryRequest, type MissionReply, type MissionRequest, type ProfileReply, type PurchaseReply, type PurchaseRequest, type SaleReply, type SaleRequest } from './api';
import { CallError, OFFLINE } from './call-error';
import { SCHEMA_VERSION, type ShipId } from './schema';

/** Novas tentativas de um pedido que a API não pôde atender na hora, e quanto se espera por uma resposta. */
const RETRIES = 3;
const PATIENCE = 20_000;

/** Uma chave nova para um pedido da economia. Para insistir depois de uma falha, use a mesma. */
export const newKey = (): string => Array.from(crypto.getRandomValues(new Uint32Array(4)), (it) => it.toString(36).padStart(7, '0')).join('');

export interface ApiClientOptions {
  readonly url: string;
  token(): Promise<string>;
  readonly fetch?: typeof fetch;
  sleep?(ms: number): Promise<void>;
}

/** A API do jogo. Todo pedido pode se repetir sem efeito em dobro, e `busy` se repete sozinho. */
export class ApiClient {
  private readonly url: string;

  constructor(private readonly options: ApiClientOptions) {
    this.url = options.url.replace(/\/+$/, '');
  }

  profile(): Promise<ProfileReply> {
    return this.call('GET', 'profile');
  }
  rename(nickname: string): Promise<ProfileReply> {
    return this.call('PUT', 'profile', { nickname });
  }
  removeAccount(): Promise<void> {
    return this.call('DELETE', 'profile');
  }
  /** Fica com o progresso da conta de `token` e apaga a da outra. */
  keep(drop: string, token?: string): Promise<ProfileReply> {
    return this.call('POST', 'profile/keep', { drop }, token);
  }
  profileOf(token: string): Promise<ProfileReply> {
    return this.call('GET', 'profile', undefined, token);
  }

  create(ship: ShipId): Promise<CrewReply> {
    return this.call('POST', 'crews', { ship });
  }
  join(code: string): Promise<CrewReply> {
    return this.call('POST', `crews/${encodeURIComponent(code)}/join`);
  }
  changeShip(code: string, ship: ShipId): Promise<CrewReply> {
    return this.call('PUT', `crews/${code}/ship`, { ship });
  }
  sail(code: string): Promise<CrewReply> {
    return this.call('POST', `crews/${code}/sail`);
  }
  dock(code: string): Promise<CrewReply> {
    return this.call('POST', `crews/${code}/dock`);
  }
  leave(code: string): Promise<void> {
    return this.call('POST', `crews/${code}/leave`);
  }

  accept(mission: MissionRequest): Promise<MissionReply> {
    return this.call('POST', 'missions', mission);
  }
  abandon(map: string, mission: string): Promise<void> {
    return this.call('DELETE', `missions/${mission}?map=${map}`);
  }
  sell(sale: SaleRequest): Promise<SaleReply> {
    return this.call('POST', 'sales', sale);
  }
  buy(purchase: PurchaseRequest): Promise<PurchaseReply> {
    return this.call('POST', 'purchases', purchase);
  }
  wear(look: LiveryRequest): Promise<LiveryReply> {
    return this.call('PUT', 'livery', look);
  }

  private async call<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
    const { sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = this.options;
    for (let tries = 0; ; tries++) {
      try {
        return await this.send<T>(method, path, body, token);
      } catch (error) {
        if (!(error instanceof CallError) || error.code !== 'busy' || tries >= RETRIES) throw error;
        await sleep((error.retryAfter ?? 1) * 1000);
      }
    }
  }

  private async send<T>(method: string, path: string, body?: object, token?: string): Promise<T> {
    const { fetch: ask = fetch } = this.options;
    const authorization = `Bearer ${token ?? (await this.options.token())}`;
    let response: Response;
    let text: string;
    try {
      response = await ask(`${this.url}/v1/${path}`, {
        method,
        headers: { Authorization: authorization, [VERSION_HEADER]: String(SCHEMA_VERSION), ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(PATIENCE),
      });
      text = await response.text();
    } catch {
      throw new CallError('offline', OFFLINE);
    }
    let reply: unknown;
    try {
      reply = text ? JSON.parse(text) : undefined;
    } catch {
      reply = undefined;
    }
    if (response.ok) return reply as T;
    // Uma página de erro de quem hospeda não é da API.
    const { code, message, retryAfter } = (reply as Partial<ApiError> | undefined)?.error ?? { code: 'internal' as const, message: 'Algo deu errado do nosso lado. Tente de novo.' };
    throw new CallError(code, message, retryAfter);
  }
}

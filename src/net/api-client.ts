import { VERSION_HEADER, type ApiError, type ApiErrorCode, type CrewReply, type ProfileReply } from './api';
import { SCHEMA_VERSION, type ShipId } from './schema';

/** Um pedido que não deu certo, com o que mostrar a quem joga. `offline`: nem chegou à API. */
export class CallError extends Error {
  constructor(readonly code: ApiErrorCode | 'offline', message: string, readonly retryAfter?: number) {
    super(message);
  }
}
export const OFFLINE = 'Sem conexão com o jogo. Confira a internet e tente de novo.';

/** Novas tentativas de um pedido que a API não pôde atender na hora, e quanto se espera por uma resposta. */
const RETRIES = 3;
const PATIENCE = 20_000;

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

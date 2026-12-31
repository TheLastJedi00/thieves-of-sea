import { expect, it } from 'vitest';
import { VERSION_HEADER } from './api';
import { ApiClient } from './api-client';
import { SCHEMA_VERSION } from './schema';

type Reply = { readonly status: number; readonly body?: unknown } | 'fora do ar';
function client(...replies: Reply[]) {
  const asked: { url: string; init: RequestInit }[] = [];
  const slept: number[] = [];
  const api = new ApiClient({
    url: 'https://api.exemplo/',
    token: async () => 'minha',
    sleep: async (ms) => void slept.push(ms),
    fetch: async (url, init) => {
      asked.push({ url: String(url), init: init! });
      const reply = replies.shift()!;
      if (reply === 'fora do ar') throw new TypeError('Failed to fetch');
      return new Response(reply.body === undefined ? null : typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body), { status: reply.status });
    },
  });
  return { api, asked, slept };
}
const refusal = (code: string, retryAfter?: number) => ({ status: 503, body: { error: { code, message: `é ${code}`, retryAfter } } });

it('manda a conta, a versão e o corpo', async () => {
  const { api, asked } = client({ status: 200, body: { code: 'ABCDEF' } }, { status: 204 });
  expect(await api.create('sloop')).toEqual({ code: 'ABCDEF' });
  expect(asked[0]).toMatchObject({ url: 'https://api.exemplo/v1/crews', init: { method: 'POST', body: '{"ship":"sloop"}', headers: { Authorization: 'Bearer minha', [VERSION_HEADER]: String(SCHEMA_VERSION) } } });
  expect(await api.leave('ABCDEF')).toBeUndefined();
});

it('a escolha entre dois progressos vai com a conta que fica', async () => {
  const { api, asked } = client({ status: 200, body: {} });
  await api.keep('a outra', 'a que fica');
  expect(asked[0].init).toMatchObject({ body: '{"drop":"a outra"}', headers: { Authorization: 'Bearer a que fica' } });
});

it('ocupado se repete sozinho, depois do que a API pediu, até desistir', async () => {
  const first = client(refusal('busy', 2), refusal('busy'), { status: 200, body: { code: 'ABCDEF' } });
  expect(await first.api.sail('ABCDEF')).toEqual({ code: 'ABCDEF' });
  expect(first.slept).toEqual([2000, 1000]);
  const second = client(...Array.from({ length: 4 }, () => refusal('busy')));
  await expect(second.api.sail('ABCDEF')).rejects.toMatchObject({ code: 'busy' });
});

it('as outras recusas chegam com o código, o texto e a espera, na primeira', async () => {
  const { api, asked } = client(refusal('sea-full', 10));
  await expect(api.create('sloop')).rejects.toMatchObject({ code: 'sea-full', message: 'é sea-full', retryAfter: 10 });
  expect(asked).toHaveLength(1);
});

it('sem rede, ou com uma página de erro no lugar da API, diz o que fazer', async () => {
  const { api } = client('fora do ar', { status: 502, body: '<html>' });
  await expect(api.profile()).rejects.toMatchObject({ code: 'offline', message: expect.stringContaining('tente de novo') });
  await expect(api.profile()).rejects.toMatchObject({ code: 'internal' });
});

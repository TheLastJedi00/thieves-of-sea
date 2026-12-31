import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrewReply } from '../../src/net/api';
import type { Json } from '../../src/net/codec';
import { mapNodes, ROOT, SCHEMA_VERSION } from '../../src/net/schema';
import { ApiBench, player, type Account } from './bench';

let bench: ApiBench;
/** O que o banco responde no lugar da resposta dele. */
let broken: number | null = null;
beforeAll(async () => {
  bench = await ApiBench.open('lotacao');
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) =>
    broken !== null && String(url).includes('ns=lotacao') ? new Response('{"error":"cota"}', { status: broken }) : real(url, init));
});
beforeEach(async () => {
  broken = null;
  // A resposta guardada de `/v1/health` vence.
  bench.ahead += 60_000;
  await bench.clear();
});
afterAll(() => {
  vi.restoreAllMocks();
  bench.close();
});

const create = async (account: Account, ship = 'galleon'): Promise<CrewReply> => (await bench.call('POST', 'crews', account, { ship })).body;
/** Deixa `total` conexões em uso, no cais de outras tripulações. */
const crowd = async (total: number): Promise<void> => {
  const at = Date.now() + bench.ahead;
  const changes: Record<string, Json> = {};
  for (let k = 0; 4 * k < total; k++) {
    // Presença sem tripulação é sobra, e a limpeza a apagaria.
    const id = `lotada${String(k).padStart(6, '0')}`;
    const members = Object.fromEntries([0, 1, 2, 3].map((place) => [`uid${k}x${place}`, { nickname: 'Marujo', place, joinedAt: at }]));
    changes[ROOT.crew(id).path] = ROOT.crew(id).write({ code: 'ZZZZZZ', ship: 'galleon', captain: `uid${k}x0`, createdAt: at, members, sailing: null });
    for (let place = 0; place < 4 && 4 * k + place < total; place++) changes[ROOT.presence(id, place, 'aba').path] = at;
  }
  await bench.services.bank.patch(changes);
};

describe('conexões', () => {
  it.each([
    [84, 'open', null, null],
    [85, 'busy', 'sea-full', null],
    [94, 'busy', 'sea-full', null],
    [95, 'full', 'sea-full', 'sea-full'],
  ])('com %i: estado %s, criar %s, entrar por código %s, e voltar sempre', async (total, sea, creating, joining) => {
    const [ana, bia, caio] = [await player(bench, 'Ana'), await player(bench, 'Bia'), await player(bench, 'Caio')];
    const { code, crew } = await create(ana);
    await crowd(total);
    expect((await bench.call('GET', 'health')).body).toEqual({ sea, version: SCHEMA_VERSION });
    expect(await bench.refusal('POST', 'crews', caio, { ship: 'sloop' })).toBe(creating);
    expect(await bench.refusal('POST', `crews/${code}/join`, bia)).toBe(joining);
    // Quem já tem lugar volta, pede de novo a própria tripulação e zarpa.
    expect((await bench.call('POST', `crews/${code}/join`, ana)).body).toMatchObject({ crew, place: 0 });
    expect(await create(ana)).toMatchObject({ crew });
    expect(await bench.refusal('POST', `crews/${code}/sail`, ana)).toBeNull();
    expect(await bench.refusal('POST', `crews/${code}/join`, ana)).toBeNull();
  });

  it('recusado, ninguém perde a tripulação em que estava', async () => {
    const [ana, bia] = [await player(bench, 'Ana'), await player(bench, 'Bia')];
    const [first, second] = [await create(ana), await create(bia)];
    await crowd(95);
    expect(await bench.refusal('POST', `crews/${second.code}/join`, ana)).toBe('sea-full');
    expect((await bench.call('POST', `crews/${first.code}/join`, ana)).body.crew).toBe(first.crew);
  });

  it('conta conexões, e não jogadores, também as do mar, sem a marca da saída', async () => {
    const ana = await player(bench, 'Ana');
    const { code } = await create(ana);
    const { map } = (await bench.call('POST', `crews/${code}/sail`, ana)).body.sailing as { map: string };
    const at = Date.now() + bench.ahead;
    await crowd(83);
    await bench.services.bank.patch({ [mapNodes(map).presence(0, 'a').path]: at, [`${mapNodes(map).presences.path}/0/_t`]: at });
    expect((await bench.call('GET', 'health')).body.sea).toBe('open');
    await bench.services.bank.patch({ [mapNodes(map).presence(0, 'b').path]: at });
    // A resposta serve a todos por 10 s.
    expect((await bench.call('GET', 'health')).body.sea).toBe('open');
    bench.ahead += 10_000;
    expect((await bench.call('GET', 'health')).body.sea).toBe('busy');
  });
});

describe('cota esgotada', () => {
  it.each([402, 423])('com o banco desligado (%i), o mar fechou até o mês que vem', async (status) => {
    const ana = await player(bench, 'Ana');
    broken = status;
    expect((await bench.call('GET', 'health')).body).toEqual({ sea: 'closed', version: SCHEMA_VERSION });
    const { status: answered, body } = await bench.call('POST', 'crews', ana, { ship: 'sloop' });
    expect([answered, body.error]).toEqual([503, { code: 'sea-closed', message: 'O mar fechou até o mês que vem.' }]);
  });

  it('uma falha passageira não é cota: manda tentar de novo, e não fica guardada', async () => {
    broken = 503;
    expect(await bench.refusal('GET', 'health')).toBe('busy');
    broken = null;
    expect((await bench.call('GET', 'health')).body.sea).toBe('open');
  });
});

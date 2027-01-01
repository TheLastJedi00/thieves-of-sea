import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offersAt } from '../../src/economy/contracts';
import { crateId, crateValue, LATE_SHARE, SALE_LIMITS } from '../../src/economy/prices';
import type { ContractReply } from '../../src/net/api';
import { MAX_COURSE_SPEED, seaTime } from '../../src/net/schema';
import { HARBORS } from '../../src/world/harbors';
import { EMPTY_WALLET, walletPath } from '../src/purse';
import { ApiBench, player, signUp } from './bench';
import { newKey, Voyagers } from './voyagers';

const POST = 'porto-do-meio';
const SECOND = 1000;
let bench: ApiBench;
/** Falha a próxima gravação que toca este caminho. */
let broken: string | null = null;
beforeAll(async () => {
  bench = await ApiBench.open('vendas', ({ bank }) => ({
    bank: Object.assign(bank, {
      patch: ((patch) => async (changes: Parameters<typeof bank.patch>[0]) => {
        if (broken && Object.keys(changes).some((path) => path.includes(broken!))) {
          broken = null;
          throw new Error('Falha provocada');
        }
        await patch(changes);
      })(bank.patch.bind(bank)),
    }),
  }));
});
beforeEach(async () => {
  bench.ahead = 0;
  broken = null;
  await bench.clear();
});
afterAll(() => bench.close());

type Mission = ContractReply['mission'];
const t = (): number => seaTime(Date.now() + bench.ahead);
const placeOf = (id: string) => HARBORS.find((it) => it.id === id)!.place;
const meters = (a: string, b: string): number => Math.hypot(placeOf(a).x - placeOf(b).x, placeOf(a).z - placeOf(b).z);
const goldOf = async (uid: string): Promise<number> => ((await bench.services.vault.read(walletPath(uid)))?.gold as number | undefined) ?? 0;
const entriesOf = async (uid: string) => bench.services.vault.readAll(await bench.services.vault.list(`wallets/${uid}/ledger`));

const contract = async (crew: Voyagers, third = 0): Promise<Mission> => {
  await crew.stand(0, POST);
  const reply = await bench.call('POST', 'missions', crew.accounts[0], { key: newKey(), map: crew.map, post: POST, kind: 'contract', to: offersAt(POST, t())[third].to });
  expect(reply.status).toBe(200);
  return reply.body.mission;
};
/** Espera o tempo de chegar e põe alguém no balcão de `post`, com o caixote nas mãos. */
const arrive = async (crew: Voyagers, who: number, { id, from }: Mission, post: string, n = 1): Promise<string> => {
  bench.ahead += (meters(from, post) / MAX_COURSE_SPEED + 5) * SECOND;
  await crew.stand(who, post);
  await crew.hold(who, crateId(id, n));
  return crateId(id, n);
};
const sale = (crew: Voyagers, who: number, post: string, object: string, over: object = {}) => ['POST', 'sales', crew.accounts[who], { key: newKey(), map: crew.map, post, object, ...over }] as const;

describe('vender um caixote', () => {
  it('no destino e no prazo, paga o valor cheio a cada tripulante, e o volume some', async () => {
    const crew = await Voyagers.sail(bench, 'brigantine', 3);
    const mission = await contract(crew);
    const object = await arrive(crew, 1, mission, mission.to);
    const { status, body } = await bench.call(...sale(crew, 1, mission.to, object));
    expect([status, body]).toEqual([200, { object, gold: mission.value, wallet: { gold: mission.value, owned: [], livery: EMPTY_WALLET.livery, outfit: 0 } }]);
    for (const { uid } of crew.accounts) {
      expect(await goldOf(uid)).toBe(mission.value);
      expect(await entriesOf(uid)).toMatchObject([{ gold: mission.value, reason: 'sale', ref: object, map: crew.map, balance: mission.value }]);
    }
    expect((await crew.cargo()).map(({ id }) => id)).toEqual([crateId(mission.id, 2)]);
    expect(await bench.services.bank.read(crew.m.contract(crew.slot))).toMatchObject({ id: mission.id, crates: [2] });
    // Vendido o segundo, a tripulação fica livre para outro contrato.
    const last = await arrive(crew, 0, mission, mission.to, 2);
    expect(await bench.refusal(...sale(crew, 0, mission.to, last))).toBeNull();
    expect([await crew.cargo(), await bench.services.bank.get(crew.m.quests(crew.slot).path)]).toEqual([[], null]);
    expect(await goldOf(crew.accounts[2].uid)).toBe(2 * mission.value);
  });

  it('fora do prazo, 60%', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    bench.ahead += (mission.dueAt - t()) * SECOND;
    const object = await arrive(crew, 0, mission, mission.to);
    expect((await bench.call(...sale(crew, 0, mission.to, object))).body.gold).toBe(Math.round(mission.value * LATE_SHARE));
  });

  it('o de outra tripulação paga 60% da distância até ali, e a origem não o compra', async () => {
    const [crew, thieves] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    const mission = await contract(crew);
    const other = offersAt(POST, t())[1].to;
    const object = await arrive(thieves, 0, mission, other);
    await thieves.stand(0, POST);
    expect(await bench.refusal(...sale(thieves, 0, POST, object))).toBe('worthless');
    await thieves.stand(0, other);
    expect((await bench.call(...sale(thieves, 0, other, object))).body.gold).toBe(Math.min(mission.value, Math.round(LATE_SHARE * crateValue(meters(POST, other)))));
    expect(await goldOf(crew.accounts[0].uid)).toBe(0);
    expect(await bench.services.bank.read(crew.m.contract(crew.slot))).toMatchObject({ crates: [2] });
  });
});

describe('uma vez só', () => {
  it('a chave repetida devolve a mesma resposta, já sem o volume, sem pagar de novo', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const mission = await contract(crew);
    const request = sale(crew, 0, mission.to, await arrive(crew, 0, mission, mission.to));
    const replies = await Promise.all([1, 2, 3].map(() => bench.call(...request)));
    bench.ahead += 60 * SECOND;
    await crew.stand(0, POST);
    replies.push(await bench.call(...request));
    expect(replies.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(new Set(replies.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    for (const { uid } of crew.accounts) expect(await goldOf(uid)).toBe(mission.value);
  });

  it('o mesmo volume com outra chave, também ao mesmo tempo, só se vende uma vez, e o que sobrou dele se apaga', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    const codes = await Promise.all([1, 2, 3, 4].map(() => bench.refusal(...sale(crew, 0, mission.to, object))));
    expect(codes.filter((code) => code === null)).toHaveLength(1);
    for (const code of codes) expect([null, 'sold', 'not-holding']).toContain(code);
    await crew.hold(0, object);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBe('sold');
    expect((await crew.cargo()).map(({ id }) => id)).not.toContain(object);
    expect(await goldOf(crew.accounts[0].uid)).toBe(mission.value);
  });

  it('dois volumes vendidos ao mesmo tempo por dois tripulantes pagam os dois a cada um', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const mission = await contract(crew);
    const objects = [await arrive(crew, 0, mission, mission.to), await arrive(crew, 1, mission, mission.to, 2)];
    const codes = await Promise.all(objects.map((object, i) => bench.refusal(...sale(crew, i, mission.to, object))));
    expect(codes).toEqual([null, null]);
    for (const { uid } of crew.accounts) {
      expect(await goldOf(uid)).toBe(2 * mission.value);
      expect((await entriesOf(uid)).reduce((sum, it) => sum + (it!.gold as number), 0)).toBe(2 * mission.value);
    }
    expect(await bench.services.bank.get(crew.m.quests(crew.slot).path)).toBeNull();
  });

  it('uma falha depois de pagar se completa com a mesma chave', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    const request = sale(crew, 0, mission.to, object);
    broken = '/g/';
    expect((await bench.call(...request)).status).toBe(500);
    expect((await crew.cargo()).map(({ id }) => id)).toContain(object);
    expect((await bench.call(...request)).body).toMatchObject({ gold: mission.value, wallet: { gold: mission.value } });
    expect((await crew.cargo()).map(({ id }) => id)).not.toContain(object);
    expect(await goldOf(crew.accounts[0].uid)).toBe(mission.value);
  });
});

describe('o que se confere', () => {
  it('token, mapa e tripulação', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    const [, , , body] = sale(crew, 0, mission.to, object);
    expect(await bench.refusal('POST', 'sales', null, body)).toBe('signed-out');
    expect(await bench.refusal('POST', 'sales', await signUp(), body)).toBe('not-aboard');
    expect(await bench.refusal('POST', 'sales', crew.accounts[0], body, { 'x-game-version': '77' })).toBe('outdated');
    for (const [code, over] of [['not-aboard', { map: 'zzzzzz' }], ['invalid', { map: 'm/x' }], ['invalid', { key: '' }], ['invalid', { object: 7 }], ['invalid', { object: 'a/b' }], ['invalid', { object: '__x__' }]] as const) expect(await bench.refusal(...sale(crew, 0, mission.to, object, over)), JSON.stringify(over)).toBe(code);
    expect(await goldOf(crew.accounts[0].uid)).toBe(0);
  });

  it('posto que existe, jogador a até 15 m da Feitoria, em terra', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    expect(await bench.refusal(...sale(crew, 0, 'atlantida', object))).toBe('invalid');
    expect(await bench.refusal(...sale(crew, 0, 'papagaio-rei', object))).toBe('invalid');
    await crew.stand(0, mission.to, 15.5);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBe('too-far');
    await crew.stand(0, mission.to, 0, crew.slot);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBe('too-far');
    await crew.stand(0, mission.to, 14.5);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBeNull();
  });

  it('o objeto nas mãos de quem vende', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    await crew.stand(1, mission.to);
    expect(await bench.refusal(...sale(crew, 1, mission.to, object)), 'nas mãos do outro').toBe('not-holding');
    await crew.put({ id: object, kind: 'contract', at: { in: 'ship', ship: `ship-${crew.slot}`, spot: 0 } });
    expect(await bench.refusal(...sale(crew, 0, mission.to, object)), 'guardado').toBe('not-holding');
    expect(await bench.refusal(...sale(crew, 0, mission.to, 'abcdefghijkl:1')), 'que não está no mapa').toBe('not-holding');
  });

  it('a missão existe, é deste mapa, e a tripulação não desistiu dela', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    await arrive(crew, 0, mission, mission.to);
    for (const object of ['abcdefghijkl:1', `${mission.id}:3`, `${crew.map}:papagaio-rei_gruta_1:3`, 'arca']) {
      await crew.hold(0, object);
      expect(await bench.refusal(...sale(crew, 0, mission.to, object)), object).toBe('worthless');
      await bench.services.bank.patch({ [crew.m.cargo(object).path]: null });
    }
    const object = crateId(mission.id, 1);
    await crew.hold(0, object);
    await bench.services.vault.write([{ path: `missions/${mission.id}`, fields: { map: 'outro1' } }]);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object)), 'de outro mapa').toBe('worthless');
    await bench.services.vault.write([{ path: `missions/${mission.id}`, fields: { map: crew.map, state: 'dropped' } }]);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object)), 'de quem desistiu').toBe('worthless');
    expect(await goldOf(crew.accounts[0].uid)).toBe(0);
  });

  it('a própria tripulação só o vende no destino', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const other = offersAt(POST, t())[1].to;
    const object = await arrive(crew, 0, mission, other);
    expect(await bench.refusal(...sale(crew, 0, other, object))).toBe('worthless');
    await crew.stand(0, POST);
    expect(await bench.refusal(...sale(crew, 0, POST, object))).toBe('worthless');
  });

  it('houve tempo de chegar, a 8 m/s', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const least = meters(POST, mission.to) / MAX_COURSE_SPEED;
    bench.ahead += (least - 20) * SECOND;
    await crew.stand(0, mission.to);
    await crew.hold(0, crateId(mission.id, 1));
    const { status, body } = await bench.call(...sale(crew, 0, mission.to, crateId(mission.id, 1)));
    expect([status, body.error.code]).toEqual([409, 'too-soon']);
    expect(body.error.retryAfter).toBeGreaterThan(0);
    expect(body.error.retryAfter).toBeLessThanOrEqual(21);
    bench.ahead += 21 * SECOND;
    await crew.stand(0, mission.to);
    expect(await bench.refusal(...sale(crew, 0, mission.to, crateId(mission.id, 1)))).toBeNull();
  });
});

describe('quem recebe', () => {
  it('quem está conectado e já estava na tripulação quando o contrato foi aceito', async () => {
    const crew = await Voyagers.sail(bench, 'galleon', 3);
    const mission = await contract(crew);
    bench.ahead += 2000;
    const late = await player(bench, 'Chegou Tarde');
    await bench.call('POST', `crews/${crew.code}/join`, late);
    const { seat } = (await bench.services.bank.read(crew.m.player(late.uid)))!;
    await bench.services.bank.patch({ [crew.m.presence(seat, 'aba').path]: Date.now() });
    await crew.connect([2], false);
    const object = await arrive(crew, 0, mission, mission.to);
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBeNull();
    const [ana, bia, away] = crew.accounts;
    expect(await Promise.all([ana, bia, away, late].map(({ uid }) => goldOf(uid)))).toEqual([mission.value, mission.value, 0, 0]);
  });

  it('quem entra só para vender não recebe, mas quem estava, sim; e sem ninguém que receba, não se vende', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const mission = await contract(crew);
    const [ana, bia] = crew.accounts;
    const objects = [await arrive(crew, 1, mission, mission.to), await arrive(crew, 1, mission, mission.to, 2)];
    const node = crew.m.player(bia.uid);
    await bench.services.bank.patch({ [node.path]: node.write({ ...(await bench.services.bank.read(node))!, joinedAt: Date.now() + bench.ahead }) });
    expect((await bench.call(...sale(crew, 1, mission.to, objects[0]))).body).toMatchObject({ gold: 0, wallet: { gold: 0 } });
    expect([await goldOf(ana.uid), await goldOf(bia.uid)]).toEqual([mission.value, 0]);
    await crew.connect([0], false);
    expect(await bench.refusal(...sale(crew, 1, mission.to, objects[1]))).toBe('no-share');
  });

  it('no caixote alheio, vale quem já estava no último instante em que ele podia ter sido pego', async () => {
    const [crew, thieves] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop', 2)];
    const mission = await contract(crew);
    bench.ahead += 20 * 60 * SECOND;
    const object = await arrive(thieves, 0, mission, mission.to);
    const node = thieves.m.player(thieves.accounts[1].uid);
    await bench.services.bank.patch({ [node.path]: node.write({ ...(await bench.services.bank.read(node))!, joinedAt: Date.now() + bench.ahead - 60_000 }) });
    const { body } = await bench.call(...sale(thieves, 0, mission.to, object));
    expect(body.gold).toBe(Math.round(LATE_SHARE * mission.value));
    expect(await goldOf(thieves.accounts[1].uid)).toBe(0);
  });
});

describe('limites por conta', () => {
  const earned = (uid: string, over: object) => bench.services.vault.write([{ path: walletPath(uid), fields: { gold: 0, ...over } }]);

  it.each([
    ['hora', { hourGold: SALE_LIMITS.hour }, 'hourAt', 60 * 60],
    ['dia', { dayGold: SALE_LIMITS.day }, 'dayAt', 24 * 60 * 60],
  ] as const)('acima do que se ganha por %s, a venda é recusada, diz quanto esperar, e o objeto fica', async (_, full, since, span) => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    const [ana, bia] = crew.accounts;
    const [kind, max] = Object.entries(full)[0];
    const start = Date.now() + bench.ahead - 600 * SECOND;
    await earned(ana.uid, { [since]: start, [kind]: max - mission.value + 1 });
    const { status, body } = await bench.call(...sale(crew, 0, mission.to, object));
    expect([status, body.error.code]).toEqual([409, 'sale-limit']);
    expect(body.error.retryAfter).toBeGreaterThan(span - 610);
    expect(body.error.retryAfter).toBeLessThanOrEqual(span - 600);
    expect((await crew.cargo()).map(({ id }) => id)).toContain(object);
    expect(await goldOf(bia.uid)).toBe(0);
    // Justo no limite, passa; e o colega que já o atingiu só não recebe.
    await earned(ana.uid, { [since]: start, [kind]: max - mission.value });
    await earned(bia.uid, { [since]: start, [kind]: max });
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBeNull();
    expect([await goldOf(ana.uid), await goldOf(bia.uid)]).toEqual([mission.value, 0]);
  });

  it('passada a hora, conta de novo', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await contract(crew);
    const object = await arrive(crew, 0, mission, mission.to);
    await earned(crew.accounts[0].uid, { hourAt: Date.now() + bench.ahead - 3601 * SECOND, hourGold: SALE_LIMITS.hour, dayAt: Date.now() + bench.ahead - 3601 * SECOND, dayGold: 5000 });
    expect(await bench.refusal(...sale(crew, 0, mission.to, object))).toBeNull();
    expect(await bench.services.vault.read(walletPath(crew.accounts[0].uid))).toMatchObject({ hourGold: mission.value, dayGold: 5000 + mission.value });
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GOODS } from '../../src/economy/prices';
import { chestId, treasureAt } from '../../src/economy/treasure';
import type { TreasureReply } from '../../src/net/api';
import { chestSpot, MAX_COURSE_SPEED } from '../../src/net/schema';
import { ISLANDS } from '../../src/world/islands';
import { walletPath } from '../src/purse';
import { ApiBench, player, type Account } from './bench';
import { counterOf, newKey, Voyagers } from './voyagers';

const POST = 'porto-do-meio';
const FAR = 'porto-palmeira';
const SECOND = 1000;
let bench: ApiBench;
/** Falha a próxima gravação de uma missão no Firestore. */
let broken = false;
beforeAll(async () => {
  bench = await ApiBench.open('tesouros', ({ vault }) => ({
    vault: Object.assign(vault, {
      write: ((write) => async (edits: Parameters<typeof vault.write>[0]) => {
        if (broken && edits.some(({ path }) => path.startsWith('missions/'))) {
          broken = false;
          throw new Error('Falha provocada');
        }
        await write(edits);
      })(vault.write.bind(vault)),
    }),
  }));
});
beforeEach(async () => {
  bench.ahead = 0;
  broken = false;
  await bench.clear();
});
afterAll(() => bench.close());

type Mission = TreasureReply['mission'];
const ask = (who: Account, map: string, over: object = {}) => ['POST', 'missions', who, { key: newKey(), map, post: POST, kind: 'map', ...over }] as const;
const take = async (crew: Voyagers, who = 0, post = POST): Promise<Mission> => {
  await crew.stand(who, post);
  const { status, body } = await bench.call(...ask(crew.accounts[who], crew.map, { post }));
  expect(status).toBe(200);
  return body.mission;
};
const giveUp = (crew: Voyagers, id: string, who = 0) => bench.call('DELETE', `missions/${id}?map=${crew.map}`, crew.accounts[who]);
const docOf = (id: string) => bench.services.vault.read(`missions/${id}`);
const active = (crew: Voyagers) => bench.services.bank.read(crew.m.treasure(crew.slot));
const goldOf = async ({ uid }: Account): Promise<number> => ((await bench.services.vault.read(walletPath(uid)))?.gold as number | undefined) ?? 0;

/** O que o jogo de quem desenterra grava: quem foi, quando, e o baú nas mãos. */
const dig = async (crew: Voyagers, who: number, { id, chest }: Mission): Promise<void> => {
  const claim = crew.m.claim(chestSpot(id));
  await bench.services.bank.patch({ [claim.path]: claim.write({ cycle: 0, uid: crew.accounts[who].uid, at: Date.now() + bench.ahead }) });
  await crew.put({ id: chestId(id), kind: chest, at: { in: 'hands', player: String(crew.seats[who]) } });
};
/** Segundos do lugar de cavar até o balcão, na maior marcha. */
const trip = ({ island: id, dig }: Mission, post: string): number => {
  const island = ISLANDS.find((it) => it.id === id)!;
  const [x, z] = island.digs![dig];
  const counter = counterOf(post);
  return Math.hypot(island.x + x - counter.x, island.z + z - counter.z) / MAX_COURSE_SPEED;
};
const sale = (crew: Voyagers, who: number, post: string, { id }: Mission) => ['POST', 'sales', crew.accounts[who], { key: newKey(), map: crew.map, post, object: chestId(id) }] as const;

describe('pegar um mapa do tesouro', () => {
  it('o lugar e o baú saem da identidade da missão, e a tripulação os vê', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await take(crew);
    expect(mission).toEqual({ id: expect.stringMatching(/^\w{12}$/), kind: 'map', from: POST, ...treasureAt(POST, mission.id) });
    const { kind: _, ...node } = mission;
    expect(await active(crew)).toEqual(node);
    expect(await docOf(mission.id)).toMatchObject({ kind: 'map', crew: crew.crew, map: crew.map, from: POST, chest: mission.chest, island: mission.island, dig: mission.dig, state: 'active' });
    expect(await crew.cargo()).toEqual([]);
  });

  it('a chave repetida devolve a mesma missão, também longe dali', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    await crew.stand(0, POST);
    const request = ask(crew.accounts[0], crew.map);
    const replies = await Promise.all([1, 2, 3].map(() => bench.call(...request)));
    expect(replies.map(({ status }) => status)).toEqual([200, 200, 200]);
    await crew.stand(0, FAR);
    bench.ahead += 30 * 60 * SECOND;
    replies.push(await bench.call(...request));
    expect(new Set(replies.map(({ body }) => JSON.stringify(body))).size).toBe(1);
  });

  it('um por tripulação, e ao lado de um contrato', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'sloop', 2), await Voyagers.sail(bench, 'sloop')];
    const mission = await take(crew);
    bench.ahead += 25 * 60 * SECOND;
    await crew.stand(1, POST);
    expect(await bench.refusal(...ask(crew.accounts[1], crew.map))).toBe('mission-active');
    expect(await active(crew)).toMatchObject({ id: mission.id });
    const { to } = (await import('../../src/economy/contracts')).offersAt(POST, (await import('../../src/net/schema')).seaTime(Date.now() + bench.ahead))[0];
    expect(await bench.refusal('POST', 'missions', crew.accounts[1], { key: newKey(), map: crew.map, post: POST, kind: 'contract', to })).toBeNull();
    expect(await bench.services.bank.read(crew.m.quests(crew.slot))).toMatchObject({ contract: { to }, map: { id: mission.id } });
    expect((await take(other)).id).not.toBe(mission.id);
  });

  it('desistir e pedir de novo, com qualquer chave, não sorteia outro baú até a Feitoria trocar as ofertas', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const ids = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const { id } = await take(crew);
      ids.add(id);
      expect((await giveUp(crew, id)).status).toBe(204);
    }
    expect(ids.size).toBeLessThanOrEqual(2);
    bench.ahead += 25 * 60 * SECOND;
    expect(ids).not.toContain((await take(crew)).id);
  });

  it('só diante de uma Feitoria', async () => {
    const [crew, outsider] = [await Voyagers.sail(bench, 'sloop'), await player(bench, 'Intruso')];
    await crew.stand(0, POST, 16);
    expect(await bench.refusal(...ask(crew.accounts[0], crew.map))).toBe('too-far');
    expect(await bench.refusal(...ask(crew.accounts[0], crew.map, { post: 'papagaio-rei' }))).toBe('invalid');
    expect(await bench.refusal(...ask(crew.accounts[0], crew.map, { key: 'x' }))).toBe('invalid');
    expect(await bench.refusal(...ask(outsider, crew.map))).toBe('not-aboard');
    expect(await active(crew)).toBeNull();
  });

  it('uma falha no meio se completa ao pedir de novo', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    await crew.stand(0, POST);
    const request = ask(crew.accounts[0], crew.map);
    broken = true;
    expect((await bench.call(...request)).status).toBe(500);
    const { status, body } = await bench.call(...request);
    expect(status).toBe(200);
    expect(await docOf(body.mission.id)).toMatchObject({ state: 'active' });
  });
});

describe('o fim da missão', () => {
  it('desenterrado o baú, dá para pegar outro mapa, e o primeiro baú segue valendo', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const first = await take(crew);
    await dig(crew, 0, first);
    const second = await take(crew);
    expect(second.id).not.toBe(first.id);
    bench.ahead += (trip(first, FAR) + 5) * SECOND;
    await crew.stand(0, FAR);
    expect((await bench.call(...sale(crew, 0, FAR, first))).body.gold).toBe(GOODS[first.chest].gold);
    expect(await active(crew), 'a venda do primeiro não leva o segundo mapa').toMatchObject({ id: second.id });
  });

  it('quem desiste não vende o baú que cavou depois', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await take(crew);
    await giveUp(crew, mission.id);
    expect([await active(crew), (await docOf(mission.id))?.state]).toEqual([null, 'dropped']);
    bench.ahead += SECOND;
    await dig(crew, 0, mission);
    bench.ahead += (trip(mission, FAR) + 5) * SECOND;
    await crew.stand(0, FAR);
    expect(await bench.refusal(...sale(crew, 0, FAR, mission))).toBe('worthless');
  });

  it('desistir depois de desenterrar não tira o valor do baú', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await take(crew);
    await dig(crew, 0, mission);
    bench.ahead += (trip(mission, FAR) + 5) * SECOND;
    expect((await giveUp(crew, mission.id)).status).toBe(204);
    await crew.stand(0, FAR);
    expect(await bench.refusal(...sale(crew, 0, FAR, mission))).toBeNull();
  });

  it('outra tripulação não desfaz a missão', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    const { id } = await take(crew);
    await giveUp(other, id);
    expect([(await active(crew))?.id, (await docOf(id))?.state]).toEqual([id, 'active']);
  });
});

describe('vender o baú', () => {
  it('paga o valor dele a quem já estava a bordo ao desenterrar, uma vez só, e a missão acaba', async () => {
    const crew = await Voyagers.sail(bench, 'brigantine', 2);
    const mission = await take(crew);
    await dig(crew, 0, mission);
    bench.ahead += (trip(mission, FAR) + 5) * SECOND;
    const late = await player(bench, 'Atrasado');
    await bench.call('POST', `crews/${crew.code}/join`, late);
    await crew.stand(0, FAR);
    const request = sale(crew, 0, FAR, mission);
    const { status, body } = await bench.call(...request);
    const { gold } = GOODS[mission.chest];
    expect([status, body.gold]).toEqual([200, gold]);
    expect(await Promise.all([...crew.accounts, late].map(goldOf))).toEqual([gold, gold, 0]);
    expect([await crew.cargo(), await active(crew)]).toEqual([[], null]);
    expect((await bench.call(...request)).body).toEqual(body);
    await crew.put({ id: chestId(mission.id), kind: mission.chest, at: { in: 'hands', player: String(crew.seats[0]) } });
    expect(await bench.refusal(...sale(crew, 0, FAR, mission))).toBe('sold');
    expect(await goldOf(crew.accounts[0])).toBe(gold);
  });

  it('roubado, vale o mesmo para quem o rouba, e nada para a tripulação do mapa', async () => {
    const [crew, thieves] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    const mission = await take(crew);
    await dig(crew, 0, mission);
    await crew.put({ id: chestId(mission.id), kind: mission.chest, at: { in: 'hands', player: String(thieves.seats[0]) } });
    bench.ahead += (trip(mission, FAR) + 5) * SECOND;
    await thieves.stand(0, FAR);
    expect((await bench.call(...sale(thieves, 0, FAR, mission))).body.gold).toBe(GOODS[mission.chest].gold);
    expect([await goldOf(crew.accounts[0]), await active(crew)]).toEqual([0, null]);
  });

  it('não antes de dar tempo de chegar, nem sem ter sido desenterrado, nem de missão que não existe ou é de outro mapa', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const mission = await take(crew);
    const chest = { id: chestId(mission.id), kind: mission.chest, at: { in: 'hands', player: String(crew.seats[0]) } } as const;
    await crew.put(chest);
    await crew.stand(0, FAR);
    expect(await bench.refusal(...sale(crew, 0, FAR, mission))).toBe('worthless');
    await dig(crew, 0, mission);
    bench.ahead += (trip(mission, FAR) - 15) * SECOND;
    await crew.stand(0, FAR);
    const { body } = await bench.call(...sale(crew, 0, FAR, mission));
    expect(body.error).toMatchObject({ code: 'too-soon', retryAfter: expect.any(Number) });
    bench.ahead += 20 * SECOND;
    const ghost = { ...mission, id: 'abcdefghijkl' };
    await dig(crew, 0, ghost);
    expect(await bench.refusal(...sale(crew, 0, FAR, ghost))).toBe('worthless');
    await bench.services.vault.write([{ path: `missions/${mission.id}`, fields: { map: 'outro1' } }]);
    expect(await bench.refusal(...sale(crew, 0, FAR, mission))).toBe('worthless');
  });
});

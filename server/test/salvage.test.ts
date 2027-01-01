import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cycleStart, foundAt, LOOT_CYCLE, LOOT_GRACE, lootCycle, SEA_LOOT, type SeaLoot } from '../../src/economy/loot';
import { GOODS } from '../../src/economy/prices';
import { findId, MAX_COURSE_SPEED, seaTime, serverMs } from '../../src/net/schema';
import { ISLANDS } from '../../src/world/islands';
import { walletPath } from '../src/purse';
import { ApiBench } from './bench';
import { counterOf, newKey, Voyagers } from './voyagers';

/** Vender o que se achou: a API confere, pela semente do mapa, que havia aquilo ali naquele ciclo. */
const POST = 'porto-do-meio';
const SECOND = 1000;
let bench: ApiBench;
beforeAll(async () => {
  bench = await ApiBench.open('achados');
});
beforeEach(async () => {
  bench.ahead = 0;
  await bench.clear();
});
afterAll(() => bench.close());

const t = (): number => seaTime(Date.now() + bench.ahead);
const seedOf = async (crew: Voyagers): Promise<number> => (await bench.services.bank.read(crew.m.info))!.seed;
const goldOf = async (uid: string): Promise<number> => ((await bench.services.vault.read(walletPath(uid)))?.gold as number | undefined) ?? 0;
const SPOTS = [...ISLANDS.flatMap((island) => (island.finds ?? []).map(({ id }) => `${island.id}.${id}`)), ...Array.from({ length: SEA_LOOT }, (_, i) => `mar.${i + 1}`)];
/** O primeiro ponto com algo, ou sem nada, agora, entre os que `where` escolhe. */
const spotWith = (seed: number, full: boolean, where: (spot: string) => boolean = () => true): string => SPOTS.find((spot) => where(spot) && (foundAt(seed, spot, lootCycle(spot, t())) !== null) === full)!;
const away = ({ x, z }: SeaLoot): number => Math.hypot(counterOf(POST).x - x, counterOf(POST).z - z);

/** Grava que alguém ficou com o ponto em `cycle`, agora, e lhe põe o volume nas mãos. */
async function claim(crew: Voyagers, who: number, spot: string, cycle: number, at = Date.now() + bench.ahead): Promise<string> {
  const node = crew.m.claim(spot);
  await bench.services.bank.patch({ [node.path]: node.write({ cycle, uid: crew.accounts[who].uid, at }) });
  const id = findId(crew.map, spot, cycle);
  await crew.hold(who, id);
  return id;
}
const sale = (crew: Voyagers, who: number, object: string) => ['POST', 'sales', crew.accounts[who], { key: newKey(), map: crew.map, post: POST, object }] as const;
/** Espera o tempo de chegar e vai ao balcão. */
const arrive = async (crew: Voyagers, who: number, from: SeaLoot): Promise<void> => {
  bench.ahead += (away(from) / MAX_COURSE_SPEED + 5) * SECOND;
  await crew.stand(who, POST);
};

describe('vender um achado', () => {
  it.each([['de uma ilha', (spot: string) => !spot.startsWith('mar.')], ['do mar', (spot: string) => spot.startsWith('mar.')]])('%s: o valor cheio, a cada tripulante, uma vez só', async (_, where) => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const seed = await seedOf(crew);
    const spot = spotWith(seed, true, where);
    const cycle = lootCycle(spot, t());
    const found = foundAt(seed, spot, cycle)!;
    const object = await claim(crew, 0, spot, cycle);
    await arrive(crew, 0, found);
    const { status, body } = await bench.call(...sale(crew, 0, object));
    expect([status, body.gold]).toEqual([200, GOODS[found.kind].gold]);
    for (const { uid } of crew.accounts) expect(await goldOf(uid)).toBe(GOODS[found.kind].gold);
    expect(await crew.cargo()).toEqual([]);
    await crew.hold(0, object);
    expect(await bench.refusal(...sale(crew, 0, object))).toBe('sold');
  });

  it('o que se diz do volume não conta: vale o que havia no ponto', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const seed = await seedOf(crew);
    const spot = spotWith(seed, true);
    const cycle = lootCycle(spot, t());
    const object = await claim(crew, 0, spot, cycle);
    await arrive(crew, 0, foundAt(seed, spot, cycle)!);
    await crew.put({ id: object, kind: 'chestCrown', at: { in: 'hands', player: String(crew.seats[0]) } });
    expect((await bench.call(...sale(crew, 0, object))).body.gold).toBe(GOODS[foundAt(seed, spot, cycle)!.kind].gold);
  });

  it('roubado, vale o mesmo para quem o vende', async () => {
    const [crew, thieves] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    expect(thieves.map).toBe(crew.map);
    const seed = await seedOf(crew);
    const spot = spotWith(seed, true);
    const cycle = lootCycle(spot, t());
    const object = await claim(crew, 0, spot, cycle);
    await crew.stand(0, POST);
    await arrive(thieves, 0, foundAt(seed, spot, cycle)!);
    await thieves.hold(0, object);
    expect((await bench.call(...sale(thieves, 0, object))).body.gold).toBe(GOODS[foundAt(seed, spot, cycle)!.kind].gold);
    expect(await goldOf(crew.accounts[0].uid)).toBe(0);
  });
});

describe('o que se confere de um achado', () => {
  it('houve tempo de chegar desde que foi pego, a 8 m/s', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const seed = await seedOf(crew);
    const spot = spotWith(seed, true, (it) => away(foundAt(seed, it, lootCycle(it, t())) ?? { id: '', kind: 'spice', ...counterOf(POST) }) > 1000);
    const cycle = lootCycle(spot, t());
    const object = await claim(crew, 0, spot, cycle);
    await crew.stand(0, POST);
    const trip = away(foundAt(seed, spot, cycle)!) / MAX_COURSE_SPEED;
    const early = await bench.call(...sale(crew, 0, object));
    expect([early.status, early.body.error.code]).toEqual([409, 'too-soon']);
    expect(Math.abs(early.body.error.retryAfter - trip)).toBeLessThan(5);
    bench.ahead += (trip - 20) * SECOND;
    await crew.stand(0, POST);
    expect(await bench.refusal(...sale(crew, 0, object))).toBe('too-soon');
    bench.ahead += 25 * SECOND;
    await crew.stand(0, POST);
    expect((await bench.call(...sale(crew, 0, object))).status).toBe(200);
  });

  it('ponto vazio, que não existe, de outro mapa, ou que ninguém pegou, não vale nada', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const seed = await seedOf(crew);
    const empty = spotWith(seed, false);
    const full = spotWith(seed, true);
    const cycle = lootCycle(full, t());
    const objects = [
      await claim(crew, 0, empty, lootCycle(empty, t())),
      await claim(crew, 0, 'papagaio-rei.gruta.9', lootCycle('papagaio-rei.gruta.9', t())),
      await claim(crew, 0, `mar.${SEA_LOOT + 1}`, lootCycle('mar.1', t())),
      findId('zzzzzz', full, cycle),
      findId(crew.map, full, cycle),
    ];
    bench.ahead += 20 * 60 * SECOND;
    for (const object of objects) {
      await crew.stand(0, POST);
      await crew.hold(0, object);
      expect(await bench.refusal(...sale(crew, 0, object)), object).toBe('worthless');
      await bench.services.bank.patch({ [crew.m.cargo(object).path]: null });
    }
    expect(await goldOf(crew.accounts[0].uid)).toBe(0);
  });

  it('pego antes de o ciclo começar, ou passada a folga depois do fim, não vale nada', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const seed = await seedOf(crew);
    for (const [hours, next, worth] of [[-5, 1, false], [LOOT_CYCLE + LOOT_GRACE - 5, 0, true], [LOOT_CYCLE + LOOT_GRACE + 5, 0, false]] as const) {
      // Um ponto com algo no ciclo de que se fala.
      const spot = SPOTS.find((it) => foundAt(seed, it, lootCycle(it, t()) + next) !== null)!;
      const cycle = lootCycle(spot, t()) + next;
      const object = await claim(crew, 0, spot, cycle, serverMs(cycleStart(spot, cycle) + hours));
      bench.ahead += (cycleStart(spot, cycle) + LOOT_CYCLE + LOOT_GRACE + 1800 - t()) * SECOND;
      await crew.stand(0, POST);
      const { status, body } = await bench.call(...sale(crew, 0, object));
      expect(worth ? status : body.error.code, `${hours}`).toBe(worth ? 200 : 'worthless');
      await bench.services.bank.patch({ [crew.m.cargo(object).path]: null });
    }
  });

  it('depois que o ponto foi pego de novo, o do ciclo anterior ainda se vende, a quem já estava havia o tempo da viagem', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const seed = await seedOf(crew);
    const spot = SPOTS.find((it) => foundAt(seed, it, lootCycle(it, t())) !== null)!;
    const cycle = lootCycle(spot, t());
    const object = await claim(crew, 0, spot, cycle);
    bench.ahead += LOOT_CYCLE * SECOND;
    await claim(crew, 0, spot, cycle + 1);
    const node = crew.m.player(crew.accounts[1].uid);
    await bench.services.bank.patch({ [crew.m.cargo(findId(crew.map, spot, cycle + 1)).path]: null, [node.path]: node.write({ ...(await bench.services.bank.read(node))!, joinedAt: Date.now() + bench.ahead }) });
    await arrive(crew, 0, foundAt(seed, spot, cycle)!);
    expect((await bench.call(...sale(crew, 0, object))).body.gold).toBe(GOODS[foundAt(seed, spot, cycle)!.kind].gold);
    expect(await goldOf(crew.accounts[1].uid)).toBe(0);
  });

  it('quem entrou na tripulação depois de ele ser pego não recebe', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const seed = await seedOf(crew);
    const spot = spotWith(seed, true);
    const cycle = lootCycle(spot, t());
    const node = crew.m.player(crew.accounts[1].uid);
    const object = await claim(crew, 0, spot, cycle);
    await bench.services.bank.patch({ [node.path]: node.write({ ...(await bench.services.bank.read(node))!, joinedAt: Date.now() + 2000 }) });
    await arrive(crew, 0, foundAt(seed, spot, cycle)!);
    expect((await bench.call(...sale(crew, 0, object))).status).toBe(200);
    expect(await goldOf(crew.accounts[1].uid)).toBe(0);
  });
});

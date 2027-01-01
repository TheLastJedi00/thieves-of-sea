import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contractAt, offersAt } from '../../src/economy/contracts';
import { seaTime } from '../../src/net/schema';
import { SHIPS } from '../../src/ships';
import { ApiBench, signUp, type Account } from './bench';
import { counterOf, newKey, Voyagers } from './voyagers';

const POST = 'porto-do-meio';
let bench: ApiBench;
/** Falha a próxima gravação que toca este caminho. */
let broken: string | null = null;
beforeAll(async () => {
  bench = await ApiBench.open('missoes', ({ bank }) => ({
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

const t = (): number => seaTime(Date.now() + bench.ahead);
const offer = (third = 0) => offersAt(POST, t())[third];
const accept = (who: Account, map: string, over: object = {}) => ['POST', 'missions', who, { key: newKey(), map, post: POST, kind: 'contract', to: offer().to, ...over }] as const;
const docOf = (id: string) => bench.services.vault.read(`missions/${id}`);

describe('aceitar um contrato', () => {
  it('dá o valor e o prazo da oferta, e põe dois caixotes no chão, ao lado da Feitoria', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    await crew.stand(1, POST);
    const before = t();
    const { status, body } = await bench.call(...accept(crew.accounts[1], crew.map));
    expect([status, body]).toMatchObject([200, { mission: { id: expect.stringMatching(/^\w{12}$/), kind: 'contract', from: POST, to: offer().to, value: offer().value, crates: [1, 2] } }]);
    const { mission } = body;
    const sloop = SHIPS.find(({ id }) => id === 'sloop')!;
    expect(mission.dueAt).toBeGreaterThanOrEqual(contractAt(POST, offer().to, sloop, before)!.dueAt - 2);
    expect(mission.dueAt).toBeLessThanOrEqual(contractAt(POST, offer().to, sloop, t())!.dueAt + 2);
    const { kind: _, ...active } = mission;
    expect(await bench.services.bank.read(crew.m.contract(crew.slot))).toEqual(active);
    const cargo = await crew.cargo();
    expect(cargo.map(({ id, kind }) => [id, kind])).toEqual([[`${mission.id}:1`, 'contract'], [`${mission.id}:2`, 'contract']]);
    const counter = counterOf(POST);
    for (const { at } of cargo) {
      expect(at).toMatchObject({ in: 'ground', frame: 'world', y: 1.5, since: expect.closeTo(t(), -1) });
      if (at.in === 'ground') expect(Math.hypot(at.x - counter.x, at.z - counter.z)).toBeLessThan(10);
    }
    expect(await docOf(mission.id)).toMatchObject({ kind: 'contract', crew: crew.crew, map: crew.map, from: POST, to: mission.to, value: mission.value, dueAt: mission.dueAt, state: 'active' });
  });

  it('a chave repetida, também ao mesmo tempo, devolve a mesma missão, sem caixotes novos', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    await crew.stand(0, POST);
    const request = accept(crew.accounts[0], crew.map);
    const replies = await Promise.all([1, 2, 3].map(() => bench.call(...request)));
    expect(new Set(replies.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect(replies[0].status).toBe(200);
    const [first, second] = await crew.cargo();
    await crew.hold(0, first.id);
    await bench.services.bank.patch({ [crew.m.cargo(second.id).path]: null });
    // Já longe dali, e com a oferta vencida.
    await crew.stand(0, 'porto-palmeira');
    bench.ahead += 30 * 60_000;
    expect((await bench.call(...request)).body).toEqual(replies[0].body);
    expect((await crew.cargo()).map(({ id }) => id)).toEqual([first.id]);
  });

  it('um por tripulação, também com dois ao mesmo tempo; outra tripulação tem o dela, sem caixotes no mesmo lugar', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'sloop', 2), await Voyagers.sail(bench, 'brigantine')];
    expect(other.map).toBe(crew.map);
    await Promise.all([crew.stand(0, POST), crew.stand(1, POST), other.stand(0, POST)]);
    const codes = await Promise.all([0, 1].map((i) => bench.refusal(...accept(crew.accounts[i], crew.map, { to: offer(i).to }))));
    expect([...codes].sort()).toEqual(['mission-active', null].sort());
    expect(await bench.refusal(...accept(crew.accounts[0], crew.map))).toBe('mission-active');
    expect(await bench.refusal(...accept(other.accounts[0], crew.map))).toBeNull();
    const places = (await crew.cargo()).map(({ at }) => (at.in === 'ground' ? `${at.x} ${at.z}` : ''));
    expect(places).toHaveLength(4);
    expect(new Set(places).size).toBe(4);
  });

  it('só o que a Feitoria oferece agora, diante dela, e de quem está no mapa', async () => {
    const [crew, elsewhere] = [await Voyagers.sail(bench, 'sloop'), await signUp()];
    const [ana] = crew.accounts;
    await crew.stand(0, POST, 14);
    const refused = offersAt(POST, t()).map(({ to }) => to);
    const cases: [string, object][] = [
      ['offer-gone', { to: POST }], ['offer-gone', { to: 'atlantida' }], ['offer-gone', { to: 7 }], ['offer-gone', { to: ['porto-do-meio', 'porto-palmeira', 'porto-rochedo', 'farol-do-norte', 'porto-bigorna', 'cais-da-fuligem'].find((id) => id !== POST && !refused.includes(id)) }],
      ['invalid', { post: 'atlantida' }], ['invalid', { post: undefined }], ['invalid', { post: 'papagaio-rei' }], ['invalid', { kind: 'treasure' }], ['invalid', { kind: undefined }],
      ['invalid', { key: undefined }], ['invalid', { key: 'curta' }], ['invalid', { key: 'com/barra/no/meio' }], ['invalid', { map: undefined }], ['invalid', { map: '../slots' }], ['not-aboard', { map: 'zzzzzz' }], ['too-far', { post: 'porto-palmeira' }],
    ];
    for (const [code, over] of cases) expect(await bench.refusal(...accept(ana, crew.map, over)), JSON.stringify(over)).toBe(code);
    expect(await bench.refusal(...accept(elsewhere, crew.map))).toBe('not-aboard');
    await crew.stand(0, POST, 16);
    bench.ahead += 61_000;
    expect(await bench.refusal(...accept(ana, crew.map))).toBe('too-far');
    await crew.stand(0, POST, 1, crew.slot);
    expect(await bench.refusal(...accept(ana, crew.map)), 'as coordenadas são do navio').toBe('too-far');
    expect(await bench.refusal('POST', 'missions', ana, {}, { 'x-game-version': '77' })).toBe('outdated');
    expect(await bench.refusal('POST', 'missions', null, {})).toBe('signed-out');
    expect([await crew.cargo(), await bench.services.bank.get(crew.m.quests(crew.slot).path)]).toEqual([[], null]);
  });

  it('uma falha no meio se completa com a mesma chave', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    await crew.stand(0, POST);
    const request = accept(crew.accounts[0], crew.map);
    broken = '/g/';
    expect((await bench.call(...request)).status).toBe(500);
    const { status, body } = await bench.call(...request);
    expect(status).toBe(200);
    expect(await crew.cargo()).toHaveLength(2);
    expect(await docOf(body.mission.id)).toMatchObject({ state: 'active' });
  });
});

describe('desistir', () => {
  it('apaga a missão e os caixotes que ainda são da tripulação, e dá para aceitar outra', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'galleon', 2), await Voyagers.sail(bench, 'sloop')];
    await Promise.all([crew.stand(0, POST), other.stand(0, POST)]);
    const places = [
      { in: 'hands', player: String(crew.seats[1]) }, { in: 'ship', ship: `ship-${crew.slot}`, spot: 0 }, { in: 'water', x: 1, z: 2, depth: 0, since: t() },
      { in: 'hands', player: String(other.seats[0]) }, { in: 'ship', ship: `ship-${other.slot}`, spot: 0 },
    ] as const;
    for (const [i, at] of places.entries()) {
      bench.ahead += 20_000;
      const { mission } = (await bench.call(...accept(crew.accounts[0], crew.map))).body;
      await crew.put({ id: `${mission.id}:1`, kind: 'contract', at });
      expect((await bench.call('DELETE', `missions/${mission.id}?map=${crew.map}`, crew.accounts[1])).status).toBe(204);
      const left = await crew.cargo();
      expect(left.map(({ id }) => id), `caixote em ${JSON.stringify(at)}`).toEqual(i < 3 ? [] : [`${mission.id}:1`]);
      await bench.services.bank.patch(Object.fromEntries(left.map(({ id }) => [crew.m.cargo(id).path, null])));
      expect(await bench.services.bank.get(crew.m.quests(crew.slot).path)).toBeNull();
      expect(await docOf(mission.id)).toMatchObject({ state: 'dropped', from: POST });
      // De novo, não faz nada.
      if (i === 0) expect((await bench.call('DELETE', `missions/${mission.id}?map=${crew.map}`, crew.accounts[1])).status).toBe(204);
    }
  });

  it('quem não é da tripulação não a desfaz', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    await crew.stand(0, POST);
    const { mission } = (await bench.call(...accept(crew.accounts[0], crew.map))).body;
    await bench.call('DELETE', `missions/${mission.id}?map=${crew.map}`, other.accounts[0]);
    expect(await bench.refusal('DELETE', `missions/${mission.id}?map=${crew.map}`, await signUp())).toBe('not-aboard');
    expect(await bench.refusal('DELETE', `missions/${mission.id}`, crew.accounts[0])).toBe('invalid');
    expect(await bench.refusal('DELETE', `missions/x?map=${crew.map}`, crew.accounts[0])).toBe('invalid');
    expect([(await crew.cargo()).length, (await docOf(mission.id))?.state]).toEqual([2, 'active']);
    expect(await bench.services.bank.read(crew.m.contract(crew.slot))).toMatchObject({ id: mission.id });
  });

  it('o navio que sai do mapa leva a missão dele', async () => {
    const [crew, other] = [await Voyagers.sail(bench, 'sloop'), await Voyagers.sail(bench, 'sloop')];
    await crew.stand(0, POST);
    await bench.call(...accept(crew.accounts[0], crew.map));
    await bench.call('POST', `crews/${crew.code}/dock`, crew.accounts[0]);
    expect(await bench.services.bank.get(other.m.quests(crew.slot).path)).toBeNull();
  });
});

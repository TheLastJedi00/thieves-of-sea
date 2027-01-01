import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LOOKS, SUPPLIES } from '../../src/economy/prices';
import { fullStock, STOCK_KINDS, type StockKind } from '../../src/items/items';
import { seaTime } from '../../src/net/schema';
import { SHIPS } from '../../src/ships';
import { startVoyage } from '../../src/controls/voyage';
import { HARBORS } from '../../src/world/harbors';
import { EMPTY_WALLET, walletPath } from '../src/purse';
import { ApiBench, signUp, type Account } from './bench';
import { newKey, Voyagers } from './voyagers';

const POST = 'porto-do-meio';
let bench: ApiBench;
/** Falha a próxima mudança que toca este caminho. */
let broken: string | null = null;
beforeAll(async () => {
  bench = await ApiBench.open('compras', ({ bank }) => ({
    bank: Object.assign(bank, {
      transact: ((transact) => async (...[node, change]: Parameters<typeof bank.transact>) => {
        if (broken && node.path.includes(broken)) {
          broken = null;
          throw new Error('Falha provocada');
        }
        return transact(node, change);
      })(bank.transact.bind(bank)) as typeof bank.transact,
    }),
  }));
});
beforeEach(async () => {
  bench.ahead = 0;
  broken = null;
  await bench.clear();
});
afterAll(() => bench.close());

const give = (uid: string, gold: number, over: object = {}) => bench.services.vault.write([{ path: walletPath(uid), fields: { gold, ...over } }]);
const goldOf = async (uid: string): Promise<number> => ((await bench.services.vault.read(walletPath(uid)))?.gold as number | undefined) ?? 0;
const entriesOf = async (uid: string) => bench.services.vault.readAll(await bench.services.vault.list(`wallets/${uid}/ledger`));
/** Ancora o navio a `away` metros do lugar de atracar do posto. */
const moor = async ({ m, slot }: Voyagers, post = POST, away = 0): Promise<void> => {
  const { place } = HARBORS.find(({ id }) => id === post)!;
  await bench.services.bank.patch({ [m.voyage(slot).path]: m.voyage(slot).write(startVoyage({ ...place, x: place.x + away }, seaTime(Date.now() + bench.ahead) - 5)) });
};
const basicOf = (ship: string, kind: StockKind): number => fullStock(SHIPS.find(({ id }) => id === ship)!.stores).fresh[kind];
const stockOf = ({ m, slot }: Voyagers, kind: StockKind) => bench.services.bank.read(m.stock(slot, kind));
const supply = (crew: Voyagers, item: unknown, count: unknown, over: object = {}, who = 0) => ['POST', 'purchases', crew.accounts[who], { key: newKey(), map: crew.map, post: POST, item, count, ...over }] as const;
const look = (who: Account, item: unknown, over: object = {}) => ['POST', 'purchases', who, { key: newKey(), item, ...over }] as const;
const wear = (who: Account, over: object) => ['PUT', 'livery', who, { key: newKey(), map: null, ...over }] as const;

describe('suprimentos', () => {
  it('cobra por unidade e entra no estoque do navio, a partir do cheio e do que há', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const [ana] = crew.accounts;
    await moor(crew);
    await give(ana.uid, 500);
    const full = basicOf('sloop', 'ball');
    const { status, body } = await bench.call(...supply(crew, 'ball', 5));
    expect([status, body]).toEqual([200, { item: 'ball', count: 5, wallet: { gold: 500 - 5 * SUPPLIES.ball.gold, owned: [], livery: EMPTY_WALLET.livery, outfit: 0 } }]);
    expect(await stockOf(crew, 'ball')).toBe(full + 5);
    await bench.services.bank.patch({ [crew.m.stock(crew.slot, 'pork').path]: 0, [crew.m.stock(crew.slot, 'bomb').path]: 1 });
    await bench.call(...supply(crew, 'pork', 1));
    await bench.call(...supply(crew, 'plank', 2));
    await bench.call(...supply(crew, 'bomb', 1));
    expect(await Promise.all((['pork', 'chicken', 'plank', 'bomb', 'ball'] as const).map((kind) => stockOf(crew, kind)))).toEqual([1, null, basicOf('sloop', 'plank') + 2, 2, full + 5]);
    const spent = 5 * SUPPLIES.ball.gold + SUPPLIES.meat.gold + 2 * SUPPLIES.plank.gold + SUPPLIES.bomb.gold;
    expect(await goldOf(ana.uid)).toBe(500 - spent);
    expect((await entriesOf(ana.uid)).reduce((sum, it) => sum + (it!.gold as number), 0)).toBe(-spent);
    expect(await entriesOf(ana.uid)).toContainEqual(expect.objectContaining({ gold: -SUPPLIES.bomb.gold, reason: 'purchase', ref: 'bomb x1', map: crew.map }));
  });

  it.each(['sloop', 'brigantine', 'galleon'] as const)('%s: de cada item, até o dobro do básico', async (ship) => {
    const crew = await Voyagers.sail(bench, ship);
    await moor(crew);
    await give(crew.accounts[0].uid, 5000);
    for (const kind of STOCK_KINDS) {
      const full = basicOf(ship, kind);
      expect(await bench.refusal(...supply(crew, kind, full + 1)), kind).toBe('stock-full');
      expect(await bench.refusal(...supply(crew, kind, full)), kind).toBeNull();
      expect(await stockOf(crew, kind)).toBe(2 * full);
      if (kind === 'pork') expect(await bench.refusal(...supply(crew, kind, 1))).toBe('stock-full');
      bench.ahead += 20_000;
    }
  });

  it('a chave repetida, também ao mesmo tempo, não cobra nem entrega de novo', async () => {
    const crew = await Voyagers.sail(bench, 'galleon', 2);
    await moor(crew);
    await give(crew.accounts[0].uid, 200);
    const request = supply(crew, 'ball', 10);
    const replies = await Promise.all([1, 2, 3].map(() => bench.call(...request)));
    await moor(crew, POST, 5000);
    replies.push(await bench.call(...request));
    expect(new Set(replies.map(({ status, body }) => status + JSON.stringify(body))).size).toBe(1);
    expect([replies[0].status, await goldOf(crew.accounts[0].uid), await stockOf(crew, 'ball')]).toEqual([200, 160, basicOf('galleon', 'ball') + 10]);
    expect(await bench.refusal(...supply(crew, 'ball', 11, { key: request[3].key })), 'a chave de outro pedido').toBe('invalid');
  });

  it('dois compram ao mesmo tempo, com alguém a tirar balas: nada se perde', async () => {
    const crew = await Voyagers.sail(bench, 'galleon', 2);
    await moor(crew);
    for (const { uid } of crew.accounts) await give(uid, 200);
    const node = crew.m.stock(crew.slot, 'ball');
    const full = basicOf('galleon', 'ball');
    await bench.services.bank.patch({ [node.path]: full });
    const taking = async (): Promise<void> => {
      for (let i = 0; i < 5; i++) await bench.services.bank.transact(node, (it) => it! - 1);
    };
    const [a, b] = await Promise.all([bench.refusal(...supply(crew, 'ball', 7)), bench.refusal(...supply(crew, 'ball', 9, {}, 1)), taking()]);
    expect([a, b]).toEqual([null, null]);
    expect(await stockOf(crew, 'ball')).toBe(full + 16 - 5);
  });

  it('uma falha depois de cobrar se completa com a mesma chave, sem cobrar de novo', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    await moor(crew);
    await give(crew.accounts[0].uid, 100);
    const request = supply(crew, 'plank', 3);
    broken = '/e/';
    expect((await bench.call(...request)).status).toBe(500);
    expect([await goldOf(crew.accounts[0].uid), await stockOf(crew, 'plank')]).toEqual([82, null]);
    expect((await bench.call(...request)).body).toMatchObject({ wallet: { gold: 82 } });
    expect([await goldOf(crew.accounts[0].uid), await stockOf(crew, 'plank')]).toEqual([82, basicOf('sloop', 'plank') + 3]);
  });

  it('sem ouro, com o navio longe, fora do mapa ou com um pedido estranho, nada muda', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const [ana] = crew.accounts;
    await moor(crew, POST, 149);
    await give(ana.uid, 15);
    expect(await bench.refusal(...supply(crew, 'ball', 4))).toBe('no-gold');
    const cases: [string, object][] = [
      ['invalid', { item: 'bucket' }], ['invalid', { item: 'meat' }], ['invalid', { item: 'toString' }], ['invalid', { count: 0 }], ['invalid', { count: -3 }], ['invalid', { count: 1.5 }], ['invalid', { count: '2' }], ['invalid', { count: undefined }],
      ['invalid', { post: 'atlantida' }], ['invalid', { map: undefined }], ['not-aboard', { map: 'zzzzzz' }], ['invalid', { key: 'x' }],
    ];
    for (const [code, over] of cases) expect(await bench.refusal(...supply(crew, 'ball', 1, over)), JSON.stringify(over)).toBe(code);
    await moor(crew, POST, 151);
    expect(await bench.refusal(...supply(crew, 'ball', 1))).toBe('ship-far');
    expect([await goldOf(ana.uid), await stockOf(crew, 'ball'), await entriesOf(ana.uid)]).toEqual([15, null, []]);
    await moor(crew, POST, 149);
    expect(await bench.refusal(...supply(crew, 'ball', 1))).toBeNull();
  });
});

describe('aparência', () => {
  it('compra-se uma vez, também sem estar no mar, e fica na conta', async () => {
    const ana = await signUp();
    await give(ana.uid, LOOKS.hull.gold + LOOKS.flag.gold);
    const request = look(ana, 'hull.3');
    const first = await bench.call(...request);
    expect([first.status, first.body]).toEqual([200, { item: 'hull.3', count: 1, wallet: { gold: LOOKS.flag.gold, owned: ['hull.3'], livery: EMPTY_WALLET.livery, outfit: 0 } }]);
    expect((await bench.call(...request)).body).toEqual(first.body);
    expect(await bench.refusal(...look(ana, 'hull.3'))).toBe('owned');
    expect(await bench.refusal(...look(ana, 'hull.4'))).toBe('no-gold');
    expect((await bench.call(...look(ana, 'flag.8'))).body.wallet).toMatchObject({ gold: 0, owned: ['hull.3', 'flag.8'] });
    expect(await entriesOf(ana.uid)).toHaveLength(2);
  });

  it('a mesma, pedida duas vezes ao mesmo tempo, só se cobra uma', async () => {
    const ana = await signUp();
    await give(ana.uid, 2000);
    const codes = await Promise.all([1, 2].map(() => bench.refusal(...look(ana, 'trim.1'))));
    expect([...codes].sort()).toEqual([null, 'owned'].sort());
    expect(await goldOf(ana.uid)).toBe(2000 - LOOKS.trim.gold);
  });

  it('só o que existe', async () => {
    const ana = await signUp();
    await give(ana.uid, 50_000);
    for (const item of ['hull.0', 'hull.9', 'hull', 'set.5', 'trim.7', 'outfit.7', 'hull.3 ', 'leme.1', 7, null]) expect(await bench.refusal(...look(ana, item)), String(item)).toBe('invalid');
    for (const item of ['set.4', 'outfit.6', 'emblem.8']) expect(await bench.refusal(...look(ana, item)), item).toBeNull();
  });
});

describe('vestir', () => {
  it('só o que é da conta: a opção comprada, o conjunto do mar e as de graça', async () => {
    const ana = await signUp();
    await give(ana.uid, 10, { owned: 'hull.3 set.2 outfit.5' });
    const ok = async (over: object, livery: string, outfit: number) => expect((await bench.call(...wear(ana, over))).body, JSON.stringify(over)).toEqual({ wallet: { gold: 10, owned: ['hull.3', 'set.2', 'outfit.5'], livery, outfit } });
    await ok({ livery: '0.0.0.3.0' }, '0.0.0.3.0', 0);
    await ok({ outfit: 5 }, '0.0.0.3.0', 5);
    await ok({ livery: '10.8.10.10.10', outfit: 0 }, '10.8.10.10.10', 0);
    for (const livery of ['0.0.0.4.0', '1.0.0.3.0', '9.0.0.0.0', '0.7.0.0.0']) expect(await bench.refusal(...wear(ana, { livery })), livery).toBe('not-owned');
    expect(await bench.refusal(...wear(ana, { outfit: 4 }))).toBe('not-owned');
    for (const over of [{}, { livery: '1.2' }, { livery: '13.0.0.0.0' }, { livery: 3 }, { outfit: 7 }, { outfit: -1 }, { outfit: 1.5 }, { outfit: '5' }, { outfit: 5, key: 'x' }, { outfit: 5, map: 'm/x' }, { outfit: 5, map: undefined }]) expect(await bench.refusal(...wear(ana, over)), JSON.stringify(over)).toBe('invalid');
    expect(await bench.services.vault.read(walletPath(ana.uid))).toMatchObject({ gold: 10, livery: '10.8.10.10.10', outfit: 0 });
  });

  it('no mar, muda o navio e quem pediu; a de graça apaga o nó; e quem não está no mapa não mexe nele', async () => {
    const crew = await Voyagers.sail(bench, 'sloop', 2);
    const [ana, bia] = crew.accounts;
    for (const { uid } of [ana, bia]) await give(uid, 0, { owned: 'hull.3 outfit.2 outfit.6' });
    const before = { ship: await bench.services.bank.read(crew.m.ship(crew.slot)), bia: await bench.services.bank.read(crew.m.player(bia.uid)) };
    expect(await bench.refusal(...wear(bia, { map: crew.map, livery: '0.0.0.3.0', outfit: 6 }))).toBeNull();
    expect(await bench.services.bank.read(crew.m.ship(crew.slot))).toEqual({ ...before.ship, livery: '0.0.0.3.0' });
    expect(await bench.services.bank.read(crew.m.player(bia.uid))).toEqual({ ...before.bia, outfit: 6 });
    expect((await bench.services.bank.read(crew.m.player(ana.uid)))?.outfit).toBeUndefined();
    // Só a roupa: o navio fica como está. Depois, vale a última escolha, de qualquer tripulante.
    await bench.call(...wear(ana, { map: crew.map, outfit: 2 }));
    expect(await bench.services.bank.read(crew.m.ship(crew.slot))).toMatchObject({ livery: '0.0.0.3.0' });
    await bench.call(...wear(ana, { map: crew.map, livery: EMPTY_WALLET.livery, outfit: 0 }));
    expect([await bench.services.bank.read(crew.m.ship(crew.slot)), (await bench.services.bank.read(crew.m.player(ana.uid)))?.outfit]).toEqual([before.ship, undefined]);
    expect(await bench.refusal(...wear(await signUp(), { map: crew.map, livery: EMPTY_WALLET.livery }))).toBe('not-aboard');
  });

  it('a chave repetida não desfaz a escolha seguinte, e uma falha no mapa se completa', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    const [ana] = crew.accounts;
    await give(ana.uid, 0, { owned: 'hull.3 hull.4' });
    const first = wear(ana, { map: crew.map, livery: '0.0.0.3.0' });
    broken = '/b/';
    expect((await bench.call(...first)).status).toBe(500);
    expect((await bench.services.bank.read(crew.m.ship(crew.slot)))?.livery).toBeUndefined();
    const reply = await bench.call(...first);
    expect(await bench.services.bank.read(crew.m.ship(crew.slot))).toMatchObject({ livery: '0.0.0.3.0' });
    await bench.call(...wear(ana, { map: crew.map, livery: '0.0.0.4.0' }));
    expect((await bench.call(...first)).body).toEqual(reply.body);
    expect(await bench.services.bank.read(crew.m.ship(crew.slot))).toMatchObject({ livery: '0.0.0.4.0' });
    expect(await bench.services.vault.read(walletPath(ana.uid))).toMatchObject({ livery: '0.0.0.4.0' });
  });
});

describe('ao zarpar', () => {
  it('o navio veste a aparência do capitão, cada um a sua roupa, e quem entra depois, a dele', async () => {
    const [ana, bia, caio] = await Promise.all(['Ana', 'Bia', 'Caio'].map(async (nickname) => {
      const account = await signUp();
      await bench.services.vault.write([{ path: `profiles/${account.uid}`, fields: { nickname } }]);
      return account;
    }));
    await give(ana.uid, 0, { livery: '0.0.0.3.0', outfit: 1 });
    await give(bia.uid, 0, { livery: '5.0.0.0.0', outfit: 2 });
    await give(caio.uid, 0, { livery: '6.0.0.0.0', outfit: 3 });
    const { code } = (await bench.call('POST', 'crews', ana, { ship: 'brigantine' })).body;
    await bench.call('POST', `crews/${code}/join`, bia);
    const { sailing: { map, slot } } = (await bench.call('POST', `crews/${code}/sail`, ana)).body;
    await bench.call('POST', `crews/${code}/join`, caio);
    const [ship, players] = [await bench.services.bank.get(`m/${map}/b/${slot}`), await bench.services.bank.get(`m/${map}/u`) as Record<string, { outfit?: number }>];
    expect(ship).toMatchObject({ livery: '0.0.0.3.0' });
    expect([ana, bia, caio].map(({ uid }) => players[uid].outfit)).toEqual([1, 2, 3]);
  });

  it('sem nada comprado, nenhum nó a mais', async () => {
    const crew = await Voyagers.sail(bench, 'sloop');
    expect(Object.keys((await bench.services.bank.get(`m/${crew.map}/b/${crew.slot}`)) as object).sort()).toEqual(['k', 'p', 't']);
    expect(Object.keys((await bench.services.bank.get(`m/${crew.map}/u/${crew.accounts[0].uid}`)) as object).sort()).toEqual(['at', 'j', 'k', 'n']);
  });
});

import { describe, expect, it } from 'vitest';
import { FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { MAX_MARKERS } from '../controls/chart-markers';
import { PAN_TIME } from '../items/galley';
import { freshItem, type Item, type Meat } from '../items/items';
import type { GearOrder, GearReply } from '../items/orders';
import { GearDesk } from './gear-desk';
import { MemoryServer, type Network } from './memory-transport';
import { mapNodes } from './schema';
import { sessionRules } from './test-rules';

const nodes = mapNodes('aB3dE9');
const NOW = 31_536_000;
const STORES = { meat: 2, ball: 1, bomb: 1, plank: 1 };

async function crew(networks: readonly Partial<Network>[]) {
  const server = new MemoryServer();
  server.guard = sessionRules(server, 'aB3dE9', Object.fromEntries(networks.map((_, seat) => [`u${seat}`, { seat, slot: 0 as const }])));
  const mates = networks.map((network, seat) => {
    const link = server.connect(`u${seat}`, network);
    return { link, desk: new GearDesk(link, nodes, 0, seat, STORES) };
  });
  await server.advance(2000);
  const done = async <T>(promise: Promise<T>): Promise<T> => {
    await server.advance(5000);
    return promise;
  };
  return { server, mates, done };
}
const BALL = freshItem('ball');
const PORK: Meat = { kind: 'pork', cooked: 0 };

describe('baús, fogão e canhões por transação', () => {
  /** Dois pedidos sobre a mesma coisa, da qual só há uma. */
  const contests: readonly { name: string; first?: GearOrder; order: GearOrder; reason: 'gone' | 'busy' }[] = [
    { name: 'a última bala', order: { kind: 'take', item: 'ball' }, reason: 'gone' },
    { name: 'a carne do forno', first: { kind: 'cook', item: PORK }, order: { kind: 'takeRoast' }, reason: 'gone' },
    { name: 'o forno vazio', order: { kind: 'cook', item: PORK }, reason: 'busy' },
    { name: 'a boca do canhão', order: { kind: 'load', gun: 1, item: BALL }, reason: 'busy' },
    { name: 'o pavio', first: { kind: 'load', gun: 1, item: BALL }, order: { kind: 'light', gun: 1 }, reason: 'busy' },
  ];
  for (const { name, first, order, reason } of contests) {
    it(`${name} é de um só, em qualquer ordem de chegada`, async () => {
      for (const delays of [[20, 90], [90, 20], [50, 50]]) {
        const { mates: [a, b], done } = await crew(delays.map((delay) => ({ delay })));
        if (first) await done(a.desk.order(first, [], NOW));
        const at = NOW + LOAD_TIME + 1;
        const replies = await done(Promise.all([a.desk.order(order, [], at), b.desk.order(order, [], at)]));
        expect(replies.filter(({ done }) => done)).toHaveLength(1);
        expect(replies.find(({ done }) => !done)).toEqual({ done: false, reason });
      }
    });
  }

  /** Quantos itens de um tipo existem: no baú, no forno, nos canhões e nas mãos. */
  const total = (server: MemoryServer, hands: readonly (Item | null)[]): number => {
    const chest = nodes.stock(0, 'pork').read(server.peek(nodes.stock(0, 'pork').path)) ?? STORES.meat;
    const roast = nodes.stove(0).read(server.peek(nodes.stove(0).path))?.meat ? 1 : 0;
    const cooked = nodes.cooked(0).read(server.peek(nodes.cooked(0).path))?.length ?? 0;
    return chest + roast + cooked + hands.filter((item) => item?.kind === 'pork').length;
  };

  it('em toda ordem de dois pedidos e com quedas em qualquer instante, nenhum item se duplica', async () => {
    const orders: readonly GearOrder[] = [{ kind: 'take', item: 'pork' }, { kind: 'cook', item: PORK }, { kind: 'takeRoast' }, { kind: 'store', item: PORK, chest: 'food' }, { kind: 'store', item: { ...PORK, cooked: 7 }, chest: 'food' }, { kind: 'takeCooked', index: 0 }];
    const roasted: Meat = { ...PORK, cooked: 7 };
    let lost = 0;
    for (const mine of orders) {
      for (const theirs of orders) {
        for (const cut of [null, 30, 70, 110, 150, 190]) {
          const { server, mates: [a, b] } = await crew([{ delay: 40, noticeTime: 100 }, { delay: 60 }]);
          server.put({ [nodes.cooked(0).path]: nodes.cooked(0).write([roasted]) });
          const given = (order: GearOrder): Item | null => ('item' in order && typeof order.item === 'object' ? order.item : null);
          const before = total(server, [given(mine), given(theirs)]);
          const replies: (GearReply | null)[] = [null, null];
          void a.desk.order(mine, [roasted], NOW).then((reply) => (replies[0] = reply));
          void b.desk.order(theirs, [roasted], NOW).then((reply) => (replies[1] = reply));
          await server.advance(cut ?? 5000);
          if (cut !== null) a.link.drop();
          await server.advance(5000);
          const hands = replies.map((reply, i) => (reply!.done ? reply!.item : reply!.reason === 'busy' ? given([mine, theirs][i]) : null));
          const after = total(server, hands);
          expect(after).toBeLessThanOrEqual(before);
          if (cut === null) expect(after).toBe(before);
          else lost += before - after;
        }
      }
    }
    expect(lost).toBeGreaterThan(0);
  });

  it('guarda, assa e serve com as contas da spec 009', async () => {
    const { mates: [a, b], done } = await crew([{ delay: 30 }, { delay: 30 }]);
    expect(await done(a.desk.order({ kind: 'cook', item: PORK }, [], NOW))).toEqual({ done: true, item: null });
    const roast = await done(b.desk.order({ kind: 'takeRoast' }, [], NOW + PAN_TIME + 12));
    expect(roast).toEqual({ done: true, item: { kind: 'pork', cooked: 12 } });
    const meat = (roast as { item: Meat }).item;
    await done(b.desk.order({ kind: 'store', item: { kind: 'fish', cooked: 3 }, chest: 'food' }, [], NOW));
    await done(b.desk.order({ kind: 'store', item: meat, chest: 'food' }, [], NOW));
    // Quem ainda vê a lista de antes leva a carne que escolheu, e não a que ficou na linha.
    expect(await done(a.desk.order({ kind: 'takeCooked', index: 0 }, [meat], NOW))).toEqual({ done: true, item: meat });
    expect(await done(a.desk.order({ kind: 'takeCooked', index: 0 }, [meat], NOW))).toEqual({ done: false, reason: 'gone' });
  });

  it('dois pegam pilhas das últimas tábuas: cada um leva o que houver, e a soma é a do navio', async () => {
    const pile = { ...freshItem('plank') };
    for (const delays of [[20, 90], [90, 20], [50, 50]]) {
      const { server, mates: [a, b], done } = await crew(delays.map((delay) => ({ delay })));
      const { path } = nodes.stock(0, 'plank');
      server.put({ [path]: 7 });
      const take: GearOrder = { kind: 'take', item: 'plank', count: 5 };
      const replies = await done(Promise.all([a.desk.order(take, [], NOW), b.desk.order(take, [], NOW)]));
      expect(replies.map((reply) => (reply.done ? (reply.count ?? 1) : 0)).sort()).toEqual([2, 5]);
      expect(server.peek(path)).toBe(0);
      expect(await done(a.desk.order(take, [], NOW))).toEqual({ done: false, reason: 'gone' });
      expect(await done(a.desk.order({ kind: 'store', item: pile, rest: [pile, pile, pile, pile], chest: 'planks' }, [], NOW))).toMatchObject({ done: true });
      expect(server.peek(path)).toBe(5);
      const roast = { ...PORK, cooked: 12 };
      expect(await done(b.desk.order({ kind: 'store', item: roast, rest: [{ ...roast, cooked: 11 }], chest: 'food' }, [], NOW))).toMatchObject({ done: true });
      expect(nodes.cooked(0).read(server.peek(nodes.cooked(0).path))).toHaveLength(2);
    }
  });

  it('a queda no meio perde o item da mão', async () => {
    const { server, mates: [a] } = await crew([{ delay: 100 }]);
    const reply = a.desk.order({ kind: 'load', gun: 0, item: BALL }, [], NOW);
    await server.advance(50);
    a.link.drop();
    await server.advance(1000);
    expect(await reply).toEqual({ done: false, reason: 'lost' });
  });

  it('luminárias começam acesas, e dois toques se somam', async () => {
    const { server, mates: [a, b], done } = await crew([{ delay: 30 }, { delay: 50 }]);
    const { path } = nodes.lamp(0, 2);
    await done(a.desk.order({ kind: 'lamp', lamp: 2 }, [], NOW));
    expect(server.peek(path)).toBe(false);
    await done(Promise.all([a.desk.order({ kind: 'lamp', lamp: 2 }, [], NOW), b.desk.order({ kind: 'lamp', lamp: 2 }, [], NOW)]));
    expect(server.peek(path)).toBe(false);
  });

  it('não carrega canhão com o pavio aceso', async () => {
    const { mates: [a, b], done } = await crew([{ delay: 30 }, { delay: 30 }]);
    await done(a.desk.order({ kind: 'load', gun: 0, item: BALL }, [], NOW));
    await done(a.desk.order({ kind: 'light', gun: 0 }, [], NOW + LOAD_TIME));
    expect(await done(b.desk.order({ kind: 'load', gun: 0, item: BALL }, [], NOW + LOAD_TIME + FUSE_TIME / 2))).toEqual({ done: false, reason: 'busy' });
  });
});

describe('postos', () => {
  it('o mesmo canhão é de um só, e volta a ser de todos quando ele o larga ou cai', async () => {
    const { server, mates: [a, b], done } = await crew([{ delay: 20 }, { delay: 70 }]);
    const { path } = nodes.post(0, 'gun1');
    expect(await done(Promise.all([a.desk.takePost('gun1'), b.desk.takePost('gun1')]))).toEqual([true, false]);
    expect(server.peek(path)).toBe(0);
    a.desk.leavePost('gun1');
    expect(await done(b.desk.takePost('gun1'))).toBe(true);
    b.link.drop();
    await server.advance(1000);
    expect(server.peek(path)).toBeNull();
  });

  it('a queda de quem perdeu a disputa não tira o posto de quem ganhou', async () => {
    const { server, mates: [a, b], done } = await crew([{ delay: 20 }, { delay: 70 }]);
    const both = Promise.all([a.desk.takePost('helm'), b.desk.takePost('helm')]);
    await server.advance(300);
    b.link.drop();
    await done(both);
    expect(server.peek(nodes.post(0, 'helm').path)).toBe(0);
  });

  it('quem desiste antes da resposta não fica com ele', async () => {
    const { server, mates: [a], done } = await crew([{ delay: 100 }]);
    const taken = a.desk.takePost('helm');
    a.desk.leavePost('helm');
    expect(await done(taken)).toBe(false);
    await server.advance(1000);
    expect(server.peek(nodes.post(0, 'helm').path)).toBeNull();
  });
});

describe('marcadores', () => {
  it('dois ao mesmo tempo ficam os dois, e o nono não cabe', async () => {
    const { server, mates: [a, b], done } = await crew([{ delay: 20 }, { delay: 70 }]);
    const at = (x: number) => ({ x, z: 4300, zoom: 8 as const });
    expect(await done(Promise.all([a.desk.toggleMarker(at(-4000)), b.desk.toggleMarker(at(-3000))]))).toEqual(['placed', 'placed']);
    for (let i = 2; i < MAX_MARKERS; i++) await done(a.desk.toggleMarker(at(-4000 + i * 1000)));
    expect(await done(a.desk.toggleMarker(at(4500)))).toBe('full');
    expect(await done(b.desk.toggleMarker(at(-4000)))).toBe('removed');
    expect(server.peek(nodes.markers(0).path)).toHaveLength(MAX_MARKERS - 1);
  });
});

import { describe, expect, it } from 'vitest';
import { LeaseKeeper } from './lease';
import { MemoryServer, type MemoryTransport, type Network } from './memory-transport';
import { LEASE_TIME, mapNodes } from './schema';
import { sessionRules } from './test-rules';

const nodes = mapNodes('aB3dE9');
const RUN = 20;

/** Tripulantes na ordem de entrada, disputando um navio. */
async function crew(count: number, network: Partial<Network> = {}, seed = 1) {
  const server = new MemoryServer(undefined, seed);
  const names = Array.from({ length: count }, (_, i) => `u${i}`);
  server.guard = sessionRules(server, 'aB3dE9', Object.fromEntries(names.map((name, seat) => [name, { seat, slot: 0 as const }])));
  const mates = names.map((name, seat) => {
    const link: MemoryTransport = server.connect(name, network);
    return { link, seat, turn: seat as number | null, keeper: new LeaseKeeper(link, nodes.lease(0), seat, () => server.now) };
  });
  mates.forEach(({ link, keeper }) => link.onStatus((status) => status === 'offline' && keeper.lose()));
  let most = 0;
  /** Leva o tempo adiante e devolve quanto demorou até a condição valer. */
  const run = async (ms: number, until = () => false): Promise<number> => {
    for (let past = 0; past < ms; past += RUN) {
      for (const { keeper, turn } of mates) keeper.update(turn);
      await server.advance(RUN);
      most = Math.max(most, holders().length);
      if (until()) return past + RUN;
    }
    return ms;
  };
  const holders = () => mates.filter(({ keeper }) => keeper.held);
  return { server, mates, run, holders, most: () => most };
}

describe('concessão do responsável', () => {
  it('vai a quem entrou primeiro, e fica com ele enquanto ele renova', async () => {
    const { run, holders, most } = await crew(3, { delay: 100 });
    await run(3000);
    expect(holders().map(({ seat }) => seat)).toEqual([0]);
    await run(60_000);
    expect(holders().map(({ seat }) => seat)).toEqual([0]);
    expect(most()).toBe(1);
  });

  it('quem sai a entrega na hora', async () => {
    const { mates, run, holders } = await crew(3, { delay: 100 });
    await run(3000);
    mates[0].turn = null;
    mates[0].keeper.release();
    expect(holders()).toEqual([]);
    expect(await run(5000, () => holders().length > 0)).toBeLessThan(1500);
    expect(holders()[0].seat).toBe(1);
  });

  it('com uma queda que o servidor não nota, outro assume em até 14 s, e nunca há dois', async () => {
    const { server, mates, run, holders, most } = await crew(3, { delay: 150, jitter: 50, noticeTime: 60_000 });
    await run(3000);
    mates[0].link.drop();
    const took = await run(20_000, () => holders().length > 0);
    expect(took).toBeLessThanOrEqual(14_000);
    expect(took).toBeGreaterThan(LEASE_TIME - 6000);
    // Quem volta não a toma de quem a tem, e a queda antiga não apaga a do outro.
    mates[0].link.restore();
    await run(70_000);
    expect(holders().map(({ seat }) => seat)).toEqual([1]);
    expect(server.peek(nodes.lease(0).path)).toMatchObject({ j: 1 });
    expect(most()).toBe(1);
  });

  it('quem volta de uma queda curta retoma o que era seu', async () => {
    const { mates, run, holders } = await crew(2, { delay: 50, noticeTime: 60_000 });
    await run(3000);
    mates[0].link.drop();
    await run(1000);
    mates[0].link.restore();
    await run(1000);
    expect(holders().map(({ seat }) => seat)).toEqual([0]);
  });

  it('disputada por todos ao mesmo tempo, em rede ruim, tem um só dono', async () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { mates, run, holders, most } = await crew(4, { delay: 300, jitter: 100, holdRate: 0.05, noticeTime: 5000 }, seed);
      for (const mate of mates) mate.turn = 0;
      await run(20_000);
      expect(holders()).toHaveLength(1);
      holders()[0].link.drop();
      await run(20_000);
      expect(holders()).toHaveLength(1);
      expect(most()).toBe(1);
    }
  });
});

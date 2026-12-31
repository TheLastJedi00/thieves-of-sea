import { describe, expect, it } from 'vitest';
import { ClockSync, RESAMPLE_TIME, SLEW } from './clock-sync';
import { MemoryServer, type MemoryTransport, type Network } from './memory-transport';

const PATH = 'on/m/0/clock';
const clockOf = (link: MemoryTransport) => new ClockSync(link, () => PATH, () => link.deviceNow());
/** Quanto a hora do servidor, vista do aparelho, erra. */
const errorOf = (server: MemoryServer, clock: ClockSync): number => clock.serverNow - server.now;

async function open(network: Partial<Network>, seed = 1) {
  const server = new MemoryServer(undefined, seed);
  const link = server.connect('a', network);
  await server.advance(5000);
  const clock = clockOf(link);
  const started = clock.start();
  await server.advance(20_000);
  await started;
  return { server, link, clock };
}

describe('relógio do servidor', () => {
  it('acerta a hora com o relógio do aparelho 5 s errado, para os dois lados', async () => {
    for (const clockError of [5000, -5000]) {
      const { server, clock } = await open({ delay: 80, clockError });
      expect(Math.abs(errorOf(server, clock))).toBeLessThan(1);
    }
  });

  it('com atraso desigual, erra no máximo metade da ida e volta mais curta', async () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { server, clock } = await open({ delay: 300, jitter: 100, holdRate: 0.05, clockError: 5000 }, seed);
      expect(Math.abs(errorOf(server, clock))).toBeLessThanOrEqual(400);
    }
  });

  it('corrige aos poucos o que é pequeno', async () => {
    const { server, link, clock } = await open({ delay: 50 });
    link.network = { ...link.network, clockError: 600 };
    const measured = clock.refresh();
    await server.advance(1000);
    await measured;
    const before = errorOf(server, clock);
    expect(before).toBeGreaterThan(590);
    await server.advance(10_000);
    expect(errorOf(server, clock)).toBeCloseTo(before - 10 * SLEW, 3);
    await server.advance(200_000);
    expect(Math.abs(errorOf(server, clock))).toBeLessThan(1);
  });

  it('corrige de uma vez o que é grande, na volta de uma aba escondida', async () => {
    const { server, link, clock } = await open({ delay: 50 });
    link.network = { ...link.network, clockError: -90_000 };
    const measured = clock.refresh();
    await server.advance(1000);
    await measured;
    expect(Math.abs(errorOf(server, clock))).toBeLessThan(1);
  });

  it('uma medida demorada não estraga a que já se tem', async () => {
    const { server, link, clock } = await open({ delay: 50 });
    link.network = { ...link.network, holdRate: 1, holdTime: 1500 };
    const measured = clock.refresh();
    await server.advance(20_000);
    await measured;
    expect(Math.abs(errorOf(server, clock))).toBeLessThan(1);
  });

  it('mede de novo a cada 5 min, e uma queda no meio não a trava', async () => {
    const { server, link, clock } = await open({ delay: 50 });
    let writes = 0;
    server.guard = () => (writes++, true);
    clock.poll();
    await server.advance(1000);
    expect(writes).toBe(0);
    await server.advance(RESAMPLE_TIME);
    clock.poll();
    link.drop();
    await server.advance(1000);
    link.restore();
    await server.advance(1000);
    link.network = { ...link.network, clockError: 3000 };
    await server.advance(RESAMPLE_TIME);
    clock.poll();
    await server.advance(1000);
    expect(Math.abs(errorOf(server, clock))).toBeLessThan(1);
    expect(server.peek(PATH)).toBeNull();
  });
});

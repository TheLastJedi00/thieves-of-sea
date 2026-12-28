import { describe, expect, it } from 'vitest';
import { SEA_EPOCH, SeaClock } from './clock';

describe('SeaClock', () => {
  it('conta segundos desde a época fixa', () => {
    expect(new SeaClock(() => SEA_EPOCH + 2500).now()).toBe(2.5);
  });

  it('dois clientes com relógios diferentes concordam depois do ajuste', () => {
    const server = SEA_EPOCH + 9_000_000;
    const ahead = new SeaClock(() => server + 4200);
    const behind = new SeaClock(() => server - 777);
    ahead.offsetMs = -4200;
    behind.offsetMs = 777;
    expect(ahead.now()).toBe(behind.now());
  });

  it('por padrão usa a hora do sistema, com fração de milissegundo', () => {
    const clock = new SeaClock();
    expect(Math.abs(clock.now() - (Date.now() - SEA_EPOCH) / 1000)).toBeLessThan(1);
    expect(clock.now()).toBeGreaterThan(0);
  });
});

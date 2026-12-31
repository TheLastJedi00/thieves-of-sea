import { describe, expect, it } from 'vitest';
import { quadrantAt } from '../world/map';
import { hears, quadrantDistance, RANGES, type Range } from './interest';
import { mapNodes } from './schema';
import { ACK_BYTES, kindOf, TrafficMeter } from './traffic';

describe('interesse por distância', () => {
  it.each(Object.keys(RANGES) as Range[])('%s: quem fica na fronteira não liga e desliga', (range) => {
    const edge = RANGES[range];
    let [on, changes] = [false, 0];
    for (let i = 0; i < 200; i++) {
      const next = hears(range, edge * (1 + 0.14 * Math.sin(i)), on);
      if (next !== on) changes++;
      on = next;
    }
    expect([on, changes]).toEqual([true, 1]);
    expect(hears(range, edge * 1.01, false)).toBe(false);
    expect(hears(range, edge * 1.16, true)).toBe(false);
  });

  it('a distância a um quadrante nunca passa da de quem está nele, nem fora do mapa', () => {
    for (const [x, z] of [[0, 0], [-4999, 4999], [260, -740], [6200, -300], [-5400, -5400]]) {
      expect(quadrantDistance(x, z, quadrantAt(x, z))).toBe(0);
      for (const [px, pz] of [[0, 0], [1200, -900], [-7000, 4000]]) expect(quadrantDistance(px, pz, quadrantAt(x, z))).toBeLessThanOrEqual(Math.hypot(px - x, pz - z));
    }
    expect(quadrantDistance(0, 0, quadrantAt(1250, 100))).toBe(1000);
  });
});

describe('contador de tráfego', () => {
  it('soma o que chega e as confirmações, por tipo', () => {
    const nodes = mapNodes('aB3dE9');
    const meter = new TrafficMeter(0);
    meter.receive(nodes.position(4, () => 0).path, 'A'.repeat(24));
    meter.receive(`${nodes.presences.path}/3/c1`, 1_800_000_000_000);
    meter.acknowledge();
    const report = meter.report(3_600_000);
    expect(report.messages).toEqual({ posição: 1, presença: 1, confirmação: 1 });
    expect(report.bytes).toBeGreaterThan(106 + ACK_BYTES);
    expect(report.perHour).toBeCloseTo(report.bytes / 1e6, 9);
    meter.reset(3_600_000);
    expect(meter.report(3_700_000)).toEqual({ bytes: 0, perHour: 0, messages: {} });
    expect(kindOf('t/abc')).toBe('t');
  });
});

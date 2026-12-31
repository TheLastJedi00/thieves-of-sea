import { expect, it } from 'vitest';
import { DEEP, FLEET, known, NOW, sailing, together } from './ram-suite';
import { advance } from './voyage';

it('com quatro navios juntos, um passo da colisão custa até 0,1 ms', () => {
  const galleon = FLEET[2];
  // Um no meio, com outro em cada bordo e um de proa.
  const fleet = [0, 9.4, -9.4].map((x, i) => sailing(`${i}`, galleon, { x, z: 0, heading: 0 }, 1, 1));
  fleet.push(sailing('3', galleon, { x: 0, z: -21, heading: Math.PI / 2 }, 0, 0));
  together(fleet, NOW + 2);
  const [me, ...others] = fleet;
  expect(me.voyage.touches!.length).toBeGreaterThan(1);
  const company = { id: '0', others: others.map(known) };
  const TICKS = 40;
  const time = (among?: typeof company): number =>
    Math.min(...Array.from({ length: 60 }, () => {
      const from = performance.now();
      let { voyage } = me;
      for (let n = 1; n <= TICKS; n++) voyage = advance(voyage, me.controls, galleon, NOW + 2 + n * 0.05, DEEP, undefined, among).voyage;
      return (performance.now() - from) / TICKS;
    }));
  const [alone, crowded] = [time(), time(company)];
  console.info(`Passo com três navios encostados: ${crowded.toFixed(4)} ms, contra ${alone.toFixed(4)} ms sem eles`);
  expect(crowded).toBeLessThan(0.1);
});

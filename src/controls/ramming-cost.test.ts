import { expect, it } from 'vitest';
import { anchored, FLEET, known, NOW, sailing, SHELF, together } from './ram-suite';
import { companyOf } from './alongside';
import { advance } from './voyage';

it('com quatro navios juntos, um passo da colisão custa até 0,1 ms', () => {
  const galleon = FLEET[2];
  // Um ancorado no meio, com três de proa contra ele.
  const fleet = [0, 27, -27].map((x, i) => sailing(`${i}`, galleon, { x, z: 0, heading: (-Math.sign(x) * Math.PI) / 2 }, i ? 4 : 0, i ? 1 : 0));
  fleet.push(sailing('3', galleon, { x: 0, z: -40, heading: Math.PI }, 3, 1));
  fleet[0] = anchored(fleet[0]);
  let end = NOW;
  while ((fleet[0].voyage.touches ?? []).filter(({ near }) => near).length < 3 && end < NOW + 15) together(fleet, (end += 0.1), SHELF);
  const [me, ...others] = fleet;
  expect(me.voyage.touches!.length).toBe(3);
  const company = companyOf('0', others.map(known));
  const TICKS = 40;
  const time = (among?: typeof company): number =>
    Math.min(...Array.from({ length: 60 }, () => {
      const from = performance.now();
      let { voyage } = me;
      for (let n = 1; n <= TICKS; n++) voyage = advance(voyage, me.controls, galleon, end + n * 0.05, SHELF, undefined, among).voyage;
      return (performance.now() - from) / TICKS;
    }));
  const [alone, crowded] = [time(), time(company)];
  console.info(`Passo com três navios encostados: ${crowded.toFixed(4)} ms, contra ${alone.toFixed(4)} ms sem eles`);
  expect(crowded).toBeLessThan(0.1);
});

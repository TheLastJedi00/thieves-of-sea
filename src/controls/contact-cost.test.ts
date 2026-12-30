import { expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { ISLANDS } from '../world/islands';
import { FLEET, MAP_SEABED, underSail, underWay } from './arrival-suite';
import { advance } from './voyage';

const NOW = 31_000_000;

it('perto da terra, um passo do Galeão custa até 0,2 ms, e dez minutos de aba escondida, até 200 ms', () => {
  const galleon = FLEET[2];
  const { x, z, radius, shoal } = ISLANDS.find(({ name }) => name === 'Garganta do Diabo')!;
  // Rente ao fundo, com a costa ao lado.
  let away = radius + shoal + 30;
  while (MAP_SEABED.isFree(galleon.profile, { x, z: z + away - 1, heading: Math.PI / 2 })) away--;
  const place = { x, z: z + away, heading: Math.PI / 2 };
  const best = (tries: number, run: () => void): number => Math.min(...Array.from({ length: tries }, () => {
    const from = performance.now();
    run();
    return performance.now() - from;
  }));
  const step = best(20, () => {
    for (let i = 0; i < 100; i++) {
      MAP_SEABED.roomAround(galleon.profile, { ...place, x: x + i * 0.25 });
      MAP_SEABED.contactAt(galleon.profile, { ...place, x: x + i * 0.25 });
    }
  }) / 100;
  let moved = 0;
  const absence = best(5, () => {
    const { course } = advance(underWay(place, 0, NOW), underSail(galleon, 0), galleon, NOW + 600, MAP_SEABED).voyage;
    moved = Math.hypot(courseAt(course, NOW + 600).x - place.x, courseAt(course, NOW + 600).z - place.z);
  });
  console.info(`Contato: ${step.toFixed(3)} ms por passo; 10 min à deriva por ${moved.toFixed(0)} m, ${absence.toFixed(0)} ms`);
  expect(moved).toBeGreaterThan(100);
  expect(step).toBeLessThan(0.2);
  expect(absence).toBeLessThan(200);
});

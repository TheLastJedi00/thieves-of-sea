import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { ISLANDS } from '../world/islands';
import { terrainAt } from '../world/land';
import { lot, seedOf } from '../world/random';
import { burial, FLEET, underSail, underWay } from './arrival-suite';
import { SEABED } from './grounding';
import { dropAnchor, raiseAnchor, steer } from './ship-controls';
import { effortAt } from './aground';
import { advance, type Voyage } from './voyage';

const NOW = 31_000_000;
const ARRIVALS = 1000;

describe.each(FLEET.map((ship) => ({ name: ship.name, ship })))('mil chegadas às ilhas do mapa: $name', ({ ship }) => {
  it('o casco nunca entra no fundo nem em obstáculo, e a âncora ou a maré desfaz todo encalhe', { timeout: 240_000 }, () => {
    const seed = seedOf(ship.id);
    let draw = 0;
    const next = (): number => lot(seed, draw++);
    let [aground, byTide, slowest, free] = [0, 0, 0, 0];
    for (let n = 0; n < ARRIVALS; n++) {
      const island = ISLANDS[Math.floor(next() * ISLANDS.length)];
      const [from, aim, reach] = [next() * 2 * Math.PI, next() * 2 * Math.PI, next() * island.radius];
      const away = island.radius + island.shoal + 60;
      const [x, z] = [island.x + Math.sin(from) * away, island.z - Math.cos(from) * away];
      const heading = Math.atan2(island.x + Math.sin(aim) * reach - x, z - (island.z - Math.cos(aim) * reach));
      const start = NOW + n * 1000;
      let controls = underSail(ship);
      if (n % 3 === 0) controls = steer(steer(controls, n % 2 ? 1 : -1, start), 0, start + 0.5);
      let voyage: Voyage = underWay({ x, z, heading }, ship.motion.speed, start);
      if (!SEABED.isFree(ship.profile, courseAt(voyage.course, start))) continue;
      let t = start;
      while (!voyage.aground && t < start + 400) voyage = advance(voyage, controls, ship, (t += 5)).voyage;
      if (!voyage.aground) {
        free++;
        continue;
      }
      aground++;
      const stuck = courseAt(voyage.course, t);
      expect(SEABED.isFree(ship.profile, stuck), `${n}, ${island.name}`).toBe(true);
      expect(burial(ship, stuck, terrainAt), `${n}, ${island.name}`).toBeLessThan(0);

      // Velas recolhidas, e só o cabrestante, com uma pessoa.
      controls = { ...controls, sails: underSail(ship, 0).sails };
      const began = t;
      let tide = false;
      let effort = 0;
      while (voyage.aground && t < began + 1500) {
        controls = dropAnchor(controls, t);
        voyage = advance(voyage, controls, ship, (t += 3.1)).voyage;
        controls = raiseAnchor(controls, ship.handling, 1, t);
        for (const end = t + ship.handling.anchor.time; voyage.aground && t < end; ) {
          voyage = advance(voyage, controls, ship, (t += 1)).voyage;
          if (voyage.aground) effort = Math.max(effort, effortAt(voyage.aground, t));
          tide ||= voyage.aground?.tide != null;
        }
      }
      expect(voyage.aground, `${n}, ${island.name}`).toBeNull();
      expect(SEABED.isFree(ship.profile, courseAt(voyage.course, t)), `solto ${n}, ${island.name}`).toBe(true);
      if (tide) byTide++;
      slowest = Math.max(slowest, t - began);
    }
    console.info(`${ship.name}: ${aground} encalhes em ${ARRIVALS}, ${free} passaram ao largo, ${byTide} saíram com a maré, até ${slowest.toFixed(0)} s para sair`);
    expect(aground).toBeGreaterThan(ARRIVALS / 2);
  });
});

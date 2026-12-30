import { describe, expect, it } from 'vitest';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { HullShape } from '../ships/hull-shape';
import { hullProfile } from '../ships/hull-profile';
import type { ShipConfig } from '../ships/types';
import { ISLANDS, type Island } from '../world/islands';
import { landOf } from '../world/land';
import { lot, seedOf } from '../world/random';
import { clearanceAt } from '../world/shore';
import { obstaclesNear } from '../world/solids';
import { RELIEF } from '../world/terrain';
import { effortAt } from './aground';
import { seabedOf } from './grounding';
import { createControls, dropAnchor, raiseAnchor, steer, type ShipControls } from './ship-controls';
import { advance, startVoyage, type SailingShip, type Voyage } from './voyage';
import { atRest } from './work';

/** Um navio pronto para navegar nos testes, sem o modelo. */
export interface TestShip extends Omit<SailingShip, 'masts'>, Pick<ShipConfig, 'id' | 'name' | 'hull' | 'masts'> {
  readonly shape: HullShape;
}

export const FLEET: readonly TestShip[] = SHIPS.map((config) => {
  const shape = new HullShape(config);
  return { ...config, shape, profile: hullProfile(shape, config) };
});

/** O relevo do mapa com os nós já pedidos na memória: a mesma resposta das folhas carregadas, sem montar as 82. */
const nodes = new Map<Island, Map<number, number>>();
export const { terrainAt } = landOf({
  ...RELIEF,
  heightOf(island, x, z) {
    let known = nodes.get(island);
    if (!known) nodes.set(island, (known = new Map()));
    const key = (x + 0x8000) * 0x10000 + (z + 0x8000);
    let height = known.get(key);
    if (height === undefined) known.set(key, (height = RELIEF.heightOf(island, x, z)));
    return height;
  },
});
/** O mar do mapa, com esse relevo. */
export const MAP_SEABED = seabedOf({ terrainAt, obstaclesNear, clearanceAt });

/** Velas de todos os mastros com a mesma abertura, timão no meio e âncora a bordo. */
export const underSail = (ship: TestShip, open = 1): ShipControls => ({ ...createControls(ship, 0), sails: ship.masts.map(() => atRest(open)) });

/** Viagem já em marcha, a `speed` m/s. */
export function underWay(place: ShipPlace, speed: number, t: number): Voyage {
  const voyage = startVoyage(place, t);
  return { ...voyage, course: { ...voyage.course, fromSpeed: speed, speed } };
}

/** Quanto o fundo entra no casco no lugar, em metros, medido no costado de verdade, de palmo em palmo. Zero ou menos: ele não o toca. */
export function burial({ shape, hull }: TestShip, { x, z, heading }: ShipPlace, terrainAt: (x: number, z: number) => number): number {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  let deepest = -Infinity;
  for (let s = 0; s <= 1; s += 0.02) {
    for (let k = 0; k <= 8; k++) {
      const y = -hull.draft + (k * hull.draft) / 8;
      if (y < shape.section(s)[0].y) continue;
      const at = shape.sectionPointAt(s, y);
      for (const side of [-at.x, at.x]) deepest = Math.max(deepest, terrainAt(x + side * cos - at.z * sin, z + side * sin + at.z * cos) - y);
    }
  }
  return deepest;
}

const NOW = 31_000_000;
const ARRIVALS = 1000;

/** Mil chegadas de um navio. Um arquivo de teste por navio, para rodarem em paralelo. */
export function describeArrivals(ship: TestShip): void {
  describe(`mil chegadas às ilhas do mapa: ${ship.name}`, () => {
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
        if (!MAP_SEABED.isFree(ship.profile, courseAt(voyage.course, start))) continue;
        let t = start;
        while (!voyage.aground && t < start + 400) voyage = advance(voyage, controls, ship, (t += 5), MAP_SEABED).voyage;
        if (!voyage.aground) {
          free++;
          continue;
        }
        aground++;
        const stuck = courseAt(voyage.course, t);
        expect(MAP_SEABED.isFree(ship.profile, stuck), `${n}, ${island.name}`).toBe(true);
        expect(burial(ship, stuck, terrainAt), `${n}, ${island.name}`).toBeLessThan(0);

        // Velas recolhidas, e só o cabrestante, com todas as vagas.
        controls = { ...controls, sails: underSail(ship, 0).sails };
        const began = t;
        let tide = false;
        let effort = 0;
        while (voyage.aground && t < began + 1500) {
          controls = dropAnchor(controls, t);
          voyage = advance(voyage, controls, ship, (t += 3.1), MAP_SEABED).voyage;
          controls = raiseAnchor(controls, ship.handling, 9, t);
          for (const end = t + ship.handling.anchor.time; voyage.aground && t < end; ) {
            voyage = advance(voyage, controls, ship, (t += 1), MAP_SEABED).voyage;
            if (voyage.aground) effort = Math.max(effort, effortAt(voyage.aground, t));
            tide ||= voyage.aground?.tide != null;
          }
        }
        expect(voyage.aground, `${n}, ${island.name}`).toBeNull();
        expect(MAP_SEABED.isFree(ship.profile, courseAt(voyage.course, t)), `solto ${n}, ${island.name}`).toBe(true);
        if (tide) byTide++;
        slowest = Math.max(slowest, t - began);
      }
      console.info(`${ship.name}: ${aground} encalhes em ${ARRIVALS}, ${free} passaram ao largo, ${byTide} saíram com a maré, até ${slowest.toFixed(0)} s para sair`);
      expect(aground).toBeGreaterThan(ARRIVALS / 2);
    });
  });
}

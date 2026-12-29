import { describe, expect, it } from 'vitest';
import { ISLANDS } from '../../islands';
import { LAND } from '../../land';
import { withSheet } from '../../land-suite';
import { HABITS, PLANT_KINDS, plantsOf, type PlantKind } from '../../plants';

const EMBERS = ISLANDS.filter(({ region }) => region === 'embers');
/** Lado das células em que se mede a cobertura, em metros: o passo do solo nas ilhas médias. */
const CELL = 4;
const ROCKS: readonly PlantKind[] = ['boulder', 'flatRock', 'crag', 'shards', 'sulfur', 'pumice'];

describe('plantas das Brasas', () => {
  it('cobrem até 35% de cada ilha e deixam à vista 25% dela em tom claro', () => {
    for (const island of EMBERS) {
      const plants = plantsOf(island);
      const covered = new Map<string, boolean>();
      for (let i = 0; i < plants.count; i++) {
        const kind = PLANT_KINDS[plants.kind[i]];
        if (ROCKS.includes(kind)) continue;
        const reach = (HABITS[kind].crown?.radius ?? 0) * plants.size[i];
        for (let x = Math.floor((plants.x[i] - reach) / CELL); x <= Math.floor((plants.x[i] + reach) / CELL); x++) {
          // O capim seco é claro: só o que é escuro ou rubro esconde o tom do chão.
          for (let z = Math.floor((plants.z[i] - reach) / CELL); z <= Math.floor((plants.z[i] + reach) / CELL); z++) covered.set(`${x} ${z}`, covered.get(`${x} ${z}`) || kind !== 'burntGrass');
        }
      }
      let [land, green, light] = [0, 0, 0];
      withSheet(island, LAND, () => {
        for (let x = Math.floor(-island.radius / CELL); x * CELL < island.radius; x++) {
          for (let z = Math.floor(-island.radius / CELL); z * CELL < island.radius; z++) {
            const [px, pz] = [island.x + (x + 0.5) * CELL, island.z + (z + 0.5) * CELL];
            if (LAND.terrainAt(px, pz) <= 0) continue;
            const { kind } = LAND.soilAt(px, pz);
            const cover = covered.get(`${x} ${z}`);
            land++;
            if (cover !== undefined) green++;
            if (!cover && (kind === 'grass' || kind === 'cinder')) light++;
          }
        }
      });
      expect.soft(green / land, island.name).toBeLessThanOrEqual(0.35);
      expect.soft(light / land, island.name).toBeGreaterThanOrEqual(0.25);
      expect(plants.count, island.name).toBeGreaterThan(0);
    }
  });
});

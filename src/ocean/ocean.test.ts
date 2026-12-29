import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { LIVE_SEA } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { ISLANDS } from '../world/islands';
import { Ocean } from './ocean';
import { CENTER_STEP } from './ocean-grid';
import { SHORE } from './shore-map';

const NOW = 31_000_000;

describe('foco da água', () => {
  const ocean = new Ocean();
  const ship = new Group();
  ship.position.set(100, 0, -4000);
  ocean.setShips([{ object: ship, length: 1, beam: 1, cutout: { yMin: 0, yMax: 1, data: new Float32Array(4) } }]);
  const { x, z } = ISLANDS.find(({ id }) => id === 'porto-palmeira')!;

  it('a malha e a janela da costa vão com ele, mesmo longe do navio', () => {
    for (const focus of [ship.position, { x: x + 5, z: z - 3 }]) {
      ocean.update(LIVE_SEA, NOW, focus);
      for (const [center, reach] of [[ocean.position, CENTER_STEP / 2], [{ x: SHORE.center.x, z: SHORE.center.y }, 32]] as const) {
        expect(Math.abs(center.x - focus.x)).toBeLessThanOrEqual(reach);
        expect(Math.abs(center.z - focus.z)).toBeLessThanOrEqual(reach);
      }
    }
  });

  it('o espelho fica na água do navio, onde quer que esteja o foco', () => {
    for (const focus of [ship.position, { x, z }]) {
      ocean.update(LIVE_SEA, NOW, focus);
      expect(ocean.passes.mirrorHeight).toBeCloseTo(waterHeight(LIVE_SEA, 100, -4000, NOW), 1);
    }
  });
});

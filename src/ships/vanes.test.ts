import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { WIND } from '../effects/recipes';
import { relativeWind, fixedWindAt } from '../sea/wind';
import { SHIPS } from './index';
import { HullShape } from './hull-shape';
import { ShipLayout } from './layout';
import { PartPoses } from './part-poses';
import { poseVanes, windVanes } from './parts/vanes';

describe('bandeira e fitas', () => {
  it.each(SHIPS)('$name: apontam para onde o vento vai, com o navio em qualquer rumo', (config) => {
    const shape = new HullShape(config);
    const vanes = windVanes(config, shape, new ShipLayout(config, shape));
    expect(vanes).toHaveLength(1 + 2 * config.masts.length);
    const poses = new PartPoses(vanes.map(({ part }) => part));
    const fixed = fixedWindAt(0, 0);
    expect(new Vector3(WIND.x, WIND.y, WIND.z).normalize().dot(new Vector3(fixed.dirX, 0, fixed.dirZ))).toBeCloseTo(1);
    const [x, z, t] = [3400, 2000, 31_000_000];
    const { dirX, dirZ } = windAt(x, z, t);
    for (let heading = -3; heading <= 3; heading += 0.5) {
      poseVanes(poses, vanes, relativeWind({ x, z, heading }, t), 5);
      for (const { part, at } of vanes) {
        const matrix = poses.matrix(part);
        expect(at.clone().applyMatrix4(matrix).distanceTo(at)).toBeLessThan(1e-4);
        // Rumo 0 = -Z, crescendo para estibordo: no mundo, o navio gira -heading em Y.
        const tip = at.clone().add(new Vector3(0, 0, 1)).applyMatrix4(matrix).sub(at).applyAxisAngle(new Vector3(0, 1, 0), -heading);
        expect(tip.dot(new Vector3(dirX, 0, dirZ))).toBeCloseTo(1, 4);
      }
    }
  });
});

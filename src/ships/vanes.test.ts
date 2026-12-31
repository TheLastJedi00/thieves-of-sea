import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { trimsAt } from '../controls/sailing';
import { createControls } from '../controls/ship-controls';
import { relativeWind } from '../sea/wind';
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
    const [x, z, t] = [3400, 2000, 31_000_000];
    const { dirX, dirZ } = windAt(x, z, t);
    // As velas leem o mesmo vento: a redonda, solta, aponta para onde a bandeira aponta.
    const controls = createControls(config, 0);
    const square = config.masts.findIndex(({ sails }) => sails[0].type === 'square');
    if (square >= 0) {
      const [here, later] = [t, t + 600].map((at) => trimsAt(controls, config.masts, { x, z, heading: Math.atan2(dirX, -dirZ) }, at)[square].ideal);
      expect(here).toBeCloseTo(0, 6);
      expect(later).not.toBeCloseTo(0, 2);
    }
    for (let heading = -3; heading <= 3; heading += 0.5) {
      poseVanes(poses, vanes, relativeWind({ x, z, heading }, t), 5, () => new Matrix4());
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

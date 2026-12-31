import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { trimsAt } from '../controls/sailing';
import { createControls } from '../controls/ship-controls';
import { relativeWind } from '../sea/wind';
import { SHIPS } from './index';
import { HullShape } from './hull-shape';
import { ShipLayout } from './layout';
import { intactRig } from './mast-fall';
import { PART_ATTRIBUTE, PartPoses } from './part-poses';
import { poseVanes, windVanes } from './parts/vanes';
import { shipModel } from './ship-model';
import { outlineOf } from './ship-outline';
import { ShipParts } from './ship-parts';

describe('bandeira e fitas', () => {
  it.each(SHIPS)('$name: apontam para onde o vento vai, com o navio em qualquer rumo', (config) => {
    const shape = new HullShape(config);
    const vanes = windVanes(config, shape, new ShipLayout(config, shape));
    expect(vanes).toHaveLength(2 + 2 * config.masts.length);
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

describe('flâmula de trégua', () => {
  it.each(SHIPS)('$name: toma o lugar da bandeira só até a trégua acabar, de perto e de longe', (config) => {
    const { shape, layout, partNames } = shipModel(config);
    const poses = new PartPoses(partNames);
    const parts = new ShipParts(config, shape, layout, poses);
    const shown = (name: string) => Math.abs(poses.matrix(name).determinant()) > 0.5;
    const T = 31_400_000;
    const at = (t: number, truceUntil: number | null) => {
      parts.pose(createControls(config, layout.lamps.length), { x: 0, z: 0, heading: 0 }, t, undefined, { ...intactRig(config.masts.length), truceUntil });
      return [shown('flag'), shown('truce')];
    };
    expect([at(T, null), at(T, T + 60), at(T + 59.9, T + 60), at(T + 60, T + 60)]).toEqual([[true, false], [false, true], [false, true], [true, false]]);
    // Três vezes a altura dela, para se ver de longe.
    const { hoist, fly } = windVanes(config, shape, layout)[1];
    expect(fly).toBeGreaterThan(3 * hoist);
    for (const level of ['mid', 'far'] as const) {
      const numbers = new Set(outlineOf(config, level).getAttribute(PART_ATTRIBUTE).array);
      expect(numbers.has(partNames.indexOf('truce') + 1) || numbers.has(partNames.indexOf('truce'))).toBe(true);
    }
  });
});

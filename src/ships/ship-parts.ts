import { anchorAt, helmAt, sailAt, type ShipControls } from '../controls/ship-controls';
import type { HullShape } from './hull-shape';
import { ShipLamps } from './lamps';
import type { ShipLayout } from './layout';
import type { PartPoses } from './part-poses';
import { ANCHOR_PART, CAPSTAN_PART, anchorPose, capstanPose } from './parts/anchor';
import { yardsPart } from './parts/context';
import { Doors } from './parts/doors';
import { HELM_PART, helmPose } from './parts/fittings';
import { runHalyard } from './parts/tackle';
import type { ShipConfig } from './types';

/** Peças móveis de um navio, postas conforme os controles e os jogadores. */
export class ShipParts {
  readonly doors: Doors;
  readonly lamps: ShipLamps;
  private readonly anchorY: number;

  constructor(
    private readonly config: ShipConfig,
    private readonly shape: HullShape,
    private readonly layout: ShipLayout,
    readonly poses: PartPoses,
  ) {
    this.lamps = new ShipLamps(layout.lamps);
    this.doors = new Doors(layout.wallOpenings, poses);
    this.anchorY = shape.gunwaleY(1);
  }

  /** Põe velas, timão, luminárias, âncora e cabrestante como estão no instante `t`. */
  pose(controls: ShipControls, t: number): void {
    const { poses } = this;
    this.config.masts.forEach((_, i) => {
      const open = sailAt(controls, i, t);
      poses.set(yardsPart(i), 'open', open);
      runHalyard(poses, i, open);
    });
    this.lamps.update(controls.lamps, poses);
    poses.move(HELM_PART, helmPose(this.config, this.shape, helmAt(controls, t)));
    const depth = anchorAt(controls, t);
    poses.move(ANCHOR_PART, anchorPose(this.anchorY, depth));
    poses.move(CAPSTAN_PART, capstanPose(this.layout.capstan, depth));
  }
}

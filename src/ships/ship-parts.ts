import { aimOf, recoilAt, type Cannon } from '../combat/cannon';
import { anchorAt, helmAt, sailAt, type ShipControls } from '../controls/ship-controls';
import { cannonPoses, type CannonPose } from './cannon-geometry';
import type { HullShape } from './hull-shape';
import { ShipLamps } from './lamps';
import type { ShipLayout } from './layout';
import type { PartPoses } from './part-poses';
import { ANCHOR_PART, CAPSTAN_PART, anchorPose, capstanPose } from './parts/anchor';
import { yardsPart } from './parts/context';
import { barrelPart, carriagePart } from './parts/cannons';
import { Doors } from './parts/doors';
import { HELM_PART, helmPose } from './parts/fittings';
import { runHalyard } from './parts/tackle';
import type { Station } from '../player/targeting';
import { stationPart } from './stations';
import type { ShipConfig } from './types';

/** Peças móveis de um navio, postas conforme os controles e os jogadores. */
export class ShipParts {
  readonly doors: Doors;
  readonly lamps: ShipLamps;
  private readonly anchorY: number;
  private highlighted: string | null = null;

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

  /** Destaca o posto que está na mira, e só ele. */
  highlight(station: Station | null): void {
    const part = station && stationPart(station);
    if (part === this.highlighted) return;
    if (this.highlighted) this.poses.set(this.highlighted, 'glow', 0);
    if (part) this.poses.set(part, 'glow', 1);
    this.highlighted = part;
  }

  /** Mira e recuo de um canhão no instante `t`. */
  gunPose(cannon: Cannon, t: number): CannonPose {
    return { ...aimOf(cannon, this.config.cannons.traverse, t), recoil: recoilAt(cannon, t) };
  }

  /** Aponta e recua os canhões. */
  poseGuns(cannons: readonly Cannon[], t: number): void {
    cannons.forEach((cannon, i) => {
      const { carriage, barrel } = cannonPoses(this.layout.guns[i], this.gunPose(cannon, t));
      this.poses.move(carriagePart(i), carriage);
      this.poses.move(barrelPart(i), barrel);
    });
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

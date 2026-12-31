import { browning, PAN_TIME, roasting, type Stove } from '../items/galley';
import { MEATS, type ChestKind } from '../items/items';
import { Matrix4, type Vector3 } from 'three';
import { aimOf, recoilAt, type Cannon } from '../combat/cannon';
import type { ShipDamage } from '../damage/damage';
import { ANCHOR_CABLE, anchorAt, helmAt, sailAt, yardAt, type ShipControls } from '../controls/ship-controls';
import { cannonPoses, type CannonPose } from './cannon-geometry';
import type { HullShape } from './hull-shape';
import { ShipLamps } from './lamps';
import type { ShipLayout } from './layout';
import { billowOf, yardTurn } from './sail-shape';
import { sailAngle, trimsAt } from '../controls/sailing';
import type { ShipPlace } from '../sea/ship-motion';
import { relativeWind } from '../sea/wind';
import type { PartPoses } from './part-poses';
import { ANCHOR_PART, CAPSTAN_PART, anchorPose, anchorRest, capstanPose, type Mooring } from './parts/anchor';
import { JIB_PART, yardsPart } from './parts/context';
import { chestsOf, FIRE_PART, fireSlide, lidPart, lidPose, PAN_PART, panPose, roastPart } from './parts/galley';
import { browningSlide } from './item-models';
import { barrelPart, carriagePart } from './parts/cannons';
import { Doors } from './parts/doors';
import { HELM_PART, helmPose } from './parts/fittings';
import { holePart, PATCH_SLIDE } from './parts/holes';
import { poseVanes, windVanes, type Vane } from './parts/vanes';
import { runBraces, runHalyard } from './parts/tackle';
import type { Station } from '../player/targeting';
import { stationPart } from './stations';
import type { ShipConfig } from './types';

/** Peça que não está em uso: some num ponto. */
export const NOWHERE = new Matrix4().makeScale(0, 0, 0);
const IN_PLACE = new Matrix4();
/** Aberturas de tampa por segundo. */
const LID_SPEED = 4;

/** Peças móveis de um navio, postas conforme os controles e os jogadores. */
export class ShipParts {
  readonly doors: Doors;
  readonly lamps: ShipLamps;
  private readonly anchorRest: Vector3;
  private readonly foremast: number;
  private readonly vanes: readonly Vane[];
  private highlighted: string | null = null;
  private readonly lids: Record<ChestKind, number> = { food: 0, ammo: 0 };

  constructor(
    private readonly config: ShipConfig,
    private readonly shape: HullShape,
    private readonly layout: ShipLayout,
    readonly poses: PartPoses,
  ) {
    this.lamps = new ShipLamps(layout.lamps);
    this.doors = new Doors(layout.wallOpenings, poses);
    this.vanes = windVanes(config, shape, layout);
    this.anchorRest = anchorRest(config, shape);
    this.foremast = config.masts.reduce((best, mast, i) => (mast.s > config.masts[best].s ? i : best), 0);
    this.poseHoles({ holes: [], patched: [] });
  }

  /** Mostra os furos abertos e os remendos. A vaga nunca furada não aparece. Só muda com o dano. */
  poseHoles({ holes, patched }: Pick<ShipDamage, 'holes' | 'patched'>): void {
    this.layout.holeSlots.forEach((_, i) => {
      const open = holes.some(({ slot }) => slot === i);
      this.poses.move(holePart(i), open || patched.includes(i) ? IN_PLACE : NOWHERE);
      this.poses.set(holePart(i), 'slide', open ? 0 : PATCH_SLIDE);
    });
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

  /** Fogo, panela e a carne que assa, com a cor do ponto. `outAt`: quando a água apagou o fogo. */
  poseStove(stove: Stove, t: number, outAt = Infinity): void {
    const { poses } = this;
    const spot = this.layout.holdProps.find(({ kind }) => kind === 'stove')!;
    const meat = roasting(stove, t, outAt);
    // A panela sai, recebe a carne no meio do caminho e volta.
    const u = meat ? 1 - (stove.since - t) / PAN_TIME : 1;
    const pan = panPose(spot, u);
    poses.move(PAN_PART, pan);
    poses.set(FIRE_PART, 'slide', fireSlide(t));
    poses.move(FIRE_PART, t < outAt ? IN_PLACE : NOWHERE);
    poses.set(FIRE_PART, 'open', 1);
    for (const kind of MEATS) {
      const here = meat?.kind === kind && u > 0.4;
      poses.move(roastPart(kind), here ? pan : NOWHERE);
      if (here) poses.set(roastPart(kind), 'slide', browningSlide(browning(meat)));
    }
  }

  /** Ergue a tampa dos baús do tipo aberto e desce as outras. */
  poseLids(open: ChestKind | null, dt: number): void {
    for (const chest of ['food', 'ammo'] as const) {
      const goal = open === chest ? 1 : 0;
      const step = Math.sign(goal - this.lids[chest]) * Math.min(dt * LID_SPEED, Math.abs(goal - this.lids[chest]));
      if (step === 0) continue;
      this.lids[chest] += step;
      chestsOf(this.layout, chest).forEach((spot, i) => this.poses.move(lidPart(chest, i), lidPose(spot, this.lids[chest])));
    }
  }

  /** Aponta e recua os canhões. */
  poseGuns(cannons: readonly Cannon[], t: number): void {
    cannons.forEach((cannon, i) => {
      const { carriage, barrel } = cannonPoses(this.layout.guns[i], this.gunPose(cannon, t));
      this.poses.move(carriagePart(i), carriage);
      this.poses.move(barrelPart(i), barrel);
    });
  }

  /** `mooring` diz onde está o fundo, para a âncora. Põe velas (com o vento do lugar e do rumo do navio), timão, luminárias, âncora e cabrestante como estão no instante `t`. */
  pose(controls: ShipControls, place: ShipPlace, t: number, mooring: Mooring = { pose: { ...place, y: 0, pitch: 0, roll: 0 }, groundAt: () => -ANCHOR_CABLE }): void {
    const { poses } = this;
    const { masts, jib } = this.config;
    const wind = relativeWind(place, t);
    const trims = trimsAt(controls, masts, place, t);
    masts.forEach((mast, i) => {
      const open = sailAt(controls, i, t);
      const angle = sailAngle(controls, masts, i, t);
      poses.move(yardsPart(i), yardTurn(mast, this.shape.z(mast.s), angle));
      poses.blow(yardsPart(i), billowOf(mast.sails[0].type === 'square', trims[i], angle, wind, t));
      poses.set(yardsPart(i), 'open', open);
      runHalyard(poses, i, open);
      runBraces(poses, i, yardAt(controls, i, t));
    });
    if (jib) {
      poses.set(JIB_PART, 'open', sailAt(controls, this.foremast, t));
      poses.blow(JIB_PART, billowOf(false, trims[this.foremast], 0, wind, t));
    }
    poseVanes(poses, this.vanes, wind, t);
    this.lamps.update(controls.lamps, poses);
    poses.move(HELM_PART, helmPose(this.config, this.shape, helmAt(controls, t)));
    const depth = anchorAt(controls, t);
    poses.move(ANCHOR_PART, anchorPose(this.anchorRest, depth, mooring));
    poses.move(CAPSTAN_PART, capstanPose(this.layout.capstan, depth));
  }
}

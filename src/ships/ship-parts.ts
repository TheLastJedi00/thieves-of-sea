import { browning, PAN_TIME, roasting, type Stove } from '../items/galley';
import { MEATS, type ChestKind } from '../items/items';
import { Matrix4, Vector3 } from 'three';
import { aimOf, recoilAt, type Cannon } from '../combat/cannon';
import type { ShipDamage } from '../damage/damage';
import { inTruce } from '../damage/truce';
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
import { fallAt, fallingAngle, canvasLeft, isAdrift, isGone, mastPose, mastStand, ridePose, type MastStand, type RigLook } from './mast-fall';
import { crackPart, JIB_PART, mastPart, splintPart, yardsPart } from './parts/context';
import { chestsOf, FIRE_PART, fireSlide, lidPart, lidPose, PAN_PART, panPose, roastPart } from './parts/galley';
import { browningSlide } from './item-models';
import { barrelPart, carriagePart } from './parts/cannons';
import { Doors } from './parts/doors';
import { HELM_CHUNK_PART, HELM_PART, HELM_SHARDS_PART, helmPose } from './parts/fittings';
import { holePart, PATCH_SLIDE } from './parts/holes';
import { FLAG_PART, poseVanes, TRUCE_PART, windVanes, type Vane } from './parts/vanes';
import { shovelPart, SHOVELS } from './parts/rack';
import { bucketPart, pilePose, PLANKS_PART } from './parts/tools';
import { halyardPart, runBraces, runHalyard } from './parts/tackle';
import type { Station } from '../player/targeting';
import { stationPart } from './stations';
import type { ShipConfig } from './types';

/** Peça que não está em uso: some num ponto. */
export const NOWHERE = new Matrix4().makeScale(0, 0, 0);
/** Até onde abrem as velas de um mastro com a verga quebrada. */
const BROKEN_YARD_OPEN = 0.5;
const UNMOVED = new Matrix4();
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
  private readonly stands: readonly MastStand[];
  /** Para que bordo cada mastro caiu da última vez: é por ali que ele volta. */
  private readonly sides: (1 | -1)[];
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
    this.stands = config.masts.map((mast) => mastStand(shape, mast));
    this.sides = config.masts.map(() => 1);
    this.foremast = config.masts.reduce((best, mast, i) => (mast.s > config.masts[best].s ? i : best), 0);
    this.poseHoles({ holes: [], patched: [] });
  }

  /** Mostra os furos abertos e os remendos. A vaga nunca furada não aparece. Só muda com o dano. */
  poseHoles({ holes, patched }: Pick<ShipDamage, 'holes' | 'patched'>): void {
    this.layout.holeSlots.forEach((_, i) => {
      const open = holes.some(({ slot }) => slot === i);
      this.poses.move(holePart(i), open || patched.includes(i) ? UNMOVED : NOWHERE);
      this.poses.set(holePart(i), 'slide', open ? 0 : PATCH_SLIDE);
    });
  }

  /** A pilha de tábuas, com `planks` do estoque cheio, de 0 a 1, e os baldes nos ganchos: some primeiro o do alto da escada. As pás no suporte do convés. */
  poseTools(planks: number, buckets: number, shovels = SHOVELS): void {
    this.poses.move(PLANKS_PART, planks > 0 ? pilePose(this.layout, planks) : NOWHERE);
    this.layout.bucketHooks.forEach((_, i) => this.poses.move(bucketPart(i), i < buckets ? UNMOVED : NOWHERE));
    for (let i = 0; i < SHOVELS; i++) this.poses.move(shovelPart(i), i < shovels ? UNMOVED : NOWHERE);
  }

  /** Destaca o posto que está na mira, e só ele. */
  highlight(station: Station | null): void {
    const part = station && stationPart(station);
    if (part === this.highlighted) return;
    this.glow(this.highlighted, 0);
    this.glow(part, 1);
    this.highlighted = part;
  }

  private glow(part: string | null, amount: number): void {
    // O timão brilha inteiro, com o pedaço que pode faltar.
    for (const name of part === HELM_PART ? [part, HELM_CHUNK_PART, HELM_SHARDS_PART] : part ? [part] : []) this.poses.set(name, 'glow', amount);
  }

  /** Um ponto da parte do mastro que cai, do toco (0) ao tope (1), `fall` segundos depois do golpe. */
  mastPoint(mast: number, side: 1 | -1, fall: number, along: number): Vector3 {
    const stand = this.stands[mast];
    return new Vector3(0, stand.y + stand.length * along, stand.z).applyMatrix4(mastPose(stand, side, fall));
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
    poses.move(FIRE_PART, t < outAt ? UNMOVED : NOWHERE);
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

  /**
   * Põe velas (com o vento do lugar e do rumo do navio), timão, luminárias, âncora e cabrestante como estão no instante
   * `t`. `mooring` diz onde está o fundo, para a âncora, e `damage`, o que está quebrado.
   */
  pose(controls: ShipControls, place: ShipPlace, t: number, mooring: Mooring = { pose: { ...place, y: 0, pitch: 0, roll: 0 }, groundAt: () => -ANCHOR_CABLE }, damage: RigLook | null = null): void {
    const { poses } = this;
    const { masts, jib } = this.config;
    const wind = relativeWind(place, t);
    const trims = trimsAt(controls, masts, place, t);
    const falls = masts.map((_, i) => (damage ? fallAt(damage.masts[i], t) : 0));
    /** Onde a queda pôs o mastro. */
    const fallen = falls.map((fall, i) => {
      this.sides[i] = damage?.masts[i].fell?.side ?? this.sides[i];
      return isGone(fall) ? NOWHERE : mastPose(this.stands[i], this.sides[i], fall);
    });
    const settle = (part: string, mast: number, pose: Matrix4) => {
      poses.move(part, pose);
      poses.set(part, 'gone', isAdrift(falls[mast]) ? 1 : 0);
    };
    /** Com a verga quebrada, a vela não passa do meio. */
    const spread = (i: number) => Math.min(sailAt(controls, i, t), damage?.masts[i].yard ? BROKEN_YARD_OPEN : 1);
    masts.forEach((mast, i) => {
      const { square } = this.stands[i];
      const open = spread(i);
      const angle = fallingAngle(mast, sailAngle(controls, masts, i, t), this.sides[i], falls[i]);
      settle(mastPart(i), i, fallen[i]);
      const yards = yardTurn(mast, this.stands[i].z, angle).premultiply(fallen[i]);
      settle(yardsPart(i), i, yards);
      const look = damage?.masts[i];
      // As lascas vão com a verga. A rachadura fica no toco até o conserto.
      poses.move(splintPart(i), look?.yard ? yards : NOWHERE);
      poses.move(crackPart(i), look && look.hits > 0 ? UNMOVED : NOWHERE);
      poses.blow(yardsPart(i), billowOf(square, trims[i], angle, wind, t));
      poses.set(yardsPart(i), 'open', open * canvasLeft(falls[i]));
      runHalyard(poses, i, open);
      poses.move(halyardPart(i), isGone(falls[i]) ? NOWHERE : UNMOVED);
      runBraces(poses, i, yardAt(controls, i, t));
    });
    if (jib) {
      settle(JIB_PART, this.foremast, fallen[this.foremast]);
      poses.set(JIB_PART, 'open', spread(this.foremast) * canvasLeft(falls[this.foremast]));
      poses.blow(JIB_PART, billowOf(false, trims[this.foremast], 0, wind, t));
    }
    const lowered = inTruce(damage, t) ? FLAG_PART : TRUCE_PART;
    poseVanes(poses, this.vanes, wind, t, ({ part, mast, ride }) => (part === lowered ? NOWHERE : ride && !isAdrift(falls[mast]) ? ridePose(fallen[mast], ride.top, ride.along) : ride ? NOWHERE : fallen[mast]));
    this.lamps.update(controls.lamps, poses);
    const helm = helmPose(this.config, this.shape, helmAt(controls, t));
    const broken = damage?.helm.broken ?? false;
    poses.move(HELM_PART, helm);
    poses.move(HELM_CHUNK_PART, broken ? NOWHERE : helm);
    poses.move(HELM_SHARDS_PART, broken ? helm : NOWHERE);
    const depth = anchorAt(controls, t);
    poses.move(ANCHOR_PART, anchorPose(this.anchorRest, depth, mooring));
    poses.move(CAPSTAN_PART, capstanPose(this.layout.capstan, depth));
  }
}

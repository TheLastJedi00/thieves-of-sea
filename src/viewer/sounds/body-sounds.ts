import { Vector3 } from 'three';
import type { ShotId } from '../../audio/catalog';
import { marksCrossed } from '../../audio/cues';
import { clamp } from '../../core/math';
import type { Posture } from '../../net/position';
import { isOutpostPiece } from '../../outposts/outposts';
import { STEP_HEIGHT, type Vec3 } from '../../player/nav';
import { breathAt } from '../../player/vitals';
import { landSpace, pieceAt } from '../../world/land-space';
import type { SoilKind } from '../../world/soil';
import { carrierOf, onShip, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** Metros de um passo, andando e correndo; de uma braçada; de um degrau. Segundos entre as bolhas. */
const STRIDE = { walk: 1.35, run: 1.8 };
const STROKE = 1.2;
const RUNG = 0.35;
const BUBBLES = 1.1;
/** Mais que isto num quadro não é passo: é mudança de lugar. */
const LEAP = 2;
/** Velocidade da queda, em m/s, em que o pouso soa mais forte. */
const HARD_FALL = 8;
/** Areia até esta altura está molhada. */
const WET = 0.6;
/** Fôlego, em segundos, em que o coração se ouve, e em que se volta à tona ofegante. */
const HEART = 8;
const GASP = 15;
const BURN = 0.7;
/** Além daqui, os outros não se ouvem. */
const REACH = 25;

const STEPS: Readonly<Record<SoilKind, ShotId>> = {
  sand: 'passo-areia', grass: 'passo-mato', forest: 'passo-mato', mud: 'passo-mato', heath: 'passo-mato', cinder: 'passo-cascalho', lava: 'passo-cascalho',
  rock: 'passo-pedra', cliff: 'passo-pedra', slab: 'passo-pedra', basalt: 'passo-pedra',
};

/** Se o piso é de tábuas: cais, lojas, caixotes e naufrágios. O solo deles é o da ilha em volta, e não serve. */
const onPlanks = ({ x, y, z }: Readonly<Vec3>): boolean => {
  const piece = pieceAt(x, y, z)?.piece;
  return piece !== undefined && (piece.kind === 'wreck' || (isOutpostPiece(piece) && piece.building.role !== 'landmark'));
};

/** O passo de quem pisa em `feet`, no mundo. */
export function stepOn(feet: Readonly<Vec3>, aboard: boolean): ShotId {
  if (aboard) return 'passo-madeira';
  if (feet.y < -0.1) return 'passo-agua';
  if (onPlanks(feet)) return 'passo-madeira';
  const soil = landSpace().supportAt(feet.x, feet.z, feet.y, STEP_HEIGHT)?.soil?.kind ?? 'rock';
  return soil === 'sand' && feet.y < WET ? 'passo-areia-molhada' : STEPS[soil];
}

/** Um corpo num quadro: o do jogador ou o de outra pessoa. */
interface Stance {
  readonly t: number;
  readonly posture: Posture;
  /** Espaço em que `x`, `y` e `z` valem. */
  readonly space: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vy: number;
  /** Altura na escada. */
  readonly rung: number;
}
interface Walked extends Stance {
  /** Metros andados ou nadados até aqui. */
  readonly way: number;
}

const ON_FOOT: ReadonlySet<Posture> = new Set<Posture>(['walk', 'run']);
const IN_WATER: ReadonlySet<Posture> = new Set<Posture>(['swim', 'dive']);

/** Passos, saltos, nado e vida: os do jogador e os passos dos outros. */
export class BodySounds implements SoundPart {
  private self: Walked | null = null;
  private readonly others = new Map<number, Walked>();
  private life: { readonly t: number; readonly breath: number; readonly under: boolean; readonly wound: number | null; readonly dead: boolean } | null = null;
  private beatAt = 0;

  update(scene: SoundScene, voice: Voice): void {
    const { t, body, feet, vitals, room, people, mates } = scene;
    const ship = carrierOf(scene);
    const at = ship ? onShip(ship, feet) : new Vector3(feet.x, feet.y, feet.z);
    const play = (id: ShotId, level = 1): void => voice.at(id, at, { level, ship: ship ?? undefined, room });
    const posture: Posture = vitals.death ? 'down' : body.mode === 'walk' ? (body.grounded ? (body.running ? 'run' : 'walk') : 'air') : body.mode;
    this.self = this.move(this.self, { t, posture, space: body.frame, x: feet.x, y: feet.y, z: feet.z, vy: body.vy, rung: body.rung }, at, ship !== null, play);
    this.health(scene, voice, play);

    for (const { mate, feet: where, distance } of people) {
      const { place } = mate;
      if (!place || distance > REACH) continue;
      const aboard = place.ship === null ? null : (scene.ships.find(({ slot }) => slot === place.ship) ?? null);
      const spot = aboard ? aboard.object.worldToLocal(where.clone()) : where;
      const now: Stance = { t, posture: place.posture, space: aboard?.frame.id ?? 'world', x: spot.x, y: spot.y, z: spot.z, vy: place.vy, rung: spot.y };
      const from = { ship: aboard ?? undefined, room: aboard?.data.roomAt(spot) ?? null };
      this.others.set(mate.seat, this.move(this.others.get(mate.seat) ?? null, now, where, aboard !== null, (id, level = 1) => voice.at(id, where, { level, ...from })));
    }
    if (this.others.size > mates.length) for (const seat of this.others.keys()) if (!mates.some((mate) => mate.seat === seat)) this.others.delete(seat);
  }

  /** O que o corpo fez desde o quadro anterior. */
  private move(last: Walked | null, now: Stance, at: Readonly<Vec3>, aboard: boolean, play: (id: ShotId, level?: number) => void): Walked {
    const before = recent(last, now.t);
    if (!before) return { ...now, way: 0 };
    const same = before.space === now.space;
    const moved = same ? Math.hypot(now.x - before.x, now.z - before.z) : 0;
    const way = before.way + (moved < LEAP ? moved : 0);
    const { posture } = now;
    const was = before.posture;
    if (ON_FOOT.has(posture)) {
      if (was === 'air') play(stepOn(at, aboard) === 'passo-madeira' ? 'pouso-madeira' : 'pouso-chao', clamp(-before.vy / HARD_FALL, 0.2, 1));
      else if (marksCrossed(before.way, way, posture === 'run' ? STRIDE.run : STRIDE.walk) > 0) play(stepOn(at, aboard));
    } else if (posture === 'air') {
      if (ON_FOOT.has(was) && now.vy > 0) play('salto');
    } else if (IN_WATER.has(posture)) {
      if (was === 'air') play('mergulho', clamp(-before.vy / HARD_FALL, 0.3, 1));
      else if (posture === 'swim' && marksCrossed(before.way, way, STROKE) > 0) play('bracada');
      else if (posture === 'dive' && marksCrossed(before.t, now.t, BUBBLES) > 0) play('bolhas');
    } else if (posture === 'ladder') {
      if (was === 'ladder' && same && marksCrossed(before.rung, now.rung, RUNG) > 0) play('escada');
    } else if (posture === 'down' && was !== 'down') play('morte');
    return { ...now, way };
  }

  private health({ t, vitals }: SoundScene, voice: Voice, play: (id: ShotId, level?: number) => void): void {
    const { under, wound, death, burning } = vitals;
    const breath = breathAt(vitals, t);
    const before = recent(this.life, t);
    this.life = { t, breath, under, wound: wound?.t ?? null, dead: death !== null };
    if (!before || death) return;
    if (under && breath < HEART && t - this.beatAt >= 0.35 + 0.07 * breath) {
      this.beatAt = t;
      voice.here('coracao');
    }
    if (before.under && !under && before.breath < GASP) voice.here('folego');
    if (wound && wound.t !== before.wound) play('pancada', clamp(wound.amount / 40, 0.3, 1));
    if (burning && marksCrossed(before.t, t, BURN) > 0) play('queimadura');
  }
}

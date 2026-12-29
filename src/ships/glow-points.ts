import { Vector3 } from 'three';
import type { HullShape } from './hull-shape';
import type { RoomId, ShipLayout } from './layout';
import { windowRoom } from './nav';

/** De onde a luz de um navio sai para quem o vê de longe. */
export interface GlowPoint {
  position: Vector3;
  /** Lado para onde a luz sai (janelas); `null` = para todos. */
  normal: Vector3 | null;
  /** Luminária que a acende, ou o cômodo de onde ela vem. */
  source: number | RoomId;
}

/** As luminárias de fora e as janelas dos cômodos que têm luminária. */
export const glowPoints = (layout: ShipLayout, shape: HullShape): GlowPoint[] => [
  ...layout.lamps.flatMap(({ room, position }, i): GlowPoint[] => (room === null ? [{ position, normal: null, source: i }] : [])),
  ...layout.wallOpenings.flatMap((opening): GlowPoint[] => {
    const behind = opening.kind === 'window' ? windowRoom(layout, shape, opening) : null;
    return behind ? [{ position: opening.center, normal: opening.normal, source: behind.room.id }] : [];
  }),
];

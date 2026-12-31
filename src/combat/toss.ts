import type { Vec3 } from '../player/nav';
import type { ShipPose } from '../sea/ship-motion';
import { launchFrom, type Shot } from './flight';

/** De onde sai o que se arremessa: um navio ou, com a pose parada na origem, o mundo. */
export interface Origin {
  poseAt(t: number): ShipPose;
}
/** Os olhos, no espaço da origem. */
export interface Gaze {
  readonly eye: Vec3;
  readonly look: Vec3;
}
type Start = Pick<Shot, 't' | 'position' | 'velocity'>;

/** Rapidez de um arremesso, em m/s. */
const THROW_SPEED = 9;

const ahead = ({ eye, look }: Gaze, reach: number, down: number): Vec3 => ({ x: eye.x + look.x * reach, y: eye.y - down + look.y * reach, z: eye.z + look.z * reach });

/** Um item arremessado na direção do olhar. */
export const tossed = ({ poseAt }: Origin, gaze: Gaze, t: number): Start => launchFrom(poseAt, ahead(gaze, 0.4, 0.15), gaze.look, THROW_SPEED, t);

/** Um item que cai da mão de quem morreu, sem impulso. */
export const dropped = ({ poseAt }: Origin, { eye }: Pick<Gaze, 'eye'>, t: number): Start => launchFrom(poseAt, { ...eye, y: eye.y - 0.4 }, { x: 0, y: -1, z: 0 }, 0, t);

/** O lugar da mão em que uma bomba acabou o pavio. */
export const inHand = ({ poseAt }: Origin, gaze: Gaze, t: number): Start => launchFrom(poseAt, ahead(gaze, 0.9, 0.1), gaze.look, 0, t);

import { Vector3 } from 'three';
import { mixAt, type SeaState } from '../sea/sea-state';
import { courseAt, shipPoint, shipPose } from '../sea/ship-motion';
import { SLAM_TICK, slamsAt, ticksSince, type Slam, type SlamShip } from '../sea/slam';
import { seaMoment, surfaceAt } from '../sea/waves';
import type { Spray } from './spray';

/** Navio que espirra água: `outward` traz a direção para fora do casco em cada ponto de impacto. */
export interface SplashingShip extends SlamShip {
  readonly outward: readonly { readonly x: number; readonly y: number; readonly z: number }[];
}

/** Liga os impactos do casco aos jatos, avaliando cada passo do relógio uma única vez. */
export class HullSpray {
  private last: number;

  constructor(private readonly spray: Spray, start: number) {
    this.last = Math.floor(start / SLAM_TICK);
  }

  update(ships: readonly SplashingShip[], sea: SeaState, t: number): void {
    for (const tick of ticksSince(this.last, t)) {
      this.last = tick;
      for (const ship of ships) for (const slam of slamsAt(ship, sea, tick)) this.launch(ship, sea, slam);
    }
    this.spray.update(t);
  }

  private launch(ship: SplashingShip, sea: SeaState, { point, tick, strength, seed }: Slam): void {
    const time = tick * SLAM_TICK;
    const place = courseAt(ship.course, time);
    const mix = mixAt(sea, time);
    const pose = shipPose(ship.hull, place, mix, time);
    const p = ship.points[point];
    const n = ship.outward[point];
    const from = shipPoint(pose, p.x, p.y, p.z);
    const to = shipPoint(pose, p.x + n.x, p.y + n.y, p.z + n.z);
    const before = courseAt(ship.course, time - SLAM_TICK);
    this.spray.burst({
      // O jato sai da superfície da água, e não do ponto do casco, que já está imerso.
      origin: new Vector3(from.x, surfaceAt(seaMoment(mix, time), from.x, from.z).height, from.z),
      outward: new Vector3(to.x - from.x, 0, to.z - from.z).normalize(),
      carry: new Vector3(place.x - before.x, 0, place.z - before.z).divideScalar(SLAM_TICK),
      strength,
      seed,
      time,
    });
  }
}

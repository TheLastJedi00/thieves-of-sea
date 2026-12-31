import { Vector3 } from 'three';
import type { SeaState } from '../sea/sea-state';
import { courseAt, shipPoint, shipPose } from '../sea/ship-motion';
import { SLAM_TICK, slamScale, slamsAt, ticksSince, type Slam, type SlamShip } from '../sea/slam';
import { waterHeight } from '../sea/waves';
import type { Spray } from './spray';

/** Intervalo em que se mede quanto a água ainda sobe pela proa depois da batida, em segundos. */
const RISE_WINDOW = 0.5;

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

  /** `hear`: ouve as batidas de cada navio num passo do relógio. */
  update(ships: readonly SplashingShip[], sea: SeaState, t: number, hear?: (ship: SplashingShip, slams: readonly Slam[]) => void): void {
    for (const tick of ticksSince(this.last, t)) {
      this.last = tick;
      for (const ship of ships) {
        const slams = slamsAt(ship, sea, tick);
        for (const slam of slams) this.launch(ship, sea, slam);
        if (slams.length) hear?.(ship, slams);
      }
    }
    this.spray.update(t);
  }

  private launch(ship: SplashingShip, sea: SeaState, { point, tick, strength, seed }: Slam): void {
    const time = tick * SLAM_TICK;
    const place = courseAt(ship.course, time);
    const afloat = shipPose(ship.hull, place, sea, time);
    const pose = { ...afloat, y: afloat.y - (ship.draughtAt?.(time) ?? 0) };
    const p = ship.points[point];
    const n = ship.outward[point];
    const from = shipPoint(pose, p.x, p.y, p.z);
    const to = shipPoint(pose, p.x + n.x, p.y + n.y, p.z + n.z);
    const later = courseAt(ship.course, time + RISE_WINDOW);
    const velocity = new Vector3(later.x - place.x, 0, later.z - place.z).divideScalar(RISE_WINDOW);
    const waterAt = (t: number) => {
      const dt = t - time;
      return waterHeight(sea, from.x + velocity.x * dt, from.z + velocity.z * dt, t);
    };
    const surface = waterAt(time);
    // Na onda grande, a água segue subindo depois da batida: sem isso, ela engoliria o jato.
    velocity.y = Math.max((waterAt(time + RISE_WINDOW) - surface) / RISE_WINDOW, 0);
    this.spray.burst({
      // O jato sai da superfície da água, e não do ponto do casco, que já está imerso.
      origin: new Vector3(from.x, surface, from.z),
      outward: new Vector3(to.x - from.x, 0, to.z - from.z).normalize(),
      carry: velocity,
      strength,
      size: slamScale(ship.hull.length),
      seed,
      time,
    });
  }
}

import { Vector3 } from 'three';
import { cliffSlamsAt, type CliffSlam } from '../sea/cliff-slam';
import type { SeaState } from '../sea/sea-state';
import { SLAM_TICK, ticksSince } from '../sea/slam';
import { waterHeight } from '../sea/waves';
import { ISLANDS, type Island } from '../world/islands';
import { terrainAt } from '../world/land';
import { surfShoreOf, type SurfPoint } from '../world/surf-points';
import type { Spray } from './spray';

interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Pontos avaliados ao mesmo tempo e a que distância do olho, em metros. */
export const SURF_POINTS = 24;
export const SURF_REACH = 120;

/** Liga as ondas que estouram nos paredões, em volta do olho, aos jatos, avaliando cada passo do relógio uma única vez. */
export class CliffSpray {
  /** Chamado a cada onda que estoura, com o lugar dela: é de onde sai o som. */
  onSlam: ((point: { readonly x: number; readonly y: number; readonly z: number }, strength: number, blowhole: boolean) => void) | null = null;
  private last: number;

  constructor(private readonly spray: Spray, start: number, private readonly islands: readonly Island[] = ISLANDS, private readonly groundAt = terrainAt) {
    this.last = Math.floor(start / SLAM_TICK);
  }

  update(eye: Eye, sea: SeaState, t: number): void {
    const ticks = ticksSince(this.last, t);
    if (ticks.length === 0) return;
    this.last = ticks[ticks.length - 1];
    const shores = this.around(eye);
    for (const tick of ticks) for (const { shore, points } of shores) for (const slam of cliffSlamsAt(shore, sea, tick, { points })) this.launch(slam, sea);
  }

  /** Os pontos mais próximos, por ilha, do mais longe ao mais perto: os de perto ficam com as partículas. */
  private around(eye: Eye) {
    const found = this.islands
      .filter(({ x, z, radius }) => (x - eye.x) ** 2 + (z - eye.z) ** 2 < (radius + SURF_REACH) ** 2)
      .flatMap((island) => {
        const shore = surfShoreOf(island);
        return shore.points.map((point) => ({ shore, point, away: Math.hypot(point.x - eye.x, eye.y, point.z - eye.z) }));
      })
      .filter(({ away }) => away < SURF_REACH)
      .sort((a, b) => a.away - b.away)
      .slice(0, SURF_POINTS)
      .reverse();
    return [...new Set(found.map(({ shore }) => shore))].map((shore) => ({ shore, points: found.filter((near) => near.shore === shore).map(({ point }): SurfPoint => point) }));
  }

  private launch({ point: { x, z, outX, outZ, blowhole }, tick, strength, seed }: CliffSlam, sea: SeaState): void {
    const time = tick * SLAM_TICK;
    const origin = new Vector3(x, blowhole ? this.groundAt(x, z) : waterHeight(sea, x, z, time), z);
    this.onSlam?.(origin, strength, Boolean(blowhole));
    this.spray.splash({ origin, outward: new Vector3(outX, 0, outZ), strength, seed, time, blowhole });
  }
}

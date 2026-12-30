import type { PerspectiveCamera } from 'three';
import { VIEW_RANGE } from './view-range';
import { eyeSide, nearFor, type Side } from './waterline';

/** Onde está o olho em relação à água, para o quadro. */
export interface EyeWater {
  /** Altura da água no lugar do olho. */
  readonly surface: number;
  /** O olho está num navio ou dentro do casco de um: não há água ali. */
  readonly dry: boolean;
}

/**
 * A passagem do olho pela superfície. A câmera pode ser a de qualquer um: a do nadador, ou a livre do `?dev`.
 * Perto da água, ela é desenhada um pouco afastada; `release` a devolve ao lugar antes de alguém a mover.
 */
export class Submersion {
  /** Quanto o olho está debaixo d'água, em metros; `null` fora dela. */
  depth: number | null = null;
  private side: Side = 'above';
  /** Quanto a câmera foi levantada no último quadro. */
  private lift = 0;

  /** Devolve a câmera ao lugar dela. Chamar no começo do quadro. */
  release(camera: PerspectiveCamera): void {
    camera.position.y -= this.lift;
    this.lift = 0;
  }

  /** Chamar com a câmera já no lugar, antes da luz e da água. */
  update(camera: PerspectiveCamera, { surface, dry }: EyeWater): void {
    const { side, gap } = eyeSide(surface - camera.position.y, this.side);
    this.side = dry ? 'above' : side;
    this.depth = this.side === 'below' ? gap : null;
    if (!dry) {
      const to = surface + (side === 'below' ? -gap : gap);
      this.lift = to - camera.position.y;
      camera.position.y = to;
    }
    const near = dry ? VIEW_RANGE.near : nearFor(gap, camera.fov, camera.aspect);
    if (Math.abs(near - camera.near) < 1e-4) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

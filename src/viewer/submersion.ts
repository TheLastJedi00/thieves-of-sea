import { Vector3, type PerspectiveCamera } from 'three';
import { clamp } from '../core/math';
import { breath, breathsBetween, bubbleCloud, drips } from '../effects/diving';
import type { Particle } from '../effects/recipes';
import type { Spray } from '../ocean/spray';
import { VIEW_RANGE } from './view-range';
import { eyeSide, nearFor, type Side } from './waterline';

/** Onde está o olho em relação à água, para o quadro. */
export interface EyeWater {
  /** Altura da água no lugar do olho. */
  readonly surface: number;
  /** O olho está num navio ou dentro do casco de um: não há água ali. */
  readonly dry: boolean;
  /** Instante no relógio do mar. */
  readonly t: number;
}

/** Rapidez, em m/s, com que o olho atravessa a superfície no jato mais fraco e no mais forte. */
const PLUNGE_SPEED = [0.5, 7] as const;
/** Entre um jato e outro, em segundos: numa crista que passa, o olho pode entrar e sair em seguida. */
const REST = 0.4;
/** De onde saem as bolhas, em metros a partir do olho: à frente e abaixo. */
const MOUTH = { ahead: 0.3, below: 0.35 } as const;

const seedOf = (t: number): number => Math.floor(t * 1000) % 2 ** 31;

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
  private last: { readonly t: number; readonly depth: number } | null = null;
  private splashedAt = -Infinity;
  private readonly look = new Vector3();

  /** `emit` solta bolhas e pingos, e `spray`, os jatos: sem eles, só a câmera passa. */
  constructor(private readonly emit?: (particles: readonly Particle[]) => void, private readonly spray?: Pick<Spray, 'plunge'>) {}

  /** Devolve a câmera ao lugar dela. Chamar no começo do quadro. */
  release(camera: PerspectiveCamera): void {
    camera.position.y -= this.lift;
    this.lift = 0;
  }

  /** Chamar com a câmera já no lugar, antes da luz e da água. */
  update(camera: PerspectiveCamera, { surface, dry, t }: EyeWater): void {
    const depth = surface - camera.position.y;
    const { side, gap } = eyeSide(depth, this.side);
    const crossed = !dry && this.last !== null && side !== this.side;
    this.side = dry ? 'above' : side;
    this.depth = this.side === 'below' ? gap : null;
    if (!dry) {
      const to = surface + (side === 'below' ? -gap : gap);
      this.lift = to - camera.position.y;
      camera.position.y = to;
    }
    const near = dry ? VIEW_RANGE.near : nearFor(gap, camera.fov, camera.aspect);
    if (Math.abs(near - camera.near) >= 1e-4) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    const { last } = this;
    this.last = dry ? null : { t, depth };
    if (!last || dry || t <= last.t) return;
    camera.getWorldDirection(this.look);
    if (crossed) this.cross(camera.position, surface, Math.abs(depth - last.depth) / (t - last.t), t);
    if (this.depth !== null) this.breathe(camera.position, last.t, t);
  }

  /** O jato na superfície e, diante dos olhos, as bolhas de quem entra ou os pingos de quem sai. */
  private cross(eye: Vector3, surface: number, speed: number, t: number): void {
    const seed = seedOf(t);
    this.emit?.(this.depth === null ? drips(eye, this.look, t, seed) : bubbleCloud(eye, this.look, this.depth, t, seed));
    if (t - this.splashedAt < REST) return;
    this.splashedAt = t;
    this.spray?.plunge({ origin: new Vector3(eye.x, surface, eye.z), strength: clamp((speed - PLUNGE_SPEED[0]) / (PLUNGE_SPEED[1] - PLUNGE_SPEED[0]), 0, 1), seed, time: t });
  }

  private breathe(eye: Vector3, from: number, to: number): void {
    const { look } = this;
    const mouth = { x: eye.x + look.x * MOUTH.ahead, y: eye.y - MOUTH.below, z: eye.z + look.z * MOUTH.ahead };
    for (const at of breathsBetween(from, to, 0)) this.emit?.(breath(mouth, this.depth! + MOUTH.below, at, seedOf(at)));
  }
}

import { landSpace, type LandSpace } from '../world/land-space';
import type { Vec3 } from '../player/nav';

/** De quanto em quanto tempo se mede o céu, em segundos, e a rapidez com que o valor o alcança (1/s). */
const LOOK = 0.25;
const EASE = 4;

/** Quanto céu há sobre quem está em terra, de 0 (fundo de uma gruta) a 1: daí saem o abrigo da chuva e a exposição do olho. */
export class Shade {
  sky = 1;
  private goal = 1;
  private lookedAt = -Infinity;

  constructor(private readonly land: Pick<LandSpace, 'pieceAt'> = landSpace()) {}

  /** `feet`: pés no mundo, ou `null` a bordo e com a câmera de fora. */
  update(feet: Readonly<Vec3> | null, t: number, dt: number): number {
    if (!feet) this.goal = 1;
    else if (Math.abs(t - this.lookedAt) >= LOOK) {
      this.lookedAt = t;
      this.goal = this.land.pieceAt(feet.x, feet.y, feet.z)?.sky ?? 1;
    }
    this.sky = this.goal + (this.sky - this.goal) * Math.exp(-EASE * dt);
    return this.sky;
  }
}

/** Segundos até uma pá largada longe do navio reaparecer no suporte. */
export const SHOVEL_RETURN = 60;

/** Alguém da tripulação, e se está ao pé do suporte: dali, a pá volta a ele na hora. */
export interface ShovelHand {
  readonly seat: number;
  readonly shovel: boolean;
  readonly near: boolean;
}

/**
 * As pás do suporte: as do navio menos as que estão nas mãos e as que se largaram longe dele há pouco. Como os baldes, é
 * só uma conta, que cada um faz pelo que vê nas mãos dos outros: nada vai à rede, e nenhuma se perde.
 */
export class ShovelRack {
  private held = new Map<number, boolean>();
  private lost: number[] = [];

  constructor(private readonly total: number) {}

  /** Quantas há no suporte. */
  count(crew: readonly ShovelHand[], t: number): number {
    const now = new Map(crew.map(({ seat, shovel }) => [seat, shovel]));
    for (const [seat, had] of this.held) if (had && !now.get(seat) && !crew.find((it) => it.seat === seat)?.near) this.lost.push(t + SHOVEL_RETURN);
    this.held = now;
    this.lost = this.lost.filter((back) => t < back);
    return Math.max(this.total - crew.filter(({ shovel }) => shovel).length - this.lost.length, 0);
  }
}

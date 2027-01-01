import { once } from './boarding';
import type { Vessel } from './vessel';

/** Segundos até tentar de novo, se o que veste os navios não baixou. */
const RETRY = 15;

/** Veste os navios com a aparência que a rede diz ou a que se prova. Só baixa paletas e emblemas quando alguém os usa. */
export class Dresser {
  private tailor: typeof import('./wardrobe') | null = null;
  /** A aparência em que cada navio está. */
  private readonly worn = new WeakMap<Vessel, string>();
  private retryAt = 0;

  constructor(private readonly load = () => import('./wardrobe')) {}

  /** Baixa tudo e pinta os emblemas: numa espera, para nenhum navio travar o quadro ao chegar. */
  readonly ready = once(async () => {
    this.tailor = await this.load();
    this.tailor.paintEmblems();
  });

  /** `t`: o relógio, em segundos. */
  update(ships: readonly Vessel[], t: number): void {
    for (const ship of ships) {
      const look = ship.trying ?? ship.livery ?? '';
      if (look === (this.worn.get(ship) ?? '')) continue;
      if (this.tailor) {
        this.tailor.dressVessel(ship, look);
        this.worn.set(ship, look);
      } else if (t >= this.retryAt) {
        this.retryAt = t + RETRY;
        this.ready().catch(() => undefined);
      }
    }
  }
}

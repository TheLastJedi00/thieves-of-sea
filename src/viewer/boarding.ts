import type { ShipId } from '../net/schema';
import type { SelfReport, Session } from '../net/session';
import type { ShipModel } from '../net/ship-model';
import type { SeaClock } from '../sea/clock';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { sessionModel } from '../ships/session-model';

/** Com a aba escondida não há quadros, e a sessão ainda precisa andar para acabar na hora, em milissegundos. */
const HIDDEN_BEAT = 10_000;

/**
 * A sessão em rede dentro do quadro: dá a hora do servidor ao relógio do mar, leva o corpo do jogador à rede e avisa da
 * aba escondida. É por `session` que o resto do jogo alcança os navios e as pessoas do mapa.
 */
export class Boarding {
  session: Session | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly clock: SeaClock, private readonly self: () => SelfReport, private readonly page: Pick<Document, 'hidden' | 'addEventListener'> = document) {
    page.addEventListener('visibilitychange', () => this.watch());
  }

  join(session: Session): void {
    this.leave();
    this.session = session;
    this.clock.offsetMs = session.clockOffset;
    this.watch();
  }

  /** Falso se não havia viagem. */
  leave(): boolean {
    if (!this.session) return false;
    this.session = null;
    this.clock.offsetMs = 0;
    this.watch();
    return true;
  }

  /** A cada quadro, antes de tudo o que lê a hora. */
  update(): void {
    const { session, clock } = this;
    if (!session) return;
    clock.offsetMs = session.clockOffset;
    session.update(clock.now(), this.self());
  }

  private watch(): void {
    const { session, page } = this;
    if (this.beat) clearInterval(this.beat);
    this.beat = session && page.hidden ? setInterval(() => this.update(), HIDDEN_BEAT) : null;
    session?.hide(page.hidden);
  }
}

const models = new Map<ShipId, ShipModel>();
/** Cada tipo de navio como a sessão o vê, medido uma vez. */
export function modelOf(ship: ShipId): ShipModel {
  let model = models.get(ship);
  if (!model) models.set(ship, (model = sessionModel(buildShip(SHIPS.find(({ id }) => id === ship)!, { foreign: true }).userData as ShipUserData)));
  return model;
}

/** Faz os passos com a tela viva entre eles. */
export async function inSlices(steps: Iterable<unknown>): Promise<void> {
  for (const _ of steps) await new Promise((resolve) => setTimeout(resolve));
}

/** Um trabalho que se faz uma vez só, por mais que se peça. */
export function once<T>(work: () => Promise<T>): () => Promise<T> {
  let done: Promise<T> | null = null;
  return () => (done ??= work());
}

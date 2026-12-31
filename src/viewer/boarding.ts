import { createBody, type Body } from '../player/frames';
import type { Sample } from '../net/position';
import type { ShipId } from '../net/schema';
import type { SelfReport, Session, SessionEvent } from '../net/session';
import type { ShipModel } from '../net/ship-model';
import type { SeaClock } from '../sea/clock';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { sessionModel } from '../ships/session-model';

/** Com a aba escondida não há quadros, e a sessão ainda precisa andar para acabar na hora, em milissegundos. */
const HIDDEN_BEAT = 10_000;

/**
 * A sessão dentro do quadro, em rede ou sozinho: dá a hora do servidor ao relógio do mar, leva a ela o corpo do jogador
 * e avisa da aba escondida. É por `session` que o resto do jogo alcança os navios e as pessoas do mapa.
 */
export class Boarding {
  session: Session | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private deafen: (() => void) | null = null;

  constructor(private readonly clock: SeaClock, private readonly self: () => SelfReport, private readonly hear: (event: SessionEvent) => void = () => {}, private readonly page: Pick<Document, 'hidden' | 'addEventListener'> = document) {
    page.addEventListener('visibilitychange', () => this.watch());
  }

  join(session: Session): void {
    this.leave();
    this.session = session;
    this.deafen = session.onEvent(this.hear);
    this.clock.offsetMs = session.clockOffset;
    this.watch();
  }

  /** Falso se não havia viagem. A de quem está sozinho se encerra aqui; a em rede é da entrada. */
  leave(): boolean {
    const { session } = this;
    if (!session) return false;
    this.deafen?.();
    if (session.status === 'alone') session.close();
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

/** O corpo de quem volta, no lugar da última posição publicada. Quem estava numa escada a solta. */
export function bodyOf({ posture, x, y, z, yaw, pitch }: Sample, frame: string): Body {
  const mode = posture === 'swim' || posture === 'dive' || posture === 'air' ? posture : posture === 'ladder' ? 'air' : 'walk';
  return { ...createBody(frame, x, y, z, yaw), pitch, mode, grounded: mode === 'walk' };
}

const models = new Map<ShipId, ShipModel>();
/** Cada tipo de navio como a sessão o vê, medido uma vez. */
export function modelOf(ship: ShipId): ShipModel {
  let model = models.get(ship);
  if (!model) models.set(ship, (model = sessionModel(buildShip(SHIPS.find(({ id }) => id === ship)!).userData as ShipUserData)));
  return model;
}

/** Faz os passos com a tela viva entre eles. */
export async function inSlices(steps: Iterable<unknown>): Promise<void> {
  for (const _ of steps) await new Promise((resolve) => setTimeout(resolve));
}

/** Um trabalho que se faz uma vez só, por mais que se peça. O que falhou se refaz no próximo pedido. */
export function once<T>(work: () => Promise<T>): () => Promise<T> {
  let done: Promise<T> | null = null;
  return () => (done ??= work().catch((error: unknown) => {
    done = null;
    throw error;
  }));
}

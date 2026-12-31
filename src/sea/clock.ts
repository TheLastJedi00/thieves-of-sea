/** Origem do relógio do mar: 1º de janeiro de 2026 (UTC), em milissegundos. */
export const SEA_EPOCH = Date.UTC(2026, 0, 1);

/** Hora do sistema com fração de milissegundo: `Date.now()` anda em passos inteiros. */
export const systemTime = (): number => performance.timeOrigin + performance.now();

/**
 * Relógio absoluto do mar. Tudo em `src/sea` recebe o tempo por parâmetro; só esta classe lê
 * a hora. No multiplayer, `offsetMs` recebe a diferença para a hora do servidor.
 */
export class SeaClock {
  offsetMs = 0;

  constructor(private readonly source: () => number = systemTime) {}

  /** Segundos desde `SEA_EPOCH`. */
  now(): number {
    return (this.source() + this.offsetMs - SEA_EPOCH) / 1000;
  }
}

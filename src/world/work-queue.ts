/** Trabalho em fatias: cada `yield` é um lugar onde ele pode parar e continuar no quadro seguinte. */
export type Work<T> = Generator<void, T, void>;

/** Faz o trabalho inteiro de uma vez. */
export function finish<T>(work: Work<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

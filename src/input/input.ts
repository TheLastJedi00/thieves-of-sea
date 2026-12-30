import { NO_CHOICE, NO_MOTION, combineActions, combineMotions, combineMoves, type InputActions, type InputSource } from './actions';
import { listen, type InputPage } from './dom';

/**
 * Junta as fontes de entrada em ações. Começa desligado. Perder o foco da janela, esconder a aba
 * ou desligar solta todas as teclas e dedos.
 */
export class Input {
  private readonly listeners = new AbortController();
  private active = false;

  constructor(
    private readonly sources: readonly InputSource[],
    page: InputPage = { window, document },
  ) {
    const { signal } = this.listeners;
    listen(page.window, 'blur', signal, () => this.release());
    listen(page.document, 'visibilitychange', signal, () => {
      if (page.document.visibilityState === 'hidden') this.release();
    });
    this.enabled = false;
  }

  get enabled(): boolean {
    return this.active;
  }

  set enabled(on: boolean) {
    this.active = on;
    for (const source of this.sources) source.enabled = on;
  }

  /** Ações deste quadro. Consome o giro e os toques acumulados: chame uma vez por quadro. */
  read(): InputActions {
    const looks = this.sources.map((source) => source.takeLook());
    const choices = this.sources.map((source) => source.takeChoice?.() ?? NO_CHOICE);
    return {
      move: combineMoves(this.sources.map((source) => source.move)),
      look: { yaw: looks.reduce((sum, l) => sum + l.yaw, 0), pitch: looks.reduce((sum, l) => sum + l.pitch, 0) },
      actions: combineActions(this.sources.map((source) => source.takeActions())),
      motion: combineMotions(this.sources.map((source) => source.takeMotion?.() ?? NO_MOTION)),
      choice: { pick: choices.find(({ pick }) => pick !== null)?.pick ?? null, scroll: choices.reduce((sum, { scroll }) => sum + scroll, 0) },
    };
  }

  release(): void {
    for (const source of this.sources) source.release();
  }

  dispose(): void {
    this.enabled = false;
    this.listeners.abort();
    for (const source of this.sources) source.dispose();
  }
}

import { ACTIONS, ActionTracker, ChoiceTracker, NO_MOVE, type Action, type ActionStates, type Choice, type InputSource, type Look, type Move } from './actions';
import { capturePointer, listen, type InputElement } from './dom';

const NO_LOOK: Look = { yaw: 0, pitch: 0 };

/**
 * Botões de ação na tela. Cada dedo segura o próprio botão, sem impedir que outro olhe ou ande.
 * Escorregar para fora do botão ainda conta como segurar, até soltar.
 */
export class ActionButtons implements InputSource {
  readonly move: Move = NO_MOVE;
  private readonly acting = new ActionTracker();
  private readonly choosing = new ChoiceTracker();
  private readonly listeners = new AbortController();
  private active = false;

  /** `list`: lista aberta, com a linha de cada botão em `data-pick`. */
  constructor(buttons: Readonly<Record<Action, InputElement>>, list?: InputElement) {
    const { signal } = this.listeners;
    if (list) {
      listen<PointerEvent>(list, 'pointerdown', signal, (event) => {
        const row = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-pick]')?.dataset.pick;
        if (!this.active || event.button > 0 || row === undefined) return;
        event.preventDefault();
        this.choosing.pick(Number(row));
      });
    }
    for (const action of ACTIONS) {
      const button = buttons[action];
      listen<PointerEvent>(button, 'pointerdown', signal, (event) => {
        if (!this.active || event.button > 0) return;
        event.preventDefault();
        this.acting.press(event.pointerId, action);
        capturePointer(button, event.pointerId);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        listen<PointerEvent>(button, type, signal, ({ pointerId }) => this.acting.lift(pointerId));
      }
    }
  }

  get enabled(): boolean {
    return this.active;
  }

  set enabled(on: boolean) {
    this.active = on;
    if (!on) this.release();
  }

  takeLook(): Look {
    return NO_LOOK;
  }

  takeActions(): ActionStates {
    return this.acting.take();
  }

  takeChoice(): Choice {
    return this.choosing.take();
  }

  release(): void {
    this.choosing.take();
    this.acting.release();
  }

  dispose(): void {
    this.enabled = false;
    this.listeners.abort();
  }
}

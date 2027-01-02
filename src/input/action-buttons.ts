import { ActionTracker, ChoiceTracker, MotionTracker, NO_LOOK, NO_MOVE, type ActionStates, type Choice, type HandAction, type InputSource, type Look, type Motion, type Move } from './actions';
import { capturePointer, listen, type InputElement } from './dom';

/** Botões da tela: os das mãos e, onde há, os de saltar e mergulhar. */
export type ScreenButtons = Readonly<Record<HandAction, InputElement> & Partial<Record<'jump' | 'dive', InputElement>>>;

/** Quem segura a mira: não é um dedo, que pode soltá-la. */
const AIMING = 'mira';

/**
 * Botões de ação na tela. Cada dedo segura o próprio botão, sem impedir que outro olhe ou ande.
 * Escorregar para fora do botão ainda conta como segurar, até soltar.
 */
export class ActionButtons implements InputSource {
  readonly move: Move = NO_MOVE;
  private readonly acting = new ActionTracker();
  private readonly moving = new MotionTracker();
  private readonly choosing = new ChoiceTracker();
  private readonly listeners = new AbortController();
  private active = false;

  /** `panels`: listas e botões de escolha, com a linha em `data-pick` ou os passos da roda em `data-scroll`. */
  constructor(buttons: ScreenButtons, ...panels: InputElement[]) {
    for (const panel of panels) this.addPanel(panel);
    for (const action of ['interact', 'interactAlt'] as const) this.holdOn(buttons[action], action, this.acting);
    for (const key of ['jump', 'dive'] as const) if (buttons[key]) this.holdOn(buttons[key], key, this.moving);
  }

  /** Uma lista que chega depois do começo do jogo. */
  addPanel(panel: InputElement): void {
    listen<PointerEvent>(panel, 'pointerdown', this.listeners.signal, (event) => {
      const choice = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-pick], [data-scroll]')?.dataset;
      if (!this.active || event.button > 0 || !choice) return;
      event.preventDefault();
      if (choice.pick !== undefined) this.choosing.pick(Number(choice.pick));
      else this.choosing.scroll(Number(choice.scroll));
    });
  }

  /** Os botões das armas: atacar se segura, e mirar liga e desliga. */
  addArms(attack: InputElement, aim: InputElement): void {
    this.holdOn(attack, 'attack', this.acting);
    listen<PointerEvent>(aim, 'pointerdown', this.listeners.signal, (event) => {
      if (!this.active || event.button > 0) return;
      event.preventDefault();
      if (this.acting.has(AIMING)) this.lowerAim();
      else this.acting.press(AIMING, 'aim');
    });
  }

  /** Desliga a mira: a luneta se fechou. */
  lowerAim(): void {
    this.acting.lift(AIMING);
  }

  private holdOn<K extends string>(button: InputElement, key: K, tracker: { press(holder: number, key: K): void; lift(holder: number): void }): void {
    const { signal } = this.listeners;
    listen<PointerEvent>(button, 'pointerdown', signal, (event) => {
      if (!this.active || event.button > 0) return;
      event.preventDefault();
      tracker.press(event.pointerId, key);
      capturePointer(button, event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen<PointerEvent>(button, type, signal, ({ pointerId }) => tracker.lift(pointerId));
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

  takeMotion(): Motion {
    return this.moving.take();
  }

  takeChoice(): Choice {
    return this.choosing.take();
  }

  release(): void {
    this.choosing.take();
    this.acting.release();
    this.moving.release();
  }

  dispose(): void {
    this.enabled = false;
    this.listeners.abort();
  }
}

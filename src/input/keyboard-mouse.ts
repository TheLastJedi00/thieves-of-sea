import { ACTION_KEYS, ActionTracker, ChoiceTracker, DRAG_LOOK_SPEED, DoubleTap, LOCKED_LOOK_SPEED, LookAccumulator, MOTION_KEYS, MOUSE_ACTIONS, MotionTracker, isMoveKey, keyToPick, keysToMove, lookFromDrag, type ActionStates, type Choice, type InputSource, type Look, type Motion, type Move } from './actions';
import { capturePointer, listen, type InputElement, type InputPage } from './dom';

/** Arrasto, em pixels, a partir do qual soltar o botão não conta como clique. */
const CLICK_SLOP = 4;

/**
 * Teclado e mouse: WASD ou setas pela posição física da tecla, `E` e `Q` nas ações, números e roda
 * nas listas, `Espaço` salta, `C` mergulha e `Shift` ou dois toques em `W` correm, e olhar com o mouse capturado
 * (pointer lock), pedido ao clicar no elemento e solto com Esc pelo próprio navegador. Com ele capturado, o botão
 * esquerdo ataca e o direito mira: o clique que o captura, nunca. Sem captura, o olhar é por arrasto.
 */
export class KeyboardMouse implements InputSource {
  private readonly pressed = new Set<string>();
  private readonly acting = new ActionTracker();
  private readonly moving = new MotionTracker();
  private readonly tapping = new DoubleTap();
  private readonly choosing = new ChoiceTracker();
  private readonly looked = new LookAccumulator();
  private readonly listeners = new AbortController();
  private drag: { id: number; x: number; y: number; travel: number } | null = null;
  /** O último arrasto foi longo demais para o `click` que vem depois dele. */
  private dragged = false;
  private active = false;

  constructor(
    private readonly element: InputElement,
    private readonly page: InputPage = { window, document },
  ) {
    const { signal } = this.listeners;
    listen<KeyboardEvent>(page.window, 'keydown', signal, (event) => {
      if (!this.active || event.ctrlKey || event.metaKey || event.altKey) return;
      const action = ACTION_KEYS[event.code];
      const motion = MOTION_KEYS[event.code];
      if (action) this.acting.press(event.code, action);
      else if (motion) this.moving.press(event.code, motion);
      else if (isMoveKey(event.code)) {
        if (!this.pressed.has(event.code)) this.tapping.press(event.code, event.timeStamp);
        this.pressed.add(event.code);
      }
      else if (keyToPick(event.code) !== null) this.choosing.pick(keyToPick(event.code)!);
      else return;
      event.preventDefault();
    });
    listen<KeyboardEvent>(page.window, 'keyup', signal, (event) => {
      this.pressed.delete(event.code);
      this.acting.lift(event.code);
      this.moving.lift(event.code);
      this.tapping.lift(event.code);
      // Ao soltar `Espaço`, o navegador acionaria o botão da tela que tem o foco.
      if (this.active && MOTION_KEYS[event.code] === 'jump') event.preventDefault();
    });

    listen<PointerEvent>(element, 'pointerdown', signal, (event) => {
      if (!this.active || event.pointerType === 'touch' || event.button !== 0) return;
      this.dragged = false;
      if (this.locked || this.drag) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: 0 };
      capturePointer(element, event.pointerId);
    });
    listen<PointerEvent>(element, 'pointermove', signal, (event) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id || this.locked) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      this.looked.add(lookFromDrag(dx, dy, DRAG_LOOK_SPEED));
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.travel += Math.hypot(dx, dy);
      this.dragged = drag.travel > CLICK_SLOP;
    });
    for (const type of ['pointerup', 'pointercancel']) {
      listen<PointerEvent>(element, type, signal, (event) => {
        if (event.pointerId === this.drag?.id) this.drag = null;
      });
    }
    listen<PointerEvent>(element, 'click', signal, (event) => {
      if (this.active && !this.locked && !this.dragged && event.pointerType !== 'touch') this.lock();
    });

    // `mousedown`, e não `pointerdown`, que com dois botões só avisa do primeiro.
    listen<MouseEvent>(page.document, 'mousedown', signal, ({ button }) => {
      const action = MOUSE_ACTIONS[button];
      if (this.active && this.locked && action) this.acting.press(`mouse${button}`, action);
    });
    listen<MouseEvent>(page.document, 'mouseup', signal, ({ button }) => this.acting.lift(`mouse${button}`));
    listen<MouseEvent>(element, 'contextmenu', signal, (event) => {
      if (this.active) event.preventDefault();
    });

    listen<WheelEvent>(element, 'wheel', signal, (event) => {
      if (this.active && event.deltaY !== 0) this.choosing.scroll(Math.sign(event.deltaY));
    });

    listen<MouseEvent>(page.document, 'mousemove', signal, (event) => {
      if (this.active && this.locked) this.looked.add(lookFromDrag(event.movementX, event.movementY, LOCKED_LOOK_SPEED));
    });
    listen(page.document, 'pointerlockchange', signal, () => {
      this.drag = null;
      if (!this.locked) for (const button of Object.keys(MOUSE_ACTIONS)) this.acting.lift(`mouse${button}`);
      // A captura pode chegar depois de a fonte ser desligada.
      if (!this.active) this.unlock();
    });
  }

  /** Se o mouse está capturado. */
  get locked(): boolean {
    return this.page.document.pointerLockElement === this.element;
  }

  get enabled(): boolean {
    return this.active;
  }

  /** Desligar também solta o mouse. */
  set enabled(on: boolean) {
    this.active = on;
    if (on) return;
    this.release();
    this.unlock();
  }

  get move(): Move {
    return keysToMove(this.pressed);
  }

  takeLook(): Look {
    return this.looked.take();
  }

  takeActions(): ActionStates {
    return this.acting.take();
  }

  takeMotion(): Motion {
    const motion = this.moving.take();
    return this.tapping.active ? { ...motion, run: true } : motion;
  }

  takeChoice(): Choice {
    return this.choosing.take();
  }

  release(): void {
    this.choosing.take();
    this.pressed.clear();
    this.acting.release();
    this.moving.release();
    this.tapping.release();
    this.drag = null;
    this.looked.take();
  }

  dispose(): void {
    this.enabled = false;
    this.listeners.abort();
  }

  /** Prende o mouse de novo, se ele for do jogo agora. */
  grab(): void {
    if (this.active && !this.locked) this.lock();
  }

  /** O navegador pode recusar (logo depois de um Esc, por exemplo): resta o olhar por arrasto. */
  private lock(): void {
    try {
      void Promise.resolve(this.element.requestPointerLock?.()).catch(() => {});
    } catch {
      // Idem.
    }
  }

  private unlock(): void {
    if (this.locked) this.page.document.exitPointerLock?.();
  }
}

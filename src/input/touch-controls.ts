import { ChoiceTracker, DRAG_LOOK_SPEED, LookAccumulator, NO_ACTIONS, NO_MOTION, NO_MOVE, lookFromDrag, stickToMove, type ActionStates, type Choice, type InputSource, type Look, type Motion, type Move } from './actions';
import { NO_INSETS, capturePointer, listen, type InputElement, type Insets } from './dom';

/** Raio do joystick, em pixels de CSS, e a fração dele que não move o jogador. */
export const STICK_RADIUS = 56;
export const STICK_DEAD_ZONE = 0.15;
/** Distância do centro a partir da qual se corre, e a partir da qual a borda externa aparece, em pixels. */
export const RUN_RADIUS = 84;
const EDGE_SHOWN = 64;
/** Quanto a distância entre dois dedos muda para valer um passo da roda. */
export const PINCH_STEP = 1.5;

/** O dedo longe da borda externa, perto dela ou além dela, correndo. */
export type StickEdge = 'far' | 'near' | 'run';

/** Desenho do joystick, separado para testar os dedos sem DOM. */
export interface JoystickView {
  readonly element: HTMLElement;
  /** Centro na tela e deslocamento do botão, em pixels. */
  show(x: number, y: number, knobX: number, knobY: number): void;
  edge(state: StickEdge): void;
  hide(): void;
}

interface Finger {
  readonly id: number;
  /** Posição do primeiro toque, centro do joystick. */
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
}

/** Distância entre dois dedos, em pixels: nunca zero, para servir de divisor. */
const spanOf = (a: Finger, b: Finger): number => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

/**
 * Toque: joystick flutuante na metade esquerda do elemento, com centro onde o dedo encosta, e
 * olhar por arrasto na direita. Cada dedo mantém o papel até ser solto. Toques que
 * começam fora da área segura (`insets`) são do aparelho, e não do jogo. Com `pinching` (mapa aberto) não há
 * joystick: um dedo arrasta em qualquer lugar, e dois fazem a pinça, que vale pela roda do mouse. O elemento precisa de `touch-action: none`.
 */
export class TouchControls implements InputSource {
  private readonly looked = new LookAccumulator();
  private readonly choosing = new ChoiceTracker();
  private readonly listeners = new AbortController();
  private stick: Finger | null = null;
  private looking: Finger | null = null;
  /** Os dois dedos da pinça e a distância entre eles no último passo. */
  private pinch: { readonly fingers: readonly [Finger, Finger]; span: number } | null = null;
  private pinchable = false;
  private active = false;

  constructor(
    element: InputElement,
    private readonly view: JoystickView = createJoystickView(),
    insets: () => Insets = () => NO_INSETS,
  ) {
    const { signal } = this.listeners;
    listen<PointerEvent>(element, 'pointerdown', signal, (event) => {
      if (!this.active || event.pointerType !== 'touch') return;
      const { left, top, width, height } = element.getBoundingClientRect();
      const { pointerId: id, clientX: x, clientY: y } = event;
      const safe = insets();
      if (x < left + safe.left || x > left + width - safe.right || y < top + safe.top || y > top + height - safe.bottom) return;
      const finger: Finger = { id, startX: x, startY: y, x, y };
      if (this.pinch) return;
      if (this.pinchable && this.looking) {
        this.pinch = { fingers: [this.looking, finger], span: spanOf(this.looking, finger) };
        this.looking = null;
        capturePointer(element, id);
        return;
      }
      if (!this.pinchable && x - left < width / 2) {
        if (this.stick) return;
        this.stick = finger;
        this.view.show(x, y, 0, 0);
        this.view.edge('far');
      } else {
        if (this.looking) return;
        this.looking = finger;
      }
      capturePointer(element, id);
    });
    listen<PointerEvent>(element, 'pointermove', signal, (event) => {
      const { pointerId: id, clientX: x, clientY: y } = event;
      const pinched = this.pinch?.fingers.find((finger) => finger.id === id);
      if (pinched) {
        Object.assign(pinched, { x, y });
        this.spread();
      } else if (id === this.looking?.id) {
        this.looked.add(lookFromDrag(x - this.looking.x, y - this.looking.y, DRAG_LOOK_SPEED));
        Object.assign(this.looking, { x, y });
      } else if (id === this.stick?.id) {
        const { startX, startY } = Object.assign(this.stick, { x, y });
        const scale = Math.min(1, STICK_RADIUS / (Math.hypot(x - startX, y - startY) || 1));
        this.view.show(startX, startY, (x - startX) * scale, (y - startY) * scale);
        this.view.edge(this.running ? 'run' : Math.hypot(x - startX, y - startY) >= EDGE_SHOWN ? 'near' : 'far');
      }
    });
    for (const type of ['pointerup', 'pointercancel']) {
      listen<PointerEvent>(element, type, signal, ({ pointerId }) => {
        const fingers = this.pinch?.fingers;
        if (fingers?.some(({ id }) => id === pointerId)) {
          // O dedo que fica volta a arrastar, de onde está.
          this.looking = fingers.find(({ id }) => id !== pointerId)!;
          this.pinch = null;
        }
        if (pointerId === this.looking?.id) this.looking = null;
        if (pointerId === this.stick?.id) this.releaseStick();
      });
    }
  }

  /** Desenho do joystick, a ser posto na página por quem monta a interface. */
  get element(): HTMLElement {
    return this.view.element;
  }

  get enabled(): boolean {
    return this.active;
  }

  set enabled(on: boolean) {
    this.active = on;
    if (!on) this.release();
  }

  /** Se os dedos arrastam e aproximam o mapa, em vez de andar e olhar. */
  set pinching(on: boolean) {
    this.pinchable = on;
    if (!on) this.pinch = null;
    else if (this.stick) {
      this.looking ??= this.stick;
      this.releaseStick();
    }
  }

  get move(): Move {
    const s = this.stick;
    return s ? stickToMove(s.x - s.startX, s.y - s.startY, STICK_RADIUS, STICK_DEAD_ZONE) : NO_MOVE;
  }

  /** Além da borda externa, para a frente: de lado e para trás não se corre. */
  private get running(): boolean {
    const s = this.stick;
    if (!s) return false;
    const [dx, dy] = [s.x - s.startX, s.y - s.startY];
    return Math.hypot(dx, dy) >= RUN_RADIUS && -dy >= Math.abs(dx);
  }

  takeMotion(): Motion {
    return this.running ? { ...NO_MOTION, run: true } : NO_MOTION;
  }

  takeLook(): Look {
    return this.looked.take();
  }

  takeChoice(): Choice {
    return this.choosing.take();
  }

  /** Os botões de ação são outra fonte (`ActionButtons`). */
  takeActions(): ActionStates {
    return NO_ACTIONS;
  }

  release(): void {
    this.looking = null;
    this.pinch = null;
    this.releaseStick();
    this.looked.take();
    this.choosing.take();
  }

  dispose(): void {
    this.enabled = false;
    this.listeners.abort();
    this.view.element.remove();
  }

  /** Afastar os dedos aproxima (passo negativo da roda), e juntá-los afasta. */
  private spread(): void {
    const pinch = this.pinch!;
    const steps = Math.trunc(Math.log(spanOf(...pinch.fingers) / pinch.span) / Math.log(PINCH_STEP));
    if (steps === 0) return;
    pinch.span *= PINCH_STEP ** steps;
    this.choosing.scroll(-steps);
  }

  private releaseStick(): void {
    this.stick = null;
    this.view.hide();
  }
}

/** Joystick em HTML (`.joystick` com `.joystick-knob`), escondido até o primeiro toque. */
export function createJoystickView(): JoystickView {
  const element = document.createElement('div');
  const knob = document.createElement('div');
  element.className = 'joystick';
  knob.className = 'joystick-knob';
  element.setAttribute('aria-hidden', 'true');
  // A borda externa só aparece com o dedo perto dela, e a seta, correndo.
  const rim = document.createElement('div');
  const arrow = document.createElement('div');
  rim.style.cssText = `position:absolute;left:50%;top:50%;width:${RUN_RADIUS * 2}px;height:${RUN_RADIUS * 2}px;margin:-${RUN_RADIUS}px 0 0 -${RUN_RADIUS}px;box-sizing:border-box;border:2px dashed var(--ink);border-radius:50%`;
  arrow.textContent = '▲';
  arrow.style.cssText = 'position:absolute;left:50%;top:-26px;width:32px;margin-left:-16px;font-size:22px;line-height:1;text-align:center;color:var(--parchment);text-shadow:0 0 3px var(--ink),0 0 3px var(--ink)';
  element.append(rim, arrow, knob);
  const size = STICK_RADIUS * 2;
  element.style.cssText =
    `position:fixed;left:0;top:0;width:${size}px;height:${size}px;box-sizing:border-box;pointer-events:none;` +
    'border:3px solid var(--ink);border-radius:50%;background:rgba(239,226,196,0.25)';
  knob.style.cssText =
    'position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;box-sizing:border-box;' +
    'border:3px solid var(--ink);border-radius:50%;background:var(--parchment)';
  element.style.visibility = 'hidden';
  return {
    element,
    show(x, y, knobX, knobY) {
      element.style.transform = `translate(${x - STICK_RADIUS}px, ${y - STICK_RADIUS}px)`;
      knob.style.transform = `translate(${knobX}px, ${knobY}px)`;
      element.style.visibility = 'visible';
    },
    edge(state) {
      rim.style.display = state === 'far' ? 'none' : 'block';
      arrow.style.display = state === 'run' ? 'block' : 'none';
      knob.style.background = state === 'run' ? 'var(--accent)' : 'var(--parchment)';
    },
    hide() {
      element.style.visibility = 'hidden';
    },
  };
}

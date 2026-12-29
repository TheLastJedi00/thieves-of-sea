import { describe, expect, it, vi } from 'vitest';
import { DRAG_LOOK_SPEED, LOCKED_LOOK_SPEED } from './actions';
import { ActionButtons } from './action-buttons';
import { Input } from './input';
import { KeyboardMouse } from './keyboard-mouse';
import { PINCH_STEP, STICK_RADIUS, TouchControls } from './touch-controls';

/** DOM mínimo sobre o `EventTarget` do Node. */
class FakeElement extends EventTarget {
  requestPointerLock = vi.fn((): Promise<void> | void => Promise.resolve());
  setPointerCapture = vi.fn();
  getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
}
class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
  visibilityState = 'visible';
  exitPointerLock = vi.fn(() => this.lock(null));
  lock(element: unknown): void {
    this.pointerLockElement = element;
    this.dispatchEvent(new Event('pointerlockchange'));
  }
}

const fire = (target: EventTarget, type: string, props: object = {}): Event => {
  const event = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(event);
  return event;
};

const pointer = (type: 'mouse' | 'touch') => (pointerId: number, clientX: number, clientY: number) => ({ pointerType: type, pointerId, clientX, clientY, button: 0 });
const mouse = pointer('mouse');
const touch = pointer('touch');

/** Visual do joystick sem DOM. */
const fakeView = () => ({ element: { remove: vi.fn() } as unknown as HTMLElement, show: vi.fn(), hide: vi.fn() });

function setup() {
  const element = new FakeElement();
  const page = { window: new EventTarget(), document: new FakeDocument() };
  const keyboard = new KeyboardMouse(element, page);
  const view = fakeView();
  const touchControls = new TouchControls(element, view);
  const input = new Input([keyboard, touchControls], page);
  input.enabled = true;
  return { element, page, keyboard, touchControls, view, input };
}

describe('teclado', () => {
  it('anda enquanto a tecla está apertada e ignora atalhos do navegador', () => {
    const { page, input } = setup();
    expect(fire(page.window, 'keydown', { code: 'KeyW' }).defaultPrevented).toBe(true);
    expect(input.read().move).toEqual({ x: 0, y: 1 });
    fire(page.window, 'keyup', { code: 'KeyW' });
    expect(input.read().move).toEqual({ x: 0, y: 0 });
    fire(page.window, 'keydown', { code: 'KeyS', ctrlKey: true });
    fire(page.window, 'keydown', { code: 'KeyZ' });
    expect(input.read().move).toEqual({ x: 0, y: 0 });
  });

  it('solta tudo ao perder o foco, esconder a aba ou ser desligado', () => {
    const { page, input, element } = setup();
    const press = () => {
      fire(page.window, 'keydown', { code: 'KeyW' });
      fire(element, 'pointerdown', touch(1, 100, 300));
      fire(element, 'pointermove', touch(1, 200, 300));
      expect(input.read().move.x).toBeGreaterThan(0.5);
    };
    press();
    fire(page.window, 'blur');
    expect(input.read().move).toEqual({ x: 0, y: 0 });
    press();
    page.document.visibilityState = 'hidden';
    fire(page.document, 'visibilitychange');
    expect(input.read().move).toEqual({ x: 0, y: 0 });
    press();
    input.enabled = false;
    input.enabled = true;
    expect(input.read()).toMatchObject({ move: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 } });
  });

  it('desligada, não reage nem segura as teclas da página', () => {
    const { page, input, element } = setup();
    input.enabled = false;
    expect(fire(page.window, 'keydown', { code: 'ArrowUp' }).defaultPrevented).toBe(false);
    fire(element, 'click', mouse(1, 0, 0));
    expect(element.requestPointerLock).not.toHaveBeenCalled();
    expect(input.read().move).toEqual({ x: 0, y: 0 });
  });
});

describe('mouse', () => {
  it('o clique pede pointer lock, e o movimento capturado gira o olhar uma só vez', () => {
    const { page, input, element, keyboard } = setup();
    fire(element, 'pointerdown', mouse(1, 10, 10));
    fire(element, 'pointerup', mouse(1, 10, 10));
    fire(element, 'click', mouse(1, 10, 10));
    expect(element.requestPointerLock).toHaveBeenCalledOnce();
    page.document.lock(element);
    expect(keyboard.locked).toBe(true);
    fire(page.document, 'mousemove', { movementX: 100, movementY: 50 });
    const { look } = input.read();
    expect(look.yaw).toBeCloseTo(-100 * LOCKED_LOOK_SPEED);
    expect(look.pitch).toBeCloseTo(-50 * LOCKED_LOOK_SPEED);
    expect(input.read().look.yaw).toBeCloseTo(0);
    input.enabled = false;
    expect(page.document.exitPointerLock).toHaveBeenCalledOnce();
  });

  it('sem captura, olha por arrasto, e soltar o arrasto não captura o mouse', () => {
    const { input, element } = setup();
    fire(element, 'pointermove', mouse(1, 50, 0));
    expect(input.read().look.yaw).toBeCloseTo(0);
    fire(element, 'pointerdown', mouse(1, 0, 0));
    fire(element, 'pointermove', mouse(1, 100, 0));
    fire(element, 'pointerup', mouse(1, 100, 0));
    fire(element, 'click', mouse(1, 100, 0));
    expect(input.read().look.yaw).toBeCloseTo(-100 * DRAG_LOOK_SPEED);
    expect(element.requestPointerLock).not.toHaveBeenCalled();
  });

  it('aguenta a recusa do pointer lock e a falta dele', async () => {
    const { element } = setup();
    const click = () => fire(element, 'click', mouse(1, 0, 0));
    element.requestPointerLock.mockImplementationOnce(() => Promise.reject(new Error('recusado')));
    click();
    element.requestPointerLock.mockImplementationOnce(() => {
      throw new Error('recusado');
    });
    expect(click).not.toThrow();
    element.requestPointerLock.mockImplementationOnce(() => undefined);
    expect(click).not.toThrow();
    // Uma rejeição sem tratamento faria o Vitest falhar aqui.
    await new Promise((done) => setTimeout(done));
  });
});

describe('toque', () => {
  it('anda com um dedo à esquerda e olha com outro à direita, ao mesmo tempo', () => {
    const { input, element, view } = setup();
    fire(element, 'pointerdown', touch(1, 100, 300));
    fire(element, 'pointerdown', touch(2, 600, 300));
    fire(element, 'pointermove', touch(1, 100, 300 - STICK_RADIUS * 3));
    fire(element, 'pointermove', touch(2, 580, 310));
    const { move, look } = input.read();
    expect(move.x).toBeCloseTo(0);
    expect(move.y).toBeCloseTo(1);
    expect(look.yaw).toBeCloseTo(20 * DRAG_LOOK_SPEED);
    expect(look.pitch).toBeCloseTo(-10 * DRAG_LOOK_SPEED);
    // O botão do joystick não sai do aro.
    expect(view.show).toHaveBeenLastCalledWith(100, 300, 0, -STICK_RADIUS);

    fire(element, 'pointerup', touch(1, 100, 200));
    expect(view.hide).toHaveBeenCalled();
    fire(element, 'pointermove', touch(2, 570, 310));
    const after = input.read();
    expect(after.move).toEqual({ x: 0, y: 0 });
    expect(after.look.yaw).toBeCloseTo(10 * DRAG_LOOK_SPEED);
  });

  it('um terceiro dedo não rouba o joystick nem o olhar, e o dedo que cruza a tela continua seu papel', () => {
    const { input, element } = setup();
    fire(element, 'pointerdown', touch(1, 390, 300));
    fire(element, 'pointerdown', touch(3, 50, 50));
    fire(element, 'pointermove', touch(3, 50, 250));
    expect(input.read().move).toEqual({ x: 0, y: 0 });
    fire(element, 'pointermove', touch(1, 700, 300));
    const { move, look } = input.read();
    expect(move.x).toBeCloseTo(1);
    expect(look.yaw).toBeCloseTo(0);
    fire(element, 'pointercancel', touch(1, 700, 300));
    expect(input.read().move).toEqual({ x: 0, y: 0 });
  });

  it('o toque não captura o mouse', () => {
    const { element } = setup();
    fire(element, 'pointerdown', touch(1, 600, 300));
    fire(element, 'pointerup', touch(1, 600, 300));
    fire(element, 'click', touch(1, 600, 300));
    expect(element.requestPointerLock).not.toHaveBeenCalled();
  });
});

it('dispose para de ouvir a página', () => {
  const { page, input } = setup();
  input.dispose();
  fire(page.window, 'keydown', { code: 'KeyW' });
  expect(input.read().move).toEqual({ x: 0, y: 0 });
});

it('toques que começam fora da área segura não movem nem giram', () => {
  const element = new FakeElement();
  const controls = new TouchControls(element, fakeView(), () => ({ top: 0, right: 30, bottom: 20, left: 40 }));
  controls.enabled = true;
  const drag = (id: number, x: number, y: number) => {
    fire(element, 'pointerdown', touch(id, x, y));
    fire(element, 'pointermove', touch(id, x + 50, y - 50));
  };
  drag(1, 30, 300);
  drag(2, 780, 300);
  drag(3, 200, 590);
  expect(controls.move).toEqual({ x: 0, y: 0 });
  expect(controls.takeLook()).toEqual({ yaw: 0, pitch: 0 });
  drag(4, 50, 300);
  drag(5, 700, 300);
  expect(controls.move.x).toBeGreaterThan(0);
  expect(controls.takeLook().yaw).toBeLessThan(0);
});

describe('ações', () => {
  const withButtons = () => {
    const base = setup();
    const buttons = { interact: new FakeElement(), interactAlt: new FakeElement() };
    const input = new Input([base.keyboard, base.touchControls, new ActionButtons(buttons)], base.page);
    input.enabled = true;
    return { ...base, input, buttons };
  };

  it('E e Q seguram as ações, e a repetição da tecla não vira outro toque', () => {
    const { page, input } = withButtons();
    fire(page.window, 'keydown', { code: 'KeyE' });
    fire(page.window, 'keydown', { code: 'KeyE', repeat: true });
    expect(input.read().actions).toEqual({ interact: { held: true, pressed: true }, interactAlt: { held: false, pressed: false } });
    fire(page.window, 'keydown', { code: 'KeyE', repeat: true });
    expect(input.read().actions.interact).toEqual({ held: true, pressed: false });
    fire(page.window, 'keyup', { code: 'KeyE' });
    fire(page.window, 'keydown', { code: 'KeyQ' });
    expect(input.read().actions).toMatchObject({ interact: { held: false }, interactAlt: { held: true, pressed: true } });
  });

  it('um toque mais curto que o quadro ainda conta', () => {
    const { page, input } = withButtons();
    fire(page.window, 'keydown', { code: 'KeyE' });
    fire(page.window, 'keyup', { code: 'KeyE' });
    expect(input.read().actions.interact).toEqual({ held: false, pressed: true });
    expect(input.read().actions.interact).toEqual({ held: false, pressed: false });
  });

  it('segurar o botão com um dedo não impede de andar e olhar com outros', () => {
    const { element, input, buttons } = withButtons();
    fire(buttons.interact, 'pointerdown', touch(1, 700, 400));
    fire(element, 'pointerdown', touch(2, 600, 300));
    fire(element, 'pointermove', touch(2, 620, 300));
    fire(element, 'pointerdown', touch(3, 100, 300));
    fire(element, 'pointermove', touch(3, 100, 300 - STICK_RADIUS));
    const actions = input.read();
    expect(actions.actions.interact.held).toBe(true);
    expect(actions.look.yaw).toBeCloseTo(-20 * DRAG_LOOK_SPEED);
    expect(actions.move.y).toBeCloseTo(1);
    fire(buttons.interact, 'pointerup', touch(1, 0, 0));
    expect(input.read().actions.interact.held).toBe(false);
  });

  it('perder o foco ou desligar solta as ações', () => {
    const { page, input, buttons } = withButtons();
    fire(page.window, 'keydown', { code: 'KeyE' });
    fire(buttons.interactAlt, 'pointerdown', touch(1, 0, 0));
    fire(page.window, 'blur');
    expect(input.read().actions).toMatchObject({ interact: { held: false, pressed: false }, interactAlt: { held: false } });
    fire(buttons.interactAlt, 'pointerdown', touch(2, 0, 0));
    input.enabled = false;
    fire(buttons.interactAlt, 'pointerdown', touch(3, 0, 0));
    expect(input.read().actions.interactAlt.held).toBe(false);
  });
});

describe('aproximar o mapa', () => {
  const pinching = () => {
    const base = setup();
    base.touchControls.pinching = true;
    fire(base.element, 'pointerdown', touch(1, 300, 300));
    fire(base.element, 'pointerdown', touch(2, 500, 300));
    return base;
  };

  it('afastar os dedos aproxima, e juntá-los afasta, um nível por vez', () => {
    const { element, input } = pinching();
    fire(element, 'pointermove', touch(2, 300 + 200 * PINCH_STEP * 0.95, 300));
    expect(input.read().choice.scroll).toBe(0);
    fire(element, 'pointermove', touch(2, 300 + 200 * PINCH_STEP * 1.05, 300));
    expect(input.read().choice.scroll).toBe(-1);
    // A conta recomeça do novo afastamento.
    fire(element, 'pointermove', touch(2, 300 + 200 * PINCH_STEP * 1.1, 300));
    expect(input.read().choice.scroll).toBe(0);
    fire(element, 'pointermove', touch(2, 300 + (200 / PINCH_STEP) * 0.95, 300));
    expect(input.read().choice.scroll).toBe(2);
  });

  it('durante a pinça, os dedos não arrastam nem andam; o que sobra volta a arrastar, sem salto', () => {
    const { element, input, view } = pinching();
    expect(view.show).not.toHaveBeenCalled();
    fire(element, 'pointermove', touch(1, 200, 250));
    fire(element, 'pointermove', touch(2, 600, 350));
    expect(input.read()).toMatchObject({ move: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 } });
    fire(element, 'pointerup', touch(1, 200, 250));
    fire(element, 'pointermove', touch(2, 610, 350));
    const { look, choice } = input.read();
    expect(look.yaw).toBeCloseTo(-10 * DRAG_LOOK_SPEED);
    expect(choice.scroll).toBe(0);
  });

  it('com o mapa aberto, um dedo na metade esquerda também arrasta', () => {
    const { element, input, view, touchControls } = setup();
    touchControls.pinching = true;
    fire(element, 'pointerdown', touch(1, 100, 300));
    fire(element, 'pointermove', touch(1, 110, 300));
    const { move, look } = input.read();
    expect(move).toEqual({ x: 0, y: 0 });
    expect(look.yaw).toBeCloseTo(-10 * DRAG_LOOK_SPEED);
    expect(view.show).not.toHaveBeenCalled();
  });

  it('abrir o mapa com o dedo no joystick faz esse dedo arrastar, sem salto', () => {
    const { element, input, touchControls } = setup();
    fire(element, 'pointerdown', touch(1, 100, 300));
    fire(element, 'pointermove', touch(1, 150, 300));
    touchControls.pinching = true;
    expect(input.read()).toMatchObject({ move: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 } });
    fire(element, 'pointermove', touch(1, 160, 300));
    expect(input.read().look.yaw).toBeCloseTo(-10 * DRAG_LOOK_SPEED);
  });

  it('sem o mapa aberto, dois dedos continuam andando e olhando', () => {
    const { element, input } = setup();
    fire(element, 'pointerdown', touch(1, 300, 300));
    fire(element, 'pointerdown', touch(2, 500, 300));
    fire(element, 'pointermove', touch(2, 790, 300));
    fire(element, 'pointermove', touch(1, 100, 300));
    const { move, look, choice } = input.read();
    expect(move.x).toBeCloseTo(-1);
    expect(look.yaw).toBeLessThan(0);
    expect(choice.scroll).toBe(0);
  });

  it('fechar o mapa ou perder o foco no meio da pinça não deixa dedo preso', () => {
    const { element, input, page, touchControls } = pinching();
    fire(page.window, 'blur');
    fire(element, 'pointermove', touch(2, 790, 300));
    expect(input.read().choice.scroll).toBe(0);
    fire(element, 'pointerdown', touch(1, 300, 300));
    fire(element, 'pointerdown', touch(2, 500, 300));
    touchControls.pinching = false;
    fire(element, 'pointermove', touch(2, 790, 300));
    expect(input.read()).toMatchObject({ move: { x: 0, y: 0 }, look: { yaw: 0, pitch: 0 }, choice: { scroll: 0 } });
    fire(element, 'pointerdown', touch(3, 600, 300));
    fire(element, 'pointermove', touch(3, 590, 300));
    expect(input.read().look.yaw).toBeCloseTo(10 * DRAG_LOOK_SPEED);
  });

  it('os botões + e − e as linhas da lista viram escolhas', () => {
    const { page } = setup();
    const buttons = { interact: new FakeElement(), interactAlt: new FakeElement() };
    const [list, zoom] = [new FakeElement(), new FakeElement()];
    const input = new Input([new ActionButtons(buttons, list, zoom)], page);
    input.enabled = true;
    // No navegador, o alvo do evento é o botão dentro do painel.
    const press = (panel: FakeElement, dataset: Record<string, string>) => {
      const event = Object.assign(new Event('pointerdown', { cancelable: true }), touch(1, 0, 0));
      Object.defineProperty(event, 'target', { value: { closest: () => ({ dataset }) } });
      panel.dispatchEvent(event);
    };
    press(zoom, { scroll: '-1' });
    press(zoom, { scroll: '-1' });
    expect(input.read().choice).toEqual({ pick: null, scroll: -2 });
    press(zoom, { scroll: '1' });
    press(list, { pick: '2' });
    expect(input.read().choice).toEqual({ pick: 2, scroll: 1 });
  });
});

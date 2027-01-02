import { describe, expect, it, vi } from 'vitest';
import { DOUBLE_TAP, DRAG_LOOK_SPEED, LOCKED_LOOK_SPEED, NO_ACTIONS } from './actions';
import { ActionButtons } from './action-buttons';
import { Input } from './input';
import { KeyboardMouse } from './keyboard-mouse';
import { PINCH_STEP, RUN_RADIUS, STICK_RADIUS, TouchControls } from './touch-controls';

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
const fakeView = () => ({ element: { remove: vi.fn() } as unknown as HTMLElement, show: vi.fn(), edge: vi.fn(), hide: vi.fn() });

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

describe('armas', () => {
  const held = { held: true, pressed: true };

  it('com o mouse preso, o esquerdo ataca e o direito mira, juntos ou não; o clique que o prende, nunca', () => {
    const { element, page, input } = setup();
    fire(element, 'pointerdown', mouse(1, 400, 300));
    fire(page.document, 'mousedown', { button: 0 });
    fire(element, 'pointerup', mouse(1, 400, 300));
    fire(element, 'click', mouse(1, 400, 300));
    page.document.lock(element);
    fire(page.document, 'mouseup', { button: 0 });
    expect(input.read().actions).toEqual(NO_ACTIONS);
    fire(page.document, 'mousedown', { button: 2 });
    fire(page.document, 'mousedown', { button: 0 });
    expect(input.read().actions).toMatchObject({ attack: held, aim: held });
    fire(page.document, 'mouseup', { button: 0 });
    expect(input.read().actions).toMatchObject({ attack: { held: false, pressed: false }, aim: { held: true, pressed: false } });
    // `Esc` solta o mouse, e o botão com ele.
    page.document.lock(null);
    expect(input.read().actions.aim.held).toBe(false);
    fire(page.document, 'mousedown', { button: 1 });
    expect(input.read().actions).toEqual(NO_ACTIONS);
  });

  it('R recarrega, e o botão direito não abre o menu do navegador', () => {
    const { element, page, input } = setup();
    fire(page.window, 'keydown', { code: 'KeyR' });
    expect(input.read().actions.reload).toEqual(held);
    fire(page.window, 'keydown', { code: 'KeyR', ctrlKey: true });
    expect(fire(element, 'contextmenu').defaultPrevented).toBe(true);
    input.enabled = false;
    expect(fire(element, 'contextmenu').defaultPrevented).toBe(false);
  });

  it('no toque, atacar se segura, mirar liga e desliga, e a casa tocada é a escolhida', () => {
    const page = { window: new EventTarget(), document: new FakeDocument() };
    const buttons = new ActionButtons({ interact: new FakeElement(), interactAlt: new FakeElement() });
    const [attack, aim, bar] = [new FakeElement(), new FakeElement(), new FakeElement()];
    buttons.addArms(attack, aim);
    buttons.addPanel(bar);
    const input = new Input([buttons], page);
    input.enabled = true;
    fire(attack, 'pointerdown', touch(1, 0, 0));
    fire(aim, 'pointerdown', touch(2, 0, 0));
    fire(aim, 'pointerup', touch(2, 0, 0));
    expect(input.read().actions).toMatchObject({ attack: held, aim: held });
    fire(attack, 'pointerup', touch(1, 0, 0));
    expect(input.read().actions).toMatchObject({ attack: { held: false }, aim: { held: true } });
    fire(aim, 'pointerdown', touch(2, 0, 0));
    expect(input.read().actions.aim.held).toBe(false);
    fire(aim, 'pointerdown', touch(2, 0, 0));
    buttons.lowerAim();
    expect(input.read().actions.aim.held).toBe(false);
    const slot = { closest: () => ({ dataset: { pick: '3' } }) };
    const event = new Event('pointerdown', { cancelable: true });
    Object.defineProperty(event, 'target', { value: slot });
    Object.assign(event, touch(4, 0, 0));
    bar.dispatchEvent(event);
    expect(input.read().choice.pick).toBe(3);
  });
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
    expect(input.read().actions).toEqual({ ...NO_ACTIONS, interact: { held: true, pressed: true } });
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

describe('saltar, mergulhar e correr', () => {
  const NONE = { jump: false, dive: false, run: false };
  /** Tecla com o instante, em milissegundos: o do `Event` é só leitura. */
  const key = (page: { window: EventTarget }, type: 'keydown' | 'keyup', code: string, at = 0) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code });
    Object.defineProperty(event, 'timeStamp', { value: at });
    page.window.dispatchEvent(event);
    return event;
  };

  it('Espaço salta, C mergulha e Shift corre, enquanto apertados, e um toque curto ainda conta uma vez', () => {
    const { page, input } = setup();
    for (const [code, name] of [['Space', 'jump'], ['KeyC', 'dive'], ['ShiftLeft', 'run'], ['ShiftRight', 'run']]) {
      key(page, 'keydown', code);
      expect(input.read().motion).toEqual({ ...NONE, [name]: true });
      expect(input.read().motion).toEqual({ ...NONE, [name]: true });
      key(page, 'keyup', code);
      expect(input.read().motion).toEqual(NONE);
    }
    key(page, 'keydown', 'Space');
    key(page, 'keyup', 'Space');
    expect(input.read().motion.jump).toBe(true);
    expect(input.read().motion.jump).toBe(false);
  });

  it('Espaço não rola a página nem aciona o botão com foco; desligada, deixa a tecla com a página', () => {
    const { page, input } = setup();
    expect(key(page, 'keydown', 'Space').defaultPrevented).toBe(true);
    expect(key(page, 'keyup', 'Space').defaultPrevented).toBe(true);
    input.enabled = false;
    expect(key(page, 'keydown', 'Space').defaultPrevented).toBe(false);
    expect(key(page, 'keyup', 'Space').defaultPrevented).toBe(false);
  });

  it('Ctrl não faz nada, e Ctrl + W continua do navegador', () => {
    const { page, input } = setup();
    fire(page.window, 'keydown', { code: 'ControlLeft', ctrlKey: true });
    expect(fire(page.window, 'keydown', { code: 'KeyW', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(input.read()).toMatchObject({ motion: NONE, move: { x: 0, y: 0 } });
  });

  it('dois toques em W correm até soltar; separados, repetidos pela tecla ou em outra direção, não', () => {
    const { page, input } = setup();
    const tap = (code: string, at: number) => {
      key(page, 'keydown', code, at);
      key(page, 'keyup', code, at + 40);
    };
    tap('KeyW', 1000);
    key(page, 'keydown', 'KeyW', 1000 + DOUBLE_TAP);
    expect(input.read()).toMatchObject({ motion: { run: true }, move: { y: 1 } });
    key(page, 'keydown', 'KeyD', 1500);
    expect(input.read().motion.run).toBe(true);
    key(page, 'keyup', 'KeyW', 1600);
    expect(input.read().motion.run).toBe(false);

    tap('KeyW', 5000);
    key(page, 'keydown', 'KeyW', 5001 + DOUBLE_TAP);
    key(page, 'keydown', 'KeyW', 5051 + DOUBLE_TAP);
    expect(input.read().motion.run).toBe(false);
    tap('KeyS', 9000);
    key(page, 'keydown', 'KeyS', 9100);
    expect(input.read().motion.run).toBe(false);
  });

  it('o joystick corre além da borda externa, só para a frente, e mostra isso', () => {
    const { element, input, view } = setup();
    const drag = (x: number, y: number) => fire(element, 'pointermove', touch(1, 200 + x, 300 + y));
    fire(element, 'pointerdown', touch(1, 200, 300));
    expect(view.edge).toHaveBeenLastCalledWith('far');
    drag(0, 1 - RUN_RADIUS);
    expect(input.read().motion.run).toBe(false);
    expect(view.edge).toHaveBeenLastCalledWith('near');
    drag(0, -RUN_RADIUS);
    expect(input.read()).toMatchObject({ motion: { run: true }, move: { y: 1 } });
    expect(view.edge).toHaveBeenLastCalledWith('run');
    drag(RUN_RADIUS * 0.75, -RUN_RADIUS * 0.75);
    expect(input.read().motion.run).toBe(true);
    drag(RUN_RADIUS * 1.2, -RUN_RADIUS * 0.5);
    expect(input.read().motion.run).toBe(false);
    drag(0, RUN_RADIUS * 1.5);
    expect(input.read().motion.run).toBe(false);
    fire(element, 'pointerup', touch(1, 200, 100));
    expect(input.read().motion).toEqual(NONE);
  });

  it('os botões da tela saltam e mergulham com outros dedos no joystick, e perder o foco solta tudo', () => {
    const base = setup();
    const buttons = { interact: new FakeElement(), interactAlt: new FakeElement(), jump: new FakeElement(), dive: new FakeElement() };
    const input = new Input([base.keyboard, base.touchControls, new ActionButtons(buttons)], base.page);
    input.enabled = true;
    fire(base.element, 'pointerdown', touch(1, 200, 300));
    fire(base.element, 'pointermove', touch(1, 200, 300 - RUN_RADIUS));
    fire(buttons.jump, 'pointerdown', touch(2, 700, 300));
    fire(buttons.dive, 'pointerdown', touch(3, 700, 400));
    expect(input.read().motion).toEqual({ jump: true, dive: true, run: true });
    fire(buttons.dive, 'pointerup', touch(3, 700, 400));
    expect(input.read().motion.dive).toBe(false);
    key(base.page, 'keydown', 'ShiftLeft');
    fire(base.page.window, 'blur');
    expect(input.read().motion).toEqual(NONE);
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

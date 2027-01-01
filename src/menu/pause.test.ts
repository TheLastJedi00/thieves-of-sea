import { describe, expect, it, vi } from 'vitest';
import { PauseMenu } from './pause';

function setup() {
  const clock = { now: 1000 };
  const front = { close: null as (() => void) | null };
  const changed = vi.fn();
  const menu = new PauseMenu({ now: () => clock.now, front: () => front.close, changed });
  return { clock, front, changed, menu };
}

describe('menu de pausa', () => {
  it('abre e fecha pelo botão, e avisa uma vez por mudança', () => {
    const { menu, changed } = setup();
    menu.toggle();
    expect(menu.open).toBe(true);
    menu.toggle();
    menu.close();
    expect(menu.open).toBe(false);
    expect(changed.mock.calls).toEqual([[true, false], [false, false]]);
  });

  it('abre e fecha por Esc', () => {
    const { menu, clock } = setup();
    menu.escape();
    expect(menu.open).toBe(true);
    clock.now += 1000;
    menu.escape();
    expect(menu.open).toBe(false);
  });

  it('abre ao perder o mouse, e só então o prende de novo ao fechar', () => {
    const { menu, changed, clock } = setup();
    menu.released();
    expect(menu.open).toBe(true);
    clock.now += 1000;
    menu.close();
    expect(changed).toHaveBeenLastCalledWith(false, true);
    menu.toggle();
    menu.close();
    expect(changed).toHaveBeenLastCalledWith(false, false);
  });

  it('o mesmo Esc não abre e fecha, em qualquer ordem dos avisos do navegador', () => {
    const first = setup();
    first.menu.released();
    first.clock.now += 20;
    first.menu.escape();
    expect(first.menu.open).toBe(true);
    const second = setup();
    second.menu.escape();
    second.clock.now += 20;
    second.menu.released();
    expect(second.menu.open).toBe(true);
  });

  it.each(['escape', 'released'] as const)('com a loja ou o mapa do tesouro à frente, %s fecha só o que está lá', (way) => {
    const { menu, front, clock } = setup();
    const close = vi.fn(() => (front.close = null));
    front.close = close;
    menu[way]();
    clock.now += 20;
    menu[way === 'escape' ? 'released' : 'escape']();
    expect(close).toHaveBeenCalledOnce();
    expect(menu.open).toBe(false);
    clock.now += 1000;
    menu.escape();
    expect(menu.open).toBe(true);
  });

  it('o botão fecha o que está à frente e abre o menu', () => {
    const { menu, front } = setup();
    const close = vi.fn(() => (front.close = null));
    front.close = close;
    menu.toggle();
    expect(close).toHaveBeenCalledOnce();
    expect(menu.open).toBe(true);
  });

  it('com uma tela de entrada à frente, não abre; e a que chega o fecha', () => {
    const { menu, changed, clock } = setup();
    menu.entry = true;
    menu.toggle();
    menu.escape();
    menu.released();
    expect(menu.open).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    menu.entry = false;
    clock.now += 1000;
    menu.released();
    menu.entry = true;
    expect(menu.open).toBe(false);
    // A entrada precisa do mouse solto.
    expect(changed).toHaveBeenLastCalledWith(false, false);
  });
});

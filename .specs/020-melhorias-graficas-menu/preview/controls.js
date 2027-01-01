import { icon } from './icons.js';

const PIXEL = 3;
/** Um disco ou anel em degraus de pixel. */
function disc(radius, fill, edge, dashed = false) {
  const n = Math.round((2 * radius) / PIXEL);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  canvas.className = 'stick';
  canvas.style.width = canvas.style.height = `${n * PIXEL}px`;
  const g = canvas.getContext('2d');
  const inside = (x, y) => Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) <= n / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!inside(x, y)) continue;
    const rim = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    const gap = dashed && Math.floor(((Math.atan2(y - n / 2, x - n / 2) + Math.PI) / Math.PI) * 12) % 2 === 0;
    g.fillStyle = rim && !gap ? edge : fill;
    if (rim || fill) g.clearRect(x, y, 1, 1);
    if ((rim && !gap) || (!rim && fill)) g.fillRect(x, y, 1, 1);
  }
  return canvas;
}

const STICK = 56, RUN = 84, KNOB = 22;

/** Os controles novos, sobre o jogo. Cada um repassa o gesto ao controle que o jogo já tem. */
export function createControls(root, frame, { onPause, onFull }) {
  const view = frame.contentWindow;
  const page = frame.contentDocument;
  const canvas = page.querySelector('.scene-canvas');
  const pass = (target, type, event) => {
    const box = frame.getBoundingClientRect();
    target.dispatchEvent(new view.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: event.pointerId + 100, pointerType: 'touch', isPrimary: true, button: 0, clientX: event.clientX - box.left, clientY: event.clientY - box.top }));
  };

  // Analógico: a mesma mecânica de hoje, desenhado em pixels.
  const ring = disc(RUN, null, 'rgba(42,29,20,0.6)', true);
  const base = disc(STICK, 'rgba(239,226,196,0.2)', 'rgba(42,29,20,0.7)');
  const knob = disc(KNOB, 'rgba(239,226,196,0.55)', 'rgba(42,29,20,0.95)');
  const running = disc(KNOB, '#7a1c1c', '#2a1d14');
  const parts = [ring, base, knob, running];
  root.append(...parts);
  const put = (part, x, y, radius) => { part.style.transform = `translate(${Math.round(x - radius)}px, ${Math.round(y - radius)}px)`; };
  const hide = () => parts.forEach((part) => { part.style.visibility = 'hidden'; });
  hide();
  let stick = null;
  const local = (event) => { const box = root.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top, box.width]; };
  const follow = (event) => {
    const [x, y] = local(event);
    const [dx, dy] = [x - stick.x, y - stick.y];
    const away = Math.hypot(dx, dy);
    const share = Math.min(1, STICK / (away || 1));
    const runs = away >= RUN && -dy >= Math.abs(dx);
    put(base, stick.x, stick.y, STICK);
    put(ring, stick.x, stick.y, RUN);
    for (const part of [knob, running]) put(part, stick.x + dx * share, stick.y + dy * share, KNOB);
    base.style.visibility = 'visible';
    ring.style.visibility = away >= 64 ? 'visible' : 'hidden';
    knob.style.visibility = runs ? 'hidden' : 'visible';
    running.style.visibility = runs ? 'visible' : 'hidden';
  };
  root.addEventListener('pointerdown', (event) => {
    if (event.target !== root) return;
    event.preventDefault();
    root.setPointerCapture(event.pointerId);
    const [x, y, width] = local(event);
    if (x < width / 2 && !stick && !page.querySelector('.interaction.reading')) { stick = { id: event.pointerId, x, y }; follow(event); }
    pass(canvas, 'pointerdown', event);
  });
  root.addEventListener('pointermove', (event) => {
    if (event.target !== root || event.buttons === 0) return;
    if (stick?.id === event.pointerId) follow(event);
    pass(canvas, 'pointermove', event);
  });
  for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, (event) => {
    if (event.target !== root) return;
    if (stick?.id === event.pointerId) { stick = null; hide(); }
    pass(canvas, type, event);
  });
  root.addEventListener('contextmenu', (event) => event.preventDefault());

  const button = (name, label, place, { small = false, press, lift, tap } = {}) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.tabIndex = -1;
    element.className = `pad${small ? ' small' : ''}`;
    element.setAttribute('aria-label', label);
    Object.assign(element.style, place);
    element.append(icon(name, small ? 2 : 3));
    element.addEventListener('pointerdown', (event) => { event.preventDefault(); element.setPointerCapture(event.pointerId); element.classList.add('down'); press?.(event); });
    for (const type of ['pointerup', 'pointercancel']) element.addEventListener(type, (event) => { if (!element.classList.contains('down')) return; element.classList.remove('down'); lift?.(event); if (type === 'pointerup') tap?.(); });
    root.append(element);
    return element;
  };
  const side = (px) => `calc(var(--safe-right) + ${px}px)`;
  const foot = (px) => `calc(var(--safe-bottom) + ${px}px)`;
  const relay = (selector) => ({ press: (event) => pass(page.querySelector(selector), 'pointerdown', event), lift: (event) => pass(page.querySelector(selector), 'pointerup', event) });
  const top = 'calc(var(--safe-top) + 12px)';
  button('pause', 'Pausa', { left: 'calc(var(--safe-left) + 12px)', top }, { small: true, tap: onPause });
  const full = button('full', 'Tela cheia', { left: 'calc(var(--safe-left) + 68px)', top }, { small: true, tap: onFull });
  full.classList.add('blink');
  const mirrored = [
    [button('jump', 'Saltar', { right: side(18), bottom: foot(24) }, relay('.motion-actions .jump')), '.motion-actions .jump'],
    [button('dive', 'Mergulhar', { right: side(18), bottom: foot(98) }, relay('.motion-actions .dive')), '.motion-actions .dive'],
    [button('hand', 'Ação principal', { right: side(92), bottom: foot(24) }, relay('.prompt-actions .interact')), '.prompt-actions .interact'],
    [button('drop', 'Ação secundária', { right: side(92), bottom: foot(98) }, relay('.prompt-actions .interactAlt')), '.prompt-actions .interactAlt'],
  ];
  const zooms = [
    [button('near', 'Aproximar', { left: 'calc(var(--safe-left) + 16px)', bottom: foot(92) }, { press: (event) => pass(page.querySelector('.chart-zoom [data-scroll="-1"]'), 'pointerdown', event) })],
    [button('far', 'Afastar', { left: 'calc(var(--safe-left) + 16px)', bottom: foot(20) }, { press: (event) => pass(page.querySelector('.chart-zoom [data-scroll="1"]'), 'pointerdown', event) })],
  ];
  const ship = button('ship', 'Voltar ao navio', { right: side(12), top }, { small: true, tap: () => page.querySelector('.homeward')?.click() });

  // Segurar: a borda se enche em segmentos.
  const main = mirrored[2][0];
  const hold = document.createElement('canvas');
  hold.className = 'ring';
  hold.width = hold.height = 20;
  hold.style.cssText = 'width:60px;height:60px;image-rendering:pixelated';
  main.append(hold);
  const border = [];
  for (let i = 10; i < 20; i++) border.push([i, 0]);
  for (let i = 1; i < 20; i++) border.push([19, i]);
  for (let i = 18; i >= 0; i--) border.push([i, 19]);
  for (let i = 18; i >= 0; i--) border.push([0, i]);
  for (let i = 1; i < 10; i++) border.push([i, 0]);

  return {
    /** Mostra só o que o jogo oferece agora; com `all`, todos, para ver os ícones. */
    update(all, fullscreen) {
      const shown = (selector) => { const element = page.querySelector(selector); return !!element && !element.hidden; };
      const reading = shown('.chart-zoom');
      for (const [element, selector] of mirrored) {
        element.hidden = !(all || shown(selector));
        const label = page.querySelector(selector)?.textContent;
        if (label) element.setAttribute('aria-label', label);
      }
      for (const [element] of zooms) element.hidden = !(all || reading);
      ship.hidden = !(all || shown('.homeward'));
      full.hidden = fullscreen;
      const bar = page.querySelector('.prompt-progress');
      const share = bar && !bar.hidden ? Number(/scaleX\(([\d.]+)/.exec(bar.style.transform)?.[1] ?? 0) : 0;
      const g = hold.getContext('2d');
      g.clearRect(0, 0, 20, 20);
      g.fillStyle = '#d9622a';
      border.slice(0, Math.round(share * border.length)).forEach(([x, y]) => g.fillRect(x, y, 1, 1));
    },
  };
}

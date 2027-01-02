import { PALETTE } from '../textures/palette';
import { drawIcon, type IconName } from './icons';
import { cssColor } from './pixels';

/** Lado do botão grande em pixels do desenho: 60 px de CSS, com a borda de 3 px valendo um deles. */
export const RING_SIZE = 20;

/** As células da borda de um quadrado de lado `n`, do meio do alto, no sentido do relógio. */
export function ringCells(n: number): readonly (readonly [number, number])[] {
  const cells: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) cells.push([i, 0]);
  for (let i = 0; i < n - 1; i++) cells.push([n - 1, i]);
  for (let i = n - 1; i > 0; i--) cells.push([i, n - 1]);
  for (let i = n - 1; i > 0; i--) cells.push([0, i]);
  return [...cells.slice(n / 2), ...cells.slice(0, n / 2)];
}

/** Botão de pergaminho translúcido com um ícone. `small`: os do alto, de 46 px; os outros têm 60. */
export function createPixelButton(icon: IconName | HTMLCanvasElement, label: string, small = false): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = small ? 'pad small' : 'pad';
  button.setAttribute('aria-label', label);
  button.append(typeof icon === 'string' ? drawIcon(icon, small ? 2 : 3) : icon);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  // `:active` se perde quando o dedo escorrega para fora, e o jogo ainda conta como segurar.
  button.addEventListener('pointerdown', () => button.classList.add('down'));
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'] as const) {
    button.addEventListener(type, ({ pointerId }) => {
      if (type !== 'pointerleave' || !button.hasPointerCapture(pointerId)) button.classList.remove('down');
    });
  }
  return button;
}

/** A borda que se enche enquanto se segura. Devolve quem a desenha, de 0 a 1. */
export function addHoldRing(button: HTMLElement): (share: number) => void {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RING_SIZE;
  canvas.className = 'pixels ring';
  canvas.setAttribute('aria-hidden', 'true');
  button.append(canvas);
  const cells = ringCells(RING_SIZE);
  const g = canvas.getContext('2d')!;
  let drawn = 0;
  return (share) => {
    const filled = Math.round(Math.min(1, Math.max(0, share)) * cells.length);
    if (filled === drawn) return;
    drawn = filled;
    g.clearRect(0, 0, RING_SIZE, RING_SIZE);
    g.fillStyle = cssColor(PALETTE.ember.base);
    for (const [x, y] of cells.slice(0, filled)) g.fillRect(x, y, 1, 1);
  };
}

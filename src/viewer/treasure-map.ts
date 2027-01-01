import type { Clue } from '../economy/treasure';
import './treasure-map.css';

/** Lado do desenho, em unidades do SVG, e a margem em volta da ilha. */
const SIDE = 200;
const MARGIN = 16;
const SVG = 'http://www.w3.org/2000/svg';

export interface MapEvents {
  close(): void;
  /** Largar a pá, com o mapa aberto. */
  drop(): void;
}
/** O que o mapa mostra: a pista, o baú e, no enigma, para onde se olha (0 = norte, para leste). */
export interface MapState {
  readonly id: string;
  readonly title: string;
  readonly clue: Clue;
  readonly heading: number;
  readonly shovel: boolean;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement | null, text = ''): HTMLElementTagNameMap[K] {
  const it = document.createElement(tag);
  it.className = className;
  it.textContent = text;
  parent?.append(it);
  return it;
}
function shape(tag: string, attributes: Readonly<Record<string, string | number>>, parent: Element, text = ''): SVGElement {
  const it = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) it.setAttribute(name, String(value));
  it.textContent = text;
  parent.append(it);
  return it;
}

/** Como o contorno cabe no desenho: a escala e o meio dele, em metros da ilha. */
export function frameOf(coasts: Extract<Clue, { kind: 'outline' }>['coasts']): { readonly scale: number; readonly x: number; readonly z: number } {
  const [xs, zs] = [0, 1].map((axis) => coasts.flatMap((coast) => coast.map((point) => point[axis])));
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { scale: (SIDE - 2 * MARGIN) / Math.max(x1 - x0, z1 - z0), x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
}

/** Rosa dos ventos de raio `r`, com os quatro lados nomeados. Devolve quem a gira, em graus: as letras ficam de pé. */
function rose(parent: Element, r: number): (degrees: number) => void {
  shape('circle', { r: r * 0.62, class: 'map-ring' }, parent);
  const points = [0, 1, 2, 3].map((i) => shape('path', { d: `M0 ${-r * 0.6}L${r * 0.13} ${-r * 0.13}L0 0L${-r * 0.13} ${-r * 0.13}Z`, class: i === 0 ? 'map-north' : '' }, parent));
  const names = ['N', 'L', 'S', 'O'].map((name) => shape('text', { 'font-size': r * 0.38 }, parent, name));
  return (degrees) => {
    for (let i = 0; i < 4; i++) {
      const angle = ((degrees + i * 90) * Math.PI) / 180;
      points[i].setAttribute('transform', `rotate(${degrees + i * 90})`);
      names[i].setAttribute('x', (Math.sin(angle) * r * 0.83).toFixed(1));
      names[i].setAttribute('y', (-Math.cos(angle) * r * 0.83).toFixed(1));
    }
  };
}

/** O mapa do tesouro aberto, em HTML sobre o jogo, que não pausa. */
export class TreasureMap {
  readonly root = element('section', 'treasure-map', null);
  private readonly sheet: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly drop: HTMLButtonElement;
  private needle: ((degrees: number) => void) | null = null;
  private heading = NaN;
  private shown = '';
  private readonly stop = new AbortController();

  constructor(container: HTMLElement, events: MapEvents) {
    const { root, stop: { signal } } = this;
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    this.sheet = element('div', 'map-sheet', root);
    this.title = element('h2', '', this.sheet);
    this.body = element('div', 'map-body', this.sheet);
    const foot = element('div', 'map-foot', this.sheet);
    this.drop = this.button(foot, '1', 'Largar a pá', () => events.drop());
    this.button(foot, 'E', 'Fechar', () => events.close());
    container.append(root);
    const closes = (): void => void (!root.hidden && events.close());
    window.addEventListener('keydown', ({ key }) => key === 'Escape' && closes(), { signal });
    // Com o ponteiro preso, o navegador guarda o Esc para si, e só o solta.
    document.addEventListener('pointerlockchange', () => !document.pointerLockElement && closes(), { signal });
  }

  /** Só mexe na página quando algo muda. */
  show(state: MapState | null): void {
    this.root.hidden = state === null;
    if (!state) return void (this.shown = '');
    const { id, title, clue, heading, shovel } = state;
    this.drop.hidden = !shovel;
    if (this.shown !== id) {
      this.shown = id;
      this.title.textContent = title;
      this.root.setAttribute('aria-label', `Mapa do tesouro: ${title}`);
      this.body.replaceChildren();
      this.needle = null;
      this.heading = NaN;
      if (clue.kind === 'outline') this.draw(clue);
      else this.tell(clue);
    }
    const degrees = Math.round((-heading * 180) / Math.PI);
    if (degrees === this.heading) return;
    this.heading = degrees;
    this.needle?.(degrees);
  }

  dispose(): void {
    this.stop.abort();
    this.root.remove();
  }

  private draw({ coasts, mark, turn, north }: Extract<Clue, { kind: 'outline' }>): void {
    const svg = this.canvas('map-chart', `0 0 ${SIDE} ${SIDE}`);
    const { scale, x, z } = frameOf(coasts);
    const at = ([px, pz]: readonly [number, number]): readonly [number, number] => [SIDE / 2 + (px - x) * scale, SIDE / 2 + (pz - z) * scale];
    for (const coast of coasts) shape('polygon', { class: 'map-land', points: coast.map((point) => at(point).map((v) => v.toFixed(1)).join()).join(' ') }, svg);
    if (north) rose(shape('g', { transform: `translate(${SIDE - 24} 24)` }, svg), 24)((turn * 180) / Math.PI);
    const [mx, my] = at(mark);
    shape('path', { class: 'map-x', d: `M${mx - 6} ${my - 6}l12 12m0 -12l-12 12` }, svg);
    if (!north) element('p', 'map-note', this.body, 'O canto com a rosa dos ventos foi rasgado.');
  }

  private tell({ text }: Extract<Clue, { kind: 'riddle' }>): void {
    element('p', 'map-riddle', this.body, text);
    const svg = this.canvas('map-compass', '-50 -50 100 100');
    // O que fica no alto é para onde se olha.
    this.needle = rose(svg, 38);
    shape('path', { class: 'map-x', d: 'M-4 -49L0 -42L4 -49' }, svg);
    element('p', 'map-note', this.body, 'Um passo é um metro. O alto da bússola é para onde você olha.');
  }

  private canvas(className: string, viewBox: string): SVGElement {
    return shape('svg', { class: className, viewBox, 'aria-hidden': 'true' }, this.body);
  }

  private button(parent: HTMLElement, key: string, text: string, pressed: () => void): HTMLButtonElement {
    const it = element('button', '', parent);
    it.type = 'button';
    // O foco num botão roubaria as teclas do jogo.
    it.tabIndex = -1;
    it.append(element('kbd', '', null, key), text);
    it.addEventListener('mousedown', (event) => event.preventDefault());
    it.addEventListener('contextmenu', (event) => event.preventDefault());
    it.addEventListener('click', pressed);
    return it;
  }
}

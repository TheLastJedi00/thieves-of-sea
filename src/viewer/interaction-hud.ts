import type { Prompt } from '../controls/operator';
import type { MenuEntry } from '../items/crew';
import type { HandAction, MotionKey } from '../input/actions';
import { headingLabel } from '../sea/heading';
import { drawIcon, type IconName } from '../ui/icons';
import { addHoldRing, createPixelButton } from '../ui/pixel-button';

const KEY: Record<HandAction, string> = { interact: 'E', interactAlt: 'Q' };
const ICON: Record<HandAction, IconName> = { interact: 'hand', interactAlt: 'drop' };
const HANDS = ['interact', 'interactAlt'] as const;

export function helmLabel(helm: number): string {
  const notches = Math.round(helm * 8);
  return notches === 0 ? 'A meio' : `${Math.abs(notches)}/8 a ${notches > 0 ? 'estibordo' : 'bombordo'}`;
}

/** Que botões de movimento aparecem no toque: em terra, só o de saltar; na água, subir e mergulhar. */
export type MotionPad = 'walk' | 'water' | null;

const div = (className: string, parent: HTMLElement): HTMLDivElement => {
  const element = document.createElement('div');
  element.className = className;
  parent.append(element);
  return element;
};

/**
 * Mira no centro, aviso com as ações e indicador do timão. As ações são botões: no toque são
 * ícones, perto do polegar direito, com os nomes no aviso; com mouse, mostram a tecla sob a mira.
 */
export class InteractionHud {
  readonly root = document.createElement('div');
  readonly buttons: Readonly<Record<HandAction | Exclude<MotionKey, 'run'>, HTMLButtonElement>>;
  private readonly crosshair: HTMLElement;
  private readonly title: HTMLElement;
  /** Rumo, distância e quadrante do ponto na mira do mapa. */
  private readonly route: HTMLElement;
  /** Quanto já se segurou da ação. */
  private readonly progress: HTMLElement;
  /** O mesmo, na borda do botão de cada mão. */
  private readonly rings: Readonly<Record<HandAction, (share: number) => void>>;
  private readonly names: HTMLElement;
  /** O nome de cada ação, ao lado do ícone dela: só no toque. */
  private readonly labels: Readonly<Record<HandAction, HTMLElement>>;
  /** Tecla e nome, no botão: só com mouse. */
  private readonly words: Readonly<Record<HandAction, HTMLElement>>;
  private readonly helm: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly gun: HTMLElement;
  private readonly toast: HTMLElement;
  /** Lista do baú aberto. */
  readonly list: HTMLElement;
  /** Botões + e − do mapa aberto, com a aproximação entre eles. */
  readonly zoom: HTMLElement;
  private readonly level: HTMLElement;
  private shown = '';
  private listed = '';
  private toastUntil = 0;

  constructor(container: HTMLElement) {
    this.root.className = 'interaction';
    container.append(this.root);
    this.crosshair = div('crosshair', this.root);
    this.crosshair.setAttribute('aria-hidden', 'true');
    const text = div('prompt-text', this.root);
    this.title = div('prompt-title', text);
    this.title.setAttribute('role', 'status');
    const names = (this.names = div('prompt-labels', text));
    const named = (action: HandAction): HTMLElement => {
      const line = div('prompt-label', names);
      line.append(drawIcon(ICON[action], 1), document.createElement('span'));
      return line;
    };
    this.labels = { interact: named('interact'), interactAlt: named('interactAlt') };
    this.route = div('prompt-route', text);
    this.progress = div('prompt-progress', text);
    this.progress.hidden = true;
    const row = div('prompt-actions', this.root);
    const pad = div('motion-actions', this.root);
    const button = (action: string, icon: IconName, parent = row, label = '') => {
      const element = createPixelButton(icon, label);
      element.classList.add(action);
      element.hidden = true;
      // O foco num botão roubaria as teclas do jogo.
      element.tabIndex = -1;
      parent.append(element);
      return element;
    };
    this.buttons = { interactAlt: button('interactAlt', ICON.interactAlt), interact: button('interact', ICON.interact), dive: button('dive', 'dive', pad, 'Mergulhar'), jump: button('jump', 'jump', pad, 'Saltar') };
    const worded = (action: HandAction): HTMLElement => {
      const words = document.createElement('span');
      words.className = 'words';
      this.buttons[action].append(words);
      return words;
    };
    this.words = { interact: worded('interact'), interactAlt: worded('interactAlt') };
    this.rings = { interact: addHoldRing(this.buttons.interact), interactAlt: addHoldRing(this.buttons.interactAlt) };
    this.helm = div('helm-gauge', this.root);
    const scale = div('helm-scale', this.helm);
    this.needle = div('helm-needle', scale);
    this.heading = div('helm-heading', this.helm);
    this.gun = div('gun-gauge', this.root);
    this.list = div('chest-list', this.root);
    this.list.setAttribute('role', 'listbox');
    this.zoom = div('chart-zoom', this.root);
    const step = (icon: IconName, label: string, scroll: number) => {
      const element = createPixelButton(icon, label);
      element.tabIndex = -1;
      // Como a roda do mouse: para a frente, aproxima.
      element.dataset.scroll = String(scroll);
      return element;
    };
    this.level = document.createElement('span');
    this.zoom.append(step('near', 'Aproximar', -1), this.level, step('far', 'Afastar', 1));
    this.toast = div('toast', this.root);
    this.toast.setAttribute('role', 'status');
    this.showHelm(null);
    this.showGun(null);
    this.showList(null);
    this.showChart(null);
    this.showPrompt(null);
    this.toast.hidden = true;
  }

  /** Só mexe na página quando o aviso muda. */
  showPrompt(prompt: Prompt | null): void {
    const key = JSON.stringify(prompt);
    if (key === this.shown) return;
    this.shown = key;
    this.title.textContent = prompt?.title ?? '';
    this.title.hidden = !prompt;
    this.names.hidden = !prompt?.interact && !prompt?.interactAlt;
    this.crosshair.classList.toggle('on-target', prompt !== null);
    for (const action of HANDS) {
      const offer = prompt?.[action];
      const button = this.buttons[action];
      button.hidden = this.labels[action].hidden = !offer;
      if (!offer) continue;
      const keycap = document.createElement('kbd');
      keycap.textContent = KEY[action];
      const label = offer.hold ? `${offer.label} · segure` : offer.label;
      button.setAttribute('aria-label', label);
      this.words[action].replaceChildren(keycap, label);
      this.labels[action].lastElementChild!.textContent = label;
    }
  }

  /** Quanto já se segurou da ação, de 0 a 1, ou `null` sem nada em curso. */
  showProgress(share: number | null): void {
    this.progress.hidden = share === null;
    if (share !== null) this.progress.style.transform = `scaleX(${share.toFixed(3)})`;
    for (const action of HANDS) this.rings[action](share !== null && this.buttons[action].classList.contains('down') ? share : 0);
  }

  /** Botões de saltar e mergulhar, que só existem no toque. `laden`: quem leva carga não mergulha. */
  showMotion(pad: MotionPad, laden = false): void {
    const { jump, dive } = this.buttons;
    jump.hidden = pad === null;
    dive.hidden = pad !== 'water' || laden;
    jump.ariaLabel = pad === 'water' ? 'Subir' : 'Saltar';
  }

  /** Ângulo da roda (-1 a 1) e rumo do navio, ou `null` fora do timão. */
  showHelm(state: { helm: number; heading: number } | null): void {
    this.helm.hidden = !state;
    if (!state) return;
    this.needle.style.left = `${50 + state.helm * 50}%`;
    const text = `${helmLabel(state.helm)} · ${headingLabel(state.heading)}`;
    if (this.heading.textContent !== text) this.heading.textContent = text;
  }

  /** Ângulos e munição do canhão assumido. */
  showGun(text: string | null): void {
    this.gun.hidden = text === null;
    if (text !== null && this.gun.textContent !== text) this.gun.textContent = text;
  }

  /** Mapa aberto, com o caminho até o ponto na mira e a aproximação, ou `null` fora da mesa. */
  showChart(state: { readonly route: string; readonly zoom: number } | null): void {
    this.root.classList.toggle('reading', state !== null);
    this.zoom.hidden = this.route.hidden = !state;
    if (!state) return;
    const level = `${state.zoom}×`;
    if (this.level.textContent !== level) this.level.textContent = level;
    if (this.route.textContent !== state.route) this.route.textContent = state.route;
  }

  /** Itens do baú aberto, com a linha escolhida. */
  showList(list: { entries: readonly MenuEntry[]; index: number } | null): void {
    const key = JSON.stringify(list);
    if (key === this.listed) return;
    this.listed = key;
    this.list.hidden = !list;
    this.root.classList.toggle('listing', list !== null);
    this.list.replaceChildren(
      ...(list?.entries ?? []).map(({ label, count }, i) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.tabIndex = -1;
        row.dataset.pick = String(i);
        row.disabled = count === 0;
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(i === list!.index));
        const keycap = document.createElement('kbd');
        keycap.textContent = String(i + 1);
        const amount = document.createElement('span');
        amount.textContent = count === 0 ? 'acabou' : `× ${count}`;
        row.append(keycap, label, amount);
        return row;
      }),
    );
  }

  /** Aviso curto no alto. `t` e `duration` em segundos. */
  announce(text: string, t: number, duration = 2): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toastUntil = t + duration;
  }

  /** Se há um aviso no alto. */
  get busy(): boolean {
    return !this.toast.hidden;
  }

  update(t: number): void {
    if (!this.toast.hidden && t >= this.toastUntil) this.toast.hidden = true;
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }
}

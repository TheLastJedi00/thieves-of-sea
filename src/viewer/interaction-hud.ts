import type { Action } from '../input/actions';

/** Ação oferecida: o verbo e se é preciso segurar. */
export interface Offer {
  readonly label: string;
  readonly hold: boolean;
}

/** Aviso do que está na mira. */
export interface Prompt {
  readonly title: string;
  readonly interact?: Offer;
  readonly interactAlt?: Offer;
}

const KEY: Record<Action, string> = { interact: 'E', interactAlt: 'Q' };
const WINDS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];

/** Rumo em graus e na rosa dos ventos: 0 = norte (-Z), crescendo para estibordo. */
export function headingLabel(heading: number): string {
  const degrees = ((Math.round((heading * 180) / Math.PI) % 360) + 360) % 360;
  return `${String(degrees).padStart(3, '0')}° ${WINDS[Math.round(degrees / 45) % 8]}`;
}

export function helmLabel(helm: number): string {
  const notches = Math.round(helm * 8);
  return notches === 0 ? 'A meio' : `${Math.abs(notches)}/8 a ${notches > 0 ? 'estibordo' : 'bombordo'}`;
}

const div = (className: string, parent: HTMLElement): HTMLDivElement => {
  const element = document.createElement('div');
  element.className = className;
  parent.append(element);
  return element;
};

/**
 * Mira no centro, aviso com as ações e indicador do timão. As ações são botões: no toque ficam
 * grandes, perto do polegar direito; com mouse, mostram a tecla sob a mira.
 */
export class InteractionHud {
  readonly root = document.createElement('div');
  readonly buttons: Readonly<Record<Action, HTMLButtonElement>>;
  private readonly crosshair: HTMLElement;
  private readonly title: HTMLElement;
  private readonly helm: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly heading: HTMLElement;
  private shown = '';

  constructor(container: HTMLElement) {
    this.root.className = 'interaction';
    container.append(this.root);
    this.crosshair = div('crosshair', this.root);
    this.crosshair.setAttribute('aria-hidden', 'true');
    this.title = div('prompt-title', this.root);
    this.title.setAttribute('role', 'status');
    const row = div('prompt-actions', this.root);
    const button = (action: Action) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = action;
      element.hidden = true;
      // O foco num botão roubaria as teclas do jogo, e o menu de contexto, o toque longo.
      element.tabIndex = -1;
      element.addEventListener('contextmenu', (event) => event.preventDefault());
      row.append(element);
      return element;
    };
    this.buttons = { interactAlt: button('interactAlt'), interact: button('interact') };
    this.helm = div('helm-gauge', this.root);
    const scale = div('helm-scale', this.helm);
    this.needle = div('helm-needle', scale);
    this.heading = div('helm-heading', this.helm);
    this.showHelm(null);
    this.showPrompt(null);
  }

  /** Só mexe na página quando o aviso muda. */
  showPrompt(prompt: Prompt | null): void {
    const key = JSON.stringify(prompt);
    if (key === this.shown) return;
    this.shown = key;
    this.title.textContent = prompt?.title ?? '';
    this.title.hidden = !prompt;
    this.crosshair.classList.toggle('on-target', prompt !== null);
    for (const action of ['interact', 'interactAlt'] as const) {
      const offer = prompt?.[action];
      const button = this.buttons[action];
      button.hidden = !offer;
      if (!offer) continue;
      const keycap = document.createElement('kbd');
      keycap.textContent = KEY[action];
      button.replaceChildren(keycap, offer.hold ? `${offer.label} · segure` : offer.label);
    }
  }

  /** Ângulo da roda (-1 a 1) e rumo do navio, ou `null` fora do timão. */
  showHelm(state: { helm: number; heading: number } | null): void {
    this.helm.hidden = !state;
    if (!state) return;
    this.needle.style.left = `${50 + state.helm * 50}%`;
    const text = `${helmLabel(state.helm)} · ${headingLabel(state.heading)}`;
    if (this.heading.textContent !== text) this.heading.textContent = text;
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }
}

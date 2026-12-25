import type { Stage } from './stage';
import { StatsPanel } from './stats';

export interface SelectorOption {
  id: string;
  label: string;
}

/** Camada de interface sobre o canvas. */
export class Hud {
  readonly root = document.createElement('div');
  readonly top = document.createElement('div');
  readonly bottom = document.createElement('div');
  readonly stats: StatsPanel;

  constructor(container: HTMLElement, private readonly stage: Stage) {
    this.root.className = 'hud';
    this.top.className = 'hud-row hud-top';
    this.bottom.className = 'hud-row hud-bottom';
    this.root.append(this.top, this.bottom);
    container.appendChild(this.root);

    this.stats = new StatsPanel(stage.renderer);
    stage.onAfterRender((dt) => this.stats.update(dt));
    this.bottom.append(this.stats.element, this.createPixelToggle());
  }

  /** Cria o seletor (grupo de botões exclusivos) no topo e seleciona a primeira opção. */
  createSelector(options: SelectorOption[], onSelect: (id: string) => void): void {
    const group = document.createElement('div');
    group.className = 'selector';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Navio');

    const buttons = options.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.dataset.id = option.id;
      button.setAttribute('role', 'radio');
      button.addEventListener('click', () => select(option.id));
      return button;
    });

    const select = (id: string) => {
      for (const button of buttons) button.setAttribute('aria-checked', String(button.dataset.id === id));
      onSelect(id);
    };

    group.append(...buttons);
    this.top.appendChild(group);
    if (options.length > 0) select(options[0].id);
  }

  private createPixelToggle(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    const render = () => {
      button.textContent = this.stage.pixelated ? 'Pixel: on' : 'Pixel: off';
      button.setAttribute('aria-pressed', String(this.stage.pixelated));
    };
    button.addEventListener('click', () => {
      this.stage.pixelated = !this.stage.pixelated;
      render();
    });
    render();
    return button;
  }
}

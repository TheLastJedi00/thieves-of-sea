import type { IconName } from '../ui/icons';
import { createPixelButton } from '../ui/pixel-button';
import { RENDER_SCALES, type Stage } from './stage';
import { StatsPanel } from './stats';

export interface SelectorOption {
  id: string;
  label: string;
}

export interface Selector {
  /** Escolhe uma opção, como se o botão fosse apertado. */
  select(id: string): void;
  /** Mostra só estas opções. */
  offer(ids: readonly string[]): void;
  visible: boolean;
}

/** Camada de interface sobre o canvas. */
export class Hud {
  readonly root = document.createElement('div');
  readonly top = document.createElement('div');
  readonly bottom = document.createElement('div');
  /** Botões de ícone no canto, um embaixo do outro. */
  readonly corner = document.createElement('div');
  /** Linha do painel de desenvolvimento, vazia fora dele. */
  readonly dev = document.createElement('div');
  readonly stats: StatsPanel;
  private readonly menu = this.createMenuButton();

  constructor(container: HTMLElement, stage: Stage) {
    this.root.className = 'hud';
    this.top.className = 'hud-row hud-top';
    this.bottom.className = 'hud-row hud-bottom';
    this.dev.className = 'hud-row hud-dev';
    this.corner.className = 'hud-corner';
    this.corner.append(this.menu);
    this.root.append(this.top, this.dev, this.bottom);
    container.append(this.root, this.corner);

    this.stats = new StatsPanel(stage.renderer);
    stage.onAfterRender((dt) => this.stats.update(dt));
    this.stats.setLine('render', () => `Render ${stage.renderScale * 100}% · ${stage.pixelRatio.toFixed(2)}x`);
    this.bottom.append(this.stats.element);
    this.createSelector(
      'Escala de render',
      RENDER_SCALES.map((scale) => ({ id: String(scale), label: `${scale * 100}%` })),
      (id) => {
        stage.renderScale = RENDER_SCALES.find((scale) => String(scale) === id) ?? 1;
      },
      this.bottom,
    );
  }

  /** Em telas pequenas, os seletores e o painel ficam atrás deste botão, para não cobrir os controles. */
  private createMenuButton(): HTMLButtonElement {
    const button = createPixelButton('pause', 'Opções', true);
    button.classList.add('hud-menu');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      const open = this.root.classList.toggle('hud-open');
      button.setAttribute('aria-expanded', String(open));
    });
    return button;
  }

  /** Botão avulso no canto, escondido até alguém o mostrar. Fecha as opções ao ser usado. */
  createButton(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
    const button = createPixelButton(icon, label, true);
    button.title = label;
    button.hidden = true;
    button.addEventListener('click', () => {
      this.root.classList.remove('hud-open');
      this.menu.setAttribute('aria-expanded', 'false');
      // Com o foco no botão, `Espaço` o apertaria de novo.
      button.blur();
      onClick();
    });
    this.corner.append(button);
    return button;
  }

  /**
   * Cria um seletor (grupo de botões exclusivos) e seleciona `initial`, ou a primeira opção.
   * Por padrão fica no topo da tela.
   */
  createSelector(label: string, options: SelectorOption[], onSelect: (id: string) => void, row: HTMLElement = this.top, initial = options[0]?.id): Selector {
    const group = document.createElement('div');
    group.className = 'selector';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);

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
    row.appendChild(group);
    if (initial !== undefined) select(initial);
    return {
      select,
      get visible() {
        return !group.hidden;
      },
      set visible(visible) {
        group.hidden = !visible;
      },
      offer: (ids) => {
        for (const button of buttons) button.hidden = !ids.includes(button.dataset.id!);
      },
    };
  }
}

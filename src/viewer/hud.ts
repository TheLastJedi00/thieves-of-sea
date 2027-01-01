import type { Object3D } from 'three';
import type { IconName } from '../ui/icons';
import { createPixelButton } from '../ui/pixel-button';
import { once } from './boarding';
import type { Stage } from './stage';
import type { StatsSource } from './stats';

/** Camada de interface sobre o canvas: os botões do canto e as estatísticas. O resto fica no menu de pausa. */
export class Hud {
  readonly root = document.createElement('div');
  /** Botões de ícone no canto, um embaixo do outro. */
  readonly corner = document.createElement('div');
  /** Linha do painel de desenvolvimento, vazia fora dele. */
  readonly dev = document.createElement('div');
  /** As estatísticas: o painel só se baixa quando alguém as pede. */
  private readonly stats = document.createElement('div');
  private readonly source: { focus: StatsSource['focus']; lines: Map<string, () => string> } = { focus: null, lines: new Map() };
  private readonly measure: () => Promise<unknown>;

  constructor(container: HTMLElement, stage: Stage) {
    this.root.className = 'hud';
    this.corner.className = 'hud-corner';
    this.dev.className = 'hud-dev';
    this.stats.className = 'stats';
    this.stats.hidden = true;
    this.measure = once(async () => new (await import('./stats')).StatsPanel(this.stats, stage, this.source));
    this.setLine('render', () => `Render ${stage.renderScale * 100}% · ${stage.pixelRatio.toFixed(2)}x`);
    this.root.append(this.dev, this.stats);
    container.append(this.root, this.corner);
  }

  get showsStats(): boolean {
    return !this.stats.hidden;
  }

  set showsStats(on: boolean) {
    this.stats.hidden = !on;
    if (on) void this.measure().catch(() => (this.stats.hidden = true));
  }

  /** O objeto cujo custo as estatísticas dizem. */
  setFocus(label: string, object: Object3D): void {
    this.source.focus = { label, object };
  }

  /** Define (ou substitui) uma linha das estatísticas. */
  setLine(key: string, text: () => string): void {
    this.source.lines.set(key, text);
  }

  /** Botão do canto. */
  createButton(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
    const button = createPixelButton(icon, label, true);
    button.title = label;
    button.addEventListener('click', () => {
      // Com o foco no botão, `Espaço` o apertaria de novo.
      button.blur();
      onClick();
    });
    this.corner.append(button);
    return button;
  }
}

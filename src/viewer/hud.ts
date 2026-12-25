import type { Stage } from './stage';
import { StatsPanel } from './stats';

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

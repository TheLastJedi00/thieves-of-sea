import './bilge-gauge.css';

/** O indicador do porão, sob a vida e o fôlego: o nível e os furos abertos, em texto. */
export class BilgeGauge {
  private readonly root = document.createElement('div');

  constructor(bars: HTMLElement) {
    this.root.className = 'bilge-gauge';
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
    bars.append(this.root);
  }

  /** Só escreve na página o que mudou. `null`: nada a mostrar. `filling`: a água sobe depressa. */
  show(label: string | null, filling: boolean): void {
    const { root } = this;
    root.hidden = label === null;
    if (label !== null && root.textContent !== label) root.textContent = label;
    root.classList.toggle('filling', filling);
  }

  dispose(): void {
    this.root.remove();
  }
}

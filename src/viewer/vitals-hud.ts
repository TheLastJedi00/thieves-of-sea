import type { Survival } from '../player/survival';
import { readout } from '../player/readout';
import { returnLabel } from '../player/prompts';
import { FULL_HEALTH, healthAt } from '../player/vitals';

const div = (className: string, parent: HTMLElement): HTMLDivElement => {
  const element = document.createElement('div');
  element.className = className;
  parent.append(element);
  return element;
};

interface Bar {
  readonly root: HTMLElement;
  readonly fill: HTMLElement;
  readonly text: HTMLElement;
}

/** Só escreve na página o que mudou. */
function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Barras de vida e fôlego, bordas de dano e de lava, a tela da morte e a espera da corrente. */
export class VitalsHud {
  readonly root = document.createElement('div');
  /** As barras, uma sob a outra: o indicador do porão entra no fim. */
  readonly bars: HTMLElement;
  private readonly health: Bar;
  private readonly breath: Bar;
  private readonly lost: HTMLElement;
  private readonly lavaText: HTMLElement;
  private readonly wait: HTMLElement;
  private readonly red: HTMLElement;
  private readonly orange: HTMLElement;
  private readonly dark: HTMLElement;
  private readonly notice: HTMLElement;
  private value = FULL_HEALTH;
  private changedAt = -Infinity;

  constructor(container: HTMLElement) {
    this.root.className = 'vitals';
    container.append(this.root);
    this.orange = div('edge edge-lava', this.root);
    this.red = div('edge edge-hurt', this.root);
    const bars = (this.bars = div('vital-bars', this.root));
    const bar = (name: string, label: string): Bar => {
      const root = div(`vital-bar ${name}`, bars);
      root.setAttribute('role', 'meter');
      root.setAttribute('aria-label', label);
      root.setAttribute('aria-valuemin', '0');
      root.setAttribute('aria-valuemax', '100');
      const tag = document.createElement('span');
      tag.textContent = label;
      root.append(tag);
      return { root, fill: div('vital-fill', div('vital-track', root)), text: div('vital-value', root) };
    };
    this.health = bar('health', 'Vida');
    this.breath = bar('breath', 'Fôlego');
    this.lost = div('vital-lost', bars);
    this.lost.setAttribute('role', 'status');
    this.lavaText = div('vital-note', bars);
    this.lavaText.setAttribute('role', 'alert');
    this.lavaText.textContent = 'Lava!';
    this.wait = div('vital-note', bars);
    this.dark = div('death', this.root);
    this.notice = div('death-notice', this.dark);
    this.notice.setAttribute('role', 'alert');
  }

  update({ vitals, lava, trip }: Survival, t: number): void {
    const now = Math.ceil(healthAt(vitals, t));
    if (now !== this.value) [this.value, this.changedAt] = [now, t];
    const { health, breath, hurt, lost, lava: heat, death } = readout(vitals, lava, this.changedAt, t);
    this.show(this.health, health === null ? null : health / FULL_HEALTH, String(health));
    this.show(this.breath, breath && breath.share, `${Math.ceil((breath?.share ?? 0) * 100)}%`);
    this.breath.root.classList.toggle('low', breath?.low === true);
    this.lost.hidden = lost === null;
    if (lost !== null) write(this.lost, `−${lost}`);
    this.lavaText.hidden = heat === 0;
    this.wait.hidden = trip === null;
    if (trip) write(this.wait, returnLabel(trip, t));
    this.orange.style.opacity = heat.toFixed(2);
    this.red.style.opacity = hurt.toFixed(2);
    this.dark.hidden = death === null;
    if (!death) return;
    this.dark.style.opacity = death.dark.toFixed(2);
    write(this.notice, death.notice);
  }

  private show({ root, fill, text }: Bar, share: number | null, label: string): void {
    root.hidden = share === null;
    if (share === null) return;
    const width = `scaleX(${share.toFixed(3)})`;
    if (fill.style.transform !== width) fill.style.transform = width;
    root.setAttribute('aria-valuenow', String(Math.round(share * 100)));
    write(text, label);
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }
}

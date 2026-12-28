import type { WebGLRenderer } from 'three';
import type { RenderCost } from '../core/measure';

const formatCount = (n: number): string => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Painel com FPS, triângulos e draw calls do quadro (somando os renders extras) e o custo do objeto em foco. */
export class StatsPanel {
  readonly element = document.createElement('div');
  private frames = 0;
  private accumulated = 0;
  private fps = 0;
  private focus: { label: string; cost: RenderCost } | null = null;
  private readonly extras = new Map<string, () => string>();

  constructor(private readonly renderer: WebGLRenderer) {
    this.element.className = 'stats';
    this.element.setAttribute('aria-live', 'off');
  }

  setFocus(label: string, cost: RenderCost): void {
    this.focus = { label, cost };
  }

  /** Define (ou substitui) uma linha informativa abaixo das contagens, recalculada a cada atualização. */
  setLine(key: string, text: string | (() => string)): void {
    this.extras.set(key, typeof text === 'string' ? () => text : text);
  }

  /** Chamar logo após o render, enquanto `renderer.info` ainda tem os dados do frame. */
  update(dt: number): void {
    this.frames += 1;
    this.accumulated += dt;
    if (this.accumulated < 0.5) return;
    this.fps = Math.round(this.frames / this.accumulated);
    this.frames = 0;
    this.accumulated = 0;

    const { triangles, calls } = this.renderer.info.render;
    const lines = [`FPS ${this.fps}`, `Frame  ${formatCount(triangles)} tris · ${calls} calls`];
    if (this.focus) {
      const { label, cost } = this.focus;
      lines.push(`${label}  ${formatCount(cost.triangles)} tris · ${cost.drawCalls} calls`);
    }
    for (const text of this.extras.values()) lines.push(text());
    this.element.textContent = lines.join('\n');
  }
}

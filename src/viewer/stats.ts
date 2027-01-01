import type { Object3D } from 'three';
import { measure } from '../core/measure';
import { GpuTimer } from './gpu-timer';
import type { Stage } from './stage';
import './stats.css';

const formatCount = (n: number): string => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** O que o painel mostra além das contagens, guardado desde o começo do jogo. */
export interface StatsSource {
  /** O navio do jogador e o nome dele. */
  readonly focus: { readonly label: string; readonly object: Object3D } | null;
  readonly lines: ReadonlyMap<string, () => string>;
}

/** Painel com FPS, triângulos e draw calls do quadro (somando os renders extras), o custo do objeto em foco e o tempo de GPU. */
export class StatsPanel {
  private frames = 0;
  private accumulated = 0;

  constructor(private readonly element: HTMLElement, private readonly stage: Stage, private readonly source: StatsSource) {
    const gpu = new GpuTimer(stage.renderer);
    stage.gpu = gpu;
    stage.onAfterRender((dt) => this.update(dt, gpu));
  }

  /** Logo após o render, enquanto `renderer.info` ainda tem os dados do quadro. */
  private update(dt: number, gpu: GpuTimer): void {
    // Escondido, não mede nem escreve.
    this.stage.gpu = this.element.hidden ? null : gpu;
    this.frames += 1;
    this.accumulated += dt;
    if (this.accumulated < 0.5) return;
    const fps = Math.round(this.frames / this.accumulated);
    this.frames = 0;
    this.accumulated = 0;
    if (this.element.hidden) return;

    const { triangles, calls } = this.stage.renderer.info.render;
    const { focus, lines } = this.source;
    const text = [`FPS ${fps}`, `Frame  ${formatCount(triangles)} tris · ${calls} calls`];
    if (focus) {
      const cost = measure(focus.object);
      text.push(`${focus.label}  ${formatCount(cost.triangles)} tris · ${cost.drawCalls} calls`);
    }
    for (const line of lines.values()) text.push(line());
    text.push(gpu.milliseconds === null ? 'GPU sem medida' : `GPU ${gpu.milliseconds.toFixed(1)} ms`);
    this.element.textContent = text.join('\n');
  }
}

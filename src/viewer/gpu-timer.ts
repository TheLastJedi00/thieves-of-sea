import type { WebGLRenderer } from 'three';

const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;

/** Tempo de GPU do quadro, onde o navegador permite medir (`EXT_disjoint_timer_query_webgl2`). */
export class GpuTimer {
  private readonly gl: WebGL2RenderingContext;
  private readonly supported: boolean;
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  /** Média móvel, em milissegundos; `null` sem medida. */
  milliseconds: number | null = null;

  constructor(renderer: WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.supported = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') !== null;
  }

  begin(): void {
    // A resposta demora alguns quadros: sem fila longa quando a GPU está atrasada.
    if (!this.supported || this.pending.length > 4) return;
    this.active = this.gl.createQuery();
    if (this.active) this.gl.beginQuery(TIME_ELAPSED, this.active);
  }

  end(): void {
    const { gl } = this;
    if (this.active) {
      gl.endQuery(TIME_ELAPSED);
      this.pending.push(this.active);
      this.active = null;
    }
    while (this.pending.length > 0 && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = this.pending.shift()!;
      if (!gl.getParameter(GPU_DISJOINT)) {
        const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
        this.milliseconds = this.milliseconds === null ? ms : this.milliseconds * 0.95 + ms * 0.05;
      }
      gl.deleteQuery(query);
    }
  }
}

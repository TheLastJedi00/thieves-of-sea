import type { FrameOutput, Stage } from '../viewer/stage';

/** Um quadro que ainda vai se aprontar. */
export interface Pending extends FrameOutput {
  prepare(): Promise<unknown>;
}

/** Liga e desliga o pedaço do Ultra. Enquanto ele não chega, o jogo segue com a imagem do Alto. */
export class UltraSwitch {
  private wanted: object | null = null;

  constructor(
    private readonly stage: Pick<Stage, 'output'>,
    /** Baixa o pedaço e devolve como criar o quadro. */
    private readonly load: () => Promise<() => Pending>,
    private readonly failed: () => void,
  ) {}

  set on(on: boolean) {
    if (on === (this.wanted !== null)) return;
    this.stage.output?.dispose();
    this.stage.output = null;
    const mine = (this.wanted = on ? {} : null);
    if (mine) void this.open(mine);
  }

  private async open(mine: object): Promise<void> {
    try {
      const create = await this.load();
      // Quem trocou de ideia antes de o pedaço chegar não cria nada.
      if (this.wanted !== mine) return;
      const output = create();
      this.stage.output = output;
      await output.prepare();
    } catch {
      if (this.wanted !== mine) return;
      this.on = false;
      this.failed();
    }
  }
}

import type { FrameOutput, Stage } from '../viewer/stage';

/** Liga e desliga o pedaço do Ultra. Enquanto ele não chega, o jogo segue com a imagem do Alto. */
export class UltraSwitch {
  private wanted: object | null = null;

  constructor(
    private readonly stage: Pick<Stage, 'output'>,
    private readonly load: () => Promise<FrameOutput>,
    private readonly failed: () => void,
  ) {}

  set on(on: boolean) {
    if (on === (this.wanted !== null)) return;
    this.stage.output?.dispose();
    this.stage.output = null;
    // Quem troca de ideia antes de o pedaço chegar o recebe e o desfaz.
    const mine = (this.wanted = on ? {} : null);
    if (!on) return;
    this.load().then(
      (output) => {
        if (this.wanted === mine) this.stage.output = output;
        else output.dispose();
      },
      () => {
        if (this.wanted !== mine) return;
        this.wanted = null;
        this.failed();
      },
    );
  }
}

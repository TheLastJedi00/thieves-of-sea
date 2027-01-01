export interface PausePort {
  /** Em milissegundos. */
  now(): number;
  /** Como fechar o que está na frente do jogo (loja, mapa do tesouro), ou `null` sem nada lá. */
  front(): (() => void) | null;
  /** `grab`: o mouse estava preso quando o menu abriu, e volta a estar. */
  changed(open: boolean, grab: boolean): void;
}

/** O navegador avisa o mesmo `Esc` por mais de um caminho (tecla, mouse solto, fim da tela cheia), quase ao mesmo tempo. */
const SAME_PRESS = 300;

/** Quando o menu de pausa abre e fecha, sem DOM. Ele não para o mundo: só tira as mãos do jogo. */
export class PauseMenu {
  private shown = false;
  private grab = false;
  private behind = false;
  private escapedAt = -Infinity;

  constructor(private readonly port: PausePort) {}

  get open(): boolean {
    return this.shown;
  }

  /** Se há uma tela de entrada na frente: ela vem antes do menu. */
  set entry(on: boolean) {
    this.behind = on;
    if (on) this.set(false);
  }

  /** O botão de pausa. */
  toggle(): void {
    if (!this.shown && !this.behind) this.port.front()?.();
    this.set(!this.shown);
  }

  close(): void {
    this.set(false, this.grab);
  }

  /** A tecla `Esc`. */
  escape(): void {
    if (this.repeated() || this.behind) return;
    if (this.shown) this.close();
    else this.ahead();
  }

  /** O navegador soltou o mouse, ou saiu da tela cheia, sem o jogo pedir: com o mouse preso, é o que se vê do `Esc`. */
  released(): void {
    if (this.repeated() || this.behind || this.shown) return;
    this.ahead();
    this.grab = this.shown;
  }

  private ahead(): void {
    const close = this.port.front();
    if (close) close();
    else this.set(true);
  }

  private repeated(): boolean {
    const now = this.port.now();
    if (now - this.escapedAt < SAME_PRESS) return true;
    this.escapedAt = now;
    return false;
  }

  private set(open: boolean, grab = false): void {
    if (open === this.shown || (open && this.behind)) return;
    this.shown = open;
    this.grab = false;
    this.port.changed(open, grab);
  }
}

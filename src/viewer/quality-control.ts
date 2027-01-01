import { QUALITY, startAuto, stepAuto, type AutoLevel, type AutoQuality, type QualityLevel, type QualitySettings } from '../atmosphere/quality';

export type QualityChoice = 'auto' | QualityLevel;

export const QUALITY_CHOICES: { id: QualityChoice; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  ...(Object.keys(QUALITY) as QualityLevel[]).map((id) => ({ id, label: QUALITY[id].label })),
];

/** Nível de qualidade em uso: o escolhido ou, no Auto, o que o aparelho acompanha. */
export class QualityControl {
  private auto: AutoQuality;
  choice: QualityChoice = 'auto';
  private applied: QualityLevel | null = null;

  constructor(
    /** Nível em que o Auto começa neste aparelho. */
    private readonly start: AutoLevel,
    private readonly apply: (settings: QualitySettings) => void,
  ) {
    this.auto = startAuto(start);
    this.sync();
  }

  get level(): QualityLevel {
    return this.choice === 'auto' ? this.auto.level : this.choice;
  }

  get label(): string {
    return `${QUALITY[this.level].label}${this.choice === 'auto' ? ' (auto)' : ''}`;
  }

  select(choice: QualityChoice): void {
    this.choice = choice;
    if (choice === 'auto') this.auto = startAuto(this.start);
    this.sync();
  }

  /** Conta um quadro de `dt` segundos de tempo real. */
  frame(dt: number): void {
    if (this.choice !== 'auto') return;
    this.auto = stepAuto(this.auto, dt);
    this.sync();
  }

  private sync(): void {
    if (this.applied === this.level) return;
    this.applied = this.level;
    this.apply(QUALITY[this.level]);
  }
}

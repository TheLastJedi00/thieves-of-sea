import { deathScreen } from './death';
import { FULL_BREATH, FULL_HEALTH, healthAt, breathAt, type Vitals } from './vitals';

/** O que a tela mostra da vida do jogador. Puro: quem desenha é `viewer/vitals-hud.ts`. */
export interface Readout {
  /** Vida, em pontos inteiros, ou `null` sem a barra. */
  readonly health: number | null;
  /** Fôlego, de 0 a 1, e se está no fim; `null` sem a barra. */
  readonly breath: { readonly share: number; readonly low: boolean } | null;
  /** Força da borda vermelha, de 0 a 1. */
  readonly hurt: number;
  /** O número perdido há pouco. */
  readonly lost: number | null;
  /** Força da borda laranja da lava por perto, de 0 a 1. */
  readonly lava: number;
  readonly death: { readonly dark: number; readonly notice: string } | null;
}

/** Segundos em que a barra segue na tela depois de a vida mudar, a borda vermelha e o número. */
const LINGER = 3;
const FLASH = 0.3;
const COUNT = 1.2;
/** Fração do fôlego em que a barra pisca, e até onde a lava avisa, em metros. */
const LOW = 0.25;
const LAVA_REACH = 4;

/** `lava`: metros até ela, ou `null`. `changedAt`: a última vez em que a vida mudou de valor. */
export function readout(v: Vitals, lava: number | null, changedAt: number, t: number): Readout {
  const health = healthAt(v, t);
  const breath = breathAt(v, t) / FULL_BREATH;
  const age = v.wound ? t - v.wound.t : Infinity;
  const losing = v.health.rate < 0;
  return {
    // Quem ainda tem um resto de vida não vê zero.
    health: health < FULL_HEALTH || t - changedAt < LINGER ? Math.ceil(health) : null,
    breath: v.under || breath < 1 ? { share: breath, low: breath < LOW } : null,
    hurt: Math.max(losing ? 0.6 : 0, 1 - Math.max(age, 0) / FLASH),
    lost: v.wound && age < COUNT ? Math.max(1, Math.round(v.wound.amount)) : null,
    lava: lava === null || v.death ? 0 : 1 - lava / LAVA_REACH,
    death: deathScreen(v, t),
  };
}

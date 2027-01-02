import { draw } from '../climate/lightning';
import type { LoopId } from './catalog';
import type { TextureId } from './textures';

/**
 * Receita de cada som contínuo: ruídos filtrados, com volume e tom que mudam pelo que acontece no jogo. Puro.
 *
 * `x` e `y` vão de 0 a 1 e querem dizer o que `LOOP_KNOBS` diz. `t` é o relógio do mar, em segundos.
 */
export interface Layer {
  readonly texture: TextureId;
  /** Velocidade do ruído: 1 é a original, e menos é mais grave. */
  readonly rate: number;
  readonly filter: 'lowpass' | 'highpass' | 'bandpass';
  readonly q: number;
  gain(x: number, y: number, t: number): number;
  /** Frequência do filtro, em hertz. */
  freq(x: number, y: number, t: number): number;
}

/** O que `x` e `y` querem dizer em cada som. */
export const LOOP_KNOBS: Readonly<Record<LoopId, { readonly x: string; readonly y?: string }>> = {
  mar: { x: 'Agitação: 0 Litoral, 0,5 alto-mar, 1 Tempestade' },
  vento: { x: 'Força do vento', y: 'Uivo no cordame: no alto do mastro ou na Tempestade' },
  chuva: { x: 'Força da chuva', y: 'Sob um teto: 0 ao ar livre, 1 coberto' },
  praia: { x: 'Tamanho da vaga' },
  mata: { x: 'Força do vento' },
  grilos: { x: 'Noite' },
  vulcao: { x: 'Atividade' },
  lava: { x: 'Calor' },
  submerso: { x: 'Profundidade: 1 a partir de 10 m' },
  'vela-solta': { x: 'Agitação: abertura da vela e força do vento', y: 'Qual mastro: cada um tem as suas lufadas' },
  'casco-marcha': { x: 'Velocidade: 1 é a maior do navio' },
  'agua-entrando': { x: 'Tamanho do jorro', y: 'Furo coberto pela água do porão' },
  'agua-porao': { x: 'Água no porão' },
  pavio: { x: 'Aceso' },
  fritura: { x: 'Ponto da carne: 0 crua, 0,5 no ponto, 1 queimada' },
};

const wave = (t: number, period: number, shift = 0): number => 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / period + shift);
/** Vagas que não se repetem à mostra: dois vaivéns de períodos diferentes, de 0 a 1. */
const swell = (t: number, a: number, b: number): number => 0.6 * wave(t, a) + 0.4 * wave(t, b, 1.3);

/** Segundos entre duas vagas na beira: metade de `SURF_PERIOD`, de `ocean/surf.ts`, que tem duas vagas por período. */
export const BREAK_PERIOD = 3.5;
/** A vaga na praia, de 0 a 1: cresce até estourar na beira (`t` múltiplo de `BREAK_PERIOD`) e se desfaz. */
export function breakAt(t: number): number {
  const k = (((t % BREAK_PERIOD) + BREAK_PERIOD) % BREAK_PERIOD) / BREAK_PERIOD;
  return k > 0.72 ? ((k - 0.72) / 0.28) ** 2 : Math.exp(-k * 7);
}
/** O chiado da água que volta, de 0 a 1. */
export function backwashAt(t: number): number {
  const k = (((t % BREAK_PERIOD) + BREAK_PERIOD) % BREAK_PERIOD) / BREAK_PERIOD;
  return k < 0.75 ? Math.sin((Math.PI * k) / 0.75) ** 2 : 0;
}

/** Segundos de cada trecho das lufadas, e a parte mais fraca delas, em que o pano se cala. */
const GUST = 0.83;
const LULL = 0.42;
/** As lufadas que sacodem um pano solto, de 0 a 1: sorteadas, com pausas, sem compasso. `who` de 0 a 1 separa os mastros. */
export function gustAt(t: number, who = 0): number {
  const at = t / GUST + who * 977;
  const slot = Math.floor(at);
  const k = at - slot;
  const force = draw(41, slot, 5) + (draw(41, slot + 1, 5) - draw(41, slot, 5)) * k * k * (3 - 2 * k);
  return Math.max(0, (force - LULL) / (1 - LULL));
}

type Dial = number | ((x: number, y: number, t: number) => number);
const dial = (value: Dial): ((x: number, y: number, t: number) => number) => (typeof value === 'number' ? () => value : value);
const layer = (texture: TextureId, filter: Layer['filter'], gain: Dial, freq: Dial, q = 0.7, rate = 1): Layer => ({ texture, filter, q, rate, gain: dial(gain), freq: dial(freq) });

export const LOOP_LAYERS: Readonly<Record<LoopId, readonly Layer[]>> = {
  mar: [
    layer('brown', 'lowpass', (x, _, t) => (0.2 + 0.6 * x) * (0.55 + 0.45 * swell(t, 9.3, 5.7)), (x) => 260 + 240 * x),
    layer('white', 'lowpass', (x, _, t) => (0.3 + 0.55 * x) * (0.3 + 0.7 * swell(t, 7.1, 4.3)), (x, _, t) => 620 + 900 * x + 300 * swell(t, 7.1, 4.3)),
    layer('white', 'bandpass', (x, _, t) => (0.07 + 0.25 * x) * swell(t, 7.1, 11.9) ** 2, 3200, 0.5, 0.8),
  ],
  vento: [
    layer('white', 'bandpass', (x, _, t) => 3.4 * x * (0.5 + 0.5 * swell(t, 11.3, 4.9)), (x, _, t) => 260 + 420 * x * (0.6 + 0.4 * swell(t, 11.3, 4.9)), 0.9),
    layer('white', 'bandpass', (x, y, t) => 5 * y * x * swell(t, 6.7, 3.1) ** 2, (x, _, t) => 520 + 420 * x * swell(t, 6.7, 3.1), 14),
    layer('white', 'bandpass', (x, y, t) => 3.4 * y * x * swell(t, 8.3, 2.7) ** 2, (x, _, t) => 840 + 560 * x * swell(t, 8.3, 2.7), 18, 0.9),
  ],
  // Chuva é chiado: ruído largo, com um leve granulado. No teto, o mesmo chiado abafado e grave.
  chuva: [
    layer('white', 'bandpass', (x, y) => 0.55 * x * (1 - y), (x) => 2600 - 900 * x, 0.35),
    layer('white', 'highpass', (x, y) => 0.12 * Math.sqrt(x) * (1 - y), 4200),
    layer('spatter', 'lowpass', (x, y) => 0.5 * Math.sqrt(x) * (1 - y), 3600),
    layer('white', 'lowpass', (x, y) => 0.5 * x * y, 620),
    layer('spatter', 'lowpass', (x, y) => 0.9 * x * y, 520, 0.7, 0.6),
    layer('brown', 'lowpass', (x, y) => 0.5 * x * y, 300),
  ],
  // `y`: quanto a vaga deste trecho da costa vai adiante, em partes de `BREAK_PERIOD` (`surfLeadAt`).
  praia: [
    // O baque da vaga, e só depois o chiado.
    layer('brown', 'lowpass', (x, y, t) => 3.6 * x * breakAt(t + y * BREAK_PERIOD) ** 1.5, 210),
    layer('white', 'lowpass', (x, y, t) => 1.5 * x * breakAt(t + y * BREAK_PERIOD), (x, y, t) => 450 + (1300 + 700 * x) * breakAt(t + y * BREAK_PERIOD)),
    layer('white', 'bandpass', (x, y, t) => 0.8 * x * backwashAt(t + y * BREAK_PERIOD), (_, y, t) => 2000 + 1800 * backwashAt(t + y * BREAK_PERIOD), 0.5, 0.9),
  ],
  mata: [
    layer('white', 'bandpass', (x, _, t) => (0.35 + 2 * x) * (0.25 + 0.75 * swell(t, 8.7, 3.7)), (x, _, t) => 2100 + 1300 * x * swell(t, 8.7, 3.7), 0.6),
    layer('crackle', 'bandpass', (x, _, t) => 0.7 * x * swell(t, 8.7, 3.7), 3000, 0.8),
  ],
  grilos: [layer('crickets', 'highpass', (x) => x, 1800)],
  vulcao: [
    layer('brown', 'lowpass', (x, _, t) => (0.3 + 0.5 * x) * (0.7 + 0.3 * swell(t, 5.3, 2.9)), (x) => 130 + 130 * x),
    layer('brown', 'bandpass', (x, _, t) => (0.5 + 2.2 * x) * swell(t, 3.1, 7.7), 380, 1),
    layer('crackle', 'lowpass', (x) => 0.9 * x * x, 480, 0.8, 0.35),
  ],
  lava: [
    layer('bubbles', 'lowpass', (x) => 1.1 * x, 520, 0.8, 0.4),
    layer('crackle', 'highpass', (x) => 0.3 * x, 1500),
    layer('white', 'bandpass', (x, _, t) => 0.35 * x * (0.5 + 0.5 * swell(t, 4.1, 2.3)), 2600, 0.6),
  ],
  submerso: [
    layer('brown', 'lowpass', (x, _, t) => (0.45 + 0.25 * x) * (0.75 + 0.25 * swell(t, 6.9, 4.1)), (x) => 330 - 150 * x),
    layer('bubbles', 'lowpass', (x, _, t) => 0.22 * (1 - 0.5 * x) * swell(t, 5.9, 3.3), 900, 0.7, 0.7),
  ],
  // Pano que tremula, grave e abafado, em lufadas.
  'vela-solta': [
    layer('cloth', 'lowpass', (x, y, t) => (0.5 + 0.5 * x) * gustAt(t, y), (x, y, t) => 300 + 300 * x * gustAt(t, y), 0.7, 0.9),
    layer('brown', 'lowpass', (x, y, t) => 0.8 * x * gustAt(t, y) ** 2, 240),
  ],
  'casco-marcha': [
    layer('white', 'lowpass', (x) => 0.65 * x, (x) => 450 + 1700 * x),
    layer('brown', 'lowpass', (x, _, t) => 0.3 + 0.5 * x * (0.6 + 0.4 * swell(t, 3.3, 2.1)), (x) => 300 + 240 * x),
    // Tapas de água no costado: marulho de quem está parado, e proa que bate em marcha.
    layer('slosh', 'lowpass', (x, _, t) => (1.1 + 0.5 * x) * (0.25 + 0.75 * swell(t, 2.9, 4.7)), (x) => 480 + 500 * x),
    layer('slosh', 'lowpass', (_, __, t) => 1.5 * swell(t, 3.7, 5.3) ** 2, 170, 0.8, 0.6),
  ],
  'agua-entrando': [
    layer('white', 'bandpass', (x, y) => (0.3 + 0.9 * x) * (1 - 0.7 * y), (x, y) => (1300 - 450 * x) * (1 - 0.55 * y), 0.5),
    layer('brown', 'lowpass', (x) => 0.35 + 0.55 * x, 420),
    layer('slosh', 'lowpass', (x, y) => (0.7 + 0.8 * x) * (0.6 + 0.4 * y), (_, y) => 1000 - 500 * y),
  ],
  'agua-porao': [
    layer('brown', 'lowpass', (x, _, t) => 1.5 * x * wave(t, 2.7) ** 2, (_, __, t) => 260 + 360 * wave(t, 2.7)),
    layer('white', 'bandpass', (x, _, t) => 0.3 * x * wave(t, 2.7, -0.5) ** 3, 800, 0.6),
    layer('slosh', 'lowpass', (x, _, t) => 1.3 * x * (0.2 + 0.8 * wave(t, 2.7, -0.9) ** 2), 620),
  ],
  pavio: [
    layer('white', 'highpass', (x, _, t) => 0.4 * x * (0.7 + 0.3 * swell(t, 0.43, 0.31)), 3600),
    layer('crackle', 'highpass', (x) => 0.9 * x, 1700, 0.7, 1.5),
  ],
  fritura: [
    layer('crackle', 'highpass', (x) => 0.8 + 0.8 * x, (x) => 2600 - 1700 * x, 0.7, 1),
    layer('white', 'bandpass', (x) => 0.3 + 0.5 * x, (x) => 5200 - 2600 * x, 0.6),
  ],
};

/** Ruídos de base dos sons contínuos, gerados uma vez. Cada um dura um tempo diferente, para a soma nunca se repetir à mostra. Puro. */

export const TEXTURE_RATE = 32000;
export const TEXTURE_IDS = ['white', 'brown', 'spatter', 'slosh', 'bubbles', 'crackle', 'crickets', 'cloth'] as const;
export type TextureId = (typeof TEXTURE_IDS)[number];
/** Duração de cada laço, em segundos. */
export const TEXTURE_TIME: Readonly<Record<TextureId, number>> = { white: 5.3, brown: 8.9, spatter: 6.1, slosh: 7.9, bubbles: 4.7, crackle: 3.7, crickets: 7.3, cloth: 6.7 };

/** Sorteio com semente: todo aparelho gera os mesmos ruídos. */
function lottery(seed: number): () => number {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

/** Espalha `count` sons curtos pelo laço. O que passa do fim continua no começo: não há emenda. */
function scatter(out: Float32Array, random: () => number, count: number, grain: (add: (i: number, value: number) => void) => void): void {
  for (let n = 0; n < count; n++) {
    const from = Math.floor(((n + random()) / count) * out.length);
    grain((i, value) => void (out[(from + i) % out.length] += value));
  }
}

/** Um respingo ou um tapa de água: um sopro curto de ruído abafado. Sem nota nenhuma: pingo com tom soa a computador. */
const puff = (random: () => number, [dull, clear]: readonly [number, number], [brief, long]: readonly [number, number]) => (add: (i: number, value: number) => void): void => {
  const length = Math.floor((brief + (long - brief) * random()) * TEXTURE_RATE);
  const pass = dull + (clear - dull) * random();
  const level = (0.15 + 0.85 * random() ** 2) / Math.sqrt(pass);
  let value = 0;
  for (let i = 0; i < length; i++) {
    const k = i / length;
    value += (random() * 2 - 1 - value) * pass;
    add(i, value * level * Math.min(1, k * 6) * (1 - k) ** 2);
  }
};

/** Um tremular do pano: umas poucas dobras que batem no ar, cada vez mais juntas ou mais soltas, e nunca no mesmo compasso. */
const flutter = (random: () => number) => (add: (i: number, value: number) => void): void => {
  let at = 0;
  for (let n = 2 + Math.floor(random() * 6); n > 0; n--) {
    const from = Math.floor(at * TEXTURE_RATE);
    const level = 0.3 + 0.7 * random();
    puff(random, [0.02, 0.07], [0.05, 0.19])((i, value) => add(from + i, value * level));
    at += 0.05 + 0.2 * random() ** 1.5;
  }
};

/** Uma bolha: um tom grave que sobe pouco e se apaga. */
const blip = (random: () => number, [low, high]: readonly [number, number], [brief, long]: readonly [number, number]) => (add: (i: number, value: number) => void): void => {
  const length = Math.floor((brief + (long - brief) * random()) * TEXTURE_RATE);
  const from = low * (high / low) ** random();
  const level = 0.2 + 0.8 * random() ** 2;
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const k = i / length;
    phase += (2 * Math.PI * from * (1 + 0.3 * k * k)) / TEXTURE_RATE;
    add(i, Math.sin(phase) * level * Math.min(1, k * 12) * (1 - k) ** 3);
  }
};

const MAKERS: Readonly<Record<TextureId, (out: Float32Array, random: () => number) => void>> = {
  white: (out, random) => void out.forEach((_, i) => (out[i] = random() * 2 - 1)),
  brown: (out, random) => {
    // O começo é misturado ao que viria depois do fim, para o laço fechar.
    const blend = TEXTURE_RATE / 2;
    let value = 0;
    for (let i = -TEXTURE_RATE; i < out.length + blend; i++) {
      value = value * 0.985 + (random() * 2 - 1) * 0.1;
      if (i >= out.length) {
        const k = (i - out.length) / blend;
        out[i - out.length] = out[i - out.length] * Math.sqrt(k) + value * Math.sqrt(1 - k);
      } else if (i >= 0) out[i] = value;
    }
  },
  spatter: (out, random) => scatter(out, random, 5200, (add) => puff(random, [0.25, 0.8], [0.002, 0.012])(add)),
  slosh: (out, random) => scatter(out, random, 60, (add) => puff(random, [0.04, 0.14], [0.12, 0.42])(add)),
  bubbles: (out, random) => scatter(out, random, 75, (add) => blip(random, [130, 480], [0.06, 0.16])(add)),
  crackle: (out, random) => scatter(out, random, 190, (add) => {
    const [level, fall] = [0.15 + 0.85 * random() ** 3, 20 + 90 * random()];
    for (let i = 0; i < fall * 6; i++) add(i, (random() * 2 - 1) * level * Math.exp(-i / fall));
  }),
  cloth: (out, random) => scatter(out, random, 11, (add) => flutter(random)(add)),
  crickets: (out, random) => {
    // Três grilos, cada um com o seu tom e o seu compasso.
    for (const [tone, beat, level] of [[4300, 0.61, 1], [4750, 0.73, 0.6], [3900, 0.913, 0.45]]) {
      const count = Math.round(TEXTURE_TIME.crickets / beat);
      scatter(out, () => 0.1 + 0.05 * random(), count, (add) => {
        for (let pulse = 0; pulse < 3; pulse++) for (let i = 0; i < 900; i++) add(pulse * 1700 + i, Math.sin((2 * Math.PI * tone * i) / TEXTURE_RATE) * Math.sin((Math.PI * i) / 900) ** 2 * level);
      });
    }
  },
};

/** As amostras de um ruído, de -1 a 1. Ruído contínuo tem volume médio de 0,25; os de grãos, pico de 0,9. */
export function makeTexture(id: TextureId): Float32Array {
  const out = new Float32Array(Math.round(TEXTURE_TIME[id] * TEXTURE_RATE));
  MAKERS[id](out, lottery(TEXTURE_IDS.indexOf(id) * 7919 + 17));
  let [peak, sum] = [0, 0];
  for (const v of out) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const scale = id === 'white' || id === 'brown' ? Math.min(0.25 / Math.sqrt(sum / out.length), 1 / peak) : 0.9 / peak;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}

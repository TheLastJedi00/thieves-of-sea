import { organicField, type Field, type PixelArt, type Rng } from './pixel-art';

/** Níveis de altura das marolas: poucos, para as manchas terem borda nítida em pixels. */
const RIPPLE_LEVELS = 7;

/**
 * Troca cada valor pela sua posição na ordem, em [0, 1]: a distribuição fica uniforme, então
 * um limiar `t` cobre exatamente a fração `t` dos pixels.
 */
export function rankNormalize(values: Float32Array): Float32Array {
  const order = Array.from(values.keys()).sort((a, b) => values[a] - values[b] || a - b);
  const out = new Float32Array(values.length);
  order.forEach((pixel, rank) => (out[pixel] = rank / (values.length - 1)));
  return out;
}

const paintHeights = (art: PixelArt, height: Field): Float32Array => {
  const values = new Float32Array(art.size * art.size);
  for (let y = 0; y < art.size; y++) for (let x = 0; x < art.size; x++) values[art.index(x, y)] = height(x, y);
  return values;
};

/** Distorce um campo por outros dois: quebra a grade do ruído em línguas e curvas. */
const warp = (field: Field, dx: Field, dy: Field, amount: number): Field => (x, y) => field(x + dx(x, y) * amount, y + dy(x, y) * amount);

/**
 * Marolas: soma de ondinhas que fecham um número inteiro de ciclos na camada (repete sem
 * emenda), com crista estreita e vale largo, em patamares. A altura vira o normal map e o tom
 * da água; não há cor aqui, porque ela depende do estado do mar.
 */
export function drawRipples(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const waves = Array.from({ length: 22 }, () => {
    // Cristas mais ou menos ao longo de u, de 0,3 a 1,3 m de comprimento de onda a 64 px/m.
    const cycles = rng.range(3, 13);
    const angle = Math.PI / 2 + rng.range(-0.95, 0.95);
    return {
      u: Math.round(cycles * Math.cos(angle)),
      v: Math.max(1, Math.round(cycles * Math.sin(angle))),
      phase: rng.range(0, Math.PI * 2),
      amplitude: 1 / Math.sqrt(cycles),
    };
  });
  const [dx, dy] = [organicField(rng, size, 42, 42), organicField(rng, size, 42, 42)];
  const surface = warp(
    (x, y) => waves.reduce((sum, w) => sum + w.amplitude * Math.sin(((w.u * x + w.v * y) / size) * Math.PI * 2 + w.phase), 0),
    dx,
    dy,
    4,
  );
  const ranks = rankNormalize(paintHeights(art, surface));
  for (let i = 0; i < ranks.length; i++) {
    const crested = ranks[i] ** 1.5;
    art.height[i] = Math.min(Math.floor(crested * RIPPLE_LEVELS), RIPPLE_LEVELS - 1) / (RIPPLE_LEVELS - 1);
  }
}

/** Distância às paredes de um Voronoi periódico de `cells` × `cells` células: 0 na parede. */
function cellWalls(rng: Rng, size: number, cells: number): Field {
  const points = Array.from({ length: cells * cells }, () => [rng.range(0.1, 0.9), rng.range(0.1, 0.9)]);
  return (x, y) => {
    const [px, py] = [(x / size) * cells, (y / size) * cells];
    const [cx, cy] = [Math.floor(px), Math.floor(py)];
    let [first, second] = [Infinity, Infinity];
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const [ox, oy] = points[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
        const distance = Math.hypot(i + ox - px, j + oy - py);
        if (distance < first) [first, second] = [distance, first];
        else if (distance < second) second = distance;
      }
    }
    return second - first;
  };
}

/**
 * Água revolvida da esteira: riscos curtos e tortos, uns atravessados nos outros. A altura também é um limiar: com pouca
 * espuma, só as lascas das cristas; com muita, manchas.
 */
export function drawWake(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const [dx, dy] = [organicField(rng, size, 20, 20), organicField(rng, size, 20, 20)];
  const long = warp(organicField(rng, size, 32, 9), dx, dy, 9);
  const cross = warp(organicField(rng, size, 10, 26), dy, dx, 7);
  const fleck = organicField(rng, size, 5, 5);
  art.height.set(rankNormalize(paintHeights(art, (x, y) => 0.6 * long(x, y) + 0.45 * cross(x, y) + 0.3 * fleck(x, y))));
}

/**
 * Espuma: renda de paredes de bolha, grandes e pequenas, mais cheia em algumas manchas. A
 * altura é o **limiar** com que cada pixel aparece: com pouca espuma, só os cordões; com
 * muita, os vãos se fecham.
 */
export function drawFoam(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const [dx, dy] = [organicField(rng, size, 23, 23), organicField(rng, size, 23, 23)];
  const large = warp(cellWalls(rng, size, 7), dx, dy, 7);
  const small = warp(cellWalls(rng, size, 17), dy, dx, 4);
  const patch = warp(organicField(rng, size, 64, 51), dx, dy, 12);
  const raw = paintHeights(art, (x, y) => 0.45 * patch(x, y) - 1.3 * Math.min(large(x, y), 0.55) - 0.7 * Math.min(small(x, y), 0.5));
  art.height.set(rankNormalize(raw));
}

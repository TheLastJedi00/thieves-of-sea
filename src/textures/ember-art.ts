import { drawBlade, drawClump, Sprite, tint } from './foliage-art';
import { scatter } from './ground-art';
import { PALETTE, VOID } from './palette';
import { mixRGB, organicField, shiftRGB, type Material, type PixelArt, type Rect, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/** Desenhos do Mar das Brasas: os solos vulcânicos, aqui, e os recortes de `scorched`, abaixo. */

/** Colunas de basalto na camada: 0,5 m cada, em média. */
const COLUMNS = 4;

/**
 * Basalto: colunas de 0,5 m a prumo, de três faces, partidas em tambores de alturas irregulares, com frestas
 * fundas, poros e quinas lascadas.
 */
export function drawBasalt(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { basalt } = PALETTE;
  const rough = organicField(rng, size, 5, 8);
  const grain = organicField(rng, size, 3, 3);
  const worn = organicField(rng, size, 10, 14);
  const pitch = size / COLUMNS;
  // A divisa entre duas colunas é uma linha só, em trechos retos: não sobra vão entre elas.
  const seams = Array.from({ length: COLUMNS }, (_, c) => {
    const knots = Array.from({ length: 6 }, () => rng.range(-4.5, 4.5));
    return (y: number): number => {
      const at = (y / size) * knots.length;
      const k = Math.floor(at);
      return c * pitch + knots[k] + (knots[(k + 1) % knots.length] - knots[k]) * (at - k);
    };
  });
  const columns = Array.from({ length: COLUMNS }, () => {
    // Quinas entre as três faces, e as quebras, que sobem e descem em cada face.
    const corners = [rng.range(0.22, 0.38), rng.range(0.62, 0.78)];
    const count = 3 + rng.int(2);
    const turn = rng.range(0, size);
    const drums = Array.from({ length: count }, (_, n) => ({
      y: turn + ((n + rng.range(-0.28, 0.28)) * size) / count,
      bends: [rng.range(-6, 6), 0, 0, rng.range(-6, 6)],
      tone: rng.range(-0.13, 0.13),
      lift: rng.range(-0.08, 0.12),
    }));
    return { corners, drums };
  });
  const wrap = (v: number): number => ((v % size) + size) % size;

  for (let y = 0; y < size; y++) {
    for (let c = 0; c < COLUMNS; c++) {
      const { corners, drums } = columns[c];
      const from = Math.round(seams[c](y));
      const to = Math.round(seams[(c + 1) % COLUMNS](y)) + (c === COLUMNS - 1 ? size : 0);
      for (let x = from; x < to; x++) {
        const width = to - from;
        const t = (x - from + 0.5) / width;
        const face = t < corners[0] ? 0 : t < corners[1] ? 1 : 2;
        const [f0, f1] = [[0, ...corners][face], [...corners, 1][face]];
        const along = (t - f0) / (f1 - f0);
        // Tambor em que o ponto está e distância à quebra de baixo e à de cima.
        let [below, above, drum] = [Infinity, Infinity, drums[0]];
        for (const one of drums) {
          const edge = one.y + one.bends[face] * (1 - along) + one.bends[face + 1] * along;
          const up = wrap(y - Math.round(edge));
          if (up < below) [below, drum] = [up, one];
          above = Math.min(above, size - up);
        }
        const chipped = worn(x, y);
        let level = [0.3, 0.04, -0.32][face] + drum.tone + rough(x, y) * 0.2 + grain(x, y) * 0.16;
        let height = [0.35 + 0.35 * along, 0.72, 0.7 - 0.35 * along][face] + drum.lift + rough(x, y) * 0.08 + grain(x, y) * 0.05;
        const corner = Math.min(Math.abs(t - corners[0]), Math.abs(t - corners[1])) * width;
        const side = Math.min(x - from, to - 1 - x);
        if (corner < 0.6 && chipped > -0.3) level += 0.38;
        // Quina quebrada: uma lasca clara onde a quebra encontra a quina ou a beira da coluna.
        const chip = Math.min(corner, side) * 0.8 + Math.min(above, below);
        if (chip < 4.5 && chipped > 0.05) [level, height] = [level + 0.42, height - 0.12];
        if (x === from) [level, height] = [-0.92, 0];
        else if (below === 0) [level, height] = [-0.85, 0.08];
        else if (side === 0 || x === from + 1) [level, height] = [level - 0.45, 0.25];
        else if (above === 1) [level, height] = [level + (chipped > -0.4 ? 0.42 : 0.1), height + 0.08];
        else if (below === 1) level -= 0.28;
        art.pixel(x, y, { color: shiftRGB(basalt.base, quantize(level), basalt), height });
      }
    }
  }
  // Poros de gás, de 1 a 2 px, com a beira de baixo clara.
  scatter(rng, size, 10, (x, y) => {
    if (worn(y, x) < 0) return;
    const [px, py, w] = [Math.floor(x), Math.floor(y), 1 + rng.int(2)];
    art.shift(px, py - 1, w, 1, 0.2, basalt);
    art.shift(px, py, w, 1, -0.7, basalt);
    art.raise(px, py, w, 1, -0.3);
  });
}

/** Línguas de lava na camada: colunas e quantas em cada uma. */
const FLOWS = { across: 3, along: 3 } as const;

/**
 * Lava em corda: línguas que escorreram para v menor, umas sobre as outras, com pregas de 6 a 10 px paralelas à
 * ponta e fendas de 2 a 3 px em volta. O brilho fica nas fendas e no fundo das pregas: a crosta é escura.
 */
export function drawLavaFlow(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { lava } = PALETTE;
  const [wx, wy] = [organicField(rng, size, 24, 24), organicField(rng, size, 20, 14)];
  const crust = organicField(rng, size, 4, 3);
  const grain = organicField(rng, size, 2, 2);
  const heat = organicField(rng, size, 15, 13);
  const pitch = size / FLOWS.across;
  const tongues = Array.from({ length: FLOWS.across * FLOWS.along }, (_, i) => ({
    x: ((i % FLOWS.across) + 0.5 + rng.range(-0.14, 0.14)) * pitch,
    tip: ((Math.floor(i / FLOWS.across) + (i % 2) * 0.5 + rng.range(-0.25, 0.25)) * size) / FLOWS.along,
    half: rng.range(29, 34),
    arc: rng.range(12, 21),
    /** As que escorreram por último cobrem as outras. */
    age: rng.range(0, 45),
    fold: rng.range(6.6, 9.4),
    tone: rng.range(-0.08, 0.08),
  }));
  const near = (v: number): number => v - size * Math.round(v / size);
  const wrap = (v: number): number => ((v % size) + size) % size;

  // De quem é cada pixel e a que distância está da ponta, medida ao longo do arco dela.
  const owner = new Uint8Array(size * size);
  const reach = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [px, py] = [x + wx(x, y) * 3, y + wy(x, y) * 4];
      let best = Infinity;
      tongues.forEach(({ x: middle, tip, half, arc, age }, n) => {
        const u = near(px - middle) / half;
        if (Math.abs(u) > 1) return;
        const away = wrap(py - tip - arc * u * u);
        if (away + age >= best) return;
        best = away + age;
        owner[y * size + x] = n;
        reach[y * size + x] = away;
      });
    }
  }
  const at = (x: number, y: number): number => owner[wrap(y) * size + wrap(x)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = at(x, y);
      const { fold, tone } = tongues[n];
      const rope = reach[y * size + x] / fold;
      const f = rope - Math.floor(rope);
      const round = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
      // Fios torcidos em cada corda.
      const strand = Math.sin((x * 0.9 + f * 5 + Math.floor(rope) * 2) * 1.1);
      const wear = crust(x, y);
      let level = tone + (f - 0.36) * 0.8 * round + strand * 0.1 * round + wear * 0.22 + grain(x, y) * 0.12;
      let height = 0.2 + 0.65 * round + wear * 0.08;
      // Os fundos acendem em trechos, e não por inteiro.
      const lit = Math.max(0, Math.min(1, 0.5 + heat(x, y) * 1.1));
      const hollow = Math.min(f, 1 - f) * fold;
      let glow = 0;
      if (hollow < 0.8) [level, height, glow] = [-0.8, 0.12, 0.8 * lit];
      else if (hollow < 1.7) [level, glow] = [level - 0.2, 0.28 * lit];
      const edge = at(x + 1, y) !== n || at(x, y + 1) !== n;
      if (edge) [level, height, glow] = [-0.95, 0, 1];
      else if (at(x - 1, y) !== n || at(x, y - 1) !== n) [level, height, glow] = [-0.75, 0.06, 0.62];
      art.pixel(x, y, { color: shiftRGB(lava.base, quantize(level), lava), height });
      if (glow > 0) art.setGlow(x, y, glow);
    }
  }
}

/** Grão solto, claro e neutro: a tinta faz cinza, escória, enxofre e pedra-pomes. */
export function drawCinder(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { cinder } = PALETTE;
  const bend = organicField(rng, size, 30, 24);
  const patch = organicField(rng, size, 18, 14);
  const lumps = organicField(rng, size, 5, 4);
  const grain = organicField(rng, size, 2.5, 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Ondulação larga e fraca, de encosta que escorre.
      const slide = Math.sin(((6 * y - x) / size) * Math.PI * 2 + bend(x, y) * 3) * (0.5 + 0.5 * patch(x, y));
      const level = slide * 0.08 + lumps(x, y) * 0.16 + grain(x, y) * 0.3 - 0.04;
      art.pixel(x, y, { color: shiftRGB(cinder.base, quantize(level), cinder), height: 0.45 + slide * 0.12 + lumps(x, y) * 0.16 + grain(x, y) * 0.16 });
    }
  }
  // Pedriscos de 2 a 4 px: alto claro, sombra embaixo e à direita.
  scatter(rng, size, 9, (px, py) => {
    const [x, y] = [Math.floor(px), Math.floor(py)];
    const [w, h] = [2 + rng.int(3), 2 + rng.int(2)];
    const own = rng.range(-0.5, 0.2);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        // Quinas cortadas nas pedras maiores.
        if (w > 2 && h > 2 && (i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
        const light = (j === h - 1 ? 0.45 : 0) - (i === w - 1 ? 0.2 : 0) - (j === 0 ? 0.25 : 0);
        art.pixel(x + i, y + j, { color: shiftRGB(cinder.base, quantize(own + light), cinder), height: 0.85 + (j / h) * 0.12 });
      }
    }
    art.shift(x + 1, y - 1, w, 1, -0.5, cinder);
  });
}

// ---------------------------------------------------------------------------
// Atlas `scorched`: o pé embaixo, salvo indicação.
// ---------------------------------------------------------------------------

/** Capim seco: lâminas amareladas de ponta queimada. */
export function drawBurntTuft(art: PixelArt, rng: Rng, cut: Rect): void {
  const { dryGrass, charred } = PALETTE;
  const sprite = new Sprite(art, cut);
  const count = 22;
  for (let n = 0; n < count; n++) {
    const front = n / count;
    const x = cut.w * 0.5 + rng.range(-0.3, 0.3) * cut.w;
    const height = (cut.h - 2) * (1 - front * 0.5) * rng.range(0.66, 1);
    const bend = ((x - cut.w / 2) / cut.w) * 22 + rng.range(-5, 5);
    drawBlade(sprite, x, height, bend, 2, dryGrass, -0.25 + front * 0.36 + (n % 3) * 0.12);
    // A ponta de algumas ficou preta.
    if (n % 3 === 0) for (let k = height * 0.8; k < height; k++) sprite.dot(x + bend * (k / height) ** 2, k, tint(charred, 0.15), 0.7);
  }
}

/** Fronde rubra deitada, mais aberta e rala que a da mata. */
export function drawRedFern(art: PixelArt, rng: Rng, cut: Rect): void {
  const { redFern, charred } = PALETTE;
  const sprite = new Sprite(art, cut);
  const middle = cut.h / 2;
  for (let x = 2; x < cut.w - 2; x += 3) {
    const t = x / cut.w;
    const length = (middle - 0.5) * Math.min(1, 0.55 + t * 3) * (1 - t * 0.8);
    for (const side of [1, -1]) {
      const own = rng.range(-0.12, 0.12) + side * 0.14;
      sprite.line(x, middle + side * 0.5, x + length * 0.5, middle + side * length, 2, (k) => ({ color: tint(redFern, own - 0.35 + k * 0.6), height: 0.8 - k * 0.3 }));
    }
  }
  sprite.line(0, middle - 0.5, cut.w - 2, middle - 0.5, 1, (t) => ({ color: tint(charred, 0.7 - t * 0.4), height: 1 }));
}

/** Urze-de-brasa: ramos escuros que sobem, com espigas de flor vermelha. */
export function drawHeather(art: PixelArt, rng: Rng, cut: Rect): void {
  const { scrub, heather } = PALETTE;
  const sprite = new Sprite(art, cut);
  drawClump(sprite, rng, { cx: cut.w / 2, cy: cut.h * 0.26, rx: cut.w / 2 - 4, ry: cut.h * 0.3, count: 60, length: 5, ramps: [scrub] });
  const count = 15;
  for (let n = 0; n < count; n++) {
    // De trás para a frente: as da frente, mais baixas e claras.
    const front = n / count;
    const x = 2 + ((n * 4 + 2) % count) * ((cut.w - 5) / (count - 1)) + rng.range(-0.8, 0.8);
    const off = (x - cut.w / 2) / (cut.w / 2);
    const top = (cut.h - 2) * (1 - off * off * 0.36) * (1 - front * 0.4) * rng.range(0.88, 1);
    const foot = cut.w / 2 + off * 6;
    sprite.line(foot, 0, x, top - 7, 1, () => ({ color: tint(scrub, -0.45), height: 0.4 }));
    for (let k = 0; k < 8; k++) {
      const y = top - k;
      // Sinos alternados dos dois lados da haste.
      const wide = k < 2 ? 0 : 1;
      for (let dx = -wide; dx <= wide; dx++) {
        if (wide && dx !== 0 && (k + dx) % 2 === 0) continue;
        sprite.dot(x + dx, y, tint(heather, -0.35 + front * 0.45 + (k < 3 ? 0.3 : 0) - dx * 0.14 - k * 0.035), 0.9 - Math.abs(dx) * 0.2);
      }
    }
  }
}

/** Suculenta em roseta: folhas grossas, com a ponta avermelhada. */
export function drawSucculent(art: PixelArt, rng: Rng, cut: Rect): void {
  const { succulent, heather } = PALETTE;
  const sprite = new Sprite(art, cut);
  const [cx, foot] = [cut.w / 2, 1];
  // Leque de trás, mais alto e escuro, e o da frente por cima.
  for (const [reach, count, own] of [[27, 7, -0.35], [22, 8, -0.05], [15, 5, 0.18]] as const) {
    for (let n = 0; n < count; n++) {
      const angle = Math.PI * (0.06 + (0.88 * (n + 0.5)) / count) + rng.range(-0.05, 0.05);
      const length = reach * (0.62 + 0.38 * Math.sin(angle)) * rng.range(0.92, 1.04);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let y = 0; y < cut.h; y++) {
        for (let x = 0; x < cut.w; x++) {
          const [dx, dy] = [x + 0.5 - cx, y + 0.5 - foot];
          const t = (dx * c + dy * s) / length;
          const across = -dx * s + dy * c;
          const half = 3.1 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) ** 0.6;
          if (t < 0 || t > 1 || Math.abs(across) > half) continue;
          const lit = across * (c >= 0 ? 1 : -1);
          const rim = half - Math.abs(across) < 0.9;
          const level = own + lit * 0.12 + t * 0.2 - (rim && lit < 0 ? 0.35 : 0) + (rim && lit > 0 ? 0.2 : 0);
          sprite.dot(x, y, t > 0.86 ? tint(heather, level + 0.1) : tint(succulent, level), 0.85 - Math.abs(across) * 0.12);
        }
      }
    }
  }
}

/** Casca queimada: placas de carvão rachadas em quadrados, com cinza nas quinas. Repete em u e em v. */
export function drawCharredBark(art: PixelArt, rng: Rng, cut: Rect): void {
  const { charred } = PALETTE;
  const phases = [rng.range(0, 6), rng.range(0, 6)];
  const rough = organicField(rng, cut.h, 4, 4);
  new Sprite(art, cut).fill((x, y) => {
    const turn = (y / cut.h) * Math.PI * 2;
    const column = (x + 1.2 * Math.sin(turn + phases[0]) + 16) % 16;
    const plate = Math.floor(column / 5.34);
    const inner = column - plate * 5.34;
    // Rachas de través, desencontradas entre as três fiadas.
    const row = (y + [0, 5, 2][plate] + Math.round(Math.sin(inner * 0.9 + phases[1]) * 0.8) + 32) % 8;
    if (inner < 1 || row === 0) return { color: tint(charred, -0.85), height: 0.1 };
    const chip = rough(x * 2, y);
    return { color: tint(charred, (inner < 2.1 ? 0.45 : 0) + (row === 7 ? 0.35 : row === 1 ? -0.3 : 0) - (inner > 4.4 ? 0.25 : 0) + chip * 0.35), height: 0.65 + chip * 0.15 };
  });
}

/** Topo do tronco partido: anéis de madeira, com a beira de carvão. */
export function drawCharredEnd(art: PixelArt, rng: Rng, cut: Rect): void {
  const { charred, bark } = PALETTE;
  const wobble = organicField(rng, art.size, 5, 5);
  new Sprite(art, cut).fill((x, y) => {
    const [dx, dy] = [x - 7.5, y - 7.5];
    const away = Math.hypot(dx, dy) + wobble(x, y) * 1.2;
    const split = Math.abs(dx * 0.4 - dy + wobble(y, x)) < 0.6 && dx > -2;
    if (split) return { color: tint(charred, -0.8), height: 0.1 };
    if (away > 5.4) return { color: tint(charred, wobble(x, y) * 0.4 + (dy > 0 ? 0.25 : -0.1)), height: 0.8 };
    return { color: tint(bark, (Math.floor(away) % 2 ? 0.2 : -0.35) + dy * 0.04), height: 0.4 + (Math.floor(away) % 2) * 0.2 };
  });
}

/** Lasca pontuda em pé, com a face clara à esquerda da aresta e a escura à direita. */
function drawShard(sprite: Sprite, x: number, foot: number, height: number, half: number, lean: number, ramp: Material, own: number, shine: number): void {
  for (let k = 0; k < height; k++) {
    const t = k / height;
    const width = half * (t < 0.62 ? 0.8 + t * 0.32 : Math.max(0, (1 - t) / 0.38));
    const middle = x + lean * k;
    const ridge = middle + width * 0.15;
    for (let px = Math.floor(middle - width); px <= middle + width; px++) {
      const side = px + 0.5 - ridge;
      const edge = Math.abs(side) < 0.6;
      const rim = px === Math.floor(middle - width);
      const level = edge ? shine : rim ? shine * 0.55 : side < 0 ? own + 0.18 + t * 0.15 : own - 0.4;
      sprite.dot(px, foot + k, tint(ramp, level), edge ? 1 : 0.75 - Math.abs(side) * 0.08);
    }
  }
}

/** Lâminas de obsidiana: vidro quase preto, com o fio aceso. */
export function drawObsidianBlades(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { obsidian } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (const [x, height, half, lean, own] of [[9, 38, 4.2, -0.1, -0.2], [23, 34, 4, 0.14, -0.25], [16, 47, 5.2, 0.03, 0], [5, 19, 3.2, -0.12, 0.05], [26, 21, 3.4, 0.1, 0.05], [12, 14, 3.4, -0.08, 0.15], [20, 12, 3, 0.1, 0.15]] as const) {
    drawShard(sprite, x, 0, height, half, lean, obsidian, own, 0.95);
    // Reflexo que atravessa a face: o que diz que é vidro.
    for (let k = 0; k < 5 && height > 18; k++) sprite.dot(x + lean * height * 0.45 - 3 + k * 0.6, height * 0.4 + k, tint(obsidian, 0.7), 0.8);
  }
}

/** Cristais de enxofre: agulhas curtas e amarelas sobre a crosta. */
export function drawSulfurCrystals(art: PixelArt, rng: Rng, cut: Rect): void {
  const { sulfur } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (let x = 1; x < cut.w - 1; x++) {
    const top = 3 + 3.4 * Math.sin((x / cut.w) * Math.PI) + rng.range(-0.8, 0.8);
    for (let y = 0; y < top; y++) sprite.dot(x, y, tint(sulfur, -0.55 + (y / top) * 0.5 + rng.range(-0.1, 0.1)), 0.4 + y * 0.05);
  }
  for (const [x, height, half, lean, own] of [[7, 19, 2.6, -0.3, -0.25], [25, 20, 2.6, 0.28, -0.25], [12, 26, 3, -0.12, -0.12], [20, 28, 3.2, 0.1, -0.05], [16, 21, 3, 0, 0.12], [4, 11, 2.2, -0.35, 0.1], [28, 12, 2.2, 0.3, 0.1], [10, 12, 2.4, -0.15, 0.2], [22, 11, 2.4, 0.2, 0.2]] as const)
    drawShard(sprite, x, 2, height, half, lean, sulfur, own, 0.85);
}

/** Boca de fumarola vista de cima: buraco preto, beira branca de sal e crosta amarela que se desfaz na borda. */
export function drawFumarole(art: PixelArt, rng: Rng, cut: Rect): void {
  const { sulfur, rust, cinder } = PALETTE;
  const sprite = new Sprite(art, cut);
  const rough = organicField(rng, art.size, 4, 4);
  const grain = organicField(rng, art.size, 2, 2);
  const lobes = [rng.range(0, 6), rng.range(0, 6)];
  for (let y = 0; y < cut.h; y++) {
    for (let x = 0; x < cut.w; x++) {
      const [dx, dy] = [x + 0.5 - cut.w / 2, y + 0.5 - cut.h / 2];
      const angle = Math.atan2(dy, dx);
      const edge = 14.6 + 1.1 * Math.sin(angle * 3 + lobes[0]) + 0.9 * Math.sin(angle * 7 + lobes[1]) + rough(x, y) * 1.6;
      const away = Math.hypot(dx, dy);
      if (away > edge) continue;
      const mouth = 4.4 + rough(y, x) * 1.3 + 0.8 * Math.sin(angle * 2 + lobes[1]);
      // Lado de cima da borda, claro; o de baixo, na sombra.
      const light = (dy / away) * 0.22 - (dx / away) * 0.1;
      const noise = rough(x, y) * 0.24 + grain(x, y) * 0.2;
      if (away < mouth - 1) sprite.dot(x, y, VOID, 0);
      else if (away < mouth) sprite.dot(x, y, tint(rust, -0.45), 0.2);
      else if (away < mouth + 2) sprite.dot(x, y, mixRGB(tint(cinder, 0.2 + noise), tint(sulfur, 0.7), 0.5), 1);
      else {
        const out = (away - mouth) / (edge - mouth);
        sprite.dot(x, y, tint(sulfur, 0.18 - out * 0.7 + light + noise), 0.85 - out * 0.5 + noise * 0.4);
      }
    }
  }
}

/** Árvore de costa inteira: tronco deitado pelo vento e copa em bandeira. */
export function drawWindTreeFar(art: PixelArt, rng: Rng, cut: Rect): void {
  const { bark, scrub } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (let k = 0; k <= 18; k += 0.5) {
    const t = k / 18;
    for (let n = 0; n < (t < 0.35 ? 4 : 3); n++) sprite.dot(6 + 9 * t ** 1.6 + n, k, tint(bark, n * 0.25 - 0.5), 0.5);
  }
  for (const [cx, cy, rx, ry] of [[13, 18, 7, 4], [23, 19, 7, 4], [18, 24, 11, 5]]) drawClump(sprite, rng, { cx, cy, rx, ry, count: 45, length: 5, ramps: [scrub] });
}

/** Couro do lagarto-marinho: escamas em fiadas, crista clara no dorso e barriga pálida. */
export function drawLizardSkin(art: PixelArt, rng: Rng, cut: Rect): void {
  const { lizard, redFern } = PALETTE;
  const patch = organicField(rng, art.size, 7, 5);
  new Sprite(art, cut).fill((x, y) => {
    if (y >= 14) return { color: tint(lizard, x % 3 === 0 ? -0.6 : y === 15 ? 0.75 : 0.35), height: x % 3 === 0 ? 0.3 : 1 };
    // Escamas em fiadas desencontradas, de 4 × 3 px, com a quina cortada.
    const [scale, row] = [(x + (Math.floor(y / 3) % 2) * 2) % 4, y % 3];
    const groove = row === 0 ? scale !== 2 : scale === 0 && row === 1;
    // Manchas rubras no flanco, como nos iguanas de mar.
    const ramp = patch(x, y) > 0.4 && y > 4 && y < 11 ? redFern : lizard;
    return { color: tint(ramp, (groove ? -0.32 : row === 2 ? 0.18 : 0.02) + (y < 4 ? 0.4 : y > 11 ? -0.3 : 0) + patch(y, x) * 0.15), height: groove ? 0.3 : 0.7 };
  });
}

/** Cabeça do lagarto de lado: focinho rombudo em u = 1, olho, boca e a crista de sal. */
export function drawLizardHead(art: PixelArt, rng: Rng, cut: Rect): void {
  const { lizard, cinder } = PALETTE;
  const rough = organicField(rng, art.size, 3, 3);
  new Sprite(art, cut).fill((x, y) => {
    if (x === 9 && (y === 9 || y === 10)) return { color: VOID, height: 0.6 };
    if ((x === 8 || x === 10) && y === 10) return { color: tint(PALETTE.beak, 0.2), height: 0.7 };
    if (y === 4 && x > 6) return { color: tint(lizard, -0.9), height: 0.2 };
    if (y > 12 && x > 5) return { color: tint(cinder, rough(x, y) * 0.3 - (x % 3 === 0 ? 0.6 : 0.1)), height: 0.95 };
    if (x === 14 && y === 7) return { color: tint(lizard, -0.9), height: 0.3 };
    return { color: tint(lizard, rough(x, y) * 0.35 + (y < 4 ? 0.45 : 0.05) + (y === 11 ? 0.3 : 0)), height: 0.6 + rough(x, y) * 0.2 };
  });
}

/** Asa do morcego: braço e dedos à mostra, pele fina entre eles e a borda de trás em arcos. */
export function drawBatWing(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { bat } = PALETTE;
  const sprite = new Sprite(art, cut);
  // O punho, de onde saem os dedos, e a ponta de cada um.
  const wrist = [11, 14] as const;
  const tips = [[31, 9], [23, 2], [13, 0], [1, 2]] as const;
  const front = (x: number): number => (x <= wrist[0] ? 12 + (2 * x) / wrist[0] : 14 - 5 * ((x - wrist[0]) / 20) ** 1.4);
  const back = (x: number): number => {
    // Entre duas pontas, a pele se recolhe em arco.
    const k = tips.findIndex(([tx], n) => n > 0 && x >= tx);
    if (k < 1) return 5;
    const [[x1, y1], [x0, y0]] = [tips[k - 1], tips[k]];
    const t = (x - x0) / (x1 - x0);
    return y0 + (y1 - y0) * t + 3.4 * Math.sin(Math.PI * t);
  };
  for (let x = 0; x < cut.w; x++) {
    for (let y = Math.ceil(back(x)); y <= front(x); y++) {
      const t = (y - back(x)) / Math.max(1, front(x) - back(x));
      sprite.dot(x, y, tint(bat, -0.35 + t * 0.35 + ((x + y) % 5 === 0 ? -0.12 : 0)), 0.45);
    }
  }
  const bone = (x0: number, y0: number, x1: number, y1: number, level: number): void => sprite.line(x0, y0, x1, y1, 1, (t) => ({ color: tint(bat, level - t * 0.25), height: 1 }));
  for (const [x, y] of tips.slice(1, 3)) bone(wrist[0], wrist[1] - 1, x, y + 1, 0.45);
  bone(0, 12, wrist[0], wrist[1], 0.7);
  bone(wrist[0], wrist[1], tips[0][0], tips[0][1], 0.6);
}

/** Corpo do morcego: pelo curto, peito mais claro, e a cara, com orelha e olho, em u alto. */
export function drawBatBody(art: PixelArt, rng: Rng, cut: Rect): void {
  const { bat } = PALETTE;
  const fur = organicField(rng, art.size, 2, 4);
  new Sprite(art, cut).fill((x, y) => {
    if (x === 13 && y === 9) return { color: VOID, height: 0.4 };
    if (x === 12 && y === 10) return { color: tint(bat, 0.9), height: 0.6 };
    if (x > 9 && x < 13 && y > 12) return { color: tint(bat, x === 11 ? 0.45 : -0.6), height: 0.8 };
    return { color: tint(bat, fur(x, y) * 0.4 + (y < 5 ? 0.4 : y > 11 ? -0.35 : 0) - (x === 15 ? 0.5 : 0)), height: 0.5 + fur(x, y) * 0.3 };
  });
}

/** Asa da fragata: estreita, de cotovelo quebrado e ponta fina, preta, com a faixa parda. */
export function drawFrigateWing(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { obsidian, bat } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (let x = 0; x < cut.w; x++) {
    const t = x / (cut.w - 1);
    // Sobe até o cotovelo e desce até a ponta.
    const top = t < 0.4 ? 11 + t * 10 : 15 - ((t - 0.4) / 0.6) ** 1.3 * 11;
    const chord = (t < 0.4 ? 8.5 - t * 3 : 7.3 * (1 - (t - 0.4) / 0.62)) + (x % 4 === 3 ? -1 : 0) + 1;
    for (let k = 0; k < chord; k++) {
      const quill = x % 4 === 3 && k > 1;
      const band = t < 0.62 && k > 1.5 && k < 4;
      sprite.dot(x, top - k, band ? tint(bat, 0.15 - (quill ? 0.4 : 0)) : tint(obsidian, (k < 1 ? 0.5 : 0.12) - (quill ? 0.5 : 0)), 0.85 - k * 0.05 - (quill ? 0.25 : 0));
    }
  }
}

/** Corpo da fragata: preto, com o papo vermelho e o olho perto de u = 1. */
export function drawFrigateBody(art: PixelArt, rng: Rng, cut: Rect): void {
  const { obsidian, heather } = PALETTE;
  const down = organicField(rng, art.size, 4, 2);
  new Sprite(art, cut).fill((x, y) => {
    if (x === 13 && y === 11) return { color: tint(PALETTE.plumage, 0.4), height: 0.6 };
    if (x > 8 && x < 14 && y < 7) return { color: tint(heather, (y - 3) * 0.14 - (x === 9 ? 0.35 : 0)), height: 0.9 };
    return { color: tint(obsidian, down(x, y) * 0.3 + (y > 10 ? 0.4 : 0.1)), height: 0.5 + down(x, y) * 0.2 };
  });
}

import { Sprite, drawBlade, tint } from './foliage-art';
import { blurred, scatter } from './ground-art';
import { PALETTE, VOID } from './palette';
import { mixRGB, organicField, shiftRGB, type PixelArt, type Rect, type RGB, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/** Superfícies do Mar dos Rochedos: paredão, laje, urze e o atlas de plantas e animais do norte. */

const { cragRock, moss, lichen, moorHeather: heather, heathGrass, pine, bark, kelp, cormorant, seal, beak } = PALETTE;

// ---------------------------------------------------------------------------
// Rochas e chão
// ---------------------------------------------------------------------------

/** Espessura das lâminas do paredão, de baixo para cima, em pixels: fecham os 2 m da camada. */
export const CLIFF_BEDS = [9, 14, 6, 18, 11, 7, 16, 12, 20, 8, 7] as const;

/** Pedaço de lâmina entre duas fendas. */
interface Block {
  readonly from: number;
  readonly to: number;
  readonly tone: number;
  /** Quanto avança para fora do paredão, de 0 a 1. */
  readonly out: number;
  /** Quanto a fenda da esquerda deita, em pixels por pixel de altura. */
  readonly slant: number;
  /** Fenda aberta da esquerda, em partes da altura da lâmina: poucas vão de uma junta à outra. */
  readonly open: readonly [number, number];
}

/** Corta a volta de `size` pixels em pedaços de largura desigual. */
function splitBed(rng: Rng, size: number): Block[] {
  const cuts = [rng.range(0, 24)];
  while (cuts[0] + size - cuts[cuts.length - 1] > 58) cuts.push(cuts[cuts.length - 1] + rng.range(18, 50));
  return cuts.map((from, i) => ({
    from,
    to: i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + size,
    tone: rng.range(-0.13, 0.13),
    out: rng.next(),
    slant: rng.range(-0.5, 0.5),
    open: rng.chance(0.3) ? [0, 1] : rng.chance(0.5) ? [0, rng.range(0.2, 0.7)] : [rng.range(0.3, 0.8), 1],
  }));
}

/**
 * Paredão em lâminas deitadas: as que avançam pegam sol na beira de cima e sombreiam a de baixo. É clara e
 * neutra, porque a tinta do vértice faz as camadas, o líquen, o musgo e a faixa molhada.
 */
export function drawCliffRock(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const beds = CLIFF_BEDS.map(() => splitBed(rng, size));
  const floors = CLIFF_BEDS.map((_, i) => CLIFF_BEDS.slice(0, i).reduce((sum, h) => sum + h, 0));
  const [sag, chip, grain] = [organicField(rng, size, 32, 21), organicField(rng, size, 6, 5), organicField(rng, size, 4, 2)];
  const [sheet, wear] = [organicField(rng, size, 24, 2.6), organicField(rng, size, 17, 9)];

  /** O pedaço da lâmina `bed` em x, com a distância à fenda da esquerda. */
  const blockAt = (bed: number, x: number, up: number): { block: Block; left: number } => {
    const row = beds[(bed + beds.length) % beds.length];
    for (const block of row) {
      const along = (((x - block.from - block.slant * up) % size) + size) % size;
      if (along < block.to - block.from) return { block, left: along };
    }
    return { block: row[0], left: size };
  };

  const levels = new Float32Array(size * size);
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (((y + sag(x, y) * 4.5 + chip(x, y) * 1.1) % size) + size) % size;
      let bed = floors.length - 1;
      while (floors[bed] > at) bed--;
      const up = at - floors[bed];
      const down = CLIFF_BEDS[bed] - up;
      const { block, left } = blockAt(bed, x + chip(y, x) * 1.6, up);
      const above = blockAt(bed + 1, x, 0).block;
      const below = blockAt(bed - 1, x, 0).block;

      const layered = sheet(x, y);
      let level = block.tone + grain(x, y) * 0.15 + layered * 0.2;
      let height = 0.3 + block.out * 0.42 + grain(x, y) * 0.08 + layered * 0.09;
      // Frestas finas dentro da lâmina, que somem e voltam.
      if (layered < -0.45 && wear(x, y) > -0.3) [level, height] = [level - 0.24, height - 0.1];
      // A lâmina de cima, se avança, faz sombra nesta.
      const cast = (above.out - block.out) * 6;
      if (down < cast) level -= 0.34 * (1 - (down / cast) * 0.6);
      // Beira de cima: clara onde a lâmina avança.
      if (down < 1.6 && above.out < block.out + 0.1) [level, height] = [level + 0.42, height + 0.05];
      // Junta de baixo, mais funda sob a lâmina que avança.
      if (up < 1.2) [level, height] = wear(x, y) > -0.45 || block.out > below.out ? [level - 0.55, 0.08] : [level - 0.16, height - 0.1];
      // Fendas a prumo, com a quina lascada.
      const lasca = Math.max(0, 3 - Math.min(up, down)) * 0.5;
      const share = up / CLIFF_BEDS[bed];
      const cracked = share >= block.open[0] && share <= block.open[1];
      if (cracked && left < 1.1 + lasca) [level, height] = [level - 0.52, 0.05];
      else if (cracked && left < 2.4 + lasca) level += 0.18;
      const i = art.index(x, y);
      levels[i] = level;
      heights[i] = height;
    }
  }
  // Sem faixa clara nem escura na camada: as grandes vêm da tinta.
  const tone = blurred(levels, size, 14);
  for (let i = 0; i < levels.length; i++) {
    art.pixel(i % size, Math.floor(i / size), { color: shiftRGB(cragRock.base, quantize(levels[i] - tone[i] * 0.8), cragRock), height: heights[i] });
  }
  // Líquen esparso e quase sem cor, para não brigar com a tinta.
  scatter(rng, size, 32, (x, y) => drawLichen(art, rng, x, y, rng.range(1.6, 3.4), 0.2));
}

/** Roseta de líquen: beira clara e miolo gasto. `strength` é quanto ela cobre a pedra. */
function drawLichen(art: PixelArt, rng: Rng, cx: number, cy: number, radius: number, strength: number): void {
  const [p1, p2] = [rng.range(0, 6), rng.range(0, 6)];
  const reach = Math.ceil(radius * 1.5);
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      const angle = Math.atan2(j, i);
      const t = Math.hypot(i, j) / (radius * (1 + 0.12 * Math.sin(angle * 3 + p1) + 0.14 * Math.sin(angle * 5 + p2)));
      if (t > 1) continue;
      const [x, y] = [Math.floor(cx) + i, Math.floor(cy) + j];
      const color = tint(lichen, t > 0.6 ? 0.45 : radius > 3 && t < 0.35 ? -0.15 : 0.1);
      art.pixel(x, y, { color: mixRGB(art.getColor(x, y), color, strength) });
      art.raise(x, y, 1, 1, 0.05);
    }
  }
}

/** Laje gasta pelo vento e pela chuva: placas grandes, frestas com musgo e rosetas de líquen. */
export function drawRockTop(art: PixelArt, rng: Rng): void {
  const { size } = art;
  // Uma placa por casa de uma grade de 3 × 3, fora do lugar: nenhuma vira lasca, que marcaria a repetição.
  const plates = Array.from({ length: 9 }, (_, i) => ({ x: (((i % 3) + rng.range(0.1, 0.9)) * size) / 3, y: ((Math.floor(i / 3) + rng.range(0.1, 0.9)) * size) / 3, tone: rng.range(-0.1, 0.1), lift: rng.range(0, 0.14), tilt: rng.range(0, Math.PI * 2) }));
  const [wx, wy] = [organicField(rng, size, 11, 11), organicField(rng, size, 11, 11)];
  const [fine, grain, pit] = [organicField(rng, size, 4, 4), organicField(rng, size, 3, 3), organicField(rng, size, 7, 6)];
  const [open, damp] = [organicField(rng, size, 21, 21), organicField(rng, size, 14, 14)];
  const near = (d: number): number => d - Math.round(d / size) * size;
  const levels = new Float32Array(size * size);
  const heights = new Float32Array(size * size);
  const mossy = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [px, py] = [x + wx(x, y) * 4 + fine(x, y), y + wy(x, y) * 4 + fine(y, x)];
      let [first, second] = [Infinity, Infinity];
      let plate = plates[0];
      for (const p of plates) {
        const d = Math.hypot(near(px - p.x), near(py - p.y));
        if (d < first) {
          second = first;
          first = d;
          plate = p;
        } else if (d < second) second = d;
      }
      const gap = second - first;
      const [dx, dy] = [near(px - plate.x), near(py - plate.y)];
      const slope = (dx * Math.cos(plate.tilt) + dy * Math.sin(plate.tilt)) / size;
      const worn = grain(x, y) * 0.16 + pit(x, y) * 0.16;
      let level = plate.tone + slope * 0.4 + worn;
      let height = 0.6 + plate.lift + worn * 0.6 + slope * 0.3;
      // A fresta abre e fecha: contorno inteiro viraria calçamento.
      const width = 0.6 + open(x, y) * 2.4;
      const i = art.index(x, y);
      if (gap < width) {
        [level, height] = [-0.55, 0.12];
        if (damp(x, y) > -0.35) mossy[i] = 1;
      } else if (gap < width + 1.6 && width > 0.4) level += dy - dx < 0 ? 0.24 : -0.16;
      // O musgo sai da fresta e avança pela pedra úmida.
      if (width > 1 && gap < width + damp(x, y) * 3 + fine(y, x) * 1.5) mossy[i] = 1;
      if (pit(x, y) < -0.62) [level, height] = [level - 0.22, height - 0.12];
      levels[i] = level;
      heights[i] = height;
    }
  }
  const tone = blurred(levels, size, 14);
  for (let i = 0; i < levels.length; i++) {
    const [x, y] = [i % size, Math.floor(i / size)];
    const level = levels[i] - tone[i] * 0.8;
    const color = mossy[i] ? mixRGB(tint(moss, level * 0.6 + 0.15 + fine(x, y) * 0.45), cragRock.base, 0.22) : shiftRGB(cragRock.base, quantize(level), cragRock);
    art.pixel(x, y, { color, height: mossy[i] ? Math.max(0.35, heights[i]) + fine(x, y) * 0.1 : heights[i] });
  }
  scatter(rng, size, 18, (x, y) => drawLichen(art, rng, x, y, rng.range(1.2, 3.8), rng.range(0.15, 0.42)));
}

/** Topo das ilhas: capim curto e ralo, com moitas de urze em flor. */
export function drawHeath(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const [under, tone, lean] = [organicField(rng, size, 5, 5), organicField(rng, size, 11, 11), organicField(rng, size, 16, 16)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) art.pixel(x, y, { color: tint(heathGrass, -0.42 + under(x, y) * 0.25), height: 0.1 });
  scatter(rng, size, 3.4, (x, y) => {
    const angle = Math.PI / 2 + lean(x, y) * 1.3 + rng.range(-0.9, 0.9);
    const length = 3 + rng.int(4);
    const own = tone(x, y) * 0.18 + rng.range(-0.18, 0.18);
    for (let k = 0; k < length; k++) {
      const t = k / (length - 1);
      art.pixel(Math.floor(x + Math.cos(angle) * k), Math.floor(y + Math.sin(angle) * k), { color: tint(heathGrass, own - 0.25 + t * 0.62), height: 0.2 + t * 0.35 });
    }
  });
  // Moitas: folhagem escura embaixo e os raminhos floridos por cima.
  scatter(rng, size, 16, (cx, cy) => {
    const radius = rng.range(4, 9);
    const bloom = rng.range(-0.15, 0.2);
    const sprigs = Math.round(radius * radius * 0.85);
    for (let n = 0; n < sprigs; n++) {
      const angle = rng.range(0, Math.PI * 2);
      const far = Math.sqrt(rng.next()) * radius;
      const [x, y] = [Math.floor(cx + Math.cos(angle) * far), Math.floor(cy + Math.sin(angle) * far * 0.85)];
      const front = n / sprigs;
      art.pixel(x, y - 1, { color: tint(heather, -0.8), height: 0.45 });
      art.pixel(x + 1, y, { color: tint(moss, -0.25 + front * 0.2), height: 0.6 });
      art.pixel(x, y, { color: tint(heather, bloom - 0.3 + front * 0.45), height: 0.7 + front * 0.2 });
      if (rng.chance(0.6)) art.pixel(x, y + 1, { color: tint(heather, bloom + 0.1 + front * 0.5), height: 0.95 });
    }
  });
}

// ---------------------------------------------------------------------------
// Atlas do norte: plantas
// ---------------------------------------------------------------------------

/** Tufo de agulhas: um leque de riscos curtos em volta de `angle`, escuro no pé e claro na ponta. */
function drawNeedles(sprite: Sprite, rng: Rng, x: number, y: number, angle: number, o: { length: number; count: number; spread: number; level: number; height: number }): void {
  for (let n = 0; n < o.count; n++) {
    const a = angle + ((n + 0.5) / o.count - 0.5) * o.spread + rng.range(-0.12, 0.12);
    const length = o.length * rng.range(0.75, 1.1);
    sprite.line(x, y, x + Math.cos(a) * length, y + Math.sin(a) * length, 1, (t) => ({ color: tint(pine, o.level - 0.3 + t * 0.5 + Math.sin(a) * 0.12), height: o.height + t * 0.15 }));
  }
}

/** Ramo de pinheiro deitado: o pé em u = 0, a haste no meio e os raminhos abertos para a ponta. */
export function drawPineBranch(art: PixelArt, rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  const middle = cut.h / 2;
  const twigs: { x: number; side: number; reach: number }[] = [];
  for (let x = 5; x < cut.w - 10; x += 5) {
    const t = x / cut.w;
    for (const side of [1, -1]) twigs.push({ x: x + (side > 0 ? 0 : 2), side, reach: (middle - 4) * Math.min(1, 0.55 + t * 2) * (1 - t ** 2 * 0.75) * rng.range(0.85, 1.05) });
  }
  for (const { x, side, reach } of twigs) {
    const own = side * 0.1 + rng.range(-0.1, 0.1);
    for (let k = 0; k <= reach; k += 2.6) {
      const t = k / reach;
      drawNeedles(sprite, rng, x + k * 0.75, middle + side * k, side * (0.92 - t * 0.2), { length: 5, count: 5, spread: 2.5, level: own - 0.3 + t * 0.55, height: 0.35 + t * 0.3 });
    }
    sprite.line(x, middle, x + reach * 0.35, middle + side * reach * 0.5, 1, () => ({ color: tint(bark, -0.6), height: 0.8 }));
  }
  for (const y of [-2, 0, 2]) drawNeedles(sprite, rng, cut.w - 9, middle + y, y * 0.2, { length: 7, count: 5, spread: 1.6, level: 0.25, height: 0.6 });
  sprite.line(0, middle - 0.5, cut.w - 8, middle - 0.5, 2, (t) => ({ color: tint(bark, 0.05 - t * 0.4), height: 1 }));
}

/** Almofada de agulhas, achatada pelo vento: as de trás escuras, as do alto claras. */
function drawPad(sprite: Sprite, rng: Rng, o: { cx: number; cy: number; rx: number; ry: number; count: number; length: number }): void {
  for (let n = 0; n < o.count; n++) {
    const front = n / o.count;
    const angle = rng.range(0, Math.PI * 2);
    const far = Math.sqrt(rng.next()) * (1 - front * 0.15);
    const [x, y] = [Math.cos(angle) * far, Math.sin(angle) * far];
    drawNeedles(sprite, rng, o.cx + x * o.rx, o.cy + y * o.ry, Math.PI / 2 - x * 0.9, {
      length: o.length,
      count: 5,
      spread: 1.9,
      level: -0.55 + front * 0.5 + y * 0.42 + rng.range(-0.1, 0.1),
      height: 0.2 + front * 0.55,
    });
  }
}

/** Tufo da copa do pinheiro: vários, em andares, fazem a árvore. */
export function drawPineCrown(art: PixelArt, rng: Rng, cut: Rect): void {
  drawPad(new Sprite(art, cut), rng, { cx: cut.w / 2, cy: cut.h * 0.4, rx: cut.w / 2 - 5, ry: cut.h * 0.36, count: 150, length: 6 });
}

/** Pinheiro inteiro, para o cartão de longe: tronco torto e andares levados pelo vento, para u alto. */
export function drawPineFar(art: PixelArt, rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  const trunk = (y: number): number => 13 + 13 * (y / cut.h) ** 1.4;
  for (let y = 0; y < cut.h - 9; y++) for (let n = 0; n < 4; n++) sprite.dot(trunk(y) + n, y, tint(bark, n * 0.2 - 0.45), 0.5);
  for (const [cx, cy, rx, ry] of [[12, 17, 7, 2.5], [31, 20, 12, 3], [19, 27, 9, 3], [34, 31, 9, 3], [27, 38, 11, 4]]) {
    drawPad(sprite, rng, { cx, cy, rx, ry, count: 44, length: 4.5 });
  }
}

/** Casca de pinheiro em placas compridas, parda e cinza. Repete em u e em v. */
export function drawPineBark(art: PixelArt, rng: Rng, cut: Rect): void {
  const rough = organicField(rng, cut.h, 3, 4);
  // Duas colunas de placas de 8 × 16 px, desencontradas.
  const tones = Array.from({ length: 4 }, () => rng.range(-0.12, 0.2));
  new Sprite(art, cut).fill((x, y) => {
    const column = Math.floor(x / 8);
    const v = (y + column * 7 + Math.round(1.2 * Math.sin((x / cut.w) * Math.PI * 4))) % cut.h;
    const edge = Math.min(x % 8, v % 16) - (rough(x * 2, y) > 0.5 ? 1 : 0);
    if (edge < 1) return { color: tint(bark, -0.75), height: 0.1 };
    const own = tones[column * 2 + Math.floor(v / 16)];
    return { color: mixRGB(tint(bark, own + rough(x * 2, y) * 0.3 + (v % 16 > 13 ? 0.25 : 0)), cragRock.base, 0.15), height: 0.65 + rough(x * 2, y) * 0.2 };
  });
}

/** Moita de urze: hastes finas e, na metade de cima, espigas de flor. O pé fica embaixo. */
export function drawHeather(art: PixelArt, rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  const count = 46;
  for (let n = 0; n < count; n++) {
    const front = n / count;
    // Ângulo áureo: as hastes cobrem a cúpula por igual.
    const side = ((n * 0.618) % 1) * 2 - 1;
    const top = (cut.h - 3) * (1 - front * 0.5) * Math.sqrt(1 - side * side * 0.6) * rng.range(0.85, 1);
    const [foot, lean] = [cut.w / 2 + side * 8, side * 6 + rng.range(-1, 1)];
    const own = -0.35 + front * 0.4 + rng.range(-0.12, 0.12);
    for (let k = 0; k < top; k++) {
      const t = k / top;
      const x = foot + lean * t ** 1.5;
      const flower = t > 0.5 + rng.range(-0.08, 0.08);
      for (let w = 0; w < (t < 0.88 ? 2 : 1); w++) {
        if (flower) sprite.dot(x + w, k, tint(heather, own - 0.15 + t * 0.55 + rng.range(-0.25, 0.25) - w * 0.15), 0.5 + t * 0.4);
        else sprite.dot(x + w, k, tint(moss, own - 0.45 + t * 0.8 + w * 0.12), 0.3);
      }
    }
  }
}

/** Tufo de capim seco do alto das ilhas, deitado pelo vento para u alto. */
export function drawHeathTuft(art: PixelArt, rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  const count = 26;
  for (let n = 0; n < count; n++) {
    const front = n / count;
    const x = cut.w * 0.42 + rng.range(-0.27, 0.27) * cut.w;
    drawBlade(sprite, x, (cut.h - 6) * (1 - front * 0.45) * rng.range(0.7, 1), ((x - cut.w * 0.42) / cut.w) * 16 + rng.range(0, 7), 2, heathGrass, -0.22 + front * 0.36 + (n % 3) * 0.1);
  }
}

/** Alga de beira de laje: fitas largas e onduladas, com o pé embaixo. */
export function drawKelp(art: PixelArt, rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  const count = 9;
  for (let n = 0; n < count; n++) {
    const front = n / count;
    const side = ((n * 4) % count) / (count - 1) - 0.5;
    const top = (cut.h - 2) * (1 - front * 0.5) * rng.range(0.8, 1);
    const phase = rng.range(0, Math.PI * 2);
    for (let k = 0; k < top; k++) {
      const t = k / top;
      const x = cut.w / 2 + side * (12 + t * 13) + Math.sin(phase + k * 0.45) * (0.5 + t * 1.6);
      const width = t < 0.2 || t > 0.9 ? 2 : 3;
      for (let w = 0; w < width; w++) {
        const rib = w === 1 && width > 2;
        sprite.dot(x + w - width / 2, k, tint(kelp, -0.45 + front * 0.4 + t * 0.4 + (rib ? -0.22 : w === width - 1 ? 0.22 : 0)), 0.35 + front * 0.4 - (rib ? 0.1 : 0));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Atlas do norte: animais, com a cabeça em u alto e o dorso em v alto
// ---------------------------------------------------------------------------

/** Corpo do corvo-marinho: penas em escama, quase pretas, com brilho verde no dorso. */
export function drawCormorantBody(art: PixelArt, _rng: Rng, cut: Rect): void {
  new Sprite(art, cut).fill((x, y) => {
    const row = Math.floor(y / 3);
    const scale = (x + (row % 2) * 2) % 4;
    const quill = y % 3 === 0 ? scale !== 2 : y % 3 === 1 && scale === 0;
    return { color: tint(cormorant, (quill ? -0.4 : 0.12) + (y > 10 ? 0.2 : 0) - (x < 6 ? 0.25 : 0)), height: quill ? 0.35 : 0.7 };
  });
}

/** Cabeça de lado: olho verde, garganta amarela e a base clara do bico em u = 1. */
export function drawCormorantHead(art: PixelArt, rng: Rng, cut: Rect): void {
  const down = organicField(rng, art.size, 4, 2);
  new Sprite(art, cut).fill((x, y) => {
    if (x === 10 && y === 10) return { color: VOID, height: 0.4 };
    if (Math.abs(x - 10) + Math.abs(y - 10) === 1) return { color: tint(pine, 0.95), height: 0.6 };
    if (x > 12) return { color: y > 8 ? tint(cormorant, 0.7) : tint(beak, y > 5 ? 0 : -0.3), height: 0.8 };
    if (x > 8 && y > 3 && y < 8) return { color: tint(beak, (y - 6) * 0.15), height: 0.6 };
    return { color: tint(cormorant, down(x, y) * 0.25 + (y - 8) * 0.04), height: 0.5 + down(x, y) * 0.2 };
  });
}

/** Asa aberta a secar: a raiz em u = 0, a borda da frente no alto e as penas soltas embaixo. */
export function drawCormorantWing(art: PixelArt, _rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  for (let x = 0; x < cut.w; x++) {
    const t = x / (cut.w - 1);
    const top = cut.h - 1 - Math.round(2.5 * (2 * t - 0.8) ** 2);
    const feather = x % 4;
    const chord = (t < 0.5 ? 10 + t * 6 : 13 - (t - 0.5) * 8) - (feather === 3 ? 4 : feather === 0 ? 1 : 0);
    for (let k = 0; k < chord && top - k >= 0; k++) {
      const covert = k < 5;
      const level = covert ? 0.35 - k * 0.1 + (x % 3 === 0 ? -0.15 : 0) : (feather === 3 ? -0.6 : feather === 1 ? 0.2 : -0.12) - (k === 5 ? 0.35 : 0);
      sprite.dot(x, top - k, tint(cormorant, level), covert ? 0.85 : 0.6 - (feather === 3 ? 0.25 : 0));
    }
  }
}

/** Couro da foca: dorso escuro, barriga clara e malhas redondas. */
const sealHide = (y: number, h: number, blotch: number, sheen: number): RGB => {
  const v = y / (h - 1);
  return tint(seal, 0.42 - v * 0.75 + sheen * 0.14 - (blotch > 0.32 ? 0.38 : 0) + (v > 0.55 && v < 0.75 ? 0.16 : 0));
};

export function drawSealBody(art: PixelArt, rng: Rng, cut: Rect): void {
  const [blotch, sheen] = [organicField(rng, art.size, 5, 4), organicField(rng, art.size, 7, 2)];
  new Sprite(art, cut).fill((x, y) => ({ color: sealHide(y, cut.h, blotch(x, y), sheen(x, y)), height: 0.55 + sheen(x, y) * 0.12 - (blotch(x, y) > 0.32 ? 0.04 : 0) }));
}

/** Cabeça da foca de lado: olho grande, focinho claro com bigodes e o nariz em u = 1. */
export function drawSealHead(art: PixelArt, rng: Rng, cut: Rect): void {
  const [blotch, sheen] = [organicField(rng, art.size, 4, 3), organicField(rng, art.size, 7, 2)];
  new Sprite(art, cut).fill((x, y) => {
    if (x === 9 && y === 11) return { color: tint(seal, 1), height: 0.6 };
    if (x > 7 && x < 11 && y > 8 && y < 12) return { color: VOID, height: 0.7 };
    if (x > 13 && y > 6 && y < 10) return { color: VOID, height: 0.8 };
    if (x > 9 && y === 4) return { color: tint(seal, -0.85), height: 0.2 };
    if (x > 10 && y < 9) return { color: tint(seal, (x + y * 2) % 5 === 0 ? -0.35 : 0.5), height: 0.8 };
    return { color: sealHide(y, cut.h, blotch(x, y), sheen(x, y)), height: 0.55 + sheen(x, y) * 0.12 };
  });
}

/** Nadadeira: a raiz em u = 0 e os cinco dedos em u = 1. */
export function drawSealFlipper(art: PixelArt, _rng: Rng, cut: Rect): void {
  const sprite = new Sprite(art, cut);
  for (let x = 0; x < cut.w; x++) {
    const t = x / (cut.w - 1);
    const half = 3.5 + 4.4 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5);
    for (let y = 0; y < cut.h; y++) {
      const v = (y + 0.5 - cut.h / 2) / half;
      if (Math.abs(v) > 1) continue;
      const finger = ((v + 1) * 2.5) % 1;
      const groove = t > 0.35 && (finger < 0.2 || finger > 0.85);
      if (x > cut.w - 2 - (groove ? 3 : 0) - Math.abs(v) * 3) continue;
      sprite.dot(x, y, tint(seal, -0.35 + v * 0.15 + (groove ? -0.35 : 0.12) - t * 0.1), groove ? 0.35 : 0.7);
    }
  }
}

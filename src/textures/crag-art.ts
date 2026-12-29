import { tint } from './foliage-art';
import { blurred, scatter } from './ground-art';
import { PALETTE } from './palette';
import { mixRGB, organicField, shiftRGB, type PixelArt, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/** Superfícies do Mar dos Rochedos: paredão, laje e urze. */

const { cragRock, moss, lichen, heather, heathGrass } = PALETTE;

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

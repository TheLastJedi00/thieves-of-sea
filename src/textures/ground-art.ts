import { PALETTE } from './palette';
import { mixRGB, organicField, shiftRGB, type Field, type Material, type PixelArt, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/**
 * Solos das ilhas. Cobrem áreas enormes com 2 m de desenho, então nada chama a atenção sozinho:
 * só grão miúdo e parelho, sem mancha larga. A variação grande vem das manchas de tom do terreno.
 */

/** Espalha peças: uma por célula de `cell` pixels de lado, sem buracos nem amontoados. */
export function scatter(rng: Rng, size: number, cell: number, place: (x: number, y: number) => void): void {
  const cells = Math.round(size / cell);
  const spots = Array.from({ length: cells * cells }, (_, i) => i);
  // Ordem sorteada: as peças se cobrem sem formar fiadas.
  for (let i = spots.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  for (const spot of spots) place(((spot % cells) + rng.next()) * (size / cells), (Math.floor(spot / cells) + rng.next()) * (size / cells));
}

/** Areia: ondinhas de vento quebradas, grão em manchas miúdas e cacos de concha. */
export function drawSand(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { sand } = PALETTE;
  const bend = organicField(rng, size, 26, 26);
  const fine = organicField(rng, size, 9, 7);
  const patch = organicField(rng, size, 20, 14);
  const grain = organicField(rng, size, 3, 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(((13 * y + 2 * x) / size) * Math.PI * 2 + bend(x, y) * 3.4 + fine(x, y) * 1.3);
      // A ondinha some e volta: linhas compridas denunciariam a repetição.
      const ripple = wave * (0.55 + 0.45 * patch(x, y));
      const level = quantize(ripple * 0.17 + grain(x, y) * 0.2 - 0.02);
      art.pixel(x, y, { color: shiftRGB(sand.base, level, sand), height: 0.5 + ripple * 0.26 + grain(x, y) * 0.12 });
    }
  }
  scatter(rng, size, 9, (px, py) => {
    const [x, y] = [Math.floor(px), Math.floor(py)];
    const light = rng.chance(0.4);
    art.shift(x, y, rng.chance(0.35) ? 2 : 1, 1, light ? 0.6 : -0.36, sand);
    art.shift(x, y - 1, 1, 1, -0.2, sand);
    art.raise(x, y, 1, 1, 0.2);
  });
}

/** Capim visto de cima: tufos de lâminas curtas, da raiz escura à ponta clara. */
export function drawGrass(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { grass } = PALETTE;
  const under = organicField(rng, size, 5, 5);
  const lean = organicField(rng, size, 18, 18);
  const tone = organicField(rng, size, 13, 13);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) art.pixel(x, y, { color: shiftRGB(grass.base, quantize(-0.48 + under(x, y) * 0.22), grass), height: 0.1 });
  }
  scatter(rng, size, 3.4, (x, y) => {
    const angle = Math.PI / 2 + lean(x, y) * 1.1 + rng.range(-0.75, 0.75);
    const length = 4 + rng.int(5);
    const own = tone(x, y) * 0.16 + rng.range(-0.16, 0.16);
    const curl = rng.range(-0.09, 0.09);
    for (let k = 0, [px, py, a] = [x, y, angle]; k < length; k++, a += curl, px += Math.cos(a), py += Math.sin(a)) {
      const t = k / (length - 1);
      art.pixel(Math.floor(px), Math.floor(py), { color: shiftRGB(grass.base, quantize(own - 0.24 + t * 0.64), grass), height: 0.25 + t * 0.6 });
    }
  });
}

/** Folha caída: gota de `length` pixels com nervura, na direção `angle`. */
function drawLeaf(art: PixelArt, x: number, y: number, length: number, angle: number, ramp: Material, tone: number): void {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  for (let j = -length; j <= length; j++) {
    for (let i = -length; i <= length; i++) {
      const along = i * c + j * s;
      const across = -i * s + j * c;
      const t = along / length + 0.5;
      if (t < 0 || t > 1 || Math.abs(across) > length * 0.3 * Math.sin(Math.PI * t ** 0.8) + 0.25) continue;
      const vein = Math.abs(across) < 0.5 && t < 0.85;
      art.pixel(Math.floor(x) + i, Math.floor(y) + j, { color: shiftRGB(ramp.base, quantize(tone + (vein ? -0.3 : across * 0.09)), ramp), height: vein ? 0.6 : 0.75 });
    }
  }
}

/** Chão de mata: terra em torrões, gravetos e folhas caídas. Serve de trilha e, com tinta escura, de lodo. */
export function drawForestFloor(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { soil, litter, grass } = PALETTE;
  /** Folha ainda meio verde. */
  const fading: Material = { shadow: litter.shadow, base: mixRGB(grass.base, litter.base, 0.45), light: mixRGB(grass.light, litter.light, 0.5) };
  const clod = organicField(rng, size, 6, 5);
  const crumb = organicField(rng, size, 3, 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const relief = clod(x, y) * 0.6 + crumb(x, y) * 0.4;
      art.pixel(x, y, { color: shiftRGB(soil.base, quantize(relief * 0.5 - 0.06), soil), height: 0.35 + relief * 0.3 });
    }
  }
  // Gravetos: um traço claro com a sombra embaixo.
  scatter(rng, size, 30, (x, y) => {
    const angle = rng.range(0, Math.PI);
    const length = 6 + rng.int(8);
    for (let k = 0; k < length; k++) {
      const [px, py] = [Math.floor(x + Math.cos(angle) * k), Math.floor(y + Math.sin(angle) * k)];
      art.shift(px, py - 1, 1, 1, -0.45, soil);
      art.pixel(px, py, { color: shiftRGB(litter.base, k % 5 === 0 ? -0.35 : 0.1, litter), height: 0.8 });
    }
  });
  scatter(rng, size, 11, (x, y) => {
    drawLeaf(art, x, y, 4 + rng.int(4), rng.range(0, Math.PI * 2), rng.chance(0.2) ? fading : litter, rng.range(-0.55, 0.1));
  });
}

/** Média de `values` num quadrado de `2 * radius + 1` pixels em volta de cada um, dando a volta nas bordas. */
export function blurred(values: Float32Array, size: number, radius: number): Float32Array {
  const pass = (from: Float32Array, dx: number, dy: number) =>
    from.map((_, i) => {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += from[((Math.floor(i / size) + k * dy + size) % size) * size + (((i % size) + k * dx + size) % size)];
      return sum / (2 * radius + 1);
    });
  return pass(pass(values, 1, 0), 0, 1);
}

/** O que há num ponto da pedra: altura, luz do alto e da esquerda na face e distância em altura à pedra vizinha. */
interface Facet {
  height: number;
  light: number;
  gap: number;
}

/**
 * Pedras lascadas que se atravessam: em cada célula, uma pirâmide torta de 4 ou 5 faces, e em cada
 * ponto vale a mais alta. As faces se encontram em quinas vivas e as pedras, em vincos.
 */
function facets(rng: Rng, size: number, cells: number): (x: number, y: number) => Facet {
  const stones = Array.from({ length: cells * cells }, () => {
    const turn = rng.range(0, Math.PI * 2);
    const count = 4 + rng.int(2);
    return {
      x: rng.next(),
      y: rng.next(),
      lift: rng.range(0, 0.45),
      faces: Array.from({ length: count }, (_, k) => {
        const angle = turn + ((k + rng.range(-0.3, 0.3)) / count) * Math.PI * 2;
        const slope = rng.range(0.35, 1.15);
        return [Math.cos(angle) * slope, Math.sin(angle) * slope] as const;
      }),
    };
  });
  const cell = size / cells;
  return (x, y) => {
    const [px, py] = [x / cell, y / cell];
    const [cx, cy] = [Math.floor(px), Math.floor(py)];
    let [height, light, next] = [-Infinity, 0, -Infinity];
    for (let j = cy - 2; j <= cy + 2; j++) {
      for (let i = cx - 2; i <= cx + 2; i++) {
        const stone = stones[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
        const rx = px - i - stone.x;
        const ry = py - j - stone.y;
        let drop = -Infinity;
        let face = stone.faces[0];
        for (const f of stone.faces) {
          const d = f[0] * rx + f[1] * ry;
          if (d <= drop) continue;
          drop = d;
          face = f;
          // Já está abaixo das duas mais altas: as outras faces só a baixam mais.
          if (stone.lift - d < next) break;
        }
        const h = stone.lift - drop;
        if (h > height) {
          next = height;
          height = h;
          light = face[1] - face[0];
        } else if (h > next) next = h;
      }
    }
    return { height, light, gap: height - next };
  };
}

/** Rocha comum: pedras lascadas grandes, com lascas menores por cima, quinas claras e vincos escuros. */
export function drawIslandRock(art: PixelArt, rng: Rng): void {
  const { size } = art;
  const { rock } = PALETTE;
  const large = facets(rng, size, 4);
  const small = facets(rng, size, 9);
  const [wx, wy]: Field[] = [organicField(rng, size, 9, 9), organicField(rng, size, 9, 9)];
  const grain = organicField(rng, size, 3, 3);
  const worn = organicField(rng, size, 14, 14);
  const levels = new Float32Array(size * size);
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [px, py] = [x + wx(x, y) * 1.2, y + wy(x, y) * 1.2];
      const [a, b] = [large(px, py), small(px, py)];
      let level = a.light * 0.26 + b.light * 0.19 + grain(x, y) * 0.12;
      // Os vincos só escurecem em parte: contorno inteiro viraria calçamento.
      if (a.gap < 0.07) level -= worn(x, y) > -0.25 ? 0.5 : 0.2;
      else if (b.gap < 0.06) level -= worn(y, x) > 0.1 ? 0.34 : 0.1;
      const i = art.index(x, y);
      levels[i] = level;
      heights[i] = a.height * 1.1 + b.height * 0.5 + grain(x, y) * 0.05;
    }
  }
  // Tira o tom médio da vizinhança: sem lado claro e lado escuro, a repetição de 2 m não aparece.
  const [tone, base] = [blurred(levels, size, 14), blurred(heights, size, 14)];
  for (let i = 0; i < levels.length; i++) {
    art.pixel(i % size, Math.floor(i / size), { color: shiftRGB(rock.base, quantize(levels[i] - tone[i] * 0.85), rock), height: 0.5 + (heights[i] - base[i]) * 0.6 });
  }
}

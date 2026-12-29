import { PALETTE, VOID } from './palette';
import { mixRGB, organicField, shiftRGB, type Material, type PixelArt, type Rect, type RGB, type Rng } from './pixel-art';
import { quantize } from './structure-art';

/**
 * Atlas com recorte: o que não é desenhado fica com alfa abaixo de `CUTOUT`, e o material o
 * descarta, sem transparência. O pé da planta fica embaixo do recorte, salvo indicação.
 */

/** Limite do recorte: menos alfa que isto não se desenha. */
export const CUTOUT = 0.5;

export const tint = (ramp: Material, level: number): RGB => shiftRGB(ramp.base, quantize(Math.max(-0.95, Math.min(0.95, level))), ramp);

/** Pinta dentro de um recorte, em coordenadas dele: o que cai fora se perde, sem invadir o vizinho. */
export class Sprite {
  readonly w: number;
  readonly h: number;

  constructor(
    private readonly art: PixelArt,
    private readonly cut: Rect,
  ) {
    [this.w, this.h] = [cut.w, cut.h];
  }

  dot(x: number, y: number, color: RGB, height: number): void {
    // A folga engole o erro de arredondamento de quem anda de pixel em pixel.
    const [px, py] = [Math.floor(x + 1e-4), Math.floor(y + 1e-4)];
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    this.art.pixel(this.cut.x + px, this.cut.y + py, { color, height });
    this.art.setAlpha(this.cut.x + px, this.cut.y + py, 1);
  }

  /** Preenche o recorte inteiro: peles e cascas, sem furo. */
  fill(paint: (x: number, y: number) => { color: RGB; height: number }): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const { color, height } = paint(x, y);
        this.dot(x, y, color, height);
      }
    }
  }

  /** Traço de `x0, y0` a `x1, y1`; `paint` recebe a posição ao longo dele, de 0 a 1. */
  line(x0: number, y0: number, x1: number, y1: number, width: number, paint: (t: number) => { color: RGB; height: number }): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const { color, height } = paint(t);
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      for (let n = 0; n < width; n++) {
        const side = n - (width - 1) / 2;
        this.dot(steep ? x + side : x, steep ? y : y + side, color, height);
      }
    }
  }

  /** Folha em gota, de ponta em `angle`, com a nervura escura e a metade de cima mais clara. */
  leaf(cx: number, cy: number, length: number, width: number, angle: number, ramp: Material, level: number, height: number): void {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (let y = Math.floor(cy - length); y <= cy + length; y++) {
      for (let x = Math.floor(cx - length); x <= cx + length; x++) {
        const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
        const t = (dx * c + dy * s) / length + 0.5;
        const across = -dx * s + dy * c;
        if (t < 0 || t > 1 || Math.abs(across) > (width / 2) * Math.sin(Math.PI * t ** 0.75) + 0.2) continue;
        const vein = Math.abs(across) < 0.5 && width > 3 && t < 0.8;
        // A metade virada para cima pega o sol.
        const upper = across * (c >= 0 ? 1 : -1) > 0;
        this.dot(x, y, tint(ramp, level + (vein ? -0.22 : upper ? 0.16 : -0.06) + t * 0.1), height + (vein ? -0.12 : 0));
      }
    }
  }
}

/** Folha de palmeira deitada: o pé em u = 0, a nervura no meio e os folíolos abertos para a ponta. */
export function drawPalmFrond(art: PixelArt, rng: Rng, cut: Rect): void {
  const { forest, grass, palmTrunk } = PALETTE;
  const sprite = new Sprite(art, cut);
  const middle = cut.h / 2;
  const bare = 7;
  for (let x = bare; x < cut.w - 3; x += 3) {
    const t = (x - bare) / (cut.w - bare);
    const reach = (middle - 0.5) * Math.min(1, 0.45 + t * 3.2) * (1 - Math.max(0, t - 0.45) ** 1.5 * 1.9);
    for (const side of [1, -1]) {
      const length = Math.max(3, reach * rng.range(0.86, 1.04));
      const slant = 0.55 + t * 0.75 + rng.range(-0.08, 0.08);
      const own = rng.range(-0.14, 0.14) + (side > 0 ? 0.12 : -0.12);
      const dry = rng.chance(0.07);
      const ramp = dry ? palmTrunk : rng.chance(0.35) ? grass : forest;
      sprite.line(x, middle + side * 0.5, x + length * slant, middle + side * length, 2, (k) => ({
        color: tint(ramp, own - 0.38 + k * 0.7 + (ramp === grass ? -0.22 : 0.1)),
        height: 0.75 - k * 0.35,
      }));
    }
  }
  sprite.line(0, middle - 0.5, cut.w - 6, middle - 0.5, 2, (t) => ({ color: t < 0.12 ? tint(palmTrunk, -0.1) : tint(grass, 0.45 - t * 0.2), height: 1 }));
  sprite.line(0, middle - 1.5, bare + 6, middle - 1.5, 1, () => ({ color: tint(palmTrunk, -0.5), height: 0.7 }));
}

/**
 * Tufo de folhas de borda recortada, em volta de `cx, cy`: as de trás, escuras, primeiro; as da
 * frente e do alto, claras, por cima.
 */
export function drawClump(sprite: Sprite, rng: Rng, o: { cx: number; cy: number; rx: number; ry: number; count: number; length: number; ramps: readonly Material[] }): void {
  for (let n = 0; n < o.count; n++) {
    const front = n / o.count;
    const angle = rng.range(0, Math.PI * 2);
    const far = Math.sqrt(rng.next()) * (1.02 - front * 0.22);
    const [x, y] = [o.cx + Math.cos(angle) * far * o.rx, o.cy + Math.sin(angle) * far * o.ry];
    const up = (y - o.cy) / o.ry;
    const length = o.length * rng.range(0.75, 1.15);
    sprite.leaf(x, y, length, length * 0.55, angle + rng.range(-0.7, 0.7), o.ramps[rng.int(o.ramps.length)], -0.6 + front * 0.62 + up * 0.4 + rng.range(-0.1, 0.1), 0.2 + front * 0.6);
  }
}

/** Copa de árvore de mata: um tufo por quad; vários, cruzados, fazem a copa. */
export function drawTreeCrown(art: PixelArt, rng: Rng, cut: Rect): void {
  const { forest } = PALETTE;
  const [cx, cy] = [cut.w / 2, cut.h / 2];
  const sprite = new Sprite(art, cut);
  drawClump(sprite, rng, { cx, cy, rx: cx - 4, ry: cy - 4, count: 230, length: 8, ramps: [forest] });
}

/** Arbusto de folha larga, com o pé embaixo e poucas flores. */
export function drawBush(art: PixelArt, rng: Rng, cut: Rect): void {
  const { forest, grass, coral, beak } = PALETTE;
  const sprite = new Sprite(art, cut);
  drawClump(sprite, rng, { cx: cut.w / 2, cy: cut.h * 0.36, rx: cut.w / 2 - 3, ry: cut.h * 0.5, count: 90, length: 9, ramps: [forest, forest, grass] });
  for (const [x, y] of [[8, 16], [19, 22], [24, 12], [14, 8]]) {
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) sprite.dot(x + dx, y + dy, tint(coral, dy > 0 ? 0.4 : -0.1), 1);
    sprite.dot(x, y, tint(beak, 0.3), 0.9);
  }
}

/** Fronde de samambaia deitada: o pé em u = 0. */
export function drawFern(art: PixelArt, rng: Rng, cut: Rect): void {
  const { forest, grass } = PALETTE;
  const sprite = new Sprite(art, cut);
  const middle = cut.h / 2;
  for (let x = 2; x < cut.w - 2; x += 3) {
    const t = x / cut.w;
    const length = (middle - 0.5) * Math.min(1, 0.5 + t * 3) * (1 - t * 0.85);
    for (const side of [1, -1]) {
      const own = rng.range(-0.1, 0.1) + side * 0.12;
      sprite.line(x, middle + side * 0.5, x + length * 0.45, middle + side * length, 2, (k) => ({ color: tint(grass, own - 0.42 + k * 0.42), height: 0.8 - k * 0.3 }));
    }
  }
  sprite.line(0, middle - 0.5, cut.w - 2, middle - 0.5, 1, () => ({ color: tint(forest, 0.75), height: 1 }));
}

/** Lâmina de capim em pé, que se curva para um lado e afina na ponta. */
export function drawBlade(sprite: Sprite, x: number, height: number, bend: number, width: number, ramp: Material, own: number): void {
  for (let k = 0; k < height; k++) {
    const t = k / height;
    const px = x + bend * t * t;
    for (let n = 0; n < (t < 0.5 ? width : 1); n++) sprite.dot(px + n, k, tint(ramp, own - 0.55 + t * 0.95 + (n ? 0.18 : 0)), 0.3 + t * 0.5);
  }
}

/** Tufo de capim alto. */
export function drawGrassTuft(art: PixelArt, rng: Rng, cut: Rect): void {
  const { grass } = PALETTE;
  const sprite = new Sprite(art, cut);
  const count = 24;
  for (let n = 0; n < count; n++) {
    // As de trás, mais altas e escuras; as da frente, curtas e claras.
    const front = n / count;
    const x = cut.w * 0.5 + rng.range(-0.3, 0.3) * cut.w;
    const height = (cut.h - 2) * (1 - front * 0.45) * rng.range(0.72, 1);
    const bend = ((x - cut.w / 2) / cut.w) * 18 + rng.range(-5, 5);
    drawBlade(sprite, x, height, bend, 2, grass, -0.3 + front * 0.36 + (n % 3) * 0.12);
  }
}

/** Flores de clareira, em três hastes sobre capim baixo. */
export function drawFlowers(art: PixelArt, rng: Rng, cut: Rect): void {
  const { grass, coral, beak, plumage } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (let n = 0; n < 11; n++) drawBlade(sprite, rng.range(1, cut.w - 3), rng.range(7, 15), rng.range(-3, 3), 2, grass, rng.range(-0.2, 0.1));
  const flowers: [number, number, number, Material][] = [[8, 28, 0, coral], [3, 21, -1, beak], [12, 18, 2, plumage]];
  for (const [x, top, bend, ramp] of flowers) {
    drawBlade(sprite, x - bend, top, bend, 1, grass, -0.1);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 2 + (dx && dy ? 1 : 0) || (Math.abs(dx) === 2 && Math.abs(dy) === 2)) continue;
        sprite.dot(x + dx, top + dy, tint(ramp, dy * 0.22 - dx * 0.08), 0.9);
      }
    }
    sprite.dot(x, top, tint(beak, ramp === beak ? -0.6 : 0.2), 0.7);
  }
}

/** Tronco de palmeira: anéis das folhas caídas. Repete em u e em v. */
export function drawPalmTrunk(art: PixelArt, rng: Rng, cut: Rect): void {
  const { palmTrunk } = PALETTE;
  const fibre = Array.from({ length: cut.w }, () => rng.range(-0.12, 0.12));
  new Sprite(art, cut).fill((x, y) => {
    // Cada anel sobe e desce uma vez em volta do tronco.
    const ring = (y + Math.round(1.4 * Math.sin((x / cut.w) * Math.PI * 2)) + cut.h) % 8;
    const level = ring === 0 ? -0.75 : ring === 1 ? -0.3 : ring === 7 ? 0.42 : ring === 6 ? 0.2 : fibre[x] - (6 - ring) * 0.02;
    return { color: tint(palmTrunk, level), height: ring === 0 ? 0.1 : 0.4 + ring * 0.08 };
  });
}

/** Casca de árvore e raiz de mangue: sulcos a prumo. Repete em u e em v. */
export function drawBark(art: PixelArt, rng: Rng, cut: Rect): void {
  const { bark } = PALETTE;
  const phases = [rng.range(0, 6), rng.range(0, 6)];
  const knots = organicField(rng, cut.h, 4, 9);
  new Sprite(art, cut).fill((x, y) => {
    const turn = (y / cut.h) * Math.PI * 2;
    const around = (x / cut.w) * Math.PI * 2;
    // Dois ritmos de sulco: eles se juntam e se abrem, sem virar listra.
    const groove = 0.65 * Math.sin(3 * around + 1.1 * Math.sin(turn + phases[0])) + 0.5 * Math.sin(5 * around - turn + 0.9 * Math.sin(2 * turn + phases[1]));
    const chip = knots(x * 2, y);
    if (groove < -0.6) return { color: tint(bark, -0.7), height: 0.15 };
    return { color: tint(bark, groove * 0.32 + chip * 0.25 - 0.06), height: 0.55 + groove * 0.25 + chip * 0.12 };
  });
}

/** Coral em galhos, com o pé embaixo e as pontas claras. */
export function drawCoral(art: PixelArt, rng: Rng, cut: Rect): void {
  const { coral } = PALETTE;
  const sprite = new Sprite(art, cut);
  const grow = (x: number, y: number, angle: number, length: number, width: number): void => {
    const [x1, y1] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    const level = (y / cut.h) * 0.7 - 0.45;
    if (width > 1) {
      grow(x1, y1, angle + rng.range(0.3, 0.55), length * rng.range(0.7, 0.9), width - 1);
      grow(x1, y1, angle - rng.range(0.3, 0.55), length * rng.range(0.7, 0.9), width - 1);
    }
    sprite.line(x, y, x1, y1, width + 1, (t) => ({ color: tint(coral, level + t * (width === 1 ? 0.65 : 0.15)), height: 0.6 + t * 0.3 }));
    // Aresta iluminada à esquerda.
    sprite.line(x - width / 2, y, x1 - width / 2, y1, 1, (t) => ({ color: tint(coral, level + 0.25 + t * 0.3), height: 0.5 }));
  };
  for (const [x, angle] of [[11, 2.05], [16, 1.55], [21, 1.05]]) grow(x, 0, angle, 9.5, 4);
}

// ---------------------------------------------------------------------------
// Animais: a silhueta é da malha; aqui ficam peles e penas, com a cabeça em u alto e o dorso em v alto.
// ---------------------------------------------------------------------------

/** Corpo da gaivota: branco, dorso cinza e o olho perto de u = 1. */
export function drawGullBody(art: PixelArt, rng: Rng, cut: Rect): void {
  const { plumage, gullWing } = PALETTE;
  const down = organicField(rng, art.size, 4, 2);
  new Sprite(art, cut).fill((x, y) => {
    const back = y >= 11 && x < 11;
    const eye = (x === 13 || x === 12) && y === 10;
    const level = down(x, y) * 0.18 + (y - 7) * 0.05;
    return { color: eye ? VOID : back ? tint(gullWing, level) : tint(plumage, level - (y < 3 ? 0.25 : 0)), height: 0.5 + down(x, y) * 0.2 };
  });
}

/** Asa da gaivota aberta: a raiz em u = 0, a ponta preta em u = 1 e a borda da frente no alto. */
export function drawGullWing(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { plumage, gullWing } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (let x = 0; x < cut.w; x++) {
    const t = x / (cut.w - 1);
    const top = cut.h - 1 - Math.round(t * t * 4);
    const chord = 12 - t * 6 - (x % 3 === 2 && t > 0.2 ? 1 : 0);
    for (let k = 0; k < chord; k++) {
      const edge = k >= chord - 2;
      const color = t > 0.74 ? mixRGB(gullWing.shadow, VOID, 0.55) : edge ? tint(plumage, -0.05) : tint(gullWing, (k < 2 ? 0.4 : 0) - (x % 3 === 2 ? 0.3 : 0));
      sprite.dot(x, top - k, color, 0.8 - k * 0.04 - (x % 3 === 2 ? 0.2 : 0));
    }
  }
}

/** Couro de porco-do-mato: cerdas, dorso escuro e malhas. */
export function drawPigBody(art: PixelArt, rng: Rng, cut: Rect): void {
  const { pigHide } = PALETTE;
  const bristle = organicField(rng, art.size, 2, 4);
  const patch = organicField(rng, art.size, 6, 6);
  new Sprite(art, cut).fill((x, y) => {
    const level = bristle(x, y) * 0.28 + (y > 11 ? -0.5 : y > 9 ? -0.25 : y < 4 ? 0.3 : 0.05) - (patch(x, y) > 0.3 ? 0.35 : 0);
    return { color: tint(pigHide, level), height: 0.5 + bristle(x, y) * 0.3 };
  });
}

/** Cabeça do porco de lado: olho, e o focinho rosado em u = 1. */
export function drawPigHead(art: PixelArt, rng: Rng, cut: Rect): void {
  const { pigHide, coral } = PALETTE;
  const bristle = organicField(rng, art.size, 2, 4);
  new Sprite(art, cut).fill((x, y) => {
    if (x === 6 && (y === 9 || y === 10)) return { color: VOID, height: 0.4 };
    if (x === 7 && y === 10) return { color: tint(pigHide, 0.9), height: 0.5 };
    if (x > 12) return { color: x === 15 && (y === 5 || y === 8) ? tint(pigHide, -0.9) : mixRGB(tint(pigHide, 0.6), coral.base, 0.4), height: x === 13 ? 0.9 : 0.75 };
    if (y === 3 && x > 7) return { color: tint(pigHide, -0.8), height: 0.2 };
    return { color: tint(pigHide, bristle(x, y) * 0.25 + (y > 12 ? -0.45 : y < 6 ? 0.2 : 0)), height: 0.55 + bristle(x, y) * 0.2 };
  });
}

/** Penas da galinha em fiadas de escama, com a asa marcada e a cauda escura em u = 0. */
export function drawHenBody(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { hen, bark } = PALETTE;
  new Sprite(art, cut).fill((x, y) => {
    const row = Math.floor(y / 3);
    const scale = (x + (row % 2) * 2) % 4;
    const quill = y % 3 === 0 ? scale !== 2 : y % 3 === 1 && scale === 0;
    const wing = Math.hypot((x - 7) / 5.5, (y - 8) / 4) < 1;
    const level = (quill ? -0.3 : 0.1) + (wing ? -0.25 : 0) + (y < 4 ? 0.35 : 0);
    return { color: x < 3 ? tint(bark, level - 0.45) : tint(hen, level), height: quill ? 0.35 : wing ? 0.85 : 0.65 };
  });
}

/** Cabeça e pescoço da galinha, com o olho e a face vermelha. */
export function drawHenHead(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { hen, crab } = PALETTE;
  new Sprite(art, cut).fill((x, y) => {
    if (x === 10 && y === 8) return { color: VOID, height: 0.4 };
    if (x > 8 && y > 4 && y < 10) return { color: tint(crab, y > 7 ? 0.1 : -0.25), height: 0.6 };
    const quill = (x * 2 + y) % 5 === 0;
    return { color: tint(hen, (quill ? 0 : 0.3) + y * 0.02), height: quill ? 0.3 : 0.55 };
  });
}

/** Amostra de uma cor só, para peça miúda: crista, bico, pés. */
export function drawSwatch(art: PixelArt, rng: Rng, cut: Rect, ramp: Material): void {
  new Sprite(art, cut).fill((_x, y) => ({ color: tint(ramp, (y / (cut.h - 1) - 0.5) * 0.7 + rng.range(-0.1, 0.1)), height: 0.4 + y * 0.1 }));
}

/** Carapaça do caranguejo vista de cima, com os olhos no alto. As patas usam a beira dela. */
export function drawCrab(art: PixelArt, rng: Rng, cut: Rect): void {
  const { crab } = PALETTE;
  const rough = organicField(rng, art.size, 3, 3);
  new Sprite(art, cut).fill((x, y) => {
    const [dx, dy] = [(x - 7.5) / 8, (y - 7) / 8];
    const dome = 1 - Math.hypot(dx, dy);
    if (y > 12 && y < 15 && (x === 4 || x === 11)) return { color: VOID, height: 1 };
    // Sulco em H, como na carapaça de verdade.
    const groove = (Math.abs(Math.abs(x - 7.5) - 3) < 0.6 && y > 3 && y < 11) || (y === 7 && Math.abs(x - 7.5) < 3);
    return { color: tint(crab, dome * 0.55 - 0.2 + rough(x, y) * 0.22 + dy * 0.2 - (groove ? 0.35 : 0)), height: 0.3 + dome * 0.6 - (groove ? 0.15 : 0) };
  });
}

/** Peixe de lado, recortado, com a cabeça em u = 1: `depth` é a altura do corpo e `bands`, as listras. */
export function drawReefFish(art: PixelArt, _rng: Rng, cut: Rect, ramp: Material, depth: number, bands: number): void {
  const sprite = new Sprite(art, cut);
  const middle = cut.h / 2;
  for (let x = 0; x < cut.w; x++) {
    const t = x / (cut.w - 1);
    // Cauda em leque até 0,25; daí, o corpo.
    const half = t < 0.25 ? 1 + ((0.25 - t) / 0.25) * depth * 0.62 : Math.max(0.6, depth * Math.sin(Math.PI * ((t - 0.2) / 0.84)) ** 0.7);
    for (let y = Math.ceil(middle - half - 0.5); y < middle + half - 0.5; y++) {
      const v = (y + 0.5 - middle) / half;
      const eye = x === cut.w - 4 && y === Math.floor(middle + 0.5);
      const band = bands > 0 && t > 0.3 && t < 0.8 && Math.floor((t - 0.3) * 2 * bands) % 2 === 1;
      const color = eye ? VOID : band ? mixRGB(ramp.shadow, VOID, 0.6) : tint(ramp, bands > 0 ? v * 0.45 : -v * 0.75 + 0.1);
      sprite.dot(x, y, color, 0.75 - Math.abs(v) * 0.4);
    }
  }
}

// ---------------------------------------------------------------------------
// Plantas de longe, inteiras num cartão: traços grossos, porque cada pixel vale uns 15 cm.
// ---------------------------------------------------------------------------

/** Palmeira inteira. */
export function drawPalmFar(art: PixelArt, _rng: Rng, cut: Rect): void {
  const { palmTrunk, forest, grass } = PALETTE;
  const sprite = new Sprite(art, cut);
  const [cx, cy] = [cut.w / 2, cut.h - 17];
  for (let y = 0; y < cy; y++) {
    const x = cx - 5 * (1 - y / cy) ** 2;
    for (let n = 0; n < (y < 4 ? 4 : 3); n++) sprite.dot(x + n - 1.5, y, tint(palmTrunk, [-0.4, 0, 0.35, 0.35][n] - (y % 4 === 0 ? 0.25 : 0)), 0.6);
  }
  // Folhas em arco: saída (x, y) e tom; as de trás, escuras, primeiro.
  const fronds: [number, number, number][] = [[-9, 5, -0.45], [9, 5, -0.45], [-13, 0, -0.3], [13, 0, -0.3], [-5, 13, -0.25], [6, 13, -0.25], [-14, 8, 0], [14, 8, 0], [-10, 13, 0.2], [11, 12, 0.2], [1, 15, 0.1]];
  for (const [dx, dy, own] of fronds) {
    for (let k = 0; k <= 16; k += 0.4) {
      const t = k / 16;
      const [x, y] = [cx + dx * t, cy + dy * t * 1.5 - 8 * t * t];
      // Os folíolos pendem da nervura, com a beira picotada.
      const hang = 1.5 + 4.5 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) - (Math.floor(x) % 2 ? 1.3 : 0);
      for (let n = 0; n < hang; n++) sprite.dot(x, y - n, tint(own > -0.1 ? grass : forest, own + (n === 0 ? 0.25 : -0.05) - n * 0.1), 0.85 - n * 0.08);
    }
  }
}

/** Árvore de copa larga inteira. */
export function drawTreeFar(art: PixelArt, rng: Rng, cut: Rect): void {
  const { bark, forest } = PALETTE;
  const sprite = new Sprite(art, cut);
  // Quatro pixels, alinhados: o tronco ocupa um texel inteiro até o segundo mipmap.
  for (let y = 0; y < 13; y++) for (let n = 0; n < 4; n++) sprite.dot(12 + n, y, tint(bark, n * 0.2 - 0.45), 0.5);
  for (const [cx, cy, rx, ry] of [[8, 16, 7, 6], [23, 17, 8, 6], [15, 22, 11, 8]]) drawClump(sprite, rng, { cx, cy, rx, ry, count: 60, length: 5, ramps: [forest] });
}

/** Mangue inteiro: copa baixa sobre raízes em arco. */
export function drawMangroveFar(art: PixelArt, rng: Rng, cut: Rect): void {
  const { bark, forest, grass } = PALETTE;
  const sprite = new Sprite(art, cut);
  for (const [x, foot] of [[15, 1], [16, 29], [14, 8], [17, 23], [16, 16]]) {
    for (let k = 0; k <= 13; k += 0.5) {
      const t = k / 13;
      // Arco: sai do tronco quase deitado e desce a prumo.
      const px = x + (foot - x) * Math.sin((1 - t) * Math.PI * 0.5);
      for (let n = 0; n < 2; n++) sprite.dot(px + n, k, tint(bark, -0.35 + n * 0.35 + t * 0.1), 0.5);
    }
  }
  for (const [cx, cy, rx, ry] of [[8, 19, 7, 6], [24, 19, 7, 6], [16, 23, 10, 7]]) drawClump(sprite, rng, { cx, cy, rx, ry, count: 50, length: 5, ramps: [forest, grass] });
}

// ---------------------------------------------------------------------------
// Acabamento do recorte
// ---------------------------------------------------------------------------

/** Alfa dos pixels de um recorte, de 0 a 1. */
export const cutAlpha = (art: PixelArt, cut: Rect): Float32Array =>
  Float32Array.from({ length: cut.w * cut.h }, (_, i) => art.color[art.index(cut.x + (i % cut.w), cut.y + Math.floor(i / cut.w)) * 4 + 3] / 255);

/** Fração do recorte que se desenha no mipmap `level`, em que cada texel é a média de 2^level pixels. */
export function coverage(alpha: Float32Array, w: number, h: number, level: number): number {
  const side = 2 ** level;
  let [shown, total] = [0, 0];
  for (let y = 0; y + side <= h; y += side) {
    for (let x = 0; x + side <= w; x += side) {
      let sum = 0;
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) sum += alpha[(y + j) * w + x + i];
      if (sum / (side * side) >= CUTOUT) shown++;
      total++;
    }
  }
  return shown / total;
}

/** Mipmaps que importam num recorte: até o lado menor ter 4 texels. Além disso, já não há forma. */
export const cutoutLevels = (cut: Rect): number[] => [1, 2, 3].filter((level) => Math.min(cut.w, cut.h) / 2 ** level >= 4);

/**
 * Prepara o recorte para os mipmaps, que a placa de vídeo tira pela média:
 *
 * - o vazio recebe a cor e a altura do desenho mais próximo, para a borda não escurecer;
 * - o vazio recebe um alfa abaixo de `CUTOUT`, igual em todo o recorte, escolhido para a área
 *   desenhada continuar a mesma nos mipmaps. Com zero, folhas finas sumiriam de longe.
 */
export function finishCutout(art: PixelArt, cut: Rect): void {
  const shape = cutAlpha(art, cut);
  if (shape.every((a) => a > 0)) return;
  // A cor sai do desenho e avança um pixel por vez, até encher o recorte.
  const reached = shape.map((a) => (a > 0 ? 1 : 0));
  let front = Array.from(reached.keys()).filter((i) => reached[i]);
  while (front.length) {
    const next: number[] = [];
    for (const i of front) {
      const [x, y] = [i % cut.w, Math.floor(i / cut.w)];
      const paint = { color: art.getColor(cut.x + x, cut.y + y), height: art.getHeight(cut.x + x, cut.y + y) };
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const k = ny * cut.w + nx;
        if (nx < 0 || ny < 0 || nx >= cut.w || ny >= cut.h || reached[k]) continue;
        reached[k] = 1;
        art.pixel(cut.x + nx, cut.y + ny, paint);
        next.push(k);
      }
    }
    front = next;
  }
  const levels = cutoutLevels(cut);
  const target = coverage(shape, cut.w, cut.h, 0);
  let [halo, error] = [0, Infinity];
  for (let candidate = 0; candidate <= 0.46; candidate += 0.02) {
    const alpha = shape.map((a) => Math.max(a, candidate));
    const miss = levels.reduce((sum, level) => sum + Math.abs(coverage(alpha, cut.w, cut.h, level) - target), 0);
    if (miss < error - 1e-9) [halo, error] = [candidate, miss];
  }
  shape.forEach((a, i) => {
    if (a === 0) art.setAlpha(cut.x + (i % cut.w), cut.y + Math.floor(i / cut.w), halo);
  });
}

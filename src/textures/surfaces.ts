import { PixelArt, Rng, hex, shadeRGB, type RGB } from './pixel-art';

/** Densidade de textura em todas as superfícies: um pixel ≈ 1,6 cm. */
export const TEXELS_PER_METER = 64;
/** Lado de cada camada da texture array, em pixels (2 m × 2 m por repetição). */
export const LAYER_SIZE = 128;

export interface SurfaceDef {
  readonly name: string;
  readonly seed: number;
  /** Inclinação do normal map por unidade de altura entre vizinhos. */
  readonly normalStrength: number;
  draw(art: PixelArt, rng: Rng): void;
}

/** Recorte de uma camada usado como peça única (janela, porta, portinhola), em pixels. */
export interface DecalDef {
  readonly surface: SurfaceName;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

// ---------------------------------------------------------------------------
// Cores base
// ---------------------------------------------------------------------------

const C = {
  gap: hex('#2e1e12'),
  nail: hex('#2b2b30'),
  deck: hex('#b98a55'),
  hullWood: hex('#7a4b2a'),
  hullSeam: hex('#3a2415'),
  tar: hex('#33251c'),
  tarSeam: hex('#18110b'),
  paint: hex('#e4dccf'),
  paintSeam: hex('#6a6158'),
  mast: hex('#7a5030'),
  iron: hex('#36363c'),
  ironLight: hex('#55555e'),
  canvas: hex('#e8dcc0'),
  cloth: hex('#ece6de'),
  frame: hex('#6b4a2e'),
  frameDark: hex('#3e2a1a'),
  glass: hex('#1f3142'),
  glassLight: hex('#6f93ad'),
  board: hex('#7a5232'),
  hole: hex('#120c08'),
  grate: hex('#8a6236'),
  trim: hex('#d2c2a6'),
  darkWood: hex('#4a3222'),
  lining: hex('#5e3f27'),
  stave: hex('#8a5a32'),
  brick: hex('#8e4a32'),
  mortar: hex('#4a3a30'),
  fire: hex('#e0782a'),
  paper: hex('#d8c79a'),
  ink: hex('#5a4630'),
  book: hex('#6e2a22'),
} satisfies Record<string, RGB>;

// ---------------------------------------------------------------------------
// Decalques: posições dentro das camadas `window`, `door` e `gunport`.
// ---------------------------------------------------------------------------

export const DECALS = {
  /** Janela da galeria de popa: 0,75 m × 1 m, 2 × 3 vidraças. */
  galleryWindow: { surface: 'window', x: 0, y: 0, w: 48, h: 64 },
  /** Janela pequena: 0,5 m × 0,5 m, 2 × 2 vidraças. */
  smallWindow: { surface: 'window', x: 64, y: 0, w: 32, h: 32 },
  /** Porta de castelo: ~0,9 m × 1,8 m. */
  tallDoor: { surface: 'door', x: 0, y: 0, w: 56, h: 116 },
  /** Porta baixa (tolda): ~0,9 m × 1,25 m. */
  shortDoor: { surface: 'door', x: 64, y: 0, w: 56, h: 80 },
  /** Portinhola da bateria (costado): ~0,7 m × 0,6 m. */
  largeGunport: { surface: 'gunport', x: 0, y: 0, w: 44, h: 40 },
  /** Portinhola da amurada: 0,5 m × ~0,45 m. */
  smallGunport: { surface: 'gunport', x: 64, y: 0, w: 32, h: 28 },
  /** Friso entalhado do espelho de popa (volutas): 1 m × ~0,3 m, tingido com a cor de friso. */
  sternCarving: { surface: 'ornament', x: 0, y: 0, w: 64, h: 20 },
  /** Friso entalhado curto, para facetas estreitas: 0,5 m × ~0,3 m. */
  shortCarving: { surface: 'ornament', x: 64, y: 0, w: 32, h: 20 },
  /**
   * Lateral do barril (aduelas e aros): faixa no canto da camada `cargo`, envolvida por um
   * cilindro de 0,25 m de raio e 0,75 m de altura (a UV do cilindro começa em 0).
   */
  barrelSide: { surface: 'cargo', x: 0, y: 0, w: 104, h: 48 },
  /** Tampa do barril, com aro: 0,5 m. */
  barrelTop: { surface: 'cargo', x: 96, y: 52, w: 32, h: 32 },
  /** Face de caixote (tábuas com reforço em X): 0,75 m. */
  crate: { surface: 'cargo', x: 0, y: 52, w: 48, h: 48 },
  /** Topo da caixa de munição, com a pilha de balas pintada: 0,75 m. */
  ammoTop: { surface: 'cargo', x: 48, y: 52, w: 48, h: 48 },
  /** Lateral da caixa de munição: 0,75 m × ~0,4 m. */
  ammoSide: { surface: 'cargo', x: 0, y: 100, w: 48, h: 26 },
  /** Frente do fogão de ferro, com a porta da fornalha acesa: 0,75 m × ~0,6 m. */
  stoveFront: { surface: 'furniture', x: 0, y: 0, w: 48, h: 40 },
  /** Frente da base de tijolos do fogão: ~0,9 m × ~0,3 m. */
  stoveBase: { surface: 'furniture', x: 0, y: 40, w: 60, h: 20 },
  /** Frente de baú com ferragens e fechadura: 0,75 m × 0,5 m. */
  chestFront: { surface: 'furniture', x: 64, y: 0, w: 48, h: 32 },
  /** Tampo da mesa de mapas, com mapa aberto: 1 m × 0,75 m. */
  mapTop: { surface: 'furniture', x: 0, y: 64, w: 64, h: 48 },
  /** Estante com livros e rolos de mapa: 0,75 m × 1,25 m. */
  shelf: { surface: 'furniture', x: 64, y: 32, w: 48, h: 80 },
} as const satisfies Record<string, DecalDef>;

export type DecalName = keyof typeof DECALS;

/** Tamanho do decalque no mundo, em metros (largura, altura). */
export const decalSize = (decal: DecalDef): { width: number; height: number } => ({
  width: decal.w / TEXELS_PER_METER,
  height: decal.h / TEXELS_PER_METER,
});

// ---------------------------------------------------------------------------
// Desenhos reutilizados
// ---------------------------------------------------------------------------

/** Grade dos desenhos que ainda não foram refeitos em 128 × 128. */
const OLD_SIZE = 64;
const half = (d: DecalDef): DecalDef => ({ ...d, x: d.x / 2, y: d.y / 2, w: d.w / 2, h: d.h / 2 });

/** Veio: traços curtos mais escuros na direção vertical (`vertical`) ou horizontal. */
function grain(art: PixelArt, rng: Rng, x: number, y: number, w: number, h: number, count: number, vertical: boolean): void {
  for (let k = 0; k < count; k++) {
    const gx = x + rng.int(w);
    const gy = y + rng.int(h);
    const length = 4 + rng.int(14);
    for (let j = 0; j < length; j++) {
      const px = vertical ? gx : gx + j;
      const py = vertical ? gy + j : gy;
      if (vertical ? j < h : j < w) art.pixel(px, py, { color: shadeRGB(art.getColor(px, py), 0.84) });
    }
  }
}

/** Tábuas ao longo de v (vertical na textura), com frestas, emendas, pregos e nós. */
function planksAlongV(art: PixelArt, rng: Rng, base: RGB): void {
  const widths = [5, 5, 6, 5, 5, 6, 5, 5, 6, 5, 6, 5];
  let x = 0;
  for (const w of widths) {
    const tone = shadeRGB(base, rng.range(0.86, 1.1));
    art.rect(x, 0, w - 1, OLD_SIZE, { color: tone, height: 1 });
    art.rect(x + w - 1, 0, 1, OLD_SIZE, { color: C.gap, height: 0 });
    grain(art, rng, x, 0, w - 1, OLD_SIZE, 3, true);
    const first = rng.int(OLD_SIZE);
    const joints = rng.chance(0.5) ? [first, first + 32] : [first];
    for (const jy of joints) {
      art.rect(x, jy, w - 1, 1, { color: C.gap, height: 0 });
      for (const ny of [jy - 2, jy + 2]) {
        art.pixel(x + 1, ny, { color: C.nail });
        art.pixel(x + w - 3, ny, { color: C.nail });
      }
    }
    if (rng.chance(0.35)) {
      const kx = x + rng.int(w - 2);
      const ky = rng.int(OLD_SIZE);
      art.rect(kx, ky, 2, 2, { color: shadeRGB(tone, 0.6), height: 0.75 });
    }
    x += w;
  }
}

/**
 * Tábuas ao longo de u (horizontais) com 8 px (25 cm), em trincado: a borda de baixo de
 * cada tábua cobre a de baixo, então a altura cai de baixo para cima e marca um degrau.
 */
function planksAlongU(art: PixelArt, rng: Rng, base: RGB, seam: RGB, clinker: boolean): void {
  const plank = 8;
  for (let y0 = 0; y0 < OLD_SIZE; y0 += plank) {
    const tone = shadeRGB(base, rng.range(0.88, 1.08));
    for (let j = 0; j < plank; j++) {
      const height = clinker ? 1 - (j / plank) * 0.7 : 1;
      art.rect(0, y0 + j, OLD_SIZE, 1, { color: j === 0 ? shadeRGB(tone, 1.08) : tone, height });
    }
    art.rect(0, y0 + plank - 1, OLD_SIZE, 1, { color: seam, height: clinker ? 0.25 : 0 });
    grain(art, rng, 0, y0, OLD_SIZE, plank - 1, 5, false);
    const jx = rng.int(OLD_SIZE);
    art.rect(jx, y0, 1, plank - 1, { color: seam, height: 0.3 });
    art.pixel(jx - 2, y0 + 3, { color: C.nail });
    art.pixel(jx + 2, y0 + 3, { color: C.nail });
  }
}

function drawWindow(art: PixelArt, rng: Rng, d: DecalDef, panesX: number, panesY: number): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.glass, height: 0 });
  // Reflexo: um traço diagonal claro em parte das vidraças.
  const paneW = (d.w - 4) / panesX;
  const paneH = (d.h - 5) / panesY;
  for (let i = 0; i < panesX; i++) {
    for (let j = 0; j < panesY; j++) {
      if (!rng.chance(0.6)) continue;
      const px = Math.round(d.x + 2 + i * paneW + 1);
      const py = Math.round(d.y + 3 + (j + 1) * paneH - 2);
      for (let k = 0; k < 3; k++) art.pixel(px + k, py - k, { color: C.glassLight });
    }
  }
  // Travessas.
  for (let i = 1; i < panesX; i++) art.rect(Math.round(d.x + 2 + i * paneW), d.y, 1, d.h, { color: C.frame, height: 0.7 });
  for (let j = 1; j < panesY; j++) art.rect(d.x, Math.round(d.y + 3 + j * paneH), d.w, 1, { color: C.frame, height: 0.7 });
  // Moldura com chanfro (anel externo mais baixo) e peitoril mais grosso embaixo.
  art.frame(d.x, d.y, d.w, d.h, 2, { color: C.frame, height: 1 });
  art.frame(d.x, d.y, d.w, d.h, 1, { color: shadeRGB(C.frame, 1.18), height: 0.6 });
  art.rect(d.x, d.y, d.w, 3, { color: C.frame, height: 1 });
  art.rect(d.x, d.y, d.w, 1, { color: C.frameDark, height: 0.6 });
}

function drawDoor(art: PixelArt, rng: Rng, d: DecalDef): void {
  for (let x = d.x + 2; x < d.x + d.w - 2; x += 4) {
    const tone = shadeRGB(C.board, rng.range(0.88, 1.08));
    art.rect(x, d.y, 3, d.h, { color: tone, height: 0.6 });
    art.rect(x + 3, d.y, 1, d.h, { color: C.gap, height: 0.2 });
    grain(art, rng, x, d.y, 3, d.h, 2, true);
  }
  // Dobradiças em tira de ferro e puxador.
  for (const hy of [d.y + 6, d.y + d.h - 9]) {
    art.rect(d.x + 2, hy, Math.round(d.w * 0.6), 2, { color: C.iron, height: 0.9 });
    art.pixel(d.x + 4, hy, { color: C.ironLight, height: 1 });
  }
  art.rect(d.x + d.w - 7, d.y + Math.round(d.h * 0.45), 2, 2, { color: C.ironLight, height: 1.2 });
  art.frame(d.x, d.y, d.w, d.h, 2, { color: C.frameDark, height: 1 });
}

function drawGunport(art: PixelArt, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.hole, height: 0 });
  art.frame(d.x, d.y, d.w, d.h, 3, { color: C.darkWood, height: 1 });
  art.frame(d.x, d.y, d.w, d.h, 1, { color: shadeRGB(C.darkWood, 1.25), height: 0.6 });
}

/**
 * Friso entalhado em madeira clara (o vértice aplica a cor de friso): moldura em cima e embaixo
 * e uma voluta contínua em relevo, com fundo rebaixado e sombreado.
 */
function drawCarving(art: PixelArt, d: DecalDef): void {
  const base = C.trim;
  art.rect(d.x, d.y, d.w, d.h, { color: shadeRGB(base, 0.55), height: 0.1 });
  art.rect(d.x, d.y, d.w, 2, { color: shadeRGB(base, 0.9), height: 1 });
  art.rect(d.x, d.y + d.h - 2, d.w, 2, { color: base, height: 1 });
  art.rect(d.x, d.y + d.h - 1, d.w, 1, { color: shadeRGB(base, 1.12), height: 1 });
  const mid = d.y + Math.floor(d.h / 2);
  for (let i = 0; i < d.w; i++) {
    const wave = Math.round(2 * Math.sin((i / 16) * Math.PI * 2));
    art.pixel(d.x + i, mid + wave, { color: shadeRGB(base, 1.05), height: 0.8 });
    art.pixel(d.x + i, mid + wave - 1, { color: shadeRGB(base, 0.8), height: 0.6 });
    // Botões nas cristas e nos vales da voluta.
    if (i % 8 === 4) art.rect(d.x + i - 1, mid - wave - 1, 2, 2, { color: shadeRGB(base, 1.1), height: 0.9 });
  }
}

/** Aduelas verticais com dois aros de ferro. */
function drawBarrelSide(art: PixelArt, rng: Rng, d: DecalDef): void {
  for (let x = d.x; x < d.x + d.w; x += 4) {
    const tone = shadeRGB(C.stave, rng.range(0.88, 1.08));
    art.rect(x, d.y, 3, d.h, { color: tone, height: 0.7 });
    art.rect(x + 3, d.y, 1, d.h, { color: C.gap, height: 0.3 });
  }
  for (const hy of [d.y + 3, d.y + d.h - 6]) {
    art.rect(d.x, hy, d.w, 3, { color: C.iron, height: 1 });
    art.rect(d.x, hy + 2, d.w, 1, { color: C.ironLight, height: 1 });
  }
}

/** Tampa redonda de barril: tábuas, aro escuro e fundo fora do círculo. */
function drawBarrelTop(art: PixelArt, d: DecalDef): void {
  const r = d.w / 2;
  for (let j = 0; j < d.h; j++) {
    for (let i = 0; i < d.w; i++) {
      const dist = Math.hypot(i + 0.5 - r, j + 0.5 - r);
      if (dist > r) art.pixel(d.x + i, d.y + j, { color: C.stave, height: 0.6 });
      else if (dist > r - 2) art.pixel(d.x + i, d.y + j, { color: C.iron, height: 1 });
      else art.pixel(d.x + i, d.y + j, { color: shadeRGB(C.stave, i % 4 === 3 ? 0.6 : 1.05), height: i % 4 === 3 ? 0.3 : 0.7 });
    }
  }
}

/** Face de caixote: moldura e reforço diagonal sobre tábuas. */
function drawCrate(art: PixelArt, rng: Rng, d: DecalDef): void {
  for (let y = d.y; y < d.y + d.h; y += 6) {
    art.rect(d.x, y, d.w, 5, { color: shadeRGB(C.board, rng.range(0.9, 1.1)), height: 0.5 });
    art.rect(d.x, y + 5, d.w, 1, { color: C.gap, height: 0.2 });
  }
  for (let k = 0; k < d.w; k++) art.rect(d.x + k, d.y + Math.round((k * (d.h - 3)) / d.w), 2, 3, { color: C.frame, height: 0.9 });
  art.frame(d.x, d.y, d.w, d.h, 3, { color: C.frame, height: 1 });
  for (const [cx, cy] of [[1, 1], [d.w - 2, 1], [1, d.h - 2], [d.w - 2, d.h - 2]]) art.pixel(d.x + cx, d.y + cy, { color: C.nail, height: 1 });
}

/** Pilha de balas de canhão vista de cima, dentro da moldura da caixa. */
function drawAmmoTop(art: PixelArt, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.hole, height: 0.1 });
  for (let j = 3; j + 5 <= d.h - 2; j += 5) {
    for (let i = 3 + (j % 10 === 3 ? 0 : 2); i + 5 <= d.w - 2; i += 5) {
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 5; x++) {
          const dist = Math.hypot(x - 2, y - 2);
          if (dist > 2.4) continue;
          const light = x + y < 3 ? C.ironLight : dist > 1.6 ? shadeRGB(C.iron, 0.7) : C.iron;
          art.pixel(d.x + i + x, d.y + j + y, { color: light, height: 1 - dist / 3 });
        }
      }
    }
  }
  art.frame(d.x, d.y, d.w, d.h, 2, { color: C.frame, height: 1 });
}

/** Lateral da caixa de munição: tábuas com moldura e alças de corda. */
function drawAmmoSide(art: PixelArt, rng: Rng, d: DecalDef): void {
  for (let y = d.y; y < d.y + d.h; y += 4) {
    art.rect(d.x, y, d.w, 3, { color: shadeRGB(C.board, rng.range(0.9, 1.1)), height: 0.5 });
    art.rect(d.x, y + 3, d.w, 1, { color: C.gap, height: 0.2 });
  }
  art.frame(d.x, d.y, d.w, d.h, 2, { color: C.frame, height: 1 });
  art.rect(d.x + 9, d.y + 6, 6, 1, { color: C.paper, height: 1 });
}

/** Fogão de ferro: chapa com rebites e a porta da fornalha com o fogo aceso. */
function drawStoveFront(art: PixelArt, rng: Rng, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.iron, height: 0.6 });
  art.noise(rng, 0.08, d.x, d.y, d.w, d.h);
  const door = { x: d.x + 6, y: d.y + 4, w: 12, h: 8 };
  art.rect(door.x, door.y, door.w, door.h, { color: C.hole, height: 0.1 });
  for (let i = 0; i < door.w - 2; i++) {
    const flame = 1 + rng.int(4);
    art.rect(door.x + 1 + i, door.y + 1, 1, flame, { color: i % 3 === 0 ? C.paper : C.fire, height: 0.2 });
  }
  for (let i = 1; i < door.w; i += 3) art.rect(door.x + i, door.y, 1, door.h, { color: C.ironLight, height: 0.8 });
  art.frame(door.x - 1, door.y - 1, door.w + 2, door.h + 2, 1, { color: C.ironLight, height: 1 });
  art.rect(d.x, d.y + d.h - 3, d.w, 3, { color: C.ironLight, height: 1 });
  for (const x of [d.x + 1, d.x + d.w - 2]) for (const y of [d.y + 1, d.y + d.h - 5]) art.pixel(x, y, { color: C.ironLight, height: 1.2 });
}

/** Tijolos com argamassa. */
function drawBricks(art: PixelArt, rng: Rng, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.mortar, height: 0.2 });
  for (let row = 0; row * 3 < d.h; row++) {
    for (let x = d.x + (row % 2 ? -3 : 0); x < d.x + d.w; x += 6) {
      const x0 = Math.max(x, d.x);
      const x1 = Math.min(x + 5, d.x + d.w);
      art.rect(x0, d.y + row * 3, x1 - x0, 2, { color: shadeRGB(C.brick, rng.range(0.85, 1.1)), height: 0.8 });
    }
  }
}

/** Frente de baú: tábuas, cintas de ferro e fechadura. */
function drawChest(art: PixelArt, rng: Rng, d: DecalDef): void {
  for (let y = d.y; y < d.y + d.h; y += 4) {
    art.rect(d.x, y, d.w, 3, { color: shadeRGB(C.board, rng.range(0.85, 1.05)), height: 0.5 });
    art.rect(d.x, y + 3, d.w, 1, { color: C.gap, height: 0.2 });
  }
  for (const x of [d.x + 3, d.x + d.w - 5]) art.rect(x, d.y, 2, d.h, { color: C.iron, height: 1 });
  art.rect(d.x, d.y + d.h - 6, d.w, 1, { color: C.frameDark, height: 0.3 });
  art.rect(d.x + d.w / 2 - 2, d.y + d.h - 9, 4, 4, { color: C.trim, height: 1.1 });
  art.pixel(d.x + d.w / 2, d.y + d.h - 8, { color: C.hole });
  art.frame(d.x, d.y, d.w, d.h, 1, { color: C.iron, height: 1 });
}

/** Tampo de madeira com um mapa aberto, rota tracejada e um X. */
function drawMapTop(art: PixelArt, rng: Rng, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.darkWood, height: 0.5 });
  const m = { x: d.x + 4, y: d.y + 3, w: d.w - 8, h: d.h - 6 };
  art.rect(m.x, m.y, m.w, m.h, { color: C.paper, height: 0.8 });
  art.noise(rng, 0.06, m.x, m.y, m.w, m.h);
  // Ilha e rota.
  art.rect(m.x + 3, m.y + 4, 6, 4, { color: shadeRGB(C.paper, 0.75), height: 0.8 });
  art.rect(m.x + 4, m.y + 5, 4, 2, { color: shadeRGB(C.ink, 1.2), height: 0.8 });
  for (let i = 0; i < 12; i += 2) art.pixel(m.x + 10 + i, m.y + 6 + Math.round(Math.sin(i / 3) * 2), { color: C.ink });
  art.pixel(m.x + m.w - 4, m.y + m.h - 4, { color: C.book });
  art.pixel(m.x + m.w - 3, m.y + m.h - 3, { color: C.book });
  art.pixel(m.x + m.w - 4, m.y + m.h - 3, { color: C.book });
  art.pixel(m.x + m.w - 3, m.y + m.h - 4, { color: C.book });
  art.frame(m.x, m.y, m.w, m.h, 1, { color: shadeRGB(C.paper, 0.8), height: 0.8 });
}

/** Estante com prateleiras de livros e rolos de mapa. */
function drawShelf(art: PixelArt, rng: Rng, d: DecalDef): void {
  art.rect(d.x, d.y, d.w, d.h, { color: C.hole, height: 0.1 });
  for (let y = d.y + 2; y + 9 <= d.y + d.h - 2; y += 9) {
    let x = d.x + 2;
    while (x < d.x + d.w - 3) {
      const scroll = rng.chance(0.25);
      const w = scroll ? 3 : 2;
      const h = scroll ? 3 : 5 + rng.int(3);
      const color = scroll ? C.paper : shadeRGB([C.book, C.ink, C.frame][rng.int(3)], rng.range(0.9, 1.2));
      art.rect(x, y + 1, Math.min(w, d.x + d.w - 2 - x), h, { color, height: 0.7 });
      x += w + (rng.chance(0.2) ? 1 : 0);
    }
    art.rect(d.x, y, d.w, 1, { color: C.frame, height: 1 });
  }
  art.frame(d.x, d.y, d.w, d.h, 2, { color: C.frame, height: 1 });
}

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

/** Desenho ainda na grade de 64 × 64, ampliado 2× até ser refeito em 128 × 128. */
const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({
    name,
    seed,
    normalStrength,
    draw(art: PixelArt, rng: Rng) {
      const old = new PixelArt(OLD_SIZE);
      draw(old, rng);
      for (let y = 0; y < art.size; y++) {
        for (let x = 0; x < art.size; x++) art.pixel(x, y, { color: old.getColor(x >> 1, y >> 1), height: old.getHeight(x >> 1, y >> 1) });
      }
    },
  }) as const;

/** Superfícies dos navios; cada uma vira uma camada da texture array, nesta ordem. */
export const SURFACES = [
  surface('deck', 11, 1.4, (art, rng) => {
    planksAlongV(art, rng, C.deck);
    art.noise(rng, 0.05);
  }),
  surface('hullPlanks', 23, 1.2, (art, rng) => {
    planksAlongU(art, rng, C.hullWood, C.hullSeam, true);
    art.noise(rng, 0.05);
  }),
  surface('hullTar', 37, 0.6, (art, rng) => {
    planksAlongU(art, rng, C.tar, C.tarSeam, false);
    art.noise(rng, 0.12);
    for (let k = 0; k < 40; k++) art.raise(rng.int(OLD_SIZE), rng.int(OLD_SIZE), 2, 1, -0.4);
  }),
  /** Tábua pintada em tom claro: o vértice aplica a cor da faixa de cada navio. */
  surface('hullPaint', 41, 1.2, (art, rng) => {
    planksAlongU(art, rng, C.paint, C.paintSeam, true);
    for (let k = 0; k < 18; k++) art.shade(rng.int(OLD_SIZE), rng.int(OLD_SIZE), 1 + rng.int(3), 1, 0.72);
    art.noise(rng, 0.04);
  }),
  surface('mastWood', 53, 1.3, (art, rng) => {
    for (let x = 0; x < OLD_SIZE; x++) art.rect(x, 0, 1, OLD_SIZE, { color: shadeRGB(C.mast, rng.range(0.9, 1.08)), height: 0.3 });
    grain(art, rng, 0, 0, OLD_SIZE, OLD_SIZE, 30, true);
    // Anel de ferro a cada 2 m, com rebites.
    art.rect(0, 56, OLD_SIZE, 6, { color: C.iron, height: 1 });
    art.rect(0, 61, OLD_SIZE, 1, { color: C.ironLight, height: 0.8 });
    art.rect(0, 56, OLD_SIZE, 1, { color: shadeRGB(C.iron, 0.7), height: 0.8 });
    for (let x = 2; x < OLD_SIZE; x += 8) art.pixel(x, 58, { color: C.ironLight, height: 1.3 });
    art.noise(rng, 0.04);
  }),
  /** Lona das velas: trama e painéis verticais de 0,5 m com costura dupla. */
  surface('canvas', 67, 0.8, (art, rng) => {
    art.fill({ color: C.canvas, height: 0.5 });
    for (let y = 0; y < OLD_SIZE; y++) for (let x = 0; x < OLD_SIZE; x++) if ((x + y) % 2 === 0) art.shade(x, y, 1, 1, 0.97);
    for (let x = 0; x < OLD_SIZE; x += 16) {
      art.rect(x, 0, 1, OLD_SIZE, { color: shadeRGB(C.canvas, 0.84), height: 1 });
      art.rect(x + 1, 0, 1, OLD_SIZE, { color: shadeRGB(C.canvas, 0.93), height: 0.8 });
      for (let y = 0; y < OLD_SIZE; y += 3) art.pixel(x + 1, y, { color: shadeRGB(C.canvas, 0.8) });
    }
    art.noise(rng, 0.03);
  }),
  /** Tecido da bandeira em tom claro: o vértice aplica a cor. */
  surface('cloth', 71, 0.6, (art, rng) => {
    art.fill({ color: C.cloth, height: 0 });
    for (let y = 0; y < OLD_SIZE; y++) {
      for (let x = 0; x < OLD_SIZE; x++) if ((x + y) % 2 === 0) art.pixel(x, y, { color: shadeRGB(C.cloth, 0.9), height: 0.2 });
    }
    art.noise(rng, 0.04);
  }),
  surface('window', 83, 1.6, (art, rng) => {
    art.fill({ color: C.darkWood, height: 0.5 });
    drawWindow(art, rng, half(DECALS.galleryWindow), 2, 3);
    drawWindow(art, rng, half(DECALS.smallWindow), 2, 2);
  }),
  surface('door', 97, 1.4, (art, rng) => {
    art.fill({ color: C.darkWood, height: 0.5 });
    drawDoor(art, rng, half(DECALS.tallDoor));
    drawDoor(art, rng, half(DECALS.shortDoor));
  }),
  surface('gunport', 101, 1.6, (art, rng) => {
    art.fill({ color: C.darkWood, height: 0.5 });
    drawGunport(art, half(DECALS.largeGunport));
    drawGunport(art, half(DECALS.smallGunport));
    art.noise(rng, 0.06);
  }),
  /** Grade da escotilha: barras de 3 px a cada 8 px, vãos escuros. */
  surface('grating', 103, 1.6, (art, rng) => {
    for (let y = 0; y < OLD_SIZE; y++) {
      for (let x = 0; x < OLD_SIZE; x++) {
        const barX = x % 8 < 3;
        const barY = y % 8 < 3;
        if (barX || barY) art.pixel(x, y, { color: shadeRGB(C.grate, barY ? 1.06 : 0.94), height: barY ? 1 : 0.85 });
        else art.pixel(x, y, { color: C.hole, height: 0 });
      }
    }
    art.noise(rng, 0.06);
  }),
  /** Madeira clara de friso e alcatrate: o vértice aplica a cor do friso de cada navio. */
  surface('trim', 107, 1.0, (art, rng) => {
    art.fill({ color: C.trim, height: 1 });
    grain(art, rng, 0, 0, OLD_SIZE, OLD_SIZE, 30, false);
    for (let y = 0; y < OLD_SIZE; y += 16) art.rect(0, y, OLD_SIZE, 1, { color: shadeRGB(C.trim, 0.7), height: 0.4 });
    art.noise(rng, 0.04);
  }),
  surface('darkWood', 109, 1.0, (art, rng) => {
    planksAlongU(art, rng, C.darkWood, shadeRGB(C.darkWood, 0.5), false);
    art.noise(rng, 0.06);
  }),
  /** Ferro fundido: aros em relevo a cada 0,5 m ao longo de v. */
  surface('iron', 113, 1.2, (art, rng) => {
    art.fill({ color: C.iron, height: 0.3 });
    art.noise(rng, 0.1);
    for (let y = 0; y < OLD_SIZE; y += 16) {
      art.rect(0, y, OLD_SIZE, 3, { color: C.ironLight, height: 1 });
      art.rect(0, y + 2, OLD_SIZE, 1, { color: shadeRGB(C.iron, 0.7), height: 0.8 });
    }
  }),
  /**
   * Forro interno do casco: tábuas mais estreitas (6 px) e escuras, ao longo de u, com
   * cavernas verticais em relevo a cada 0,5 m.
   */
  surface('hullLining', 131, 1.2, (art, rng) => {
    for (let y = 0; y < OLD_SIZE; y += 6) {
      art.rect(0, y, OLD_SIZE, 5, { color: shadeRGB(C.lining, rng.range(0.85, 1.1)), height: 0.5 });
      art.rect(0, y + 5, OLD_SIZE, 1, { color: C.gap, height: 0.2 });
      grain(art, rng, 0, y, OLD_SIZE, 5, 4, false);
    }
    for (let x = 0; x < OLD_SIZE; x += 16) {
      art.rect(x, 0, 3, OLD_SIZE, { color: shadeRGB(C.lining, 0.75), height: 1 });
      art.rect(x, 0, 1, OLD_SIZE, { color: shadeRGB(C.lining, 0.95), height: 1 });
    }
    art.noise(rng, 0.05);
  }),
  /** Atlas de carga: barril, caixote e caixa de munição. */
  surface('cargo', 137, 1.3, (art, rng) => {
    art.fill({ color: C.darkWood, height: 0.5 });
    drawBarrelSide(art, rng, half(DECALS.barrelSide));
    drawBarrelTop(art, half(DECALS.barrelTop));
    drawCrate(art, rng, half(DECALS.crate));
    drawAmmoTop(art, half(DECALS.ammoTop));
    drawAmmoSide(art, rng, half(DECALS.ammoSide));
  }),
  /** Atlas de móveis e cozinha: fogão, tijolos, baú, mesa de mapas e estante. */
  surface('furniture', 139, 1.3, (art, rng) => {
    art.fill({ color: C.darkWood, height: 0.5 });
    drawStoveFront(art, rng, half(DECALS.stoveFront));
    drawBricks(art, rng, half(DECALS.stoveBase));
    drawChest(art, rng, half(DECALS.chestFront));
    drawMapTop(art, rng, half(DECALS.mapTop));
    drawShelf(art, rng, half(DECALS.shelf));
  }),
  /** Entalhes e ornamentos (decalques), em madeira clara para receber a cor de friso. */
  surface('ornament', 127, 1.5, (art) => {
    art.fill({ color: C.trim, height: 0.5 });
    drawCarving(art, half(DECALS.sternCarving));
    drawCarving(art, half(DECALS.shortCarving));
  }),
] as const satisfies readonly SurfaceDef[];

export type SurfaceName = (typeof SURFACES)[number]['name'];

const LAYERS = new Map<string, number>(SURFACES.map((s, i) => [s.name, i]));

/** Índice da camada de uma superfície na texture array. */
export const surfaceLayer = (name: SurfaceName): number => LAYERS.get(name)!;

/** Desenha uma superfície (determinística pela semente). */
export function drawSurface(def: SurfaceDef): PixelArt {
  const art = new PixelArt(LAYER_SIZE);
  def.draw(art, new Rng(def.seed));
  return art;
}

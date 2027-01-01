import { PALETTE } from './palette';
import { shiftRGB, type PixelArt, type RGB, type Rng } from './pixel-art';
import { EMBLEM_CELL } from './surface-material';
import { repaint } from './surface-textures';
import { SURFACES, surfaceLayer, type SurfaceDef } from './surfaces';

/** Os oito emblemas, na ordem das células. */
export const EMBLEM_NAMES = {
  octopus: 'Polvo',
  sun: 'Sol na água',
  ray: 'Raia',
  crab: 'Caranguejo',
  shell: 'Náutilo',
  lighthouse: 'Farol',
  whale: 'Cauda de baleia',
  hourglass: 'Ampulheta',
} as const;
export type EmblemName = keyof typeof EMBLEM_NAMES;

/** Três células por linha, com dois pixels entre uma e outra. */
const PER_ROW = 3;
const STEP = EMBLEM_CELL + 2;

/** O canto da célula de um emblema na camada, em pixels. */
export function emblemSpot(name: EmblemName): readonly [x: number, y: number] {
  const n = Object.keys(EMBLEM_NAMES).indexOf(name);
  return [1 + STEP * (n % PER_ROW), 1 + STEP * Math.floor(n / PER_ROW)];
}

/** O que há num pixel: nada, a tinta do emblema, osso, ouro ou traço escuro. */
type Ink = 0 | 1 | 2 | 3 | 4;
type Point = readonly [x: number, y: number];

/** Recorte de 32 × 32 pixels, com a origem no meio e o y para cima. */
class Stencil {
  private readonly pixels = new Map<string, Ink>();

  at(x: number, y: number): Ink {
    return this.pixels.get(`${x},${y}`) ?? 0;
  }

  fill(ink: Ink, inside: (x: number, y: number) => boolean): this {
    for (let y = -16; y < 16; y++) for (let x = -16; x < 16; x++) if (inside(x + 0.5, y + 0.5)) this.pixels.set(`${x},${y}`, ink);
    return this;
  }

  oval(ink: Ink, cx: number, cy: number, rx: number, ry = rx): this {
    return this.fill(ink, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
  }

  /** Traço por vários pontos, que afina de uma largura a outra. */
  stroke(ink: Ink, points: readonly Point[], from: number, to = from): this {
    return this.fill(ink, (x, y) =>
      points.slice(1).some(([bx, by], i) => {
        const [ax, ay] = points[i];
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
        const width = from + ((to - from) * (i + t)) / (points.length - 1);
        return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) <= width / 2;
      }),
    );
  }

  shape(ink: Ink, points: readonly Point[]): this {
    return this.fill(ink, (x, y) => {
      let inside = false;
      points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];
        if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
      });
      return inside;
    });
  }

  /** O mesmo, dos dois lados do meio. */
  both(draw: (side: 1 | -1) => void): this {
    draw(1);
    draw(-1);
    return this;
  }
}

const mirror = (side: number, points: readonly Point[]): Point[] => points.map(([x, y]) => [x * side, y]);
/** Água em ondas, com a crista a cada 11 pixels. */
const waves = (s: Stencil, y0: number, reach = 15): Stencil => s.fill(2, (x, y) => Math.abs(x) < reach && Math.abs(y - y0 - 1.6 * Math.sin((x / 11) * 2 * Math.PI)) < 1.5);

const DRAWINGS: Readonly<Record<EmblemName, (s: Stencil) => void>> = {
  octopus: (s) => {
    s.both((k) => {
      s.stroke(1, mirror(k, [[4, 0], [10, -2], [14, 2], [13, 7], [10, 7]]), 4, 2);
      s.stroke(1, mirror(k, [[4, -2], [9, -7], [14, -7], [14, -3]]), 4, 2);
      s.stroke(1, mirror(k, [[2, -3], [4, -10], [9, -14], [12, -12]]), 4, 2);
      s.stroke(1, mirror(k, [[1, -4], [1.6, -13]]), 3, 2);
    });
    s.oval(1, 0, 6, 7.6, 9);
    s.both((k) => {
      s.oval(2, k * 3.5, 3, 2.3).oval(4, k * 3, 2.6, 1.1);
      for (const [x, y] of [[9, -2], [9, -7], [5, -10]]) s.oval(2, k * x, y, 0.9);
    });
  },
  sun: (s) => {
    for (let n = 0; n < 7; n++) {
      const a = ((n * 30 + 0) * Math.PI) / 180;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      s.shape(n % 2 ? 3 : 1, [[9 * c - 2.6 * d, -1 + 9 * d + 2.6 * c], [16 * c, -1 + 16 * d], [9 * c + 2.6 * d, -1 + 9 * d - 2.6 * c]]);
    }
    s.fill(1, (x, y) => Math.hypot(x, y + 1) < 8 && y > -4);
    s.fill(3, (x, y) => Math.hypot(x, y + 1) < 4.5 && y > -4);
    waves(s, -7);
    waves(s, -13, 10);
  },
  ray: (s) => {
    s.stroke(1, [[0, -5], [1.5, -10], [-1, -15.5]], 3, 1.6);
    s.both((k) => {
      s.shape(1, mirror(k, [[-0.5, 11], [5, 10], [9, 6], [16, 0], [15, -2.5], [8, -2], [4, -6], [-0.5, -8]]));
      s.stroke(1, mirror(k, [[3, 10], [4.5, 15]]), 3, 2);
      s.oval(4, k * 4.6, 8, 1.1);
      for (const [x, y, r] of [[8.5, 2, 1.7], [4.5, 2.5, 1.5], [4, -2.5, 1.2]]) s.oval(2, k * x, y, r);
    });
  },
  crab: (s) => {
    s.both((k) => {
      for (const [x, y] of [[14, -2], [14, -8], [10, -13]]) s.stroke(1, mirror(k, [[6, -3], [x - 1, y + 3], [x, y - 1]]), 2.6, 1.8);
      s.stroke(1, mirror(k, [[7, 1], [13, 3], [12, 8]]), 3.4);
      s.oval(1, k * 11, 10.5, 4.6, 5);
      s.shape(0, mirror(k, [[7, 16], [12, 16], [10, 9.5]]));
      s.stroke(4, mirror(k, [[3, 4], [3.5, 8]]), 1.6);
      s.oval(2, k * 3.5, 9, 2);
    });
    s.oval(1, 0, -2, 9.4, 6.8);
    s.both((k) => void s.oval(2, k * 4.5, 0, 1.4)).oval(2, 0, -3.5, 1.4).stroke(4, [[-5, -6], [0, -7], [5, -6]], 1);
  },
  shell: (s) => {
    // Espiral: o raio cresce uma volta inteira, da boca à boca.
    const grow = (x: number, y: number) => {
      const turn = ((Math.atan2(y, x + 1) / (2 * Math.PI) + 1.25) % 1);
      return { r: Math.hypot(x + 1, y), turn, edge: 7 + 8.6 * turn };
    };
    s.fill(1, (x, y) => grow(x, y).r < grow(x, y).edge);
    s.fill(2, (x, y) => {
      const { r, turn, edge } = grow(x, y);
      return r < edge && r > edge - 6.5 && Math.floor(turn * 15) % 2 === 1 && turn < 0.87;
    });
    s.fill(4, (x, y) => {
      const { r, edge } = grow(x, y);
      return Math.abs(r - (edge - 7.5)) < 0.8 && r > 1.5;
    });
    s.oval(3, -1, 0, 2);
  },
  lighthouse: (s) => {
    s.both((k) => void s.shape(3, mirror(k, [[3, 10], [16, 15], [16, 5]])));
    s.shape(1, [[-5, -11], [5, -11], [3.4, 6], [-3.4, 6]]);
    for (const y of [-6.5, 0.5]) s.fill(2, (x, at) => at > y && at < y + 3.5 && Math.abs(x) < 4.6 - 0.095 * (at + 11));
    s.shape(4, [[-5, 5.5], [5, 5.5], [5, 7.4], [-5, 7.4]]);
    s.shape(3, [[-3, 7], [3, 7], [3, 12], [-3, 12]]);
    s.shape(1, [[-5, 11.6], [5, 11.6], [0, 16.5]]);
    s.shape(4, [[-1.6, -11], [1.6, -11], [1.6, -7.6], [-1.6, -7.6]]);
    s.shape(1, [[-13, -16], [13, -16], [9, -11.6], [2, -10.6], [-6, -11], [-11, -13]]);
  },
  whale: (s) => {
    s.both((k) => void s.shape(1, mirror(k, [[-0.5, 6], [3, 10], [9, 13.5], [15.6, 14.5], [13, 8], [8, 3.5], [3, 1], [2.6, -3], [6, -10], [-0.5, -10]])));
    s.both((k) => void s.stroke(2, mirror(k, [[3, 6], [8, 9.5], [12, 11.5]]), 1.6, 1));
    waves(s, -8);
    waves(s, -13.5, 11);
  },
  hourglass: (s) => {
    s.shape(2, [[-8, 12], [8, 12], [7, 6], [1, 0], [7, -6], [8, -12], [-8, -12], [-7, -6], [-1, 0], [-7, 6]]);
    s.shape(1, [[-6, 6], [6, 6], [0.9, 0.5], [0.9, -6], [6.6, -12], [-6.6, -12], [-0.9, -6], [-0.9, 0.5]]);
    s.both((k) => void s.shape(4, mirror(k, [[9, -12], [11, -12], [11, 12], [9, 12]])));
    for (const y of [11, -15]) s.shape(3, [[-13, y], [13, y], [13, y + 4], [-13, y + 4]]);
  },
};

const BONE = PALETTE.paper;
const GOLD = PALETTE.gold;
const DARK: RGB = [34, 26, 26];

/** Recorte pintado: contorno escuro de 2 pixels e um filete claro em volta, para se ler sobre vela clara ou escura. */
function drawEmblem(art: PixelArt, name: EmblemName): void {
  const s = new Stencil();
  DRAWINGS[name](s);
  const [x0, y0] = emblemSpot(name);
  const near = (x: number, y: number, reach: number): boolean => {
    const k = Math.ceil(reach);
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) if (Math.hypot(i, j) <= reach && s.at(x + i, y + j)) return true;
    return false;
  };
  for (let j = 0; j < EMBLEM_CELL; j++) {
    for (let i = 0; i < EMBLEM_CELL; i++) {
      const [x, y, px, py] = [i - 20, j - 20, x0 + i, y0 + j];
      const ink = s.at(x, y);
      const ramp = ink === 1 ? PALETTE.paint : ink === 3 ? GOLD : BONE;
      // Luz no alto, à esquerda.
      const lit = s.at(x, y + 1) !== ink || s.at(x - 1, y) !== ink ? 0.55 : s.at(x, y - 1) !== ink || s.at(x + 1, y) !== ink ? -0.3 : (x - y + 40) % 7 === 0 ? -0.1 : 0;
      if (ink && ink !== 4) art.pixel(px, py, { color: shiftRGB(ink === 3 ? shiftRGB(GOLD.base, 0.35, GOLD) : ramp.base, lit, ramp), height: 0.7 + lit * 0.2 });
      else if (ink === 4 || near(x, y, 2.3)) art.pixel(px, py, { color: DARK, height: 0.45 });
      else if (near(x, y, 3.3)) art.pixel(px, py, { color: BONE.light, height: 0.55 });
      else continue;
      art.setAlpha(px, py, 1);
      if (ink === 1) art.setGlow(px, py, 1);
    }
  }
}

function drawEmblems(art: PixelArt, _: Rng): void {
  // O fundo some, mas a cor dele entra na borda dos mipmaps: clara, como o filete.
  art.fill({ color: BONE.light, height: 0.5 });
  for (let y = 0; y < art.size; y++) for (let x = 0; x < art.size; x++) art.setAlpha(x, y, 0);
  art.setGlow(0, 0, 0);
  for (const name of Object.keys(EMBLEM_NAMES) as EmblemName[]) drawEmblem(art, name);
}

/** A camada pintada. O alfa é o recorte, e o do normal map, onde não há tinta do emblema. */
export const EMBLEM_LAYER: SurfaceDef = { ...SURFACES[surfaceLayer('emblems')], draw: drawEmblems };

let painted = false;
/** Pinta a camada, uma vez só. A textura inteira sobe de novo: faça-o numa espera. */
export function paintEmblems(): void {
  if (!painted) repaint(EMBLEM_LAYER);
  painted = true;
}

/** O que as nuvens de bom tempo fazem fora do céu: a sombra no mundo e as manchas no reflexo da água. Puro. */
import { CLOUD_HEIGHT, type Cloud } from '../climate/clouds';
import { clamp } from '../core/math';
import type { Direction } from '../atmosphere/day';

/** Lado do mapa de sombras das nuvens, em texels, e do texel, em metros: 1.920 m para cada lado do olho. */
export const SHADE_SIZE = 64;
export const SHADE_STEP = 60;
/** Largura da rampa na beira: dela, o shader tira a linha em blocos. */
const SHADE_EDGE = 180;
/** Abaixo desta altura o astro lançaria as sombras para além das nuvens que existem. */
const LOWEST_SUN = 0.25;

/** Mapa do reflexo: rumos por alturas (do horizonte ao alto). */
export const MIRROR_SIZE = { around: 64, up: 16 } as const;

/** As bolas vistas de cima: uma no meio e duas aos lados, conforme a semente. */
const lobes = ({ x, z, width, seed }: Cloud) => {
  const turn = 2 * Math.PI * seed;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [
    { x, z, r: 0.34 * width },
    { x: x + 0.28 * width * cos, z: z + 0.28 * width * sin, r: (0.2 + 0.1 * ((seed * 7) % 1)) * width },
    { x: x - 0.3 * width * cos, z: z - 0.24 * width * sin, r: (0.2 + 0.1 * ((seed * 13) % 1)) * width },
  ];
};

/** Canto noroeste do mapa em volta do olho, preso à grade do mundo: andar não faz a sombra tremer. */
export const shadeCorner = (v: number): number => (Math.floor(v / SHADE_STEP) - SHADE_SIZE / 2) * SHADE_STEP;

/** Pinta em `out` a sombra que as nuvens lançam ao nível do mar: 127,5 é a beira, 255 é dentro e 0, fora. */
export function paintShade(out: Uint8Array, clouds: readonly Cloud[], sun: Direction, eyeX: number, eyeZ: number): void {
  out.fill(0);
  const reach = CLOUD_HEIGHT / Math.max(sun.y, LOWEST_SUN);
  const [left, top] = [shadeCorner(eyeX) + sun.x * reach, shadeCorner(eyeZ) + sun.z * reach];
  for (const cloud of clouds) {
    for (const { x, z, r } of lobes(cloud)) {
      const [u, v, span] = [(x - left) / SHADE_STEP - 0.5, (z - top) / SHADE_STEP - 0.5, (r + SHADE_EDGE / 2) / SHADE_STEP];
      if (u + span < 0 || v + span < 0 || u - span > SHADE_SIZE || v - span > SHADE_SIZE) continue;
      for (let j = Math.max(0, Math.ceil(v - span)); j <= Math.min(SHADE_SIZE - 1, v + span); j++) {
        for (let i = Math.max(0, Math.ceil(u - span)); i <= Math.min(SHADE_SIZE - 1, u + span); i++) {
          const inside = 0.5 + (r - Math.hypot(i - u, j - v) * SHADE_STEP) / SHADE_EDGE;
          const at = j * SHADE_SIZE + i;
          out[at] = Math.max(out[at], Math.round(255 * clamp(inside, 0, 1)));
        }
      }
    }
  }
}

/** Pinta em `out` as nuvens do céu em manchas largas, por rumo e altura, para o reflexo na água. */
export function paintMirror(out: Uint8Array, clouds: readonly Cloud[], eye: { readonly x: number; readonly y: number; readonly z: number }): void {
  out.fill(0);
  const { around, up } = MIRROR_SIZE;
  for (const { x, z, width, height } of clouds) {
    const [dx, dz] = [x - eye.x, z - eye.z];
    const away = Math.hypot(dx, dz, CLOUD_HEIGHT);
    const u = (Math.atan2(dx, -dz) / (2 * Math.PI) + 0.5) * around - 0.5;
    const v = (Math.asin((CLOUD_HEIGHT - eye.y + height / 2) / away) / (Math.PI / 2)) * up - 0.5;
    // Uma nuvem menor que um texel deixa nele só a parte que cobre.
    const [wide, high] = [(width / away / (2 * Math.PI)) * around, ((height / away) / (Math.PI / 2)) * up];
    const [halfU, halfV] = [Math.max(wide, 1) / 2 + 0.5, Math.max(high, 1) / 2 + 0.5];
    const full = 255 * Math.min(1, wide) * Math.min(1, high);
    for (let j = Math.max(0, Math.ceil(v - halfV)); j <= Math.min(up - 1, v + halfV); j++) {
      for (let i = Math.ceil(u - halfU); i <= u + halfU; i++) {
        const at = j * around + (((i % around) + around) % around);
        out[at] = Math.max(out[at], Math.round(full * clamp(Math.min(halfU - Math.abs(i - u), halfV - Math.abs(j - v)), 0, 1)));
      }
    }
  }
}

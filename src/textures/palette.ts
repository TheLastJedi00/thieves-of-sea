import { hex, type Material } from './pixel-art';

const material = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });

/**
 * Paleta medieval / Grandes Navegações: cada material tem a sombra profunda (fresta, AO), a
 * base e o realce (chanfro ao sol). `shiftRGB` percorre a rampa: ±0,5 dá a sombra e a luz.
 */
export const PALETTE = {
  oak: material('#231712', '#744729', '#b88052'),
  deck: material('#2b1e16', '#a47949', '#dec088'),
  darkWood: material('#191210', '#4d3424', '#846146'),
  lining: material('#1c1412', '#593b27', '#8c6648'),
  mast: material('#251914', '#7c5130', '#bd8d5e'),
  tar: material('#0f0e10', '#2f2620', '#4e4538'),
  iron: material('#15171e', '#393e4a', '#7b8496'),
  rust: material('#331810', '#854222', '#a85c32'),
  canvas: material('#7a6b55', '#d8ccb0', '#f7f2e4'),
  /** Bases claras e neutro-quentes: a cor do navio vem da tinta do vértice. */
  paint: material('#4b4644', '#ded8cf', '#fbf8f3'),
  trim: material('#5a5046', '#d4cabd', '#fcf8f0'),
} satisfies Record<string, Material>;

/** Limo e sal nas obras vivas. */
export const ALGAE = hex('#39402f');

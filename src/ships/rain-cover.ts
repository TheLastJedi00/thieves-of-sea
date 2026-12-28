import { lerp } from '../core/math';
import type { HullShape } from './hull-shape';
import type { ShipLayout } from './layout';
import type { ShipConfig } from './types';

/** Limite de trechos de um navio: tamanho do array no shader da chuva. */
export const MAX_COVER_SPANS = 24;
/** Comprimento máximo de um trecho, como fração do casco: o tosado curva pouco dentro dele. */
const SPAN = 1 / 12;
/** Folga acima do convés e além do costado, em metros, contra a curva entre as amostras. */
const CLEARANCE = 0.03;
/** Amostras da largura por trecho, em Z e em altura. */
const WIDTH_SAMPLES = 6;

/** Trecho do navio, ao longo de Z, coberto pelo convés mais alto. Tudo no espaço do navio. */
export interface CoverSpan {
  readonly z0: number;
  readonly z1: number;
  /** Altura do convés em `z0` e em `z1`: a céu aberto acima dela, abrigado abaixo. */
  readonly y0: number;
  readonly y1: number;
  /** Meia-largura do costado (e das varandas), até onde vale o abrigo. */
  readonly halfWidth: number;
}

/**
 * Onde a chuva não cai: abaixo do convés mais alto de cada trecho. Contém todos os cômodos, que
 * ficam sob esse convés, e nada do lado de fora das janelas.
 */
export function rainCover(config: ShipConfig, shape: HullShape, { gallery }: Pick<ShipLayout, 'gallery'>): CoverSpan[] {
  const castleAt = (s: number): number => Math.max(0, ...config.castles.filter((c) => s > c.from && s < c.to).map((c) => c.height));
  const [sternTop, bowTop] = [0, 1].map((s) => shape.mainDeckY(s) + castleAt(s === 0 ? 1e-6 : 1 - 1e-6));
  // Do meio do espelho curvo à ponta da roda, que avançam além do casco na linha d'água.
  const [stern, bow] = [Math.max(shape.transomZ(0, sternTop), shape.z(0)), Math.min(shape.zAt(1, bowTop), shape.z(1))];
  const inner = [...Array.from({ length: Math.round(1 / SPAN) - 1 }, (_, i) => (i + 1) * SPAN), ...config.castles.flatMap((c) => [c.from, c.to])]
    .filter((s) => s > 0 && s < 1)
    .map((s) => shape.z(s));
  const cuts = [...new Set([bow, stern, ...inner, ...(gallery ? [gallery.zAft, gallery.zFore] : [])])].sort((a, b) => a - b);

  const spans: CoverSpan[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const [z0, z1] = [cuts[i - 1], cuts[i]];
    if (z1 - z0 < 1e-3) continue;
    const middle = (z0 + z1) / 2;
    const castle = castleAt(Math.min(Math.max(0.5 - middle / shape.length, 1e-6), 1 - 1e-6));
    const roof = (z: number): number => shape.mainDeckY(shape.sAtZ(z, shape.mainDeckY(0.5) + castle)) + castle;
    const top = Math.max(roof(z0), roof(z1));
    let halfWidth = gallery && middle > gallery.zFore && middle < gallery.zAft ? gallery.outer : 0;
    for (let i = 0; i <= WIDTH_SAMPLES; i++) {
      for (let k = 0; k <= WIDTH_SAMPLES; k++) {
        const y = (top * k) / WIDTH_SAMPLES;
        halfWidth = Math.max(halfWidth, shape.halfWidthAt(shape.sAtZ(lerp(z0, z1, i / WIDTH_SAMPLES), y), y));
      }
    }
    spans.push({ z0, z1, y0: roof(z0) + CLEARANCE, y1: roof(z1) + CLEARANCE, halfWidth: halfWidth + CLEARANCE });
  }
  if (spans.length > MAX_COVER_SPANS) throw new Error(`${config.id}: ${spans.length} trechos de abrigo, o limite é ${MAX_COVER_SPANS}`);
  return spans;
}

/** Se o ponto do navio está abrigado da chuva. `RAIN_COVER_GLSL` repete esta conta. */
export function sheltered(cover: readonly CoverSpan[], x: number, y: number, z: number, margin = 0): boolean {
  return cover.some(
    ({ z0, z1, y0, y1, halfWidth }) =>
      z >= z0 - margin && z <= z1 + margin && Math.abs(x) <= halfWidth + margin && y < margin + lerp(y0, y1, Math.min(Math.max((z - z0) / (z1 - z0), 0), 1)),
  );
}

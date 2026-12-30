import { hullSolidOf, type HullLayer, type HullSolid, type OutlinePoint } from '../player/hull-body';
import type { HullShape } from './hull-shape';

/** Distância entre as camadas, em metros. */
const LAYER = 0.1;
/** Pontos da curva do espelho, do eixo à alheta. */
const TRANSOM = [0, 0.25, 0.5, 0.75];

interface Section {
  readonly s: number;
  readonly bottom: number;
  readonly top: number;
}

/** Fração do caminho de uma caverna à outra em que a borda ou a quilha passa pela altura `y`. */
function crossing(a: Section, b: Section, y: number): number {
  const edge = Math.max(a.top, b.top) >= y && Math.min(a.top, b.top) < y ? 'top' : 'bottom';
  return (y - a[edge]) / (b[edge] - a[edge]);
}

/** O casco visto de fora, da quilha ao alcatrate, para quem nada, cai ou salta em volta dele. */
export function hullSolid(shape: HullShape): HullSolid {
  const sections = shape.stations().map((s): Section => {
    const points = shape.section(s);
    return { s, bottom: points[0].y, top: points[points.length - 1].y };
  });
  const pointAt = (s: number, y: number): OutlinePoint => {
    const { x, z } = shape.sectionPointAt(s, y);
    return [z, x];
  };
  const bottom = Math.min(...sections.map((section) => section.bottom));
  const top = Math.max(...sections.map((section) => section.top));
  const layers: HullLayer[] = [];
  for (let i = 0; bottom + i * LAYER <= top; i++) {
    const y = bottom + i * LAYER;
    const outlines: OutlinePoint[][] = [];
    // As cavernas vão da popa à proa; o contorno, com `z` crescente, ao contrário.
    sections.forEach((section, k) => {
      const reaches = y >= section.bottom && y <= section.top;
      const before = sections[k - 1];
      const continues = before !== undefined && y >= before.bottom && y <= before.top;
      if (!reaches && !continues) return;
      const line = continues ? outlines[outlines.length - 1] : [];
      if (!continues) outlines.push(line);
      if (section.s === 0 && y >= shape.counterY) for (const c of TRANSOM) line.push([shape.transomZ(c, y), c * shape.sectionPointAt(0, y).x]);
      // Entre uma caverna que chega a esta altura e outra que não, o casco acaba no meio do caminho.
      if (before && reaches !== continues) line.push(pointAt(before.s + (section.s - before.s) * crossing(before, section, y), y));
      if (reaches) line.push(pointAt(section.s, y));
    });
    layers.push({ y, outlines: outlines.map((points) => points.sort((a, b) => a[0] - b[0])) });
  }
  return hullSolidOf(layers, LAYER);
}

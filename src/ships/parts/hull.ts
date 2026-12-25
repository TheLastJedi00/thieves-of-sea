import { MeshBuilder, v3, type Paint } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { PALETTE, paint as surfacePaint } from '../palette';
import type { ShipColors } from '../types';

const RAIL_WIDTH = 0.16;

/** Costado (incluindo a face interna da amurada, vista com dupla face), espelho de popa e alcatrate. */
export function buildHull(b: MeshBuilder, shape: HullShape, colors: ShipColors): void {
  const paint = surfacePaint('hullPaint', colors.paint);
  const trim = surfacePaint('trim', colors.trim);
  const segmentColors = [PALETTE.hullBottom, PALETTE.hullDark, PALETTE.hullWood, paint];
  const stations = shape.stations();
  const sections = stations.map((s) => shape.section(s));

  for (const side of [1, -1]) {
    for (let i = 0; i < stations.length - 1; i++) {
      const z0 = shape.z(stations[i]);
      const z1 = shape.z(stations[i + 1]);
      const a = sections[i];
      const c = sections[i + 1];
      for (let j = 0; j < a.length - 1; j++) {
        b.quad(
          v3(side * a[j].x, a[j].y, z0),
          v3(side * c[j].x, c[j].y, z1),
          v3(side * c[j + 1].x, c[j + 1].y, z1),
          v3(side * a[j + 1].x, a[j + 1].y, z0),
          segmentColors[j],
        );
      }
      // Alcatrate: faixa horizontal no topo da amurada.
      const ga = a[a.length - 1];
      const gc = c[c.length - 1];
      b.quad(
        v3(side * ga.x, ga.y + 0.02, z0),
        v3(side * gc.x, gc.y + 0.02, z1),
        v3(side * Math.max(gc.x - RAIL_WIDTH, 0), gc.y + 0.02, z1),
        v3(side * Math.max(ga.x - RAIL_WIDTH, 0), ga.y + 0.02, z0),
        trim,
      );
    }
  }

  // Espelho de popa: polígono da seção s = 0 espelhada.
  const stern = sections[0];
  const zStern = shape.z(0);
  const outline = [
    ...stern.map((p) => v3(p.x, p.y, zStern)),
    ...stern
      .slice()
      .reverse()
      .filter((p) => p.x > 0)
      .map((p) => v3(-p.x, p.y, zStern)),
  ];
  const wale = shape.waleY(0);
  b.polygon(outline, (p, q) => ((p.y + q.y) / 2 > wale ? paint : PALETTE.hullDark));
}

/** Convés principal, pulando os trechos cobertos por castelos. */
export function buildMainDeck(b: MeshBuilder, shape: HullShape): void {
  const stations = shape.stations();
  for (let i = 0; i < stations.length - 1; i++) {
    const s0 = stations[i];
    const s1 = stations[i + 1];
    if (shape.underCastle(s0) && shape.underCastle(s1)) continue;
    deckStrip(b, shape, s0, s1, shape.mainDeckY(s0), shape.mainDeckY(s1), PALETTE.deck);
  }
}

/** Faixa de convés entre duas cavernas, encaixada na largura do costado em cada altura. */
export function deckStrip(b: MeshBuilder, shape: HullShape, s0: number, s1: number, y0: number, y1: number, color: Paint): void {
  const w0 = Math.max(shape.halfWidthAt(s0, y0) - 0.02, 0);
  const w1 = Math.max(shape.halfWidthAt(s1, y1) - 0.02, 0);
  const z0 = shape.z(s0);
  const z1 = shape.z(s1);
  b.quad(v3(-w0, y0, z0), v3(w0, y0, z0), v3(w1, y1, z1), v3(-w1, y1, z1), color);
}

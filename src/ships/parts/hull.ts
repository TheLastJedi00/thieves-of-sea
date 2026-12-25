import { Vector3 } from 'three';
import { MeshBuilder, v3, type Paint, type UV } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import { PALETTE, paint as surfacePaint } from '../palette';
import type { ShipColors } from '../types';

const RAIL_WIDTH = 0.16;

/**
 * Costado (incluindo a face interna da amurada, vista com dupla face), espelho de popa e
 * alcatrate. A UV do costado é contínua: u ao longo do comprimento e v pelo arco da seção,
 * a partir da quilha, de modo que as tábuas acompanham a curva do casco. As normais são
 * suavizadas entre cavernas vizinhas para o casco parecer arredondado.
 */
export function buildHull(b: MeshBuilder, shape: HullShape, colors: ShipColors): void {
  const paint = surfacePaint('hullPaint', colors.paint);
  const trim = surfacePaint('trim', colors.trim);
  // Quilha → bojo e bojo → linha d'água em piche; linha d'água → cintado em tábua; acima, a faixa pintada.
  const segmentPaints = [PALETTE.hullBottom, PALETTE.hullBottom, PALETTE.hullWood, paint];
  const stations = shape.stations();
  const sections = stations.map((s) => shape.section(s));
  const rows = sections[0].length;

  for (const side of [1, -1]) {
    const grid = sections.map((section, i) => section.map((p) => v3(side * p.x, p.y, shape.z(stations[i]))));
    const arcs = sections.map((section) => {
      let total = 0;
      return section.map((p, j) => (j === 0 ? 0 : (total += Math.hypot(p.x - section[j - 1].x, p.y - section[j - 1].y))));
    });
    const uv = (i: number, j: number): UV => [stations[i] * shape.length, arcs[i][j]];
    const normals = smoothNormals(grid, side);

    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < rows - 1; j++) {
        b.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1], segmentPaints[j], {
          uvs: [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1), uv(i, j + 1)],
          normals: [normals[i][j], normals[i + 1][j], normals[i + 1][j + 1], normals[i][j + 1]],
        });
      }
      // Alcatrate: faixa horizontal no topo da amurada, com o veio ao longo do casco.
      const ga = sections[i][rows - 1];
      const gc = sections[i + 1][rows - 1];
      const z0 = shape.z(stations[i]);
      const z1 = shape.z(stations[i + 1]);
      const u0 = stations[i] * shape.length;
      const u1 = stations[i + 1] * shape.length;
      b.quad(
        v3(side * ga.x, ga.y + 0.02, z0),
        v3(side * gc.x, gc.y + 0.02, z1),
        v3(side * Math.max(gc.x - RAIL_WIDTH, 0), gc.y + 0.02, z1),
        v3(side * Math.max(ga.x - RAIL_WIDTH, 0), ga.y + 0.02, z0),
        trim,
        { uvs: [[u0, 0], [u1, 0], [u1, RAIL_WIDTH], [u0, RAIL_WIDTH]] },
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
  b.polygon(outline, (p, q) => ((p.y + q.y) / 2 > wale ? paint : PALETTE.hullBottom));
}

/**
 * Normais por vértice de uma grade (cavernas × pontos da seção), pela média das faces
 * vizinhas, apontando para fora do casco (sinal de `side` em X).
 */
function smoothNormals(grid: Vector3[][], side: number): Vector3[][] {
  const normals = grid.map((row) => row.map(() => new Vector3()));
  const e1 = new Vector3();
  const e2 = new Vector3();
  const face = new Vector3();
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      const a = grid[i][j];
      e1.subVectors(grid[i + 1][j + 1], a);
      e2.subVectors(grid[i][j + 1], grid[i + 1][j]);
      // Pela ordem da grade (popa → proa, quilha → alcatrate) a face aponta para +X; o bordo de
      // bombordo é espelhado, então o sinal de `side` a vira para fora.
      face.crossVectors(e1, e2).multiplyScalar(side);
      if (face.lengthSq() < 1e-12) continue;
      face.normalize();
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) normals[i + di][j + dj].add(face);
    }
  }
  for (const row of normals) {
    for (const n of row) {
      if (n.lengthSq() < 1e-12) n.set(side, 0, 0);
      n.normalize();
    }
  }
  return normals;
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

/**
 * Faixa de convés entre duas cavernas, encaixada na largura do costado em cada altura.
 * UV: u através do navio e v ao longo do comprimento, então as tábuas correm de popa a proa.
 */
export function deckStrip(b: MeshBuilder, shape: HullShape, s0: number, s1: number, y0: number, y1: number, paint: Paint): void {
  const w0 = Math.max(shape.halfWidthAt(s0, y0) - 0.02, 0);
  const w1 = Math.max(shape.halfWidthAt(s1, y1) - 0.02, 0);
  const z0 = shape.z(s0);
  const z1 = shape.z(s1);
  const v0 = s0 * shape.length;
  const v1 = s1 * shape.length;
  b.quad(v3(-w0, y0, z0), v3(w0, y0, z0), v3(w1, y1, z1), v3(-w1, y1, z1), paint, {
    uvs: [[-w0, v0], [w0, v0], [w1, v1], [-w1, v1]],
  });
}

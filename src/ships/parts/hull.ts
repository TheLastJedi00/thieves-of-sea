import { Vector3 } from 'three';
import { isDegenerate, MeshBuilder, v3, type Paint, type UV } from '../../core/mesh-builder';
import { BOW_START, PLANK, type HullShape, type SectionPoint } from '../hull-shape';
import { RAIL_WIDTH, type Opening } from '../layout';
import { PAINTS, paint as surfacePaint } from '../paints';
import type { ShipLevel } from '../ship-level';
import type { ShipColors } from '../types';

/** Até esta altura o casco é pintado de piche: a borda fica na fresta mais alta abaixo dela. */
const TAR_LINE = 0.1;
/** Altura da quilha aparente abaixo do casco. */
export const KEEL_HEIGHT = 0.18;

/** Com quantas cavernas, fiadas e facetas do espelho o casco se faz. */
export interface HullDetail {
  readonly stations: readonly number[];
  /** Índices em `shape.levels`. */
  readonly rows: readonly number[];
  readonly facets: number;
  /** Alcatrate e quilha. */
  readonly trimmed: boolean;
}

/** Distância (em s) entre as cavernas de longe: no corpo do navio e na proa, onde a curva fecha. */
const STEP: Record<Exclude<ShipLevel, 'full'>, readonly [body: number, bow: number]> = { mid: [0.09, 0.04], far: [0.2, 0.11] };

export function hullDetail(shape: HullShape, level: ShipLevel): HullDetail {
  const [stations, all] = [shape.stations(), shape.levels.map((_, i) => i)];
  if (level === 'full') return { stations, rows: all, facets: transomFacets(shape), trimmed: true };
  const [body, bow] = STEP[level];
  // Os degraus dos castelos fazem a silhueta: ficam sempre.
  const edges = shape.castles.flatMap(({ from, to }) => [from, to]).filter((s) => s > 0 && s < 1);
  const nearEdge = (s: number) => edges.some((edge) => Math.abs(s - edge) * shape.length < 0.6);
  const kept: number[] = [];
  for (const s of stations) if (s === 0 || s === 1 || nearEdge(s) || s - kept[kept.length - 1] >= (s > BOW_START ? bow : body)) kept.push(s);
  const [strip, top] = [shape.levels.indexOf(PLANK), all.length - 1];
  // Do fundo só se vê o que o balanço mostra.
  const rows = level === 'mid' ? [0, ...all.slice(Math.min(2, shape.counterLevel))] : [0, shape.counterLevel, strip, top];
  return { stations: kept, rows: [...new Set(rows)], facets: level === 'mid' ? 4 : 2, trimmed: level === 'mid' };
}

interface GridVertex {
  p: Vector3;
  uv: UV;
}

/**
 * Pinturas das linhas do costado, pelo nível de baixo de cada linha: acima do friso, a faixa
 * pintada; entre o cintado e o friso, o friso do navio; abaixo, tábua ou piche conforme a
 * altura. Como as linhas caem nas frestas, a troca de superfície coincide com uma emenda.
 */
function rowPainter(shape: HullShape, colors: ShipColors): (row: number, topY: number) => Paint {
  const paint = surfacePaint('hullPaint', colors.paint);
  const trim = surfacePaint('trim', colors.trim);
  return (row, topY) => {
    // `row` é o índice em `shape.levels`; além do último, a faixa do coroamento.
    const level = row < shape.levels.length ? shape.levels[row] : Infinity;
    if (level >= PLANK - 1e-9) return paint;
    if (level >= -1e-9) return trim;
    return topY <= TAR_LINE ? PAINTS.hullTar : PAINTS.hullPlanks;
  };
}

/**
 * Quad de uma grade, pulando triângulos degenerados (pontos presos à quilha ou ao alcatrate).
 * A diagonal liga o primeiro vértice ao terceiro; cada metade pode ter a sua pintura.
 */
function gridQuad(b: MeshBuilder, q: GridVertex[], n: Vector3[], paint: Paint, secondPaint = paint): void {
  const [a, c0, c, d] = q;
  if (!isDegenerate(a.p, c0.p, c.p)) b.tri(a.p, c0.p, c.p, paint, { uvs: [a.uv, c0.uv, c.uv], normals: [n[0], n[1], n[2]] });
  if (!isDegenerate(a.p, c.p, d.p)) b.tri(a.p, c.p, d.p, secondPaint, { uvs: [a.uv, c.uv, d.uv], normals: [n[0], n[2], n[3]] });
}

/**
 * Costado (incluindo a face interna da amurada, vista com dupla face), espelho de popa,
 * alcatrate e quilha. A UV do costado é contínua: u ao longo do comprimento e v pelo arco a
 * partir do cintado, então as tábuas acompanham o tosado. As normais são
 * suavizadas entre cavernas vizinhas para o casco parecer arredondado.
 */
export function buildHull(b: MeshBuilder, shape: HullShape, colors: ShipColors, detail = hullDetail(shape, 'full')): void {
  const painter = rowPainter(shape, colors);
  const trim = surfacePaint('trim', colors.trim);
  const { stations } = detail;
  const pick = (section: SectionPoint[]) => detail.rows.map((row) => section[row]);
  const sections = stations.map((s) => pick(shape.section(s)));
  const rows = detail.rows.length;
  const us = lengthwiseUv(shape, stations, sections, detail.rows.findIndex((row) => shape.levels[row] >= 0));
  const inner = railInnerEdge(stations, sections.map((section) => section[rows - 1]));
  // Borda do piche em cada caverna: o nível mais alto abaixo da linha do piche.
  const tarEdge = sections.map((section) => section.filter((p) => p.y <= TAR_LINE).length - 1);

  for (const side of [1, -1]) {
    const grid = sections.map((section) => section.map((p) => v3(side * p.x, p.y, p.z)));
    const uv = (i: number, j: number): UV => [us[i][j], sections[i][j].v];
    const normals = smoothNormals(grid, (n) => n.multiplyScalar(side));

    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < rows - 1; j++) {
        // Os níveis acompanham o tosado e a linha do piche é reta: onde a borda dele passa de um
        // nível a outro, a célula é cortada pela diagonal, e a borda desce inclinada, sem degrau.
        const [aft, fore] = [tarEdge[i], tarEdge[i + 1]];
        const crossing = j >= Math.min(aft, fore) && j < Math.max(aft, fore);
        const falling = crossing && aft > fore;
        const below = j < Math.max(aft, fore) ? PAINTS.hullTar : painter(detail.rows[j], Infinity);
        const above = crossing ? painter(detail.rows[j], Infinity) : below;
        // Triângulo de baixo e, a partir da mesma diagonal, o de cima.
        let cells: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        if (falling) cells = [cells[3], cells[0], cells[1], cells[2]];
        // Do lado de bombordo a ordem inverte para a face continuar voltada para fora, com a
        // mesma diagonal: os dois bordos são espelhados.
        if (side < 0) cells = [cells[0], cells[3], cells[2], cells[1]];
        const paints = side > 0 ? [below, above] : [above, below];
        gridQuad(
          b,
          cells.map(([ci, cj]) => ({ p: grid[ci][cj], uv: uv(ci, cj) })),
          cells.map(([ci, cj]) => normals[ci][cj]),
          paints[0],
          paints[1],
        );
      }
      if (!detail.trimmed) continue;
      // Alcatrate: faixa horizontal no topo da amurada, com o veio ao longo do casco.
      const ga = sections[i][rows - 1];
      const gc = sections[i + 1][rows - 1];
      const [ia, ic] = [inner[i], inner[i + 1]];
      const u0 = us[i][rows - 1];
      const u1 = us[i + 1][rows - 1];
      const rail = [
        { p: v3(side * ga.x, ga.y, ga.z), uv: [u0, 0] as UV },
        { p: v3(side * gc.x, gc.y, gc.z), uv: [u1, 0] as UV },
        { p: v3(side * ic.x, gc.y, ic.z), uv: [u1, RAIL_WIDTH] as UV },
        { p: v3(side * ia.x, ga.y, ia.z), uv: [u0, RAIL_WIDTH] as UV },
      ];
      if (side < 0) rail.reverse();
      b.quad(rail[0].p, rail[1].p, rail[2].p, rail[3].p, trim, { uvs: rail.map((r) => r.uv) });
    }
  }

  buildTransom(b, shape, painter, trim, detail);
  if (detail.trimmed) buildKeel(b, sections);
}

/** Número de facetas verticais do espelho curvo. */
export const transomFacets = (shape: HullShape) => (shape.beam >= 8 ? 6 : 4);

/**
 * Espelho de popa como uma grade: colunas através da popa (curva em planta) e linhas nos
 * mesmos níveis da caverna 0. Acima do painel é o espelho com caimento; abaixo, o casco que
 * recua e afina até o codaste. No topo, o coroamento em arco com o alcatrate de popa.
 */
function buildTransom(b: MeshBuilder, shape: HullShape, painter: (row: number, topY: number) => Paint, trim: Paint, detail: HullDetail): void {
  const { facets } = detail;
  const columns = Array.from({ length: facets + 1 }, (_, k) => -1 + (2 * k) / facets);
  const section = shape.section(0);
  // Linhas sem repetição (níveis presos à mesma ponta viram uma linha só).
  const rows: { point: SectionPoint; level: number }[] = [];
  detail.rows.forEach((level) => {
    const point = section[level];
    const last = rows[rows.length - 1];
    if (!last || Math.abs(point.y - last.point.y) > 1e-6 || Math.abs(point.x - last.point.x) > 1e-6) rows.push({ point, level });
  });
  const counterY = shape.counterY;
  const top = rows[rows.length - 1].point;

  const position = (c: number, p: SectionPoint) =>
    v3(c * p.x, p.y, p.z + (p.y >= counterY - 1e-6 ? shape.transomBulge * (1 - c * c) : 0));
  const grid = rows.map(({ point }) => columns.map((c) => position(c, point)));
  const archY = (c: number) => top.y + shape.archHeight * (1 - c * c);
  grid.push(columns.map((c) => v3(c * top.x, archY(c), shape.transomZ(c, archY(c)))));

  // UV: u pelo arco através da popa a partir do centro; v igual ao do costado (arco do cintado).
  const vs = [...rows.map(({ point }) => point.v), top.v + shape.archHeight];
  const center = facets / 2;
  const uvs = grid.map((row, j) => {
    const arcs = [0];
    for (let k = 1; k < row.length; k++) arcs.push(arcs[k - 1] + row[k].distanceTo(row[k - 1]));
    return row.map((_, k): UV => [arcs[k] - arcs[center], vs[j]]);
  });
  // Grade com i = coluna (bombordo → estibordo) e j = linha (de baixo para cima): face para +Z.
  const byColumn = columns.map((_, k) => grid.map((row) => row[k]));
  const normals = smoothNormals(byColumn, (n) => n);

  for (let j = 0; j < grid.length - 1; j++) {
    const paint = j < rows.length - 1 ? painter(rows[j].level, (grid[j + 1][0].y + grid[j + 1][center].y) / 2) : painter(shape.levels.length, Infinity);
    for (let k = 0; k < facets; k++) {
      const cells: [number, number][] = [[k, j], [k + 1, j], [k + 1, j + 1], [k, j + 1]];
      gridQuad(
        b,
        cells.map(([ck, cj]) => ({ p: grid[cj][ck], uv: uvs[cj][ck] })),
        cells.map(([ck, cj]) => normals[ck][cj]),
        paint,
      );
    }
  }

  if (!detail.trimmed) return;
  // Alcatrate de popa sobre o arco do coroamento.
  const arch = grid[grid.length - 1];
  for (let k = 0; k < facets; k++) {
    const a = arch[k];
    const c = arch[k + 1];
    b.quad(
      v3(c.x, c.y, c.z),
      v3(c.x, c.y, c.z - RAIL_WIDTH),
      v3(a.x, a.y, a.z - RAIL_WIDTH),
      v3(a.x, a.y, a.z),
      trim,
    );
  }
}

/** Quilha aparente: lâmina sob o casco, que a roda de proa (`parts/bow.ts`) continua. */
function buildKeel(b: MeshBuilder, sections: SectionPoint[][]): void {
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i][0];
    const c = sections[i + 1][0];
    b.quad(v3(0, a.y, a.z), v3(0, c.y, c.z), v3(0, c.y - KEEL_HEIGHT, c.z), v3(0, a.y - KEEL_HEIGHT, a.z), PAINTS.darkWood);
  }
}

/**
 * Coordenada `u` da UV do costado, em metros ao longo do casco, por caverna e nível. No corpo do
 * navio é a distância à popa. Na proa, onde o costado vira para dentro, segue o comprimento real
 * da fiada, para a textura não esticar nas bochechas. Os pontos presos à quilha, que não seguem
 * uma fiada, partem do nível de cima.
 */
function lengthwiseUv(shape: HullShape, stations: readonly number[], sections: SectionPoint[][], wale: number): number[][] {
  const us: number[][] = [];
  sections.forEach((section, i) => {
    const row = section.map((p, j) => {
      if (stations[i] <= BOW_START) return shape.length / 2 - p.z;
      const q = sections[i - 1][j];
      const run = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      // Pontos presos ao alcatrate também andam em v: u fica com o resto.
      return us[i - 1][j] + Math.sqrt(Math.max(run * run - (p.v - q.v) ** 2, 0));
    });
    if (stations[i] > BOW_START) {
      for (let j = wale - 1; j >= 0; j--) if (section[j].clamped) row[j] = row[j + 1] + section[j + 1].z - section[j].z;
    }
    us.push(row);
  });
  return us;
}

/**
 * Borda de dentro do alcatrate em cada caverna: a largura do alcatrate para dentro do casco,
 * medida em planta. Na proa segue a normal da borda, porque ali ela corre de través.
 */
function railInnerEdge(stations: readonly number[], edge: SectionPoint[]): { x: number; z: number }[] {
  return edge.map((p, i) => {
    if (stations[i] <= BOW_START) return { x: Math.max(p.x - RAIL_WIDTH, 0), z: p.z };
    const a = edge[i - 1];
    // Na roda, a borda do outro bordo é o espelho desta.
    const b = edge[i + 1] ?? { x: -a.x, z: a.z };
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: Math.max(p.x + ((b.z - a.z) / run) * RAIL_WIDTH, 0), z: p.z - ((b.x - a.x) / run) * RAIL_WIDTH };
  });
}

/**
 * Normais por vértice de uma grade, pela média das faces vizinhas. `orient` vira cada
 * normal de face para fora (a ordem da grade define o sentido do produto vetorial).
 */
function smoothNormals(grid: Vector3[][], orient: (n: Vector3) => Vector3): Vector3[][] {
  const normals = grid.map((row) => row.map(() => new Vector3()));
  const e1 = new Vector3();
  const e2 = new Vector3();
  const face = new Vector3();
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < grid[i].length - 1; j++) {
      e1.subVectors(grid[i + 1][j + 1], grid[i][j]);
      e2.subVectors(grid[i][j + 1], grid[i + 1][j]);
      orient(face.crossVectors(e1, e2));
      if (face.lengthSq() < 1e-12) continue;
      face.normalize();
      for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) normals[i + di][j + dj].add(face);
    }
  }
  const fallback = orient(new Vector3(1, 0, 0));
  for (const row of normals) {
    for (const n of row) {
      if (n.lengthSq() < 1e-12) n.copy(fallback);
      n.normalize();
    }
  }
  return normals;
}

/**
 * Convés principal, pulando os trechos cobertos por castelos e montado em volta das
 * aberturas: as bordas das aberturas viram cavernas do convés, e cada faixa que cruza uma
 * abertura é dividida em pedaços à esquerda e à direita dela.
 */
export function buildMainDeck(b: MeshBuilder, shape: HullShape, openings: readonly Opening[] = [], along = shape.stations() as readonly number[]): void {
  const edges = openings.flatMap((o) => [o.s0, o.s1]);
  const stations = [...new Set([...along, ...edges])].sort((a, c) => a - c);
  for (let i = 0; i < stations.length - 1; i++) {
    const s0 = stations[i];
    const s1 = stations[i + 1];
    if (s1 - s0 < 1e-6) continue;
    if (shape.underCastle(s0) && shape.underCastle(s1)) continue;
    const mid = (s0 + s1) / 2;
    const holes = openings.filter((o) => mid > o.s0 && mid < o.s1).sort((a, c) => a.x0 - c.x0);
    const y0 = shape.mainDeckY(s0);
    const y1 = shape.mainDeckY(s1);
    if (holes.length === 0) {
      deckStrip(b, shape, s0, s1, y0, y1, PAINTS.deck);
      continue;
    }
    const w0 = Math.max(shape.halfWidthAt(s0, y0) - 0.02, 0);
    const w1 = Math.max(shape.halfWidthAt(s1, y1) - 0.02, 0);
    const z0 = shape.zAt(s0, y0);
    const z1 = shape.zAt(s1, y1);
    // Intervalos em x livres de aberturas, de bombordo a estibordo.
    const cuts = [-Infinity, ...holes.flatMap((h) => [h.x0, h.x1]), Infinity];
    for (let k = 0; k < cuts.length; k += 2) {
      const xa0 = Math.max(cuts[k], -w0);
      const xb0 = Math.min(cuts[k + 1], w0);
      const xa1 = Math.max(cuts[k], -w1);
      const xb1 = Math.min(cuts[k + 1], w1);
      if (xb0 - xa0 < 1e-3 && xb1 - xa1 < 1e-3) continue;
      b.quad(v3(xa0, y0, z0), v3(xb0, y0, z0), v3(xb1, y1, z1), v3(xa1, y1, z1), PAINTS.deck);
    }
  }
}

/**
 * Faixa de convés entre duas cavernas, encaixada na largura do costado em cada altura.
 * UV pelo plano (u através do navio, v ao longo do comprimento), então as tábuas correm de
 * popa a proa. Na popa, a borda de ré acompanha o espelho curvo.
 */
export function deckStrip(b: MeshBuilder, shape: HullShape, s0: number, s1: number, y0: number, y1: number, paint: Paint): void {
  const w0 = Math.max(shape.halfWidthAt(s0, y0) - 0.02, 0);
  const w1 = Math.max(shape.halfWidthAt(s1, y1) - 0.02, 0);
  const z0 = shape.zAt(s0, y0);
  const z1 = shape.zAt(s1, y1);
  if (s0 > 0) {
    b.quad(v3(-w0, y0, z0), v3(w0, y0, z0), v3(w1, y1, z1), v3(-w1, y1, z1), paint);
    return;
  }
  const facets = transomFacets(shape);
  const aft = Array.from({ length: facets + 1 }, (_, k) => {
    const c = -1 + (2 * k) / facets;
    return v3(c * w0, y0, shape.transomZ(c, y0) - 0.02);
  });
  b.polygon([...aft, v3(w1, y1, z1), v3(-w1, y1, z1)], paint);
}

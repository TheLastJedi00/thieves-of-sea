import { lerp } from '../core/math';
import { STEP_HEIGHT, type NavBlock, type NavFloor, type NavRail, type NavRamp, type NavRect, type NavWall, type ShipNav } from '../player/nav';
import { carriageHalf, carriageSweep } from './cannon-geometry';
import type { HullShape } from './hull-shape';
import { BOWSPRIT_HEEL_S, flightBox, HOLD, PROP_SIZE, STRINGER_OFFSET, type Flight, type Room, type ShipLayout } from './layout';
import { RAILING_HEIGHT, type WallOpening } from './openings';
import type { ShipConfig } from './types';

/** Passo, em metros, das tabelas de altura e largura e dos trechos das paredes curvas. */
const STEP = 0.2;
/** Quanto as paredes laterais descem abaixo do piso, para não sobrar vão entre pisos. */
const SKIRT = 0.5;
/** Folga da barreira para dentro da amurada (largura do alcatrate). */
const BULWARK_INSET = 0.05;
/** Altura do corpo considerada ao medir a largura livre entre paredes inclinadas. */
const BODY = 1.8;
/** Quinas em que a curva do espelho vira parede reta, de bordo a bordo. */
const STERN_CUTS = [-1, -0.5, 0, 0.5, 1];
/** Seções em que se mede o casco por fora, da popa à proa, e quantas a proa e a popa lançadas passam da vertical. */
const SECTIONS = 100;
const RAKE = 4;
/** Altura do corrimão das escadas acima dos degraus. */
const STAIR_RAIL = 0.95;

type Curve = (z: number) => number;

/** Função de z amostrada numa tabela: as consultas do jogador são frequentes, e a forma do casco é cara. */
function tabulate(z0: number, z1: number, f: Curve): Curve {
  const n = Math.max(1, Math.ceil((z1 - z0) / STEP));
  const table = Array.from({ length: n + 1 }, (_, i) => f(lerp(z0, z1, i / n)));
  return (z) => {
    const u = Math.min(Math.max(((z - z0) / (z1 - z0)) * n, 0), n);
    const i = Math.min(Math.floor(u), n - 1);
    return lerp(table[i], table[i + 1], u - i);
  };
}

/**
 * Mapa de navegação do navio, derivado do mesmo `ShipLayout` que gera a geometria: pisos, escadas
 * como rampas, paredes com os vãos abertos e obstáculos. Peça nova com pegada no layout que ocupe
 * espaço de passagem deve entrar em `blocks`.
 */
export function shipNav(config: ShipConfig, shape: HullShape, layout: ShipLayout): ShipNav {
  const floors: NavFloor[] = [];
  const ramps: NavRamp[] = [];
  const walls: NavWall[] = [];
  const blocks: NavBlock[] = [];

  /** Posição `s` do ponto do piso em `z`, contando a inclinação das pontas na altura do piso. */
  const sOn = (height: (s: number) => number) => (z: number) => {
    const s = 0.5 - z / shape.length;
    return s > 0.02 && s < 0.7 ? s : shape.sAtZ(z, height(shape.sAtZ(z, height(Math.min(Math.max(s, 0), 1)))));
  };
  const deckRect = (o: { s0: number; s1: number; x0: number; x1: number }): NavRect => ({ x0: o.x0, x1: o.x1, z0: shape.z(o.s1), z1: shape.z(o.s0) });

  const addFloor = (id: string, z0: number, z1: number, height: (s: number) => number, half: (s: number, y: number) => number, holes: readonly NavRect[] = []) => {
    const at = sOn(height);
    floors.push({
      id,
      z0,
      z1,
      height: tabulate(z0, z1, (z) => height(at(z))),
      halfWidth: tabulate(z0, z1, (z) => half(at(z), height(at(z)))),
      holes,
    });
  };
  const wall = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number) => {
    if (y1 - y0 > 1e-3 && Math.hypot(bx - ax, bz - az) > 1e-3) walls.push({ ax, az, bx, bz, y0, y1 });
  };
  /** Paredes dos dois bordos ao longo de `z0` a `z1`, a `half(z)` do eixo. */
  const sides = (z0: number, z1: number, half: Curve, y0: Curve, y1: Curve, which: readonly number[] = [1, -1]) => {
    const n = Math.max(1, Math.ceil((z1 - z0) / (2 * STEP)));
    for (let i = 0; i < n; i++) {
      const [a, b] = [lerp(z0, z1, i / n), lerp(z0, z1, (i + 1) / n)];
      for (const side of which) wall(side * half(a), a, side * half(b), b, Math.min(y0(a), y0(b)), Math.max(y1(a), y1(b)));
    }
  };
  /** Parede transversal em `z`, com os vãos de porta e passagem abertos. */
  const across = (z: number, half: number, y0: number, y1: number) => {
    const open = layout.wallOpenings.filter((o) => (o.kind === 'door' || o.kind === 'passage') && Math.abs(o.center.z - z) < 1e-6);
    const left = (o: WallOpening) => o.center.x - o.width / 2;
    const right = (o: WallOpening) => o.center.x + o.width / 2;
    const cuts = [...new Set([-half, half, ...open.flatMap((o) => [left(o), right(o)])])].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const middle = (cuts[i] + cuts[i + 1]) / 2;
      let bottom = y0;
      for (const o of open.filter((x) => middle > left(x) && middle < right(x)).sort((a, b) => a.center.y - b.center.y)) {
        // Até um degrau de soleira passa; o batente de cima fica onde a porta termina.
        wall(cuts[i], z, cuts[i + 1], z, bottom, o.center.y - o.height / 2);
        bottom = o.center.y + o.height / 2;
      }
      wall(cuts[i], z, cuts[i + 1], z, bottom, y1);
    }
  };

  // ---------------------------------------------------------------- Pisos
  const main = (s: number) => shape.mainDeckY(s);
  const deckHalf = (s: number, y: number) => shape.halfWidthAt(s, y);
  const aft = Math.max(...config.castles.filter((c) => c.from === 0).map((c) => c.to));
  const fore = config.castles.find((c) => c.to >= 1)?.from;
  const bowZ = (height: (s: number) => number) => shape.zAt(1, height(1));
  // O piso segue até o meio do espelho curvo; as paredes dele fecham os cantos.
  const sternZ = (height: (s: number) => number) => shape.transomZ(0, height(0));
  addFloor('main', fore === undefined ? bowZ(main) : shape.z(fore), shape.z(aft), main, deckHalf, layout.openings.map(deckRect));
  config.castles.forEach((castle, i) => {
    const height = (s: number) => main(s) + castle.height;
    addFloor(`castle_${i}`, castle.to >= 1 ? bowZ(height) : shape.z(castle.to), castle.from === 0 ? sternZ(height) : shape.z(castle.from), height, deckHalf);
  });
  const roomEnds = (room: Room): [number, number] => [shape.z(room.to), room.from === 0 ? sternZ(room.floor) : shape.z(room.from)];
  const { passage, cabinStair, well } = layout;
  for (const room of layout.rooms) {
    // O piso do camarote é o próprio convés do castelo de baixo.
    if (room.id === 'upper_cabin') continue;
    const hole = room.id === 'cabin' ? (passage ?? cabinStair)?.hole : undefined;
    addFloor(room.id, ...roomEnds(room), room.floor, (s, y) => shape.innerHalfWidth(s, y), hole ? [hole] : []);
  }

  // ---------------------------------------------------------------- Paredes dos bordos
  const top = (z: number) => shape.deckY(0.5 - z / shape.length);
  /** Altura da borda em `z`: andando ou correndo ninguém passa por cima dela, só saltando. */
  const rail = (z: number) => shape.gunwaleY(Math.min(Math.max(0.5 - z / shape.length, 0), 1));
  const edges: { z0: number; z1: number; deck: Curve; half: Curve }[] = [];
  /** Barreira do convés mais alto de cada trecho, da popa à proa. */
  const barrier = (z0: number, z1: number, height: (s: number) => number) => {
    const at = sOn(height);
    // A amurada se fecha para cima: vale a menor largura até a borda.
    const half = tabulate(z0, z1, (z) => {
      const y = height(at(z));
      const s = at(z);
      return Math.max(Math.min(shape.halfWidthAt(s, y), shape.halfWidthAt(shape.sAtZ(z, y + config.hull.bulwark), y + config.hull.bulwark)) - BULWARK_INSET, 0);
    });
    sides(z0, z1, half, (z) => height(at(z)) - SKIRT, rail);
    edges.push({ z0, z1, deck: tabulate(z0, z1, (z) => height(at(z))), half });
  };
  /** Espelho de popa na altura `y`, reto entre as pontas da curva. */
  const stern = (y: number, inset: number, y0: number, y1: number, arch = 0) => {
    const half = shape.halfWidthAt(0, y);
    for (let i = 0; i < STERN_CUTS.length - 1; i++) {
      const [a, b] = [STERN_CUTS[i], STERN_CUTS[i + 1]];
      // O alto do coroamento é um arco: no meio, a borda é mais alta.
      wall(a * half, shape.transomZ(a, y) - inset, b * half, shape.transomZ(b, y) - inset, y0, y1 + arch * (1 - ((a + b) / 2) ** 2));
    }
  };
  barrier(fore === undefined ? bowZ(main) : shape.z(fore), shape.z(aft), main);
  config.castles.forEach((castle, i) => {
    const height = (s: number) => main(s) + castle.height;
    // Sob um castelo mais alto, quem fecha o convés é o forro do cômodo.
    const above = config.castles.find((c, k) => k !== i && c.from === castle.from && c.height > castle.height);
    const aftZ = above ? shape.z(above.to) : castle.from === 0 ? shape.zAt(0, height(0)) : shape.z(castle.from);
    barrier(castle.to >= 1 ? bowZ(height) : shape.z(castle.to), aftZ, height);
    if (castle.from === 0 && !above) stern(height(0), BULWARK_INSET, height(0) - SKIRT, shape.gunwaleY(0), shape.archHeight);
  });
  const lining = (room: Pick<Room, 'floor' | 'ceiling'>, z0: number, z1: number, which?: readonly number[]) => {
    const half = tabulate(z0, z1, (z) => {
      const s = Math.min(Math.max(0.5 - z / shape.length, 0), 1);
      const y = room.floor(s);
      return Math.min(...[0.02, BODY / 2, BODY].map((dy) => shape.innerHalfWidth(shape.sAtZ(z, y + dy), y + dy)));
    });
    const s = (z: number) => 0.5 - z / shape.length;
    sides(z0, z1, half, (z) => room.floor(s(z)) - SKIRT, (z) => room.ceiling(s(z)), which);
  };
  for (const room of layout.rooms) {
    lining(room, ...roomEnds(room));
    if (room.from === 0) stern(room.floor(0) + BODY / 2, 0.12, room.floor(0) - SKIRT, room.ceiling(0));
  }

  // ---------------------------------------------------------------- Anteparas e parapeitos
  config.castles.forEach((castle, index) => {
    for (const s of [castle.from, castle.to]) {
      if (s <= 0 || s >= 1) continue;
      const deck = main(s) + castle.height;
      const beyond = s === castle.to ? s + 0.001 : s - 0.001;
      const below = main(s) + layout.levelBelow(beyond, castle.height).height;
      // Diante da sala rebaixada, a parede desce até o porão, onde passa o corredor.
      const isCabin = passage !== null && index === config.interior.cabin.castle && s === castle.to;
      const half = shape.halfWidthAt(s, below);
      across(shape.z(s), half, isCabin ? layout.holdFloorY(s) : below, deck);
      const parapet = deck + config.hull.bulwark * 0.55;
      const gaps = layout.gaps.filter((g) => g.castle === index && Math.abs(g.s - s) < 1e-9).sort((a, b) => a.x0 - b.x0);
      const cuts = [-half, ...gaps.flatMap((g) => [g.x0, g.x1]), half];
      for (let k = 0; k < cuts.length; k += 2) if (cuts[k + 1] > cuts[k]) wall(cuts[k], shape.z(s), cuts[k + 1], shape.z(s), deck - 0.1, parapet);
    }
  });
  const hold = layout.room('hold')!;
  for (const s of [hold.from, hold.to]) across(shape.z(s), shape.innerHalfWidth(s, main(s)), hold.floor(s), hold.ceiling(s));
  const forecastle = layout.room('forecastle');
  if (forecastle) across(shape.z(forecastle.to), shape.innerHalfWidth(forecastle.to, forecastle.ceiling(forecastle.to)), forecastle.floor(forecastle.to), forecastle.ceiling(forecastle.to));

  // ---------------------------------------------------------------- Escadas
  /** Rampa pela linha dos bicos dos degraus, do pé até a borda `edge` do nível de cima. */
  const ramp = (id: string, f: Flight, edge?: number, x0?: number, x1?: number) => {
    const box = flightBox(f);
    const run = (f.steps - 1) * f.tread;
    const [low, high] = [f.foot.y, f.foot.y + f.steps * f.rise];
    if (f.dir.x !== 0) {
      const [a, b] = [f.foot.x - f.dir.x * f.tread, f.foot.x + f.dir.x * (run + 0.02)];
      ramps.push({ id, axis: 'x', x0: Math.min(a, b), x1: Math.max(a, b), z0: box.z0, z1: box.z1, from: f.dir.x > 0 ? low : high, to: f.dir.x > 0 ? high : low });
      return;
    }
    const [a, b] = [f.foot.z - f.dir.z * f.tread, edge ?? f.foot.z + f.dir.z * (run + 0.02)];
    ramps.push({ id, axis: 'z', x0: x0 ?? box.x0, x1: x1 ?? box.x1, z0: Math.min(a, b), z1: Math.max(a, b), from: f.dir.z > 0 ? low : high, to: f.dir.z > 0 ? high : low });
  };
  /**
   * Zancas dos dois lados, degrau a degrau, e as costas da escada. Nas dos castelos, o lado aberto
   * tem corrimão, e o outro também barra: a fresta até o costado é mais estreita que o corpo.
   */
  const stringers = (f: Flight) => {
    const right = { x: -f.dir.z, z: f.dir.x };
    const at = (d: number, side: number) => {
      const r = (side * STRINGER_OFFSET * f.width) / 2;
      return [f.foot.x + f.dir.x * d + right.x * r, f.foot.z + f.dir.z * d + right.z * r] as const;
    };
    const run = (f.steps - 1) * f.tread;
    for (const side of [1, -1]) {
      for (let k = 0; k < f.steps - 1; k++) {
        const height = f.foot.y + (k + 1) * f.rise;
        wall(...at(k * f.tread, side), ...at((k + 1) * f.tread, side), f.foot.y, f.openSide === 0 ? height : height + STAIR_RAIL);
      }
    }
    wall(...at(run, 1), ...at(run, -1), f.foot.y, f.foot.y + f.steps * f.rise - 0.35);
  };
  layout.flights.forEach((f, i) => {
    ramp(`castle_stairs_${i}`, f);
    stringers(f);
  });
  const { companionway } = layout;
  const hatchway = deckRect(companionway.opening);
  ramp('companionway', companionway.flight, hatchway.z0, hatchway.x0, hatchway.x1);
  stringers(companionway.flight);
  if (cabinStair) {
    const { flight, hole } = cabinStair;
    ramp('cabin_stair', flight, hole.z0, hole.x0, hole.x1);
    stringers(flight);
    const y = layout.cabinFloorY(0.5 - hole.z1 / shape.length);
    wall(hole.x0, hole.z0, hole.x0, hole.z1, y, y + RAILING_HEIGHT);
    wall(hole.x1, hole.z0, hole.x1, hole.z1, y, y + RAILING_HEIGHT);
    wall(hole.x0, hole.z1, hole.x1, hole.z1, y, y + RAILING_HEIGHT);
  }
  if (well) {
    const { flight, opening, floorY } = well;
    const box = deckRect(opening);
    ramp('well', flight, box.z0);
    addFloor('well', flight.foot.z, box.z1, () => floorY, () => box.x1);
    for (const x of [box.x0, box.x1]) sides(box.z0, box.z1, () => Math.abs(x), () => floorY, (z) => main(0.5 - z / shape.length), [Math.sign(x)]);
  }
  if (passage) {
    const { flight, hole, innerX, corridor } = passage;
    ramp('passage', flight, hole.z1);
    const footY = flight.foot.y;
    const [z0, z1] = [shape.z(corridor.to), shape.z(corridor.from)];
    const keep = { x0: -100, x1: innerX, z0: z0 - 1, z1: flight.foot.z + 1 };
    addFloor('passage', z0, z1, layout.holdFloorY.bind(layout), (s, y) => shape.innerHalfWidth(s, y), [keep]);
    addFloor('passage_foot', z1, flight.foot.z, () => footY, () => hole.x1, [keep]);
    const rail = layout.cabinFloorY(corridor.from) + RAILING_HEIGHT;
    for (const x of [hole.x0, hole.x1]) wall(x, hole.z0, x, hole.z1, footY, rail);
    wall(innerX, z0, innerX, z1, footY - SKIRT, main(corridor.from));
    lining({ floor: (s) => layout.holdFloorY(s), ceiling: main }, z0, z1, [1]);
  }

  // ---------------------------------------------------------------- Obstáculos
  const block = (x: number, z: number, hx: number, hz: number, y0: number, y1: number, perch = true) =>
    blocks.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y0, y1, ...(perch ? {} : { perch }) });
  // `false` no fim: gira, recua ou não tem topo, e não serve de apoio.
  for (const mast of config.masts) block(0, shape.z(mast.s), mast.radius, mast.radius, -10, main(mast.s) + mast.height, false);
  for (const { mount, from } of layout.lamps) if (mount === 'post') block(from.x, from.z, 0.08, 0.08, from.y, from.y + 1.7, false);
  // Cepo das adriças, preso ao mastro.
  for (const { position: p } of layout.halyards) block(p.x, p.z, 0.08, 0.08, p.y - 0.35, p.y, false);
  // Cunho e sobra dos braços, rente à amurada.
  for (const { position: p, foot } of layout.braces) block(p.x, p.z, 0.02, 0.15, foot.y - 0.5, p.y, false);
  const { capstan, hatch, guns } = layout;
  block(0, capstan.position.z, capstan.reach * 0.9, capstan.reach * 0.9, capstan.position.y, capstan.position.y + 1, false);
  block(0, shape.z(hatch.s), hatch.size / 2, hatch.size / 2, main(hatch.s), main(hatch.s) + 0.25);
  const helmZ = shape.z(config.helm.s);
  block(0, helmZ - 0.2, 0.5, 0.3, shape.deckY(config.helm.s), shape.deckY(config.helm.s) + 1.7, false);
  // Tudo o que a carreta varre ao girar, em duas caixas: perto do costado ela quase não sai do lugar.
  for (const { side, hullX, z, y, scale, post } of guns) {
    const { half, depth } = carriageSweep(scale, config.cannons.traverse);
    const near = (carriageHalf(scale) + half) / 2;
    const top = y + 0.2 * scale;
    block(side * (hullX - depth * 0.25), z, depth * 0.25, near, post.y, top, false);
    block(side * (hullX - depth * 0.75), z, depth * 0.25, half, post.y, top, false);
  }
  for (const { kind, position } of [...layout.holdProps, ...layout.cabinProps, ...layout.castleProps]) {
    const size = PROP_SIZE[kind];
    block(position.x, position.z, size.x / 2, size.z / 2, position.y, position.y + size.y);
    if (kind === 'stove') block(position.x + Math.sign(position.x) * 0.05, position.z, 0.1, 0.1, position.y, top(position.z) + 0.7, false);
  }
  if (!shape.underCastle(BOWSPRIT_HEEL_S)) {
    const deck = main(BOWSPRIT_HEEL_S);
    const z = shape.z(BOWSPRIT_HEEL_S);
    const r = 0.35;
    blocks.push({ x0: -r, x1: r, z0: bowZ(main), z1: z + r, y0: deck, y1: deck + 1.2, perch: false });
  }

  // ---------------------------------------------------------------- Borda
  const poop = Math.max(...config.castles.filter((c) => c.from === 0).map((c) => main(0) + c.height), main(0));
  const sternHalf = shape.halfWidthAt(0, poop);
  const sternLine = STERN_CUTS.map((c) => shape.transomZ(c, poop) - BULWARK_INSET);
  /** Onde fica a parede do espelho, em z, na largura `x`. */
  const sternAt = (x: number) => {
    const u = Math.min(Math.max((x / sternHalf + 1) * 2, 0), STERN_CUTS.length - 1);
    const i = Math.min(Math.floor(u), STERN_CUTS.length - 2);
    return lerp(sternLine[i], sternLine[i + 1], u - i);
  };
  const aftmost = edges.reduce((a, b) => (b.z1 > a.z1 ? b : a));
  /** Meia largura do casco junto do ponto, com folga. Só em seções fixas: `HullShape` guarda cada uma que se pede. */
  const insideAt = (y: number, z: number) => {
    const k = Math.min(Math.max(Math.round((0.5 - z / shape.length) * SECTIONS), 0), SECTIONS);
    return Math.max(...[-RAKE, 0, RAKE].map((d) => shape.halfWidthAt(Math.min(Math.max(k + d, 0), SECTIONS) / SECTIONS, y)));
  };
  const railing: NavRail = {
    holds(x, y, z) {
      const edge = edges.find((e) => z >= e.z0 && z <= e.z1) ?? (z > aftmost.z1 ? aftmost : null);
      return edge !== null && ((y < edge.deck(z) - STEP_HEIGHT && Math.abs(x) < insideAt(y, z)) || (z < sternAt(x) && Math.abs(x) < edge.half(z)));
    },
    brim: (_, z) => rail(z),
  };

  return { floors, ramps, walls, blocks, rail: railing };
}

/** Cômodo coberto em que está o ponto (espaço do navio), ou `null` no convés e nos castelos. */
export function roomAt(layout: ShipLayout, shape: HullShape, x: number, y: number, z: number): Room | null {
  const s = 0.5 - z / shape.length;
  if (Math.abs(x) > shape.beam) return null;
  const inside = layout.rooms.find((r) => s >= r.from && s <= r.to && y >= r.floor(s) - 0.4 && y < r.ceiling(s) - 0.4);
  if (inside) return inside;
  // O corredor entre a sala e o porão conta como porão.
  const { passage } = layout;
  if (passage && s >= passage.corridor.from && s <= passage.corridor.to && x > passage.innerX && y < shape.mainDeckY(s) - 0.4) return layout.rooms.find((r) => r.level === HOLD) ?? null;
  return null;
}

/** Até onde se procura, em metros, o cômodo atrás de uma janela: o espelho se inclina para fora, e a varanda tem fundo. */
const WINDOW_SEARCH = 3;

/** Cômodo para o qual uma janela dá, com o piso dele ali perto; `null` nas que não dão para nenhum. */
export function windowRoom(layout: ShipLayout, shape: HullShape, { center, normal, height }: WallOpening): { room: Room; floorY: number } | null {
  for (let d = 0.3; d <= WINDOW_SEARCH; d += 0.3) {
    const [x, z] = [center.x - normal.x * d, center.z - normal.z * d];
    // Pelo peitoril: o alto da janela pode passar da altura em que o jogador ainda conta como dentro.
    const room = roomAt(layout, shape, x, center.y - height / 2, z);
    if (room) return { room, floorY: room.floor(0.5 - z / shape.length) };
  }
  return null;
}


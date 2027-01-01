import { Color, Matrix4, Vector3 } from 'three';
import { lerp } from '../../core/math';
import { glowing, v3, type MeshBuilder, type Paint } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER, decalSize, surfaceLayer, type DecalName } from '../../textures/surfaces';
import { lampPart } from '../lamps';
import type { LampSpot } from '../layout';
import { PAINTS, paint, type LiveryPaint } from '../paints';
import { turnAbout } from '../part-poses';
import type { HullShape } from '../hull-shape';
import type { ShipConfig } from '../types';
import { shard } from './breakage';
import type { PartContext } from './context';

/** Tinta das vidraças da lanterna: luz quente sobre o vidro. */
const LANTERN_LIGHT = '#ffd98a';

/** Timão: raio do aro (no meio da madeira) e ponta dos manetes, altura do cubo e número de raios. */
export const WHEEL = { hub: 1.05, rim: 0.5, handle: 0.7, segments: 12, spokes: 8 } as const;

export const HELM_PART = 'helm_wheel';
/** Pedaço do aro que falta no timão quebrado, e as lascas dos dois lados do vão. */
export const HELM_CHUNK_PART = 'helm_chunk';
export const HELM_SHARDS_PART = 'helm_shards';
/** O vão: dois dos doze segmentos do aro, à direita do alto da roda. */
const HELM_GAP = { from: Math.PI / 12, to: (5 * Math.PI) / 12 } as const;
/** Voltas da roda, do meio a um dos lados. */
export const WHEEL_TURNS = 1.25;

/** Pose da roda com o timão em `helm` (-1 a 1): para estibordo, gira no sentido horário de quem a segura. */
export const helmPose = (config: ShipConfig, shape: HullShape, helm: number): Matrix4 =>
  turnAbout({ x: 0, y: shape.deckY(config.helm.s) + WHEEL.hub, z: shape.z(config.helm.s) }, 'z', -helm * WHEEL_TURNS * 2 * Math.PI);

/** Timão no convés (ou castelo) e porta-leme na popa. */
export function buildHelmAndRudder(ctx: PartContext): void {
  const { shape, config } = ctx;
  const s = config.helm.s;
  const y = shape.deckY(s);
  const z = shape.z(s);
  buildPedestal(ctx, y, z - 0.3, z - 0.02);
  const hub = v3(0, y + WHEEL.hub, z);
  ctx.part(HELM_PART, (b) => buildWheel(b, hub, config.colors.trim));
  const { from, to } = HELM_GAP;
  // Do aro e dos manetes, mas não dos raios, que ficam com a ponta no ar.
  ctx.detach(HELM_PART, HELM_CHUNK_PART, ({ x, y, z }) => Math.hypot(x, y - hub.y) > WHEEL.rim * 0.8 && Math.abs(z - hub.z) < 0.05 && Math.atan2(x, y - hub.y) > from && Math.atan2(x, y - hub.y) < to);
  ctx.part(HELM_SHARDS_PART, (b) => {
    for (const [end, way] of [[from, 1], [to, -1]]) {
      for (const [r0, r1, lean, dz] of [[-0.035, 0.012, 0.3, 0.02], [-0.008, 0.035, 0.18, -0.015]]) {
        const at = (r: number, turn: number) => hub.clone().add(v3(Math.sin(end + way * turn) * (WHEEL.rim + r), Math.cos(end + way * turn) * (WHEEL.rim + r), dz));
        shard(b, at(r0, -0.03), at(r1, -0.03), at((r0 + r1) / 2, lean));
      }
    }
  });
  ctx.anchor('helm', v3(0, y, z + 0.6), v3(0, 0, -1));

  buildRudder(ctx);
}

/**
 * Roda vazada: aro de 12 segmentos e oito raios torneados que passam dele como manetes. Fica
 * girada meio passo, com um vão (e não um manete) no topo: o capitão, com os olhos acima do aro,
 * olha para a proa por entre eles.
 */
function buildWheel(solid: MeshBuilder, hub: Vector3, trim: string): void {
  const wood = PAINTS.mastWood;
  // O anel nasce deitado, em volta de Y: em pé, o eixo aponta para ré.
  const upright = new Matrix4().makeRotationX(Math.PI / 2).setPosition(hub);
  solid.with(upright, () => solid.ring(v3(0, 0, 0), WHEEL.rim, 0.07, 0.06, WHEEL.segments, wood, true));
  for (let k = 0; k < WHEEL.spokes; k++) {
    const angle = ((k + 0.5) / WHEEL.spokes) * Math.PI * 2;
    const at = (r: number) => hub.clone().add(v3(Math.sin(angle) * r, Math.cos(angle) * r, 0));
    solid.cylinder(at(0.07), at(WHEEL.rim), 0.028, 0.022, 4, wood);
    solid.cylinder(at(WHEEL.rim), at(WHEEL.handle), 0.02, 0.032, 4, wood, 'to');
  }
  solid.cylinder(hub.clone().add(v3(0, 0, -0.07)), hub.clone().add(v3(0, 0, 0.07)), 0.12, 0.1, 8, PAINTS.darkWood, 'to');
  solid.cylinder(hub.clone().add(v3(0, 0, 0.07)), hub.clone().add(v3(0, 0, 0.1)), 0.05, 0.04, 8, paint('iron', trim, 'trim'), 'to');
}

/** Pedestal do timão, à vante da roda: base, coluna afunilada, capitel e o eixo até o cubo em `zWheel`. */
function buildPedestal(ctx: PartContext, y: number, z: number, zWheel: number): void {
  const { solid } = ctx;
  const top = y + WHEEL.hub + 0.07;
  solid.box(v3(0, y + 0.06, z), v3(0.44, 0.12, 0.36), PAINTS.darkWood);
  const at = (half: number, height: number, sx: number, sz: number) => v3(sx * half, height, z + sz * half);
  const [bottom, head] = [0.15, 0.11];
  for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
    solid.quad(at(bottom, y + 0.12, ax, az), at(bottom, y + 0.12, bx, bz), at(head, top, bx, bz), at(head, top, ax, az), PAINTS.darkWood);
  }
  solid.box(v3(0, top + 0.02, z), v3(0.25, 0.04, 0.25), paint('trim', ctx.config.colors.trim, 'trim'));
  solid.cylinder(v3(0, y + WHEEL.hub, z), v3(0, y + WHEEL.hub, zWheel), 0.05, 0.05, 6, PAINTS.iron);
}

/** Escotilha no convés principal, num trecho livre de mastros: braçola de madeira e grade. */
export function buildHatch(ctx: PartContext): void {
  const { shape, solid } = ctx;
  const { s, size } = ctx.layout.hatch;
  const y = shape.mainDeckY(s);
  const z = shape.z(s);
  solid.box(v3(0, y + 0.12, z), v3(size, 0.24, size), PAINTS.darkWood);
  const g = size * 0.42;
  solid.quad(v3(-g, y + 0.25, z + g), v3(g, y + 0.25, z + g), v3(g, y + 0.25, z - g), v3(-g, y + 0.25, z - g), PAINTS.grating);
  ctx.anchor('deck', v3(0, shape.mainDeckY(0.5), shape.z(0.5)));
}

/**
 * Porta-leme preso ao codaste: acompanha a linha do codaste, do pé da quilha (mais à vante,
 * porque o painel fica em balanço) até o painel de popa.
 */
function buildRudder(ctx: PartContext): void {
  const { shape, solid } = ctx;
  const section = shape.section(0);
  const keel = section[0];
  const counter = section[shape.counterLevel];
  const depth = 0.5 + 0.3 * ctx.detailScale;
  const h = 0.11;
  const bottom = v3(0, keel.y + 0.1, keel.z + 0.02);
  const top = v3(0, counter.y, counter.z + 0.02);
  const p = (base: Vector3, x: number, dz: number) => v3(x, base.y, base.z + dz);
  // Dois lados, a borda de ré e o fundo; o topo fica sob o painel e a frente, no codaste.
  solid.quad(p(top, h, 0), p(top, h, depth), p(bottom, h, depth), p(bottom, h, 0), PAINTS.darkWood);
  solid.quad(p(top, -h, depth), p(top, -h, 0), p(bottom, -h, 0), p(bottom, -h, depth), PAINTS.darkWood);
  solid.quad(p(top, h, depth), p(top, -h, depth), p(bottom, -h, depth), p(bottom, h, depth), PAINTS.darkWood);
  solid.quad(p(bottom, -h, 0), p(bottom, h, 0), p(bottom, h, depth), p(bottom, -h, depth), PAINTS.darkWood);
}

/** Friso entalhado e lanterna no espelho de popa curvo, e varandas de alheta. */
export function buildStern(ctx: PartContext): void {
  const { shape, config } = ctx;
  // Friso entalhado logo abaixo do alcatrate de popa, repetido pela largura do espelho.
  const top = shape.section(0)[shape.levels.length - 1];
  const carvingY = top.y - 0.3;
  const half = shape.transomHalfWidth(carvingY);
  const spacing = 0.6;
  const count = ctx.level === 'full' ? Math.max(1, Math.floor((2 * half * 0.85) / spacing)) : 0;
  for (let k = 0; k < count; k++) {
    const x = (k - (count - 1) / 2) * spacing;
    transomDecal(ctx, 'shortCarving', x / half, carvingY, config.colors.trim, 'trim');
  }

  ctx.part(lampPart(0), (b) => buildSternLantern(ctx, b, ctx.layout.lamps[0]));

  if (config.quarterGalleries) buildQuarterGalleries(ctx);
}

/**
 * Lanterna de popa sextavada sobre o meio do coroamento: haste de ferro, prato,
 * vidraças (recortadas da janela pequena) e cobertura em cone com remate.
 */
function buildSternLantern(ctx: PartContext, solid: MeshBuilder, { from: center }: LampSpot): void {
  const { config } = ctx;
  const k = ctx.detailScale;
  const metal = paint('iron', config.colors.trim, 'trim');
  const at = (height: number) => center.clone().setY(center.y + height * k);
  const sides = 6;
  solid.cylinder(at(0), at(0.12), 0.05 * k, 0.04 * k, 4, PAINTS.iron);
  solid.cylinder(at(0.12), at(0.18), 0.07 * k, 0.18 * k, sides, metal, true);
  const glass = { width: 0.15 * k, height: 0.32 * k };
  const decal = DECALS.smallWindow;
  const pane = decalSize(decal);
  const u = decal.x / TEXELS_PER_METER + (pane.width - glass.width) / 2;
  const v = decal.y / TEXELS_PER_METER + (pane.height - glass.height) / 2;
  const lit = glowing({ layer: surfaceLayer(decal.surface), tint: new Color(LANTERN_LIGHT) });
  const corner = (i: number, height: number) => {
    const angle = ((i + 0.5) / sides) * Math.PI * 2;
    return at(height).add(v3(Math.sin(angle) * glass.width, 0, Math.cos(angle) * glass.width));
  };
  for (let i = 0; i < sides; i++) {
    solid.quad(corner(i, 0.18), corner(i + 1, 0.18), corner(i + 1, 0.5), corner(i, 0.5), lit, {
      uvs: [[u, v], [u + glass.width, v], [u + glass.width, v + glass.height], [u, v + glass.height]],
    });
  }
  solid.cylinder(at(0.5), at(0.66), 0.21 * k, 0.04 * k, sides, metal, 'from');
  solid.cylinder(at(0.66), at(0.74), 0.04 * k, 0.01, 4, metal);
}

/** Decalque no espelho curvo, na coluna `c` ∈ [-1, 1] e altura `y`, voltado para fora da faceta. */
function transomDecal(ctx: PartContext, name: DecalName, c: number, y: number, tint?: string, part?: LiveryPaint): void {
  const { shape } = ctx;
  const x = c * shape.transomHalfWidth(y);
  ctx.decal(name, v3(x, y, shape.transomZ(c, y)), shape.transomNormal(c, y), tint, part);
}

/**
 * Varandas de alheta (Galeão): um volume por bordo na altura da sala do capitão, saindo do
 * costado logo à vante da alheta. De baixo para cima: mísula que nasce no casco, cordão, parede
 * com janelas e cunhais, cornija e telhado de quatro águas. Sem as faces encostadas no casco.
 */
function buildQuarterGalleries(ctx: PartContext): void {
  const { shape, solid, config, layout } = ctx;
  const { zAft, zFore, y0, y1, outer } = layout.gallery!;
  // A borda de dentro acompanha o costado, 3 cm para dentro: fica entre o casco e o forro da sala.
  const inner = (z: number, y: number) => shape.halfWidthAt(shape.sAtZ(z, y), y) - 0.03;
  const wall = paint('hullPaint', config.colors.paint, 'hull');
  const trim = paint('trim', config.colors.trim, 'trim');
  for (const side of [1, -1]) {
    const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, p: Paint) => (side > 0 ? solid.quad(a, b, c, d, p) : solid.quad(d, c, b, a, p));
    /** Contorno em planta na altura `y`, afastado `out` da parede: do casco à ré até o casco à vante. */
    const outline = (y: number, out: number) => {
      const [za, zf] = [zAft + out, zFore - out];
      const x = side * (outer + out);
      return [v3(side * inner(za, y), y, za), v3(x, y, za), v3(x, y, zf), v3(side * inner(zf, y), y, zf)];
    };
    /** Trecho entre duas alturas, com o contorno de cada uma; as tampas só onde aparecem. */
    const tier = (ya: number, yb: number, outA: number, outB: number, p: Paint, bottom: boolean, top: boolean) => {
      const [a, b] = [outline(ya, outA), outline(yb, outB)];
      for (let k = 0; k < 3; k++) quad(a[k], a[k + 1], b[k + 1], b[k], p);
      if (bottom) quad(a[3], a[2], a[1], a[0], p);
      if (top) quad(b[0], b[1], b[2], b[3], p);
    };
    tier(y0 - 0.6, y0, -0.4, 0, PAINTS.darkWood, true, false);
    tier(y0, y0 + 0.12, 0.06, 0.06, trim, true, true);
    ctx.withOpenings(['gallery'], () => tier(y0 + 0.12, y1 - 0.12, 0, 0, wall, false, false));
    tier(y1 - 0.12, y1, 0.06, 0.06, trim, true, true);
    tier(y1, y1 + 0.4, 0.14, -0.35, PAINTS.darkWood, true, true);

    const [low, high] = [y0 + 0.12, y1 - 0.12];
    const x = side * (outer + 0.02);
    // Cunhais nos dois cantos e uma pilastra entre as janelas.
    for (const z of [zAft - 0.06, (zAft + zFore) / 2, zFore + 0.06]) {
      quad(v3(x, low, z + 0.06), v3(x, low, z - 0.06), v3(x, high, z - 0.06), v3(x, high, z + 0.06), trim);
    }
    for (const t of [0.27, 0.73]) {
      ctx.decal('shortCarving', v3(side * outer, y1 - 0.31, lerp(zAft, zFore, t)), v3(side, 0, 0), config.colors.trim, 'trim');
    }
  }
}

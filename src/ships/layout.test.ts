import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_LAYER_ATTRIBUTE } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { boxesOverlap, MAIN, MAX_RISE, ShipLayout, type FootprintKind } from './layout';
import { PartContext } from './parts/context';
import { buildStairs } from './parts/stairs';

/** Peças de circulação, que não podem invadir nenhuma outra. */
const CIRCULATION: FootprintKind[] = ['stairs', 'well', 'companionway'];
/** Folga mínima entre qualquer vértice de escada e a face externa do costado. */
const HULL_MARGIN = 0.02;

/** Meia-largura do casco no ponto: a seção `s` é a que passa por `z` na altura `y` dele. */
const halfWidthAtPoint = (shape: HullShape, p: Vector3): number => shape.halfWidthAt(shape.sAtZ(p.z, p.y), p.y);

describe.each(SHIPS.map((c) => [c.name, c] as const))('Layout: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);

  it('escadas e poços não se sobrepõem a canhões, mastros, timão, escotilha nem entre si', () => {
    const { footprints } = layout;
    for (const a of footprints.filter((f) => CIRCULATION.includes(f.kind))) {
      for (const b of footprints) {
        if (a === b || a.level !== b.level || (a.kind === b.kind && a.name === b.name)) continue;
        expect(boxesOverlap(a, b), `${a.name} × ${b.name} (nível ${a.level})`).toBe(false);
      }
    }
  });

  it('o cabrestante fica no convés principal, livre das outras peças e com passagem dos dois lados', () => {
    const { capstan, footprints, holdProps } = layout;
    const box = footprints.find((f) => f.kind === 'capstan')!;
    expect(box.level).toBe(MAIN);
    for (const f of footprints) if (f !== box && f.level === MAIN) expect(boxesOverlap(box, f, 0), f.name).toBe(false);
    const s = shape.sAtZ(capstan.position.z);
    expect(shape.underCastle(s)).toBe(false);
    expect(capstan.position.y).toBeCloseTo(shape.mainDeckY(s), 6);
    expect(shape.halfWidthAt(s, capstan.position.y) - capstan.reach).toBeGreaterThanOrEqual(0.6);
    // A chaminé do fogão atravessa o convés.
    const stove = holdProps.find((p) => p.kind === 'stove')!;
    expect(Math.hypot(stove.position.x, stove.position.z - capstan.position.z)).toBeGreaterThan(capstan.reach + 0.3);
  });

  it('toda borda de castelo voltada para um nível mais baixo tem escada até o convés de cima', () => {
    config.castles.forEach((castle, index) => {
      const edges: [number, number][] = [];
      if (castle.to < 1) edges.push([castle.to, castle.to + 0.01]);
      if (castle.from > 0) edges.push([castle.from, castle.from - 0.01]);
      for (const [s, beyond] of edges) {
        const covered = config.castles.some((c, k) => k !== index && c.height >= castle.height && beyond >= c.from && beyond <= c.to);
        if (covered) continue;
        const reaching = layout.flights.filter((f) => {
          const top = f.foot.y + f.steps * f.rise;
          return Math.abs(top - (shape.mainDeckY(s) + castle.height)) < 1e-6;
        });
        expect(reaching.length, `castelo ${index} em s = ${s}`).toBeGreaterThan(0);
      }
    });
  });

  it('usa degraus de no máximo 25 cm e lances dentro do casco', () => {
    const flights = [...layout.flights, layout.companionway.flight, ...(layout.well ? [layout.well.flight] : [])];
    for (const f of flights) {
      expect(f.rise).toBeLessThanOrEqual(MAX_RISE + 1e-9);
      expect(f.rise).toBeGreaterThan(0.12);
      // Bordas de cada degrau, da base ao topo, na altura real dele.
      const right = new Vector3(-f.dir.z, 0, f.dir.x);
      for (let k = 0; k <= f.steps; k++) {
        const p = f.foot.clone().addScaledVector(f.dir, Math.max(k - 1, 0) * f.tread);
        p.y += k * f.rise;
        for (const side of [1, -1]) {
          const edge = p.clone().addScaledVector(right, (side * f.width) / 2);
          expect(Math.abs(edge.x), `degrau ${k} em z = ${edge.z.toFixed(2)}`).toBeLessThan(halfWidthAtPoint(shape, edge));
        }
      }
    }
  });

  it('nenhum vértice de escada, zanca, poço ou braçola sai do casco', () => {
    const ctx = new PartContext(config, shape);
    buildStairs(ctx);
    const position = ctx.solid.toGeometry().getAttribute('position');
    expect(position.count).toBeGreaterThan(0);
    const p = new Vector3();
    let clearance = Infinity;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      clearance = Math.min(clearance, halfWidthAtPoint(shape, p) - Math.abs(p.x));
    }
    expect(clearance).toBeGreaterThanOrEqual(HULL_MARGIN);
  });

  it('desce do convés ao porão pela escada da abertura', () => {
    const { flight, opening } = layout.companionway;
    expect(layout.footprints.some((f) => f.kind === 'companionway' && f.level === MAIN)).toBe(true);
    expect(flight.foot.y).toBeCloseTo(layout.holdFloorY((shape.length / 2 - flight.foot.z) / shape.length), 6);
    expect(flight.foot.y + flight.steps * flight.rise).toBeCloseTo(shape.mainDeckY(opening.s1), 6);
    expect(opening.s0).toBeGreaterThanOrEqual(config.interior.hold.from - 1e-9);
    expect(opening.s1).toBeLessThanOrEqual(config.interior.hold.to + 1e-9);
  });

  it('o poço da porta desce até o piso da sala quando ele é rebaixado', () => {
    if (config.interior.cabin.floor >= 0) {
      expect(layout.well).toBeNull();
      return;
    }
    const well = layout.well!;
    expect(well.floorY).toBeCloseTo(shape.mainDeckY(well.s) + config.interior.cabin.floor);
    expect(well.flight.foot.y + well.flight.steps * well.flight.rise).toBeCloseTo(shape.mainDeckY(well.s), 6);
  });

  it('o convés principal não tem faces dentro das aberturas', () => {
    const geometry = (buildShip(config).getObjectByName('hull') as Mesh).geometry;
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const deck = surfaceLayer('deck');
    const c = new Vector3();
    const p = new Vector3();
    for (let t = 0; t < position.count; t += 3) {
      if (layer.getX(t) !== deck) continue;
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(p.fromBufferAttribute(position, t + k));
      c.divideScalar(3);
      const s = (shape.length / 2 - c.z) / shape.length;
      if (Math.abs(c.y - shape.mainDeckY(s)) > 0.05) continue;
      for (const o of layout.openings) {
        const inside = s > o.s0 + 1e-4 && s < o.s1 - 1e-4 && c.x > o.x0 + 1e-3 && c.x < o.x1 - 1e-3;
        expect(inside, `face do convés em (${c.x.toFixed(2)}, ${s.toFixed(3)})`).toBe(false);
      }
    }
  });
});

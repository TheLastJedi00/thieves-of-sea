import { Mesh, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { BARREL_RADIUS, boxesOverlap, CANNON_BULKHEAD_GAP, HOLD, MAIN, ShipLayout } from './layout';
import { DOOR, DOOR_LANDING, FRAME_WIDTH, MIN_WINDOW, openingAxes, type WallOpening } from './openings';
import { PartContext } from './parts/context';
import { buildCannons } from './parts/fittings';

/** Triângulos de um buffer. */
function trianglesOf(position: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }) {
  const at = (i: number) => new Vector3(position.getX(i), position.getY(i), position.getZ(i));
  return Array.from({ length: position.count / 3 }, (_, t) => [at(3 * t), at(3 * t + 1), at(3 * t + 2)] as const);
}

/** Onde uma reta de `from` a `to` metros do plano do vão, ao longo da normal, encontra os triângulos. */
function hitsThrough(triangles: ReturnType<typeof trianglesOf>, opening: WallOpening, x: number, y: number, from: number, to: number): number[] {
  const { right, up } = openingAxes(opening);
  const origin = opening.center.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(opening.normal, from);
  const ray = new Ray(origin, opening.normal.clone());
  const hit = new Vector3();
  return triangles
    .flatMap(([a, b, c]) => (ray.intersectTriangle(a, b, c, false, hit) ? [hit.distanceTo(origin) + from] : []))
    .filter((t) => t <= to)
    .sort((a, b) => a - b);
}

describe.each(SHIPS.map((c) => [c.name, c] as const))('Vãos: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const triangles = trianglesOf((buildShip(config).getObjectByName('hull') as Mesh).geometry.getAttribute('position') as never);
  const near = (o: WallOpening) => triangles.filter((t) => t.some((p) => p.distanceTo(o.center) < 6) || t[0].distanceTo(t[1]) > 5);

  it('portas e janelas têm pelo menos as medidas mínimas', () => {
    const doors = layout.wallOpenings.filter((o) => o.kind === 'door');
    const windows = layout.wallOpenings.filter((o) => o.kind === 'window');
    expect(doors.length).toBeGreaterThan(0);
    expect(windows.length).toBeGreaterThanOrEqual(2);
    for (const { name, width, height } of doors) expect(width >= DOOR.width && height >= DOOR.height, name).toBe(true);
    for (const { name, width, height } of windows) expect(Math.min(width, height), name).toBeGreaterThanOrEqual(MIN_WINDOW);
    expect(new Set(layout.wallOpenings.map((o) => o.name)).size).toBe(layout.wallOpenings.length);
  });

  it('toda porta dá para um cômodo e tem patamar livre dos dois lados', () => {
    for (const door of layout.wallOpenings.filter((o) => o.kind === 'door')) {
      expect(layout.room(door.name as never), door.name).toBeDefined();
      const landings = layout.footprints.filter((f) => f.kind === 'landing' && f.name.startsWith(`${door.name}_`) && /_(inside|outside)$/.test(f.name));
      // No poço, o patamar de fora é o próprio fundo dele.
      if (landings.length === 1) {
        const { flight } = layout.well!;
        expect(Math.abs(flight.foot.z - door.center.z)).toBeGreaterThanOrEqual(DOOR_LANDING - 1e-9);
      } else expect(landings).toHaveLength(2);
      for (const landing of landings) {
        expect(landing.z1 - landing.z0).toBeGreaterThanOrEqual(DOOR_LANDING - 1e-9);
        const blockers = layout.footprints.filter((f) => f.level === landing.level && f.kind !== 'landing' && f.kind !== 'mast');
        for (const f of blockers) expect(boxesOverlap(landing, f), `${landing.name} × ${f.name}`).toBe(false);
        for (const mast of config.masts) {
          const z = shape.z(mast.s);
          const clear = z - mast.radius > landing.z1 || z + mast.radius < landing.z0;
          expect(clear, `${landing.name} × mastro em ${mast.s}`).toBe(true);
        }
      }
    }
  });

  it('nada fecha os vãos: a luz passa por portas, passagens e janelas', () => {
    for (const o of layout.wallOpenings.filter((x) => x.kind !== 'gunport')) {
      const [w, h] = [o.width / 2 - 0.03, o.height / 2 - 0.03];
      for (const [x, y] of [[0, 0], [w, h], [-w, h], [w, -h], [-w, -h]]) {
        expect(hitsThrough(near(o), o, x, y, o.depth[0] - 0.05, o.depth[1] + 0.05), `${o.name} em (${x}, ${y})`).toEqual([]);
      }
    }
  });

  it('a moldura cobre o casco e o forro dos dois lados, sem fresta entre eles', () => {
    for (const o of layout.wallOpenings.filter((x) => x.wall !== 'bulkhead' && x.kind !== 'alcove')) {
      const [x, y] = [o.width / 2 + FRAME_WIDTH / 2, o.height / 2 + FRAME_WIDTH / 2];
      for (const [a, b] of [[x, 0], [-x, 0], [0, y], [0, -y], [x, y], [-x, -y]]) {
        const hits = hitsThrough(near(o), o, a, b, o.depth[0] - 0.05, o.depth[1] + 0.05);
        // A moldura vizinha, em ângulo no espelho curvo, pode passar um pouco desta.
        expect(hits[0], `${o.name} por dentro`).toBeLessThan(o.depth[0] + 0.005);
        expect(hits[hits.length - 1], `${o.name} por fora`).toBeGreaterThan(o.depth[1] - 0.005);
      }
    }
  });

  it('o tubo do canhão passa com folga pelo meio da portinhola', () => {
    const ports = layout.wallOpenings.filter((o) => o.kind === 'gunport');
    expect(ports).toHaveLength(config.cannons.perSide * 2);
    for (const port of ports) {
      const cannon = layout.cannons.find((c) => Math.abs(c.z - port.center.z) < 1e-6)!;
      expect(port.center.y).toBeCloseTo(cannon.y, 6);
      const clearance = port.width / 2 - BARREL_RADIUS * cannon.scale;
      expect(clearance).toBeGreaterThanOrEqual(0.05);
      expect(clearance).toBeLessThanOrEqual(0.15);
      // Entre o tubo e a moldura, a luz passa.
      const r = port.width / 2 - 0.02;
      for (const [x, y] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
        expect(hitsThrough(near(port), port, x, y, port.depth[0] - 0.05, port.depth[1] + 0.05), port.name).toEqual([]);
      }
    }
  });

  it('tubo e carreta não cruzam parede, moldura nem forro, e ficam longe das anteparas', () => {
    const ctx = new PartContext(config, shape);
    buildCannons(ctx);
    const position = ctx.solid.toGeometry().getAttribute('position');
    const p = new Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      const side = Math.sign(p.x);
      const port = layout.wallOpenings.filter((o) => o.kind === 'gunport' && Math.sign(o.center.x) === side).sort((a, b) => Math.abs(a.center.z - p.z) - Math.abs(b.center.z - p.z))[0];
      const across = Math.abs(p.x) - Math.abs(port.center.x);
      // A tampa aberta fica acima do vão.
      if (p.y > port.center.y + port.height / 2) continue;
      if (across > port.depth[0] && across < port.depth[1] - 1e-6) {
        expect(Math.max(Math.abs(p.y - port.center.y), Math.abs(p.z - port.center.z)), `${port.name} a ${across.toFixed(2)}`).toBeLessThan(port.width / 2);
      }
    }
    const level = config.cannons.style === 'deck' ? MAIN : HOLD;
    const walls = level === MAIN ? config.castles.flatMap((c) => [c.from, c.to]) : [config.interior.hold.from, config.interior.hold.to];
    for (const f of layout.footprints.filter((x) => x.kind === 'cannon')) {
      for (const s of walls) expect(Math.min(Math.abs(f.z0 - shape.z(s)), Math.abs(f.z1 - shape.z(s)))).toBeGreaterThanOrEqual(CANNON_BULKHEAD_GAP - 1e-9);
    }
  });
});

import { Mesh, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { supportAt } from '../player/nav';
import { reachable } from '../player/reach';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { ShipLayout } from './layout';
import { shipNav } from './nav';

/** Circulação e altura do piso de um navio. Um arquivo de teste por navio, para rodarem em paralelo. */
export function describeNav(id: string): void {
  const config = SHIPS.find((c) => c.id === id)!;
  describe(`Mapa de navegação: ${config.name}`, () => {
    const shape = new HullShape(config);
    const layout = new ShipLayout(config, shape);
    const nav = shipNav(config, shape, layout);
    const ship = buildShip(config);
    const at = (name: string) => ship.getObjectByName(name)!.position;
    const deck = at('deck');
    const start = { x: layout.capstan.position.x + layout.capstan.reach + 0.4, y: layout.capstan.position.y, z: layout.capstan.position.z };
    const places: [string, Vector3][] = ['helm', 'captain_cabin', 'hold', ...(config.interior.forecastle ? ['forecastle', 'upper_cabin'] : [])].map((n) => [n, at(n)]);
    config.castles.forEach((c, i) => {
      const s = c.from === 0 ? c.to - 0.6 / shape.length : c.from + 0.6 / shape.length;
      const x = layout.gaps.find((g) => g.castle === i)!;
      places.push([`castelo ${i}`, new Vector3((x.x0 + x.x1) / 2, shape.mainDeckY(s) + c.height, shape.z(s))]);
    });

    it('do convés se chega andando a todos os cômodos e conveses', () => {
      const reach = reachable(nav, start);
      expect(reach.has(deck.x, deck.y, deck.z, 1.5), 'convés').toBe(true);
      for (const [name, p] of places) expect(reach.has(p.x, p.y, p.z, 0.4), name).toBe(true);
    }, 60000);

    it('de cada cômodo e convés se volta ao convés principal', () => {
      for (const [name, p] of places) expect(reachable(nav, p, 0.25).has(start.x, start.y, start.z, 0.4), name).toBe(true);
    }, 120000);

    it('nem caindo das bordas se sai do navio', () => {
      expect(reachable(nav, start, 0.2, { allowFall: true }).leaks).toEqual([]);
    }, 60000);

    it('a altura do mapa é a do piso desenhado', () => {
      const position = (ship.getObjectByName('hull') as Mesh).geometry.getAttribute('position');
      const point = (i: number) => new Vector3().fromBufferAttribute(position, i);
      const triangles = Array.from({ length: position.count / 3 }, (_, t) => [point(3 * t), point(3 * t + 1), point(3 * t + 2)]);
      const reach = reachable(nav, start, 0.35);
      const hit = new Vector3();
      let checked = 0;
      reach.positions.forEach((p, i) => {
        if (i % 5 !== 0) return;
        const support = supportAt(nav, p.x, p.z, p.y, 0.05)!;
        if (support.kind === 'block') return;
        // A abertura do convés é um pouco mais larga que a escada: ali o corpo já toca a zanca.
        const rect = nav.ramps.find((r) => support.kind === 'ramp' && r.id === support.id);
        if (rect && Math.min(p.x - rect.x0, rect.x1 - p.x) < 0.08) return;
        const ray = new Ray(new Vector3(p.x, p.y + 0.4, p.z), new Vector3(0, -1, 0));
        const tolerance = support.kind === 'ramp' ? 0.26 : 0.05;
        const gaps = triangles.flatMap(([a, b, c]) =>
          Math.min(a.x, b.x, c.x) > p.x || Math.max(a.x, b.x, c.x) < p.x || Math.min(a.z, b.z, c.z) > p.z || Math.max(a.z, b.z, c.z) < p.z
            ? []
            : ray.intersectTriangle(a, b, c, false, hit) ? [Math.abs(hit.y - p.y)] : [],
        );
        expect(Math.min(...gaps), `${support.id} em (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`).toBeLessThanOrEqual(tolerance);
        checked++;
      });
      expect(checked).toBeGreaterThan(50);
    }, 60000);
  });
}

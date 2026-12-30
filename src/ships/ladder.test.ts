import { Box3, LineSegments, Mesh, Ray, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ELEVATION, RECOIL } from '../combat/cannon';
import { MeshBuilder } from '../core/mesh-builder';
import { PLAYER_HEIGHT, PLAYER_RADIUS, resolve, supportAt } from '../player/nav';
import { reachable } from '../player/reach';
import type { ShipUserData } from './build-ship';
import { cannonPoses } from './cannon-geometry';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import type { ShipLadder } from './ladder';
import { FRAME_WIDTH } from './openings';
import { buildHull } from './parts/hull';
import { barrelPart, buildCannons, carriagePart } from './parts/cannons';
import { PartContext } from './parts/context';
import { BALUSTER_HEIGHT, buildLadders } from './parts/ladder';
import { PART_ATTRIBUTE } from './part-poses';

/** Vão mínimo entre a escada (com os balaústres) e qualquer outra peça do costado. */
const MARGIN = 0.05;
/** Triângulos das duas escadas, no máximo. */
const LADDER_BUDGET: Record<string, number> = { sloop: 240, brigantine: 400, galleon: 400 };

describe.each(SHIPS.map((c) => [c.name, c] as const))('Escada no costado: %s', (_name, config) => {
  const shape = new HullShape(config);
  const ship = buildShip(config);
  const { ladders, nav } = ship.userData as ShipUserData;
  const ctx = new PartContext(config, shape);
  const { layout } = ctx;
  const { s } = config.ladder;
  const rail = shape.gunwaleY(s);

  /** Por onde passa o corpo de quem sobe e pula a borda, da água ao convés, com a própria escada. */
  const climbVolumes = ({ foot, top, landing, width }: ShipLadder): Box3[] => {
    const half = Math.max(width / 2 + MARGIN, PLAYER_RADIUS);
    const side = Math.sign(foot.x);
    const box = (a: number, b: number, y: number) => new Box3(new Vector3(Math.min(a, b), y, foot.z - half), new Vector3(Math.max(a, b), rail + PLAYER_HEIGHT, foot.z + half));
    // Por fora do costado e, da altura do convés para cima, também por dentro da amurada.
    return [box(top.x, foot.x + side * 2 * PLAYER_RADIUS, foot.y), box(landing.x - side * PLAYER_RADIUS, top.x, landing.y + 0.05)];
  };
  const volumes = ladders.flatMap(climbVolumes);

  it('há uma em cada bordo, na mesma posição, com o vão livre da configuração', () => {
    expect(ladders.map(({ id }) => id)).toEqual(['ladder_starboard', 'ladder_port']);
    const [a, b] = ladders;
    for (const key of ['foot', 'top', 'landing', 'out'] as const) {
      expect(a[key].x).toBeGreaterThan(0);
      expect(b[key].x).toBeCloseTo(-a[key].x, 9);
      expect(b[key].y).toBeCloseTo(a[key].y, 9);
      expect(b[key].z).toBeCloseTo(a[key].z, 9);
    }
    expect(a.foot.z).toBeCloseTo(shape.z(s), 9);
    expect(a.out.x).toBeGreaterThan(0.95);
    expect(Math.hypot(a.out.x, a.out.y, a.out.z)).toBeCloseTo(1, 9);
  });

  it('vai de 1,2 m abaixo da linha d\'água à borda, com travessas a cada 0,30 m', () => {
    for (const { foot, top, rungs } of ladders) {
      expect(foot.y).toBeCloseTo(-1.2, 9);
      expect(top.y).toBeCloseTo(rail, 9);
      expect(rungs[0].y).toBeCloseTo(foot.y, 9);
      for (let k = 1; k < rungs.length; k++) expect(rungs[k].y - rungs[k - 1].y).toBeCloseTo(0.3, 9);
      const last = top.y - rungs[rungs.length - 1].y;
      expect(last).toBeGreaterThan(0.1);
      expect(last).toBeLessThan(0.46);
    }
  });

  it('as mãos ficam por fora do costado em toda a subida', () => {
    for (const { foot, top, rungs } of ladders) {
      for (let k = 0; k <= 20; k++) {
        const y = foot.y + ((top.y - foot.y) * k) / 20;
        const x = foot.x + ((top.x - foot.x) * k) / 20;
        expect(Math.abs(x) - shape.halfWidthAt(s, y), `linha das mãos em y = ${y.toFixed(2)}`).toBeGreaterThan(0);
      }
      // A reta passa perto de toda travessa: as mãos a alcançam.
      for (const rung of rungs) expect(Math.abs(foot.x + ((top.x - foot.x) * (rung.y - foot.y)) / (top.y - foot.y) - rung.x), `mãos em y = ${rung.y.toFixed(2)}`).toBeLessThan(0.25);
      for (const rung of rungs) expect(Math.abs(rung.x) - shape.halfWidthAt(s, rung.y), `travessa em y = ${rung.y.toFixed(2)}`).toBeGreaterThan(0.1);
    }
  });

  it('chega a um lugar livre do convés, de onde se anda até o timão', () => {
    const helm = ship.getObjectByName('helm')!.position;
    for (const { landing } of ladders) {
      const support = supportAt(nav, landing.x, landing.z, landing.y, 0.3)!;
      expect(support.y).toBeCloseTo(landing.y, 2);
      const free = resolve(nav, landing.x, landing.z, support.y);
      expect(Math.hypot(free.x - landing.x, free.z - landing.z)).toBeLessThan(1e-6);
      expect(reachable(nav, { x: landing.x, y: support.y, z: landing.z }).has(helm.x, helm.y, helm.z)).toBe(true);
      for (const f of layout.footprints.filter(({ level, kind }) => level === -1 && kind !== 'landing')) {
        const [dx, dz] = [Math.max(f.x0 - landing.x, landing.x - f.x1, 0), Math.max(f.z0 - landing.z, landing.z - f.z1, 0)];
        expect(Math.hypot(dx, dz), f.name).toBeGreaterThanOrEqual(PLAYER_RADIUS);
      }
    }
  });

  it('não encosta em portinhola, canhoneira nem janela', () => {
    for (const o of layout.wallOpenings.filter(({ wall }) => wall === 'side' || wall === 'gallery')) {
      const gap = Math.abs(o.center.z - shape.z(s)) - o.width / 2 - FRAME_WIDTH - config.ladder.width / 2;
      expect(gap, o.name).toBeGreaterThan(2 * MARGIN);
    }
  });

  it('fica fora do que os canhões varrem na mira e no recuo', () => {
    buildCannons(ctx);
    const geometry = ctx.moving.toGeometry();
    const position = geometry.getAttribute('position');
    const row = ctx.movingGeometry().getAttribute(PART_ATTRIBUTE);
    layout.guns.forEach((gun, i) => {
      const pieces = { carriage: ctx.partNames.indexOf(carriagePart(i)), barrel: ctx.partNames.indexOf(barrelPart(i)) };
      for (const yaw of [-1, -0.5, 0, 0.5, 1]) {
        for (const pitch of [ELEVATION.min, 0, ELEVATION.max]) {
          for (const recoil of [0, RECOIL.distance]) {
            const poses = cannonPoses(gun, { yaw: yaw * config.cannons.traverse, pitch, recoil });
            for (const piece of ['carriage', 'barrel'] as const) {
              const box = new Box3();
              const p = new Vector3();
              for (let v = 0; v < position.count; v++) if (row.getX(v) === pieces[piece]) box.expandByPoint(p.fromBufferAttribute(position, v).applyMatrix4(poses[piece]));
              expect(box.isEmpty()).toBe(false);
              for (const volume of volumes) expect(volume.intersectsBox(box), `${piece} ${gun.name}`).toBe(false);
            }
          }
        }
      }
    });
  });

  it('nenhum cabo, enxárcia ou peça móvel cruza o caminho de quem sobe', () => {
    const rope = (ship.getObjectByName('rigging') as LineSegments).geometry.getAttribute('position');
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < rope.count; i += 2) {
      // Um cabo é um triângulo sem área.
      const line = new Triangle(a.fromBufferAttribute(rope, i), b.fromBufferAttribute(rope, i + 1), c.fromBufferAttribute(rope, i + 1).addScalar(1e-3));
      for (const volume of volumes) expect(volume.intersectsTriangle(line), `cabo em z = ${a.z.toFixed(2)}`).toBe(false);
    }
    const moving = (ship.getObjectByName('moving') as Mesh).geometry.getAttribute('position');
    for (let i = 0; i < moving.count; i += 3) {
      const triangle = new Triangle(a.fromBufferAttribute(moving, i), b.fromBufferAttribute(moving, i + 1), c.fromBufferAttribute(moving, i + 2));
      // O que está no porão fica do outro lado do costado, que se abre para baixo da borda.
      if ([a, b, c].every(({ x, y }) => y < shape.mainDeckY(s) && Math.abs(x) < shape.halfWidthAt(s, y))) continue;
      for (const volume of volumes) expect(volume.intersectsTriangle(triangle), `peça em ${a.toArray().map((n) => n.toFixed(2))}`).toBe(false);
    }
  });

  describe('travessas e balaústres', () => {
    const own = new PartContext(config, shape);
    buildLadders(own);
    const geometry = own.solid.toGeometry();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
    const bare = new MeshBuilder();
    buildHull(bare, shape, config.colors);
    const hull = bare.toGeometry().getAttribute('position');
    const near = Array.from({ length: hull.count / 3 }, (_, t) => new Triangle(...([0, 1, 2].map((k) => new Vector3().fromBufferAttribute(hull, 3 * t + k)) as [Vector3, Vector3, Vector3]))).filter(
      ({ a, b, c }) => Math.max(a.z, b.z, c.z) > shape.z(s) - 1 && Math.min(a.z, b.z, c.z) < shape.z(s) + 1,
    );
    /** Distância do eixo ao costado desenhado, na altura e no `z` do ponto. */
    const drawnHull = ({ x, y, z }: Vector3): number => {
      const ray = new Ray(new Vector3(Math.sign(x) * 20, y, z), new Vector3(-Math.sign(x), 0, 0));
      return Math.max(...near.flatMap(({ a, b, c }) => (ray.intersectTriangle(a, b, c, false, new Vector3()) ? [Math.abs(ray.intersectTriangle(a, b, c, false, new Vector3())!.x)] : [])));
    };

    it('cabem no orçamento', () => {
      expect(own.solid.triangleCount).toBeGreaterThan(0);
      expect(own.solid.triangleCount).toBeLessThanOrEqual(LADDER_BUDGET[config.id]);
    });

    it('descem a 1,2 m da linha d\'água, sem passar da quilha, e sobem 0,5 m acima da borda', () => {
      const ys = points.map(({ y }) => y);
      expect(Math.min(...ys)).toBeLessThanOrEqual(-1.2);
      expect(Math.min(...ys)).toBeGreaterThan(-config.hull.draft);
      expect(BALUSTER_HEIGHT).toBe(0.5);
      expect(Math.max(...ys)).toBeCloseTo(rail + BALUSTER_HEIGHT, 6);
    });

    it('cada travessa encosta no costado ou nos montantes, sem aparecer por dentro da amurada', () => {
      for (const ladder of ladders) {
        const side = Math.sign(ladder.foot.x);
        for (const rung of ladder.rungs) {
          const tread = points.filter((p) => p.x * side > 0 && Math.abs(p.y - rung.y) < 1e-6 && Math.abs(p.z - rung.z) < config.ladder.width / 2 + 1e-6);
          expect(tread.length).toBeGreaterThan(0);
          const gaps = tread.map((p) => Math.abs(p.x) - (rung.y < -0.35 ? Math.min(...tread.map((q) => Math.abs(q.x))) : drawnHull(p)));
          expect(Math.min(...gaps)).toBeGreaterThan(-0.015);
          expect(Math.min(...gaps)).toBeLessThan(0.006);
          // Acima do convés, o costado é uma face só: o que entrasse nele apareceria por dentro.
          if (rung.y > shape.mainDeckY(s)) expect(Math.min(...gaps)).toBeGreaterThan(0);
          expect(Math.max(...gaps)).toBeGreaterThan(0.1);
        }
        // Os montantes entram no costado em cima, e as travessas fundas vão de um a outro.
        const stiles = points.filter((p) => p.x * side > 0 && p.y < 0 && Math.abs(p.z - ladder.foot.z) > config.ladder.width / 2 + 0.01);
        const head = Math.max(...stiles.map(({ y }) => y));
        for (const p of stiles.filter(({ y }) => y === head)) expect(Math.min(...stiles.map((q) => Math.abs(q.x)))).toBeLessThan(drawnHull(p));
        const reach = stiles.map(({ x }) => Math.abs(x));
        const back = Math.min(...points.filter((p) => p.x * side > 0 && Math.abs(p.y + 1.2) < 1e-6).map(({ x }) => Math.abs(x)));
        expect(back).toBeGreaterThanOrEqual(Math.min(...reach) - 0.01);
        expect(back).toBeLessThan(Math.max(...reach));
      }
    });

    it('os balaústres ficam sobre o alcatrate', () => {
      const feet = points.filter(({ y }) => Math.abs(y - rail) < 1e-6);
      expect(feet.length).toBeGreaterThan(0);
      for (const { x, z } of feet) {
        const edge = shape.halfWidthAt(shape.sAtZ(z, rail), rail);
        expect(Math.abs(x)).toBeLessThanOrEqual(edge + 0.005);
        expect(Math.abs(x)).toBeGreaterThanOrEqual(edge - 0.16 - 0.005);
      }
    });

    it('as faces se voltam para fora de cada peça', () => {
      let treads = 0;
      for (let i = 0; i < points.length; i += 3) {
        const n = new Vector3().fromBufferAttribute(normal, i);
        expect(n.length()).toBeCloseTo(1, 5);
        const level = ladders[0].rungs.some(({ y }) => [0, 1, 2].every((k) => Math.abs(points[i + k].y - y) < 1e-6));
        if (!level) continue;
        expect(n.y).toBeCloseTo(1, 5);
        treads++;
      }
      expect(treads).toBe(2 * 2 * ladders[0].rungs.length);
    });
  });
});

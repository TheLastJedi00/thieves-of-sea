import { Box3, LineSegments, Mesh, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ELEVATION, RECOIL } from '../combat/cannon';
import { PLAYER_HEIGHT, PLAYER_RADIUS, resolve, supportAt } from '../player/nav';
import { reachable } from '../player/reach';
import type { ShipUserData } from './build-ship';
import { cannonPoses } from './cannon-geometry';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import type { ShipLadder } from './ladder';
import { FRAME_WIDTH } from './openings';
import { barrelPart, buildCannons, carriagePart } from './parts/cannons';
import { PartContext } from './parts/context';
import { PART_ATTRIBUTE } from './part-poses';

/** Vão mínimo entre a escada (com os balaústres) e qualquer outra peça do costado. */
const MARGIN = 0.05;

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
});

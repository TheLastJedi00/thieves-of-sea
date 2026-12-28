import { Box3, BufferAttribute, LineSegments, Mesh, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createControls } from '../controls/ship-controls';
import { reachable } from '../player/reach';
import { REACH } from '../player/targeting';
import type { ShipUserData } from './build-ship';
import { buildShip, SHIPS } from './index';
import { HullShape } from './hull-shape';
import { ShipLayout } from './layout';
import { PART_ATTRIBUTE } from './part-poses';
import { bracePart } from './parts/tackle';

const PLACE = { x: 0, z: 0, heading: 0 };
const EYES = 1.7;

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('braços e escotas: $name', ({ config }) => {
  const ship = buildShip(config);
  const { nav, parts, stations } = ship.userData as ShipUserData;
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const { braces } = layout;
  const reach = reachable(nav, ship.getObjectByName('helm')!.position);

  /** Trechos de cabo dos paus de amarração às velas, com os mastros no ângulo dado. */
  const leads = (yard: number): [Vector3, Vector3][] => {
    const controls = createControls(config, 0);
    parts.pose({ ...controls, sails: controls.sails.map((w) => ({ ...w, value: 1 })), yards: controls.yards.map((w) => ({ ...w, value: yard })) }, PLACE, 0);
    const { attributes } = (ship.getObjectByName('rigging') as LineSegments).geometry;
    const part = (i: number) => parts.poses.names[(attributes[PART_ATTRIBUTE] as BufferAttribute).getX(i)];
    const at = (i: number) => new Vector3().fromBufferAttribute(attributes.position as BufferAttribute, i).applyMatrix4(parts.poses.matrix(part(i)));
    return braces.map(({ head }) => {
      for (let i = 0; i < attributes.position.count; i += 2) if (at(i).distanceTo(head) < 1e-3) return [at(i), at(i + 1)];
      throw new Error('cabo solto');
    });
  };

  it('há um por bordo de cada mastro, à ré dele, ao alcance de quem está em pé', () => {
    expect(braces).toHaveLength(2 * config.masts.length);
    braces.forEach(({ mast, side, position }, i) => {
      expect(i).toBe(2 * mast + (side > 0 ? 0 : 1));
      expect(Math.sign(position.x)).toBe(side);
      expect(position.z).toBeGreaterThan(shape.z(config.masts[mast].s) - (config.masts[mast].sails[0].type === 'lateen' ? 2 : 0));
      const floor = layout.deckAt(shape.sAtZ(position.z));
      expect(position.y - floor).toBeGreaterThan(0.8);
      expect(position.y - floor).toBeLessThan(EYES);
      const stand = position.clone().add(new Vector3(-side * 0.5, 0, 0));
      expect(reach.has(stand.x, floor, stand.z, 0.35), `braço ${i}`).toBe(true);
      expect(stand.setY(floor + EYES).distanceTo(position)).toBeLessThan(REACH);
      expect(stations.some(({ kind, index }) => kind === 'brace' && index === i)).toBe(true);
    });
  });

  it('as cordas ficam longe das canhoneiras, entre si e, na Chalupa, a até 5 m do timão', () => {
    const helm = ship.getObjectByName('helm')!.position;
    for (const { side, position } of braces) {
      if (config.cannons.style === 'deck') for (const gun of layout.guns.filter((g) => g.side === side)) expect(Math.abs(gun.z - position.z)).toBeGreaterThan(0.5);
      for (const other of braces) if (other.position !== position && other.side === side) expect(other.position.distanceTo(position)).toBeGreaterThan(0.9);
      if (config.id === 'sloop') expect(Math.hypot(position.x - helm.x, position.z - helm.z)).toBeLessThanOrEqual(5);
    }
  });

  it('em todo o giro, passam a 1,9 m do piso e fora do volume do timoneiro', () => {
    const helm = { y: shape.deckY(config.helm.s), z: shape.z(config.helm.s) };
    const helmsman = new Box3(new Vector3(-0.85, helm.y, helm.z - 0.55), new Vector3(0.85, helm.y + 2.25, helm.z + 0.95));
    for (let k = -10; k <= 10; k++) {
      leads(k / 10).forEach(([from, to], i) => {
        const length = from.distanceTo(to);
        const hit = new Ray(from, to.clone().sub(from).normalize()).intersectBox(helmsman, new Vector3());
        expect(hit && hit.distanceTo(from) < length, `braço ${i} a ${k}`).toBeFalsy();
        for (let u = 0; u <= 1; u += 0.05) {
          const p = from.clone().lerp(to, u);
          const s = shape.sAtZ(p.z);
          if (s < 0 || s > 1 || Math.abs(p.x) > shape.halfWidthAt(s, p.y)) continue;
          expect(p.y - shape.deckY(s), `braço ${i} a ${k}, ${p.toArray()}`).toBeGreaterThan(1.9);
        }
      });
    }
  });

  it('em todo o giro, nenhuma atravessa a visão do timoneiro de um bordo ao outro', () => {
    const eye = new Vector3(0, shape.deckY(config.helm.s) + EYES, shape.z(config.helm.s) + 0.6);
    for (let k = -10; k <= 10; k++) {
      leads(k / 10).forEach(([from, to], i) => {
        for (let u = 0; u <= 1; u += 0.02) {
          const p = from.clone().lerp(to, u).sub(eye);
          // À frente dele e perto, uma corda não passa de um bordo ao outro.
          const across = Math.sign(from.x) !== Math.sign(p.x) && Math.abs(p.x) > 1;
          expect(p.z < 0 && p.z > -4 && across, `braço ${i} a ${k}`).toBe(false);
        }
      });
    }
  });

  it('a corda puxada corre para um lado e a do outro bordo, para o outro', () => {
    const slide = (i: number) => parts.poses.get(bracePart(i), 'slide');
    leads(0);
    const before = [slide(0), slide(1)];
    leads(0.1);
    expect(Math.sign(slide(0) - before[0])).toBe(-Math.sign(slide(1) - before[1]));
    expect((ship.getObjectByName('moving') as Mesh).geometry.getAttribute(PART_ATTRIBUTE)).toBeDefined();
  });
});

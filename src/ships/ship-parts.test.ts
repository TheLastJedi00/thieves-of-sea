import { Mesh, Vector3, type BufferAttribute, type Group } from 'three';
import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import type { ShipPose } from '../sea/ship-motion';
import { ANCHOR_CABLE, ANCHOR_DROP_TIME, createControls, dropAnchor, haulSail, steer } from '../controls/ship-controls';
import { SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import type { ShipUserData } from './build-ship';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { PART_ATTRIBUTE } from './part-poses';
import { FURLED_ATTRIBUTE, FURLED_UV_ATTRIBUTE, yardsPart } from './parts/context';
import { WHEEL } from './parts/fittings';
import { reachable } from '../player/reach';

const PLACE = { x: 0, z: 0, heading: Math.PI };

const geometryOf = (ship: Group, name: string) => (ship.getObjectByName(name) as Mesh).geometry;

/** Vértices de uma malha móvel na pose atual, como o vertex shader os põe. */
function posed(ship: Group, name: string, part?: string): Vector3[] {
  const { poses } = (ship.userData as ShipUserData).parts;
  const { attributes } = geometryOf(ship, name);
  const furled = attributes[FURLED_ATTRIBUTE] as BufferAttribute | undefined;
  const list: Vector3[] = [];
  for (let i = 0; i < attributes.position.count; i++) {
    const own = poses.names[(attributes[PART_ATTRIBUTE] as BufferAttribute).getX(i)];
    if (part && own !== part) continue;
    const p = new Vector3().fromBufferAttribute(attributes.position as BufferAttribute, i);
    if (furled) p.lerpVectors(new Vector3().fromBufferAttribute(furled, i), p, poses.get(own, 'open'));
    list.push(p.applyMatrix4(poses.matrix(own)));
  }
  return list;
}

const extent = (points: readonly Vector3[], axis: 'x' | 'y' | 'z') => {
  const values = points.map((p) => p[axis]);
  return [Math.min(...values), Math.max(...values)];
};

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('peças móveis: $name', ({ config }) => {
  const ship = buildShip(config);
  const { parts } = ship.userData as ShipUserData;
  const shape = new HullShape(config);
  const start = createControls(config, 0);
  const opened = (amount: number) => {
    config.masts.forEach((_, i) => parts.poses.set(yardsPart(i), 'open', amount));
    return posed(ship, 'sails');
  };

  it('toda vela e todo cabo têm forma recolhida e peça próprias', () => {
    for (const name of ['sails', 'rigging']) {
      const { attributes } = geometryOf(ship, name);
      for (const key of [FURLED_ATTRIBUTE, PART_ATTRIBUTE]) {
        expect(attributes[key].count, `${name} ${key}`).toBe(attributes.position.count);
        expect(Array.from(attributes[key].array).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('recolhida, a vela vira um rolo junto da borda presa, e meia vela fica no meio do caminho', () => {
    const roll = 0.1 + 0.07 * Math.min(Math.max(config.hull.length / 22, 0.6), 1.5);
    config.masts.forEach((mast, i) => {
      const base = shape.mainDeckY(mast.s);
      const square = mast.sails.filter((sail) => sail.type === 'square');
      if (square.length === 0) return;
      const at = (amount: number) => {
        parts.poses.set(yardsPart(i), 'open', amount);
        return posed(ship, 'sails', yardsPart(i));
      };
      const open = at(1);
      // Longe do eixo do navio só há velas redondas (a bujarrona e a carangueja ficam nele).
      const wide = (points: Vector3[]) => points.filter((_, k) => Math.abs(open[k].x) > 1.5);
      const yards = square.map((sail) => base + sail.top - 0.15);
      for (const p of wide(at(0))) expect(yards.some((y) => p.y <= y + 0.01 && p.y >= y - 2 * roll - 0.01), `${p.y}`).toBe(true);
      const [low] = extent(wide(at(1)), 'y');
      const [half] = extent(wide(at(0.5)), 'y');
      expect(half).toBeGreaterThan((low + yards[0]) / 2 - 2 * roll);
      expect(half).toBeLessThan((low + yards[0]) / 2 + 0.1);
    });
    // O rolo ainda se vê: tem espessura.
    const [low, high] = extent(opened(0), 'y');
    expect(high - low).toBeGreaterThan(0);
  });

  it('em qualquer abertura, as velas ficam a 0,30 m do convés e fora do volume do timoneiro', () => {
    const helmZ = shape.z(config.helm.s);
    const helmY = shape.deckY(config.helm.s);
    for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
      for (const p of opened(amount)) {
        if (p.z <= shape.length / 2 && p.z >= shape.z(0.98) && Math.abs(p.x) < config.hull.beam / 2) expect(p.y - shape.deckY(shape.sAtZ(p.z))).toBeGreaterThanOrEqual(0.3);
        const inside = Math.abs(p.x) < 0.85 && p.y > helmY && p.y < helmY + 2.25 && p.z > helmZ - 0.55 && p.z < helmZ + 0.95;
        expect(inside).toBe(false);
      }
    }
  });

  it('a textura da vela recolhida mantém a densidade ao longo da verga', () => {
    const { attributes } = geometryOf(ship, 'sails');
    const open = attributes[SURFACE_UV_ATTRIBUTE];
    const furled = attributes[FURLED_UV_ATTRIBUTE];
    expect(furled.count).toBe(open.count);
    const p = (i: number) => new Vector3().fromBufferAttribute(attributes[FURLED_ATTRIBUTE] as BufferAttribute, i);
    const ratios: number[] = [];
    for (let i = 0; i < furled.count; i += 3) {
      const [a, b] = [p(i), p(i + 1)];
      if (a.distanceTo(b) > 0.5) ratios.push(Math.hypot(furled.getX(i) - furled.getX(i + 1), furled.getY(i) - furled.getY(i + 1)) / a.distanceTo(b));
    }
    ratios.sort((a, b) => a - b);
    expect(ratios[Math.floor(ratios.length / 2)]).toBeGreaterThan(0.9);
    expect(ratios[Math.floor(ratios.length / 2)]).toBeLessThan(1.15);
  });

  it('a âncora desce até o fundo com o cabo, e não se move dali com o balanço', () => {
    const down = dropAnchor(start, 0);
    const heave = (t: number): ShipPose => ({ x: 3100, z: -2200, heading: 2.1, y: Math.sin(t), pitch: 0.12 * Math.sin(t * 0.7), roll: 0.2 * Math.cos(t) });
    /** A âncora no mundo, com 12 m de água. */
    const seen = (t: number): Vector3[] => {
      const pose = heave(t);
      parts.pose(down, PLACE, t, { pose, groundAt: () => -12 });
      return posed(ship, 'moving', 'anchor').map((p) => {
        const { x, y, z } = toWorld(pose, p);
        return new Vector3(x, y, z);
      });
    };
    // Toca o fundo quando 12 dos 30 m de cabo correram, e não antes.
    const touches = (12 / ANCHOR_CABLE) * ANCHOR_DROP_TIME;
    expect(extent(seen(touches * 0.9), 'y')[0]).toBeGreaterThan(-12);
    const landed = seen(touches);
    expect(extent(landed, 'y')[0]).toBeLessThan(-12);
    expect(extent(landed, 'y')[0]).toBeGreaterThan(-12.6);
    for (const t of [touches + 1, 10, 17.3]) seen(t).forEach((p, i) => expect(p.distanceTo(landed[i])).toBeLessThan(0.001));
    // Sem fundo ao alcance, ela fica pendurada no fim do cabo.
    const deep = heave(20);
    parts.pose(down, PLACE, 20, { pose: deep, groundAt: () => -90 });
    expect(extent(posed(ship, 'moving', 'anchor').map((p) => new Vector3(0, toWorld(deep, p).y, 0)), 'y')[0]).toBeCloseTo(-ANCHOR_CABLE, 0);
    // Recolhida, volta ao turco.
    parts.pose(start, PLACE, 20, { pose: heave(20), groundAt: () => -12 });
    expect(extent(posed(ship, 'moving', 'anchor'), 'y')[0]).toBeGreaterThan(0.5);
  });

  it('os controles põem velas, timão, âncora e cabrestante no lugar', () => {
    parts.pose(start, PLACE, 0);
    const rest = posed(ship, 'moving', 'anchor');
    const wheel = posed(ship, 'moving', 'helm_wheel');
    expect(extent(rest, 'y')[0]).toBeGreaterThan(0.5);
    let controls = haulSail(start, config.handling, 0, 1, 1, 0);
    controls = dropAnchor(steer(controls, 1, 0), 0);
    parts.pose(controls, PLACE, 60);
    expect(parts.poses.get(yardsPart(0), 'open')).toBe(1);
    // No fundo, some na água.
    expect(extent(posed(ship, 'moving', 'anchor'), 'y')[1]).toBeLessThan(-3);
    // A roda gira no lugar, e o cabrestante também.
    const turned = posed(ship, 'moving', 'helm_wheel');
    const hub = new Vector3(0, shape.deckY(config.helm.s) + WHEEL.hub, shape.z(config.helm.s));
    turned.forEach((p, i) => expect(p.distanceTo(hub)).toBeCloseTo(wheel[i].distanceTo(hub), 4));
    parts.pose(steer(start, 1, 0), PLACE, 0.1);
    // Para estibordo, o alto da roda vai para estibordo.
    const [, top] = extent(wheel, 'y');
    const high = wheel.findIndex((p) => p.y === top);
    expect(posed(ship, 'moving', 'helm_wheel')[high].x).toBeGreaterThan(wheel[high].x);
  });
});

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('adriças: $name', ({ config }) => {
  const ship = buildShip(config);
  const { nav, parts } = ship.userData as ShipUserData;
  const reach = reachable(nav, ship.getObjectByName('helm')!.position);

  it('há uma por mastro, na altura da mão, com lugar para quem puxa', () => {
    config.masts.forEach((mast, i) => {
      const { position, userData } = ship.getObjectByName(`halyard_${i}`)!;
      const deck = new HullShape(config).deckY(mast.s);
      const p = position.clone().addScaledVector(userData.direction as Vector3, 0.45);
      expect(reach.has(p.x, deck, p.z, 0.3), `mastro ${i}`).toBe(true);
      expect(position.y - deck).toBeCloseTo(1.25);
    });
  });

  it('a corda corre enquanto a vela abre', () => {
    const controls = haulSail(createControls(config, 0), config.handling, 0, 1, 1, 0);
    parts.pose(controls, PLACE, 0);
    const before = parts.poses.get('halyard_0', 'slide');
    parts.pose(controls, PLACE, 0.3);
    expect(parts.poses.get('halyard_0', 'slide')).not.toBe(before);
  });
});

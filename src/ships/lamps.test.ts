import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_ZONES_ATTRIBUTE } from '../core/mesh-builder';
import { reachable } from '../player/reach';
import { EYE_HEIGHT } from '../player/player';
import { REACH } from '../player/targeting';
import type { ShipUserData } from './build-ship';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { LAMP_ZONES, zoneAt, zoneOf } from './lamp-zones';
import { ShipLayout } from './layout';

const COUNTS: Record<string, [outside: number, inside: number]> = { sloop: [3, 2], brigantine: [4, 3], galleon: [5, 5] };

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('luminárias: $name', ({ config }) => {
  const ship = buildShip(config);
  const { nav, roomAt, parts } = ship.userData as ShipUserData;
  const { spots } = parts.lamps;
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const reach = reachable(nav, ship.getObjectByName('helm')!.position);

  it('tem as quantidades da spec, com luz em todo cômodo e no máximo 5 por zona', () => {
    const [outside, inside] = COUNTS[config.id];
    expect(spots.filter((l) => l.room === null)).toHaveLength(outside);
    expect(spots.filter((l) => l.room !== null)).toHaveLength(inside);
    for (const { id } of layout.rooms) expect(spots.some((l) => l.room === id), id).toBe(true);
    for (const zone of [null, ...layout.rooms.map((r) => r.id)]) expect(spots.filter((l) => l.room === zone).length).toBeLessThanOrEqual(5);
  });

  it('cada uma está na zona que ilumina e ao alcance da mão de quem está no mesmo cômodo', () => {
    spots.forEach(({ room, position: p }, i) => {
      expect(zoneAt(layout, shape, p.x, p.y, p.z), `luminária ${i}`).toBe(zoneOf(room));
      const near = reach.positions.some((q) => Math.hypot(q.x - p.x, q.y + EYE_HEIGHT - p.y, q.z - p.z) < REACH - 0.1 && roomAt(q) === room);
      expect(near, `luminária ${i} (${room})`).toBe(true);
    });
  });

  it('nenhuma fica na altura da cabeça de quem anda, nem diante dos olhos do timoneiro', () => {
    const eyes = ship.getObjectByName('helm')!.position.clone().add(new Vector3(0, EYE_HEIGHT, 0));
    spots.forEach(({ position: p }, i) => {
      const hit = reach.positions.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.2 && p.y - 0.16 < q.y + EYE_HEIGHT && p.y + 0.16 > q.y + 0.3);
      expect(hit, `luminária ${i}`).toBe(false);
      expect(p.distanceTo(eyes)).toBeGreaterThan(0.8);
    });
  });

  it('o convés é claro por cima e do porão por baixo, e o casco por fora é a céu aberto', () => {
    const { attributes } = (ship.getObjectByName('hull') as Mesh).geometry;
    const zones = attributes[SURFACE_ZONES_ATTRIBUTE];
    const { hold } = config.interior;
    let checked = 0;
    for (let i = 0; i < zones.count; i += 3) {
      const [front, back] = [zones.getX(i) % LAMP_ZONES.length, Math.floor(zones.getX(i) / LAMP_ZONES.length)];
      const at = (k: number) => new Vector3().fromBufferAttribute(attributes.position as never, i + k);
      const middle = at(0).add(at(1)).add(at(2)).divideScalar(3);
      const s = 0.5 - middle.z / shape.length;
      const onDeck = Math.abs(middle.y - shape.mainDeckY(s)) < 0.01 && attributes.normal.getY(i) > 0.99;
      if (!onDeck || shape.underCastle(s) || s < hold.from + 0.03 || s > hold.to - 0.03) continue;
      checked++;
      expect([front, back]).toEqual([0, zoneOf('hold')]);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('apagar uma tira só a luz dela, e o shader só vê as acesas da zona', () => {
    const all = spots.map(() => true);
    parts.lamps.update(all, parts.poses);
    const { surfaceLampZones, surfaceLamps } = parts.lamps.uniforms;
    const count = () => surfaceLampZones.value.map((z) => z.y);
    const full = count();
    expect(full.reduce((a, b) => a + b)).toBe(spots.length);
    spots.forEach((spot, i) => {
      parts.lamps.update(all.map((_, k) => k !== i), parts.poses);
      const zone = zoneOf(spot.room);
      expect(count()).toEqual(full.map((n, k) => (k === zone ? n - 1 : n)));
      const { x: first, y: n } = surfaceLampZones.value[zone];
      const shown = surfaceLamps.value.slice(first, first + n);
      expect(shown.some((v) => v.x === spot.position.x && v.y === spot.position.y && v.z === spot.position.z)).toBe(false);
      expect(parts.poses.get(`lamp_${i}`, 'open')).toBe(0);
    });
    parts.lamps.update(all.map(() => false), parts.poses);
    expect(count().every((n) => n === 0)).toBe(true);
    expect(parts.lamps.litIn(null)).toBe(false);
  });
});

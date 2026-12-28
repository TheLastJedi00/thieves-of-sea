import type { BufferAttribute, BufferGeometry } from 'three';
import { SURFACE_ZONES_ATTRIBUTE } from '../core/mesh-builder';
import type { HullShape } from './hull-shape';
import type { RoomId, ShipLayout } from './layout';

/** Zonas de luz: a céu aberto e cada cômodo. A luz de uma zona não passa para outra. */
export const LAMP_ZONES = ['open', 'cabin', 'hold', 'forecastle', 'upper_cabin'] as const satisfies readonly ('open' | RoomId)[];

export const zoneOf = (room: RoomId | null): number => LAMP_ZONES.indexOf(room ?? 'open');

/** Distância da face ao ponto que diz a zona de cada lado: além da espessura das molduras e vaus. */
const PROBE = 0.08;
const SLACK = 0.02;

/** Zona de um ponto do espaço do navio, do piso ao teto (e não só onde cabe um corpo, como `roomAt`). */
export function zoneAt(layout: ShipLayout, shape: HullShape, x: number, y: number, z: number): number {
  const s = 0.5 - z / shape.length;
  const { gallery, passage } = layout;
  const inBay = gallery !== null && z <= gallery.zAft && z >= gallery.zFore && y >= gallery.y0 && y <= gallery.y1 && Math.abs(x) <= gallery.outer;
  if (inBay) return zoneOf('cabin');
  const sHull = shape.sAtZ(z, y);
  if (sHull <= 0 || sHull >= 1 || Math.abs(x) > shape.halfWidthAt(sHull, y)) return 0;
  for (const room of layout.rooms) {
    const from = room.from === 0 ? -1 : room.from;
    const at = Math.max(s, 0);
    if (s >= from && s <= room.to && y >= room.floor(at) - SLACK && y <= room.ceiling(at) + SLACK) return zoneOf(room.id);
  }
  // A descida e o corredor entre a sala e o porão são do porão.
  if (passage) {
    const { hole, corridor, innerX } = passage;
    if (z >= hole.z0 && z <= hole.z1 && x >= hole.x0 && x <= hole.x1 && y < layout.cabinFloorY(s)) return zoneOf('hold');
    if (s >= corridor.from && s <= corridor.to && x > innerX && y < shape.mainDeckY(s) - SLACK) return zoneOf('hold');
  }
  return 0;
}

/** Grava em cada face a zona do lado da frente e a do verso: o convés é também o teto do porão. */
export function bakeLampZones(layout: ShipLayout, shape: HullShape, geometries: readonly BufferGeometry[]): void {
  for (const geometry of geometries) {
    const p = geometry.getAttribute('position').array;
    const zones = geometry.getAttribute(SURFACE_ZONES_ATTRIBUTE) as BufferAttribute;
    for (let t = 0; t < p.length; t += 9) {
      const edge = (k: number, j: number) => p[t + k * 3 + j] - p[t + j];
      const [ax, ay, az, bx, by, bz] = [edge(1, 0), edge(1, 1), edge(1, 2), edge(2, 0), edge(2, 1), edge(2, 2)];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const scale = PROBE / (Math.hypot(...n) || 1);
      const middle = [0, 1, 2].map((j) => (p[t + j] + p[t + 3 + j] + p[t + 6 + j]) / 3);
      const side = (sign: number) => zoneAt(layout, shape, middle[0] + sign * scale * n[0], middle[1] + sign * scale * n[1], middle[2] + sign * scale * n[2]);
      const packed = side(1) + side(-1) * LAMP_ZONES.length;
      for (let k = 0; k < 3; k++) zones.setX(t / 3 + k, packed);
    }
    zones.needsUpdate = true;
  }
}

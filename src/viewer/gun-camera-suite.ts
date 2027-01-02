import { Line3, PerspectiveCamera, Vector3, type BufferAttribute, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { ELEVATION, RECOIL } from '../combat/cannon';
import { buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { BARREL_RADIUS, barrelAxis, BREECH, MUZZLE } from '../ships/cannon-geometry';
import { PART_ATTRIBUTE } from '../ships/part-poses';
import { barrelPart, carriagePart } from '../ships/parts/cannons';
import { rigOf } from '../ships/rig-suite';
import type { ShipConfig } from '../ships/types';
import { boreOnScreen, GUN_FOV, gunView } from './gun-camera';
import { VIEW_RANGE } from './view-range';

/** A câmera de todos os canhões de um navio, nos extremos da mira e das velas. Um arquivo por navio, para rodarem em paralelo. */

/** Até onde o rumo do tiro tem de estar livre, em metros: além dos mastros e das velas. */
const CLEAR = 30;
/** Folga em volta do rumo do tiro, como tangente: uns 4°. */
const AROUND = 0.07;
/** Folga em volta da câmera, em metros: no fim do coice, a tampa da portinhola passa rente, por trás dela. */
const TOUCH = 0.015;
const ASPECTS = [16 / 9, 390 / 844];

/** Distância, em frações de `d`, em que o segmento `p` + `d` fura um dos triângulos, ou `null`. */
function firstHit(points: ArrayLike<number>, count: number, p: Vector3, d: Vector3, skip?: (triangle: number) => boolean): number | null {
  let first: number | null = null;
  const [x0, x1, z0, z1] = [Math.min(p.x, p.x + d.x), Math.max(p.x, p.x + d.x), Math.min(p.z, p.z + d.z), Math.max(p.z, p.z + d.z)];
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    if (Math.max(points[o], points[o + 3], points[o + 6]) < x0 || Math.min(points[o], points[o + 3], points[o + 6]) > x1) continue;
    if (Math.max(points[o + 2], points[o + 5], points[o + 8]) < z0 || Math.min(points[o + 2], points[o + 5], points[o + 8]) > z1) continue;
    const [ax, ay, az] = [points[o], points[o + 1], points[o + 2]];
    const [ex, ey, ez] = [points[o + 3] - ax, points[o + 4] - ay, points[o + 5] - az];
    const [fx, fy, fz] = [points[o + 6] - ax, points[o + 7] - ay, points[o + 8] - az];
    const [hx, hy, hz] = [d.y * fz - d.z * fy, d.z * fx - d.x * fz, d.x * fy - d.y * fx];
    const det = ex * hx + ey * hy + ez * hz;
    if (Math.abs(det) < 1e-12) continue;
    const [sx, sy, sz] = [p.x - ax, p.y - ay, p.z - az];
    const u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) continue;
    const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
    const v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (fx * qx + fy * qy + fz * qz) / det;
    if (t >= 0 && t <= 1 && t < (first ?? Infinity) && !skip?.(i)) first = t;
  }
  return first;
}

export function gunCameraSuite(config: ShipConfig): void {
  const ship = buildShip(config);
  const { guns, traverse, parts } = ship.userData as ShipUserData;
  const outside = config.cannons.style === 'port';
  const { masts, jib, shape } = rigOf(config);
  /** O que não gira com as velas, com a peça de cada triângulo. */
  const solids = ['hull', 'moving', 'glass'].map((name) => {
    const { position, [PART_ATTRIBUTE]: rows } = (ship.getObjectByName(name) as Mesh).geometry.attributes as Record<string, BufferAttribute>;
    const partOf = (triangle: number): string => (rows ? parts.poses.names[rows.getX(triangle * 3)] : name);
    return { name, points: position.array, count: position.count / 3, partOf };
  });
  /** As velas de cada mastro, abertas, a meio e recolhidas, nos dois extremos do giro e no meio. */
  const sails = [...masts.flatMap((byOpening) => byOpening.flatMap((byAngle) => [byAngle[0], byAngle[(byAngle.length - 1) / 2], byAngle[byAngle.length - 1]])), ...jib];

  /** O que o segmento encontra primeiro, sem contar o próprio canhão. */
  const blocker = (from: Vector3, to: Vector3, gun: number): string | null => {
    const d = to.clone().sub(from);
    const own = [barrelPart(gun), carriagePart(gun)];
    for (const { name, points, count, partOf } of solids) {
      const at = firstHit(points, count, from, d, (i) => own.includes(partOf(i)) || /^(yards|splint)_/.test(partOf(i)));
      if (at !== null) return `${name} a ${(at * d.length()).toFixed(2)} m`;
    }
    for (const { points, count } of sails) if (firstHit(points, count, from, d) !== null) return 'velas';
    return null;
  };

  const poses = [-traverse, 0, traverse].flatMap((yaw) => [ELEVATION.min, 0, ELEVATION.max].map((pitch) => ({ yaw, pitch, recoil: 0 })));
  const label = (gun: number, { yaw, pitch }: { yaw: number; pitch: number }) => `${guns[gun].name} a ${Math.round((yaw * 180) / Math.PI)}°/${Math.round((pitch * 180) / Math.PI)}°`;
  const each = (check: (gun: number, pose: (typeof poses)[number], view: ReturnType<typeof gunView>) => string | null | false): string[] =>
    guns.flatMap((place, gun) => poses.flatMap((pose) => {
      const found = check(gun, pose, gunView(place, pose, outside));
      return found ? [`${label(gun, pose)}: ${found}`] : [];
    }));

  describe(`câmera dos canhões: ${config.name}`, () => {
    it('nada do navio fica entre a câmera e o tubo', () => {
      const along = outside ? [MUZZLE] : [BREECH, (BREECH + MUZZLE) / 2, MUZZLE];
      expect(each((gun, pose, { position }) => {
        for (const at of along) {
          const top = barrelAxis(guns[gun], pose, at).position;
          top.y += BARREL_RADIUS * guns[gun].scale;
          const found = blocker(position, top, gun);
          if (found) return `${found}, para o tubo em ${at}`;
        }
        return null;
      })).toEqual([]);
    });

    it('nem entre ela e o rumo do tiro, com mastros e velas girados', () => {
      const around = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => new Vector3(x, y, 0).multiplyScalar(AROUND));
      expect(each((gun, pose, { position, look }) => {
        const { direction } = barrelAxis(guns[gun], pose, MUZZLE);
        for (const d of around) {
          const found = blocker(position, d.clone().applyQuaternion(look).add(direction).multiplyScalar(CLEAR).add(position), gun);
          if (found) return found;
        }
        return null;
      })).toEqual([]);
    });

    it('nada encosta na câmera nem é cortado pelo plano próximo dela, também no recuo', () => {
      const up = VIEW_RANGE.near * Math.tan((GUN_FOV * Math.PI) / 360);
      const corners = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => new Vector3(x * up * ASPECTS[0], y * up, -VIEW_RANGE.near)));
      const around = [-1, 1].flatMap((d) => [new Vector3(d, 0, 0), new Vector3(0, d, 0), new Vector3(0, 0, d)]).map((d) => d.multiplyScalar(TOUCH));
      expect(each((gun, pose) => {
        for (const recoil of [0, RECOIL.distance]) {
          const { position, look } = gunView(guns[gun], { ...pose, recoil }, outside);
          for (const d of [...corners, ...around]) {
            const found = blocker(position, d.clone().applyQuaternion(look).add(position), gun);
            if (found) return `${found}, recuo ${recoil}`;
          }
          // O tubo que recua passa por baixo.
          const [back, front] = [BREECH, MUZZLE].map((at) => barrelAxis(guns[gun], { ...pose, recoil }, at).position);
          const tube = new Line3(back, front);
          const near = Math.min(...corners.map((d) => d.clone().applyQuaternion(look).add(position)).map((p) => tube.closestPointToPoint(p, true, new Vector3()).distanceTo(p)));
          if (near < BARREL_RADIUS * 1.1 * guns[gun].scale) return `o próprio tubo a ${near.toFixed(2)} m do eixo`;
        }
        return null;
      })).toEqual([]);
    });

    it(outside ? 'a câmera fica fora do casco' : 'a câmera fica sobre o convés, acima da amurada', () => {
      expect(each((_, pose, { position: { x, y, z } }) => {
        const s = shape.sAtZ(z, y);
        const beyond = Math.abs(x) - shape.halfWidthAt(s, y);
        if (outside) return beyond < 0.1 && `a ${beyond.toFixed(2)} m do costado`;
        return (beyond > -0.3 || y < shape.gunwaleY(s) + (pose.pitch > 0 ? 0 : 0.2)) && `${beyond.toFixed(2)} m, altura ${(y - shape.gunwaleY(s)).toFixed(2)}`;
      })).toEqual([]);
    });

    it.each(ASPECTS)('o tubo aparece embaixo, no meio, e a mira marca o rumo do tiro (tela %f)', (aspect) => {
      const camera = new PerspectiveCamera(GUN_FOV, aspect, 0.1, 5000);
      expect(each((gun, pose, { position, look }) => {
        camera.position.copy(position);
        camera.quaternion.copy(look);
        camera.updateMatrixWorld(true);
        const at = (along: number) => barrelAxis(guns[gun], pose, along).position.project(camera);
        const muzzle = barrelAxis(guns[gun], pose, MUZZLE);
        muzzle.position.y += BARREL_RADIUS * guns[gun].scale;
        const tube = [muzzle.position.project(camera), ...(outside ? [] : [at(BREECH), at(MUZZLE)])];
        for (const { x, y, z } of tube) if (Math.abs(x) > 0.1 || y > -0.02 || y < (outside ? -0.85 : -0.97) || z > 1) return `tubo em ${x.toFixed(2)}, ${y.toFixed(2)}`;
        const shot = muzzle.direction.multiplyScalar(3000).add(position).project(camera);
        return (Math.abs(shot.x) > 0.01 || Math.abs(shot.y - boreOnScreen(pose.pitch, outside)) > 0.01) && `tiro em ${shot.x.toFixed(2)}, ${shot.y.toFixed(2)}`;
      })).toEqual([]);
    });
  });
}

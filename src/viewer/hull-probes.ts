import { BufferAttribute, BufferGeometry, Color, Points, PointsMaterial, type Object3D } from 'three';
import { TOUCH_DEPTH } from '../controls/grounding';
import { toWorld } from '../combat/flight';
import type { ShipPlace } from '../sea/ship-motion';
import type { HullProfile } from '../ships/hull-profile';
import { terrainAt } from '../world/land';

const FREE = new Color('#7fe0a0');
const NEAR = new Color('#ffd34d');
const TOUCHING = new Color('#ff4030');

/** Pontos do casco que sondam o fundo, por cima de tudo: verdes livres, amarelos a menos de 1 m, vermelhos em contato (painel de desenvolvimento). */
export class HullProbes {
  private points: Points<BufferGeometry, PointsMaterial> | null = null;

  /** Mostra os do navio, ou os tira com `null`. */
  show(ship: Object3D | null, profile?: HullProfile): void {
    if (this.points) {
      this.points.removeFromParent();
      this.points.geometry.dispose();
      this.points.material.dispose();
      this.points = null;
    }
    if (!ship || !profile) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(profile.points.flatMap(({ x, y, z }) => [x, y, z])), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(profile.points.length * 3), 3));
    this.points = new Points(geometry, new PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }));
    this.points.frustumCulled = false;
    ship.add(this.points);
  }

  /** Pinta os pontos no lugar do navio e diz a profundidade e o contato. */
  update({ points }: HullProfile, place: ShipPlace): string {
    let near = 0;
    const colors = this.points?.geometry.getAttribute('color') as BufferAttribute | undefined;
    points.forEach((p, i) => {
      const at = toWorld({ ...place, y: 0, pitch: 0, roll: 0 }, p);
      const room = at.y - terrainAt(at.x, at.z) - TOUCH_DEPTH;
      if (room < 1) near++;
      (room < 0.05 ? TOUCHING : room < 1 ? NEAR : FREE).toArray(colors?.array as Float32Array, i * 3);
    });
    if (colors) colors.needsUpdate = true;
    return `Fundo ${(-terrainAt(place.x, place.z)).toFixed(1)} m · ${near} de ${points.length} pontos a menos de 1 m`;
  }
}
